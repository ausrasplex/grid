// The names attachments get when they're copied at Approve
// (docs/invoices-block.md §3d): what the client sees, in the .zip too. No
// database here, so the tests can use it.

/** A file name the client gets: no slashes or odd characters, with its extension, not the same as another on this invoice. */
export function attachmentFileName(words: string, extension: string, taken: Set<string>): string {
  const base = words.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "File";
  const bare = base.toLowerCase().endsWith(`.${extension}`) ? base.slice(0, -(extension.length + 1)) : base;
  let name = `${bare}.${extension}`;
  for (let copy = 2; taken.has(name.toLowerCase()); copy++) name = `${bare} (${copy}).${extension}`;
  taken.add(name.toLowerCase());
  return name;
}
