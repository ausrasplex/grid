// Virtual cards: which card face a ticket gets, and the words on it. No
// server or browser code here, so the screens and the tests both use it.
//
// A ticket with a photo of its front shows that photo as the card. Without
// one, it shows a face: Grid's own drawing for that kind of card (like a bank
// app shows a card), filled in from what was typed into the Wallet. They're Grid's own
// designs: no logos, crests or holograms from the real cards, and each one
// says "Grid Wallet" so it can't pass for the real thing. The photos of the
// real card stay the proof. More faces get added here one by one.

/** "generic" is Grid's plain card, for every ticket with no face of its own. */
export type CardFaceId = "esv-electrical" | "worksafe-vic" | "generic";

export interface CardFaceInput {
  /** From TICKET_TYPES, e.g. "electrical-licence". */
  type: string;
  /** Who issued it, as typed ("Energy Safe Victoria", "ESV"). */
  issuer: string | null;
}

/** Energy Safe Victoria, however it's typed: "Energy Safe Victoria", "EnergySafe Vic", "ESV". */
export const isEnergySafeVictoria = (issuer: string) => /energy\s*safe/i.test(issuer) || /\besv\b/i.test(issuer);

/** WorkSafe Victoria: "WorkSafe Victoria", "Worksafe Vic", "Work Safe VIC". */
export const isWorkSafeVictoria = (issuer: string) => /work\s*safe/i.test(issuer) && /\bvic/i.test(issuer);

const ESV_TYPES = new Set(["electrical-licence", "electrical-contractor"]);
const WORKSAFE_TYPES = new Set(["white-card", "high-risk-work"]);

/** An issuer with a card face for this type, offered as a one-tap chip under "Issued by". */
export function suggestedIssuer(type: string): string | null {
  if (ESV_TYPES.has(type)) return "Energy Safe Victoria";
  if (WORKSAFE_TYPES.has(type)) return "WorkSafe Victoria";
  return null;
}

/** The drawn face for a ticket (shown when it has no photo of its front). */
export function cardFaceFor({ type, issuer }: CardFaceInput): CardFaceId {
  const issuedBy = issuer?.trim() ?? "";
  if (ESV_TYPES.has(type) && isEnergySafeVictoria(issuedBy)) return "esv-electrical";
  if (WORKSAFE_TYPES.has(type) && isWorkSafeVictoria(issuedBy)) return "worksafe-vic";
  return "generic";
}

/**
 * The licence grade from the class words: "A-grade", "A grade", "Grade A",
 * "A Grade Electrician" all give "A". Null when there isn't one.
 */
export function licenceGrade(classWords: string): string | null {
  const words = classWords.trim();
  const gradeFirst = words.match(/^([A-Z])[\s-]*grade\b/i);
  if (gradeFirst) return gradeFirst[1]!.toUpperCase();
  const gradeAfter = words.match(/\bgrade[\s-]*([A-Z])\b/i);
  if (gradeAfter) return gradeAfter[1]!.toUpperCase();
  return null;
}

/**
 * The big heading on the card. Grid's plain card uses the ticket's own title
 * ("Driver's licence"), without the words in brackets ("White Card (construction induction)").
 */
export function cardHeading(type: string, title = "Licence"): string {
  switch (type) {
    case "electrical-licence":
      return "Electrician's Licence";
    case "electrical-contractor":
      return "Electrical Contractor";
    case "white-card":
      return "Construction Induction";
    case "high-risk-work":
      return "High Risk Work Licence";
    default:
      return title.replace(/\s*\(.*\)\s*$/, "").trim() || "Licence";
  }
}

/** "12/28" from "2028-12-31": how cards show a date. */
export function cardDate(date: string | null): string | null {
  if (!date) return null;
  const [year, month] = date.split("-");
  return year && month ? `${month}/${year.slice(2)}` : null;
}

/** Long words cut to fit on the card, with "…" when cut. */
export function fitOnCard(text: string, most: number): string {
  const words = text.trim();
  return words.length > most ? `${words.slice(0, most - 1).trimEnd()}…` : words;
}

/**
 * The number in groups of four, like a bank card ("A123 4567"). Typed with
 * spaces already ("REC 12345"), it stays as typed; short numbers stay too.
 */
export function groupedNumber(number: string): string {
  const typed = number.trim().replace(/\s+/g, " ");
  if (typed.includes(" ")) return typed;
  if (typed.length <= 6) return typed;
  return typed.replace(/(.{4})(?=.)/g, "$1 ");
}
