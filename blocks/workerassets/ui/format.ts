// Formatting helpers for the My Assets screens, with no "use client": the
// server page (ui/index.tsx) calls them as well as the client components.

export const photoUrl = (fileId: string, variant: "thumb" | "display" | "original" = "display") => `/api/files/${fileId}?v=${variant}`;

/** "$349.00". */
export const money = (amount: string | number | null | undefined) => (amount === null || amount === undefined || amount === "" ? null : Number(amount).toLocaleString("en-AU", { style: "currency", currency: "AUD" }));

/** "3 Mar 2027" from "2027-03-03". */
export const dayText = (day: string | null | undefined) => (day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null);

/** "Thu 26 Nov, 7:02 am". */
export const when = (at: string) => new Date(at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** "Makita DHP486 · SN 12345". */
export const assetMeta = (asset: { make: string | null; model: string | null; serial: string | null }) =>
  [[asset.make, asset.model].filter(Boolean).join(" ") || null, asset.serial ? `SN ${asset.serial}` : null].filter(Boolean).join(" · ");

/** "makita.com.au" from a web address. */
export function host(address: string) {
  try {
    return new URL(address).hostname.replace(/^www\./, "");
  } catch {
    return address;
  }
}
