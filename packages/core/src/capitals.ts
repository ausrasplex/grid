// Capital first letters for names and addresses (decided Nov 2026, the UI
// Tweaks branch): client names, client business names, the business's own
// name, and every address's street, suburb and country. "john smith" is
// saved as "John Smith", "12 george st" as "12 George St".
//
// Only lower-case first letters change. Capitals already typed are kept,
// so "McDonald", "ABC Electrical" and "NSW" stay as typed. A word starts
// after a space, a hyphen, a slash or an opening bracket ("smith-jones" →
// "Smith-Jones", "2/12 the strand" → "2/12 The Strand"). An apostrophe doesn't start one, so "john's" stays
// "John's" (and "o'brien" becomes "O'brien": type the B if you want it).
//
// No imports, so it's unit-tested directly and safe in the browser.

/** "john smith" → "John Smith". Leaves capitals that are already there alone. */
export function capitalWords(text: string): string {
  return text.replace(/(^|[\s\-/(])(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

/** capitalWords for an optional value: null and undefined pass through. */
export function capitalWordsOrNull<T extends string | null | undefined>(text: T): T {
  return (typeof text === "string" ? capitalWords(text) : text) as T;
}

// Card titles in title case (decided Nov 2026, UI Tweaks): "Name & address"
// shows as "Name & Address", "Buildings and levels" as "Buildings and
// Levels". Small joining words stay small unless they start or end the title, or
// follow a "›", ":" or "·". As above, capitals already there are kept and
// only lower-case first letters change. A hyphen doesn't start a word here,
// so "Sign-offs" and "Take-off" stay as they are.
const smallWords = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "of", "on", "or", "per", "the", "to", "vs", "with"]);
const titleBreaks = new Set(["›", ":", "·", "—", "–", "|"]);

/** "Name & address" → "Name & Address"; "Things to do on site" → "Things to Do on Site". */
export function titleCase(text: string): string {
  const words = text.split(/(\s+)/);
  const lastWord = words.findLastIndex((word) => word.trim());
  let startOfPart = true;
  return words
    .map((word, index) => {
      if (!word.trim()) return word;
      const bare = word.replace(/^[("'‘“]+/, "");
      const shouldStaySmall = !startOfPart && index !== lastWord && smallWords.has(bare.toLowerCase());
      startOfPart = titleBreaks.has(word) || /[:›]$/.test(word);
      if (shouldStaySmall) return word;
      return word.replace(/^([("'‘“]*)(\p{Ll})/u, (_, before: string, letter: string) => before + letter.toUpperCase());
    })
    .join("");
}
