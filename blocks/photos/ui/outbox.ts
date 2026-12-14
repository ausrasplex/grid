"use client";

// Offline photo capture. Photos are saved on the phone first (IndexedDB),
// then uploaded when there's signal: in a basement or plant room nothing is
// lost, and it catches up by itself. Each photo carries an id made here, so
// sending it twice never makes two copies.

import { ApiError } from "@grid/ui";
import { photoTakenDate, readPhotoTaken } from "@grid/core";

/**
 * How long an upload may take before it's given up and tried again later
 * (Dec 2026). On one bar of signal a request can hang for ever without
 * failing, which left photos stuck on "Uploading" and everything behind
 * them waiting. A photo is about 1 MB after prepareImage.
 */
const UPLOAD_TIME_LIMIT = 120_000;
/** The same for the small "file this photo" request after the upload. */
const SAVE_TIME_LIMIT = 30_000;
/** How long the phone's own storage may take to open before saying so. */
const STORAGE_TIME_LIMIT = 10_000;

/** fetch that gives up after a time limit, as if there were no signal. */
async function fetchWithTimeLimit(url: string, init: RequestInit, timeLimit: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeLimit);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      credentials: "same-origin",
    });
  } finally {
    clearTimeout(timer);
  }
}

export interface OutboxItem {
  id: string;
  projectId: string;
  jobName: string;
  buildingId: string | null;
  levelId: string | null;
  tag: "NONE" | "BEFORE" | "AFTER";
  caption: string;
  takenAt: number;
  /** Pinned to a spot on a plan sheet (sheet units). */
  pin?: { sheetId: string; x: number; y: number; layerId?: string | null };
  /** The first note on the photo, typed when it was taken. */
  note?: string;
  blob: Blob;
  name: string;
  /** Set once the file itself is on the server. */
  fileId?: string;
  state: "waiting" | "uploading" | "failed";
  error?: string;
}

const DATABASE_NAME = "grid-photos";
const STORE = "outbox";
const EVENT = "grid-outbox";

// Without IndexedDB (some private windows) photos are held in memory instead.
const memory = new Map<string, OutboxItem>();

