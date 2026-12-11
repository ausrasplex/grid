// How a Standards book and a clause are written (docs/reports-block.md).
// Pure, so it's tested on its own (test/standards-text.test.ts).

/** "AS/NZS 3000" and "2018" → "AS/NZS 3000:2018". No version: just the code. */
export function standardName(code: string, version: string | null | undefined): string {
  const cleanVersion = version?.trim();
  return cleanVersion ? `${code.trim()}:${cleanVersion}` : code.trim();
}

/**
 * "AS/NZS 3000:2018" typed in one box → code "AS/NZS 3000", version "2018".
 * A version typed in its own box wins. Without a colon the whole thing is the code.
 */
export function splitStandardName(typed: string, typedVersion?: string | null): { code: string; version: string } {
  const text = typed.trim().replace(/\s+/g, " ");
  const colon = text.lastIndexOf(":");
  const ownVersion = typedVersion?.trim() ?? "";
  if (colon > 0 && colon < text.length - 1) {
    return { code: text.slice(0, colon).trim(), version: ownVersion || text.slice(colon + 1).trim() };
  }
  return { code: text.replace(/:$/, "").trim(), version: ownVersion };
}

/** "3.7.2" → "Cl 3.7.2"; leaves "Clause 3.7.2", "Cl 3.7.2" and "Table 3.1" as typed. */
export function clauseLabel(clause: string | null | undefined): string | null {
  const text = clause?.trim();
  if (!text) return null;
  return /^\d/.test(text) ? `Cl ${text}` : text;
}

/** One line for a reference: "AS/NZS 3000:2018 Cl 3.7.2 – RCD protection". */
export function referenceLine(reference: { code: string; version?: string | null; clause?: string | null; clauseHeading?: string | null }): string {
  const parts = [standardName(reference.code, reference.version), clauseLabel(reference.clause)].filter(Boolean).join(" ");
  return reference.clauseHeading?.trim() ? `${parts} – ${reference.clauseHeading.trim()}` : parts;
}
