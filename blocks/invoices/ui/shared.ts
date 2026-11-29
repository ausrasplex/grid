// What the invoice screens get from the server, as JSON (dates are strings).
import type { InvoiceListView, InvoiceView, SettingsView } from "../service";

type Json<T> = T extends Date ? string : T extends (infer U)[] ? Json<U>[] : T extends object ? { [K in keyof T]: Json<T[K]> } : T;

export type InvoiceJson = Json<InvoiceView>;
export type InvoiceListJson = Json<InvoiceListView>;
export type InvoiceRowJson = InvoiceListJson["rows"][number];
export type SettingsJson = Json<SettingsView>;

export const SEND_WITH_WORDS: Record<string, { label: string; detail: string }> = {
  GRID: { label: "Grid", detail: "Grid numbers it, emails it with the PDF, and you add payments here." },
  XERO: { label: "Xero", detail: "Xero numbers it, emails it from Xero, and tells Grid when it's paid." },
  GRID_COPY_XERO: { label: "Grid, with a copy in Xero", detail: "Grid numbers and emails it; Xero keeps a copy with the same number and tells Grid when it's paid." },
};

/** "30 Nov 2026" from "2026-11-30". */
export function dayText(value: string | null | undefined) {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year!, month! - 1, day!).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

/** Today as "YYYY-MM-DD", in the phone's own time. */
export function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