// Opened once and kept (it was opened again for every read and write).
let opening: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!opening) {
    opening = new Promise<IDBDatabase | null>((resolve, reject) => {
      // Never wait for ever: a stuck open showed as Save photo frozen on "Saving…".
      const timer = setTimeout(() => {
        opening = null;
        reject(new Error("This phone's storage didn't answer. Close other Grid tabs and try again."));
      }, STORAGE_TIME_LIMIT);
      try {
        const request = indexedDB.open(DATABASE_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
        request.onsuccess = () => {
          clearTimeout(timer);
          const db = request.result;
          // Another tab updating Grid: let go so it can, and open again next time.
          db.onversionchange = () => {
            db.close();
            opening = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  }
  return opening;
}

async function withStore<T>(mode: IDBTransactionMode, callback: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = callback(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error("Couldn't save on this phone"));
  });
}

export async function listOutbox(): Promise<OutboxItem[]> {
  const stored = (await withStore<OutboxItem[]>("readonly", (store) => store.getAll())) ?? [];
  return [...stored, ...memory.values()].sort((first, second) => first.takenAt - second.takenAt);
}

async function save(item: OutboxItem) {
  const db = await openDb();
  if (!db) return void memory.set(item.id, item);
  await withStore("readwrite", (store) => store.put(item));
}

async function remove(id: string) {
  memory.delete(id);
  await withStore("readwrite", (store) => store.delete(id));
}

function notify() {
  window.dispatchEvent(new Event(EVENT));
}

export async function addToOutbox(items: OutboxItem[]) {
  for (const item of items) await save(item);
  notify();
  void processOutbox();
}

export async function discard(id: string) {
  await remove(id);
  notify();
}

export async function retryFailed() {
  for (const item of await listOutbox()) if (item.state === "failed") await save({ ...item, state: "waiting", error: undefined });
  notify();
  void processOutbox();
}

let running: Promise<void> | null = null;

/** Uploads everything waiting, one at a time. Safe to call as often as you like. */
export function processOutbox(): Promise<void> {
  if (!running) running = run().finally(() => (running = null));
  return running;
}

async function run() {
  for (const item of await listOutbox()) {
    if (item.state === "failed") continue;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    let current: OutboxItem = { ...item, state: "uploading" };
    await save(current);
    notify();
    // Two tries: if the server says the earlier upload has expired (410,
    // cleaned up after a long time offline), send the photo again.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (!current.fileId) {
          const form = new FormData();
          form.append("file", current.blob, current.name);
          const response = await fetchWithTimeLimit("/api/files", { method: "POST", body: form }, UPLOAD_TIME_LIMIT);
          const data = await response.json().catch(() => null);
          if (!response.ok) throw Object.assign(new Error(data?.error?.message ?? `Upload failed (${response.status})`), { status: response.status });
          current = { ...current, fileId: data.id as string };
          await save(current);
        }
        const saved = await fetchWithTimeLimit(
          "/api/photos",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              id: current.id,
              projectId: current.projectId,
              fileId: current.fileId,
              buildingId: current.buildingId,
              levelId: current.levelId,
              tag: current.tag,
              caption: current.caption || undefined,
              takenAt: new Date(current.takenAt).toISOString(),
              pin: current.pin,
              note: current.note || undefined,
            }),
          },
          SAVE_TIME_LIMIT,
        );
        if (!saved.ok) {
          const data = await saved.json().catch(() => null);
          throw new ApiError(saved.status, data?.error?.code ?? "error", data?.error?.message ?? `Saving the photo failed (${saved.status})`);
        }
        await remove(current.id);
        notify();
        window.dispatchEvent(
          new CustomEvent("grid-photo-uploaded", {
            detail: { projectId: current.projectId },
          }),
        );
        break;
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 410 && attempt === 0) {
          current = { ...current, fileId: undefined };
          await save(current);
          continue;
        }
        // No response at all (no signal, or it took too long), or the server's busy: try again later.
        if (status === undefined || status >= 500 || status === 401) {
          await save({ ...current, state: "waiting" });
          notify();
          return;
        }
        // The server said no (job finished, file not a photo…): keep it and say why.
        await save({
          ...current,
          state: "failed",
          error: (error as Error).message,
        });
        notify();
        break;
      }
    }
  }
}

export const OUTBOX_EVENT = EVENT;

/** How much of a photo to read for its camera details: they sit near the start. */
const DETAILS_BYTES = 1024 * 1024;

/**
 * When the photo was taken, from its camera details (EXIF), or null when it
 * has none. Read from the original file, before shrinking drops them.
 * docs/photos-block.md "When a photo was taken".
 */
export async function photoTakenAt(file: Blob): Promise<number | null> {
  try {
    const start = new Uint8Array(await file.slice(0, DETAILS_BYTES).arrayBuffer());
    return photoTakenDate(readPhotoTaken(start))?.getTime() ?? null;
  } catch {
    return null;
  }
}

/**
 * Shrinks a photo on the phone before it's stored or sent: long edge
 * 2560px, JPEG. Also turns iPhone HEIC photos into JPEG. Falls back to the
 * original file if the browser can't read it. `takenAt` is when the photo
 * was taken, read from its camera details first (shrinking drops them), or
 * null when it has none.
 */
export async function prepareImage(file: File): Promise<{ blob: Blob; name: string; takenAt: number | null }> {
  const takenAt = await photoTakenAt(file);
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (blob) return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg", takenAt };
  } catch {
    /* fall through */
  }
  return { blob: file, name: file.name, takenAt };
}

/** A v4 UUID (moved to @grid/ui so other Blocks can make ids too). */
export { newId } from "@grid/ui";
