// The words on a drawn Wallet card (ui/VirtualCard.tsx): Grid's plain card,
// shown for a ticket with no photo of its front. No server or browser code
// here, so the screens and the tests both use it.
//
// Every ticket gets the same plain Grid design (decided Dec 2026), never a
// copy of the real card, so the Wallet can't make a convincing fake. The
// photos of the real card stay the proof.

/** The big heading: the ticket's title without the words in brackets ("White Card (construction induction)" → "White Card"). */
export function cardHeading(title: string): string {
  return title.replace(/\s*\(.*\)\s*$/, "").trim() || "Ticket";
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
