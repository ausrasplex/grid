// When a photo was taken, from its camera details (EXIF), so a photo shows
// the day it was taken, not the day it was uploaded (Dec 2026,
// docs/photos-block.md "When a photo was taken"). Pure, so the phone (before
// it shrinks a photo, which drops the details) and the server can both use
// it, and the tests can check it.
//
// The details are a small TIFF block: lists of tags ("IFDs"). The first list
// points to the Exif list, which holds DateTimeOriginal ("2026:12:10
// 14:32:05", the camera's own clock) and, on newer phones, OffsetTimeOriginal
// ("+11:00", its time zone). JPEGs keep the block after "Exif\0\0" in an APP1
// segment; HEIC photos keep the same block after "Exif\0\0" in their data;
// a PNG's eXIf chunk is the TIFF block on its own. So: find "Exif\0\0", else
// a TIFF start ("II*\0" or "MM\0*"), and read from there.

const EXIF_POINTER = 0x8769;
const DATE_TAKEN = 0x9003; // DateTimeOriginal
const DATE_DIGITISED = 0x9004; // DateTimeDigitized: a scan, or the same as taken
const OFFSET_TAKEN = 0x9011; // OffsetTimeOriginal
const OFFSET_DIGITISED = 0x9012; // OffsetTimeDigitized
const ASCII = 2;

/** What the camera wrote: its local time, and its time zone when it said. */
export interface PhotoTakenTime {
  /** The camera's clock: "2026-12-10T14:32:05". */
  local: string;
  /** "+11:00", or null when the photo doesn't say (older cameras). */
  offset: string | null;
}

/** Where `text` first starts in the bytes, or -1. */
function find(bytes: Uint8Array, text: string, from = 0): number {
  const first = text.charCodeAt(0);
  outer: for (let index = bytes.indexOf(first, from); index !== -1 && index + text.length <= bytes.length; index = bytes.indexOf(first, index + 1)) {
    for (let offset = 1; offset < text.length; offset++) if (bytes[index + offset] !== text.charCodeAt(offset)) continue outer;
    return index;
  }
  return -1;
}

/** Where the TIFF block starts: after "Exif\0\0", else at a TIFF header (a PNG's eXIf, a TIFF file). */
function tiffStart(bytes: Uint8Array): number {
  for (let at = find(bytes, "Exif\0\0"); at !== -1; at = find(bytes, "Exif\0\0", at + 1)) {
    const start = at + 6;
    if (isTiffHeader(bytes, start)) return start;
  }
  if (isTiffHeader(bytes, 0)) return 0;
  const little = find(bytes, "II*\0");
  if (little !== -1) return little;
  return find(bytes, "MM\0*");
}

function isTiffHeader(bytes: Uint8Array, at: number) {
  if (at + 8 > bytes.length) return false;
  const order = String.fromCharCode(bytes[at]!, bytes[at + 1]!);
  if (order === "II") return bytes[at + 2] === 0x2a && bytes[at + 3] === 0;
  if (order === "MM") return bytes[at + 2] === 0 && bytes[at + 3] === 0x2a;
  return false;
}

/**
 * When the photo was taken, as the camera wrote it, or null when it has no
 * camera details or no date in them (a screenshot, a photo sent through an
 * app that strips them, or one already shrunk). Give it the whole file or
 * just its start (the first 1 MB is plenty).
 */
export function readPhotoTaken(bytes: Uint8Array): PhotoTakenTime | null {
  const start = tiffStart(bytes);
  if (start < 0) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const little = bytes[start] === 0x49; // "I"
  const fits = (offset: number, length: number) => offset >= 0 && start + offset + length <= bytes.length;
  const short = (offset: number) => view.getUint16(start + offset, little);
  const long = (offset: number) => view.getUint32(start + offset, little);

  /** A list's tags: tag → the entry's offset. */
  const entries = (listOffset: number): Map<number, number> => {
    const found = new Map<number, number>();
    if (!fits(listOffset, 2)) return found;
    const count = short(listOffset);
    for (let index = 0; index < count; index++) {
      const entry = listOffset + 2 + index * 12;
      if (!fits(entry, 12)) break;
      found.set(short(entry), entry);
    }
    return found;
  };
  /** An ASCII tag's text, without its ending zero. */
  const text = (entry: number | undefined): string | null => {
    if (entry === undefined || short(entry + 2) !== ASCII) return null;
    const length = long(entry + 4);
    const at = length <= 4 ? entry + 8 : long(entry + 8);
    if (!fits(at, length)) return null;
    let value = "";
    for (let index = 0; index < length; index++) {
      const code = bytes[start + at + index]!;
      if (code === 0) break;
      value += String.fromCharCode(code);
    }
    return value.trim();
  };

  const first = entries(long(4));
  const pointer = first.get(EXIF_POINTER);
  if (pointer === undefined) return null;
  const exif = entries(long(pointer + 8));

  const local = asLocal(text(exif.get(DATE_TAKEN))) ?? asLocal(text(exif.get(DATE_DIGITISED)));
  if (!local) return null;
  const offset = asOffset(text(exif.get(OFFSET_TAKEN))) ?? asOffset(text(exif.get(OFFSET_DIGITISED)));
  return { local, offset };
}

/** "2026:12:10 14:32:05" → "2026-12-10T14:32:05"; blank or impossible dates → null. */
function asLocal(value: string | null): string | null {
  const parts = value?.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!parts) return null;
  const [, year, month, day, hour, minute, second] = parts.map(Number) as [number, number, number, number, number, number, number];
  if (year < 1990 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  return `${parts[1]}-${parts[2]}-${parts[3]}T${parts[4]}:${parts[5]}:${parts[6]}`;
}

/** "+11:00" / "-05:00" → the same; anything else → null. */
function asOffset(value: string | null): string | null {
  return value && /^[+-]\d{2}:\d{2}$/.test(value) ? value : null;
}

/**
 * The moment a photo was taken. With no time zone in the photo, its clock
 * is read as local time where this runs (the phone's own time zone, or the
 * server's TZ), which is right for photos taken where you are. Null when it
 * would be in the future (a camera with its clock wrong) or unreadable.
 */
export function photoTakenDate(taken: PhotoTakenTime | null, now = new Date()): Date | null {
  if (!taken) return null;
  const date = new Date(taken.offset ? `${taken.local}${taken.offset}` : taken.local);
  if (Number.isNaN(date.getTime())) return null;
  // A day's grace for time zones; past that the camera's clock is wrong.
  if (date.getTime() > now.getTime() + 86_400_000) return null;
  return date;
}
