// What kind of file a document is, and how the viewer shows it. Shared by
// the server and the screens (no server code here).

/** "link": a web link to a document kept somewhere else (Google Sheets, OneDrive…), no file in Grid. */
export type DocumentKind = "pdf" | "image" | "word" | "spreadsheet" | "slides" | "text" | "link" | "other";

const BY_MIME: Record<string, DocumentKind> = {
  "application/pdf": "pdf",
  "application/msword": "word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word",
  "application/vnd.oasis.opendocument.text": "word",
  "application/vnd.ms-excel": "spreadsheet",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "spreadsheet",
  "application/vnd.oasis.opendocument.spreadsheet": "spreadsheet",
  "text/csv": "spreadsheet",
  "application/vnd.ms-powerpoint": "slides",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "slides",
  "application/vnd.oasis.opendocument.presentation": "slides",
  "text/plain": "text",
};

export function documentKind(mime: string): DocumentKind {
  if (mime.startsWith("image/")) return "image";
  return BY_MIME[mime] ?? "other";
}

/** Shown beside a document: "PDF", "Excel"… */
export const KIND_LABEL: Record<DocumentKind, string> = {
  pdf: "PDF",
  image: "Photo",
  word: "Word",
  spreadsheet: "Spreadsheet",
  slides: "Slides",
  text: "Text",
  link: "Link",
  other: "File",
};

/** "RT-200_Install_Guide_v3.pdf" → "RT-200 Install Guide v3". */
export function titleFromFileName(name: string | null | undefined): string {
  const base = (name ?? "").replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return (base || "Document").slice(0, 160);
}

/** What the file picker accepts. */
export const UPLOAD_ACCEPT = ".pdf,image/jpeg,image/png,image/webp,.doc,.docx,.odt,.xls,.xlsx,.ods,.csv,.ppt,.pptx,.odp,.txt";

// ---------------------------------------------------------------------
// Web links (Dec 2026, docs/documents-block.md "Web links"): documents kept
// somewhere else, like a cable schedule in Google Sheets. Grid keeps the
// address, a name and a note; tapping it opens the site or its app.
// ---------------------------------------------------------------------

/** Where a web link points, for its icon and label. */
export type LinkSite = "google-sheets" | "google-docs" | "google-slides" | "google-forms" | "google-drive" | "onedrive" | "sharepoint" | "dropbox" | "web";

export const LINK_SITE_LABEL: Record<LinkSite, string> = {
  "google-sheets": "Google Sheets",
  "google-docs": "Google Docs",
  "google-slides": "Google Slides",
  "google-forms": "Google Forms",
  "google-drive": "Google Drive",
  onedrive: "OneDrive",
  sharepoint: "SharePoint",
  dropbox: "Dropbox",
  web: "Website",
};

/**
 * A typed or pasted address made ready to keep: "https://" added when it was
 * left off, spaces trimmed. Null when it isn't a web address (only http and
 * https: never javascript:, file: or the like).
 */
export function cleanUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
  return url.toString();
}

/** Which site a link is on, from its address. */
export function linkSite(address: string): LinkSite {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return "web";
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();
  if (host === "docs.google.com") {
    if (path.startsWith("/spreadsheets")) return "google-sheets";
    if (path.startsWith("/document")) return "google-docs";
    if (path.startsWith("/presentation")) return "google-slides";
    if (path.startsWith("/forms")) return "google-forms";
    return "google-drive";
  }
  if (host === "sheets.google.com") return "google-sheets";
  if (host === "drive.google.com") return "google-drive";
  if (host === "forms.gle") return "google-forms";
  if (host === "onedrive.live.com" || host === "1drv.ms") return "onedrive";
  if (host.endsWith(".sharepoint.com")) return "sharepoint";
  if (host === "dropbox.com" || host.endsWith(".dropbox.com") || host === "db.tt") return "dropbox";
  return "web";
}

/**
 * A starting name from the address when it says one: a file name at the end
 * ("Cable%20schedule.xlsx" → "Cable schedule"), else "" for the person to
 * type (Google and OneDrive addresses are just ids).
 */
export function titleFromUrl(address: string): string {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return "";
  }
  if (linkSite(address) !== "web" && linkSite(address) !== "dropbox") return "";
  const last = url.pathname.split("/").filter(Boolean).pop();
  if (!last) return "";
  let name: string;
  try {
    name = decodeURIComponent(last);
  } catch {
    name = last;
  }
  if (!/\.[a-z0-9]{2,5}$/i.test(name) && !/[\s_-]/.test(name)) return "";
  return titleFromFileName(name.replace(/-/g, " "));
}
