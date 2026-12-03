// Reading a supplier's price list (docs/materials-block.md §6). Pure, so the
// import page (which reads the file on the phone or computer) and the tests
// share it. The server gets the rows this makes and decides what they do.

/** The things Grid can take from a price list file. */
export const IMPORT_FIELDS = [
  { key: "code", label: "Supplier's code", required: true, hint: "Their item or stock code: how the next file finds it" },
  { key: "description", label: "Description", required: true, hint: "Becomes the material's name for new lines" },
  { key: "tradePrice", label: "Trade price", required: false, hint: "Your price. Used first" },
  { key: "listPrice", label: "List price", required: false, hint: "Used when a line has no trade price" },
  { key: "pricePer", label: "Price per", required: false, hint: "When a price is for 100 or 1000 (cable by the 100 m)" },
  { key: "unit", label: "Unit", required: false, hint: "Each, m, pack…" },
  { key: "brand", label: "Brand", required: false, hint: "The maker: Clipsal, HPM…" },
  { key: "model", label: "Maker's part number", required: false, hint: "Finds the same material in another supplier's file" },
  { key: "category", label: "Category", required: false, hint: "" },
  { key: "subcategory", label: "Subcategory", required: false, hint: "" },
  { key: "barcode", label: "Barcode", required: false, hint: "EAN or GTIN, kept for scanning later" },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];

/** Which heading is which, and how the prices are written. Saved on the supplier. */
export interface ImportMapping {
  /** The heading text for each field (headings, not positions, so a file with its columns moved still works). */
  columns: Partial<Record<ImportFieldKey, string>>;
  /** The file's prices include GST: Grid takes it off (costs are always ex tax). */
  pricesIncludeTax: boolean;
  /** The tax in those prices, in %: 10 for GST. */
  taxPercent: number;
  /** No brand column: the brand is the description's first word ("CAROMA RIVIERE TOWEL RAIL"), as many wholesalers write it. */
  brandFromDescription?: boolean;
}

/** One usable line of the file. Prices are per one unit, ex tax. */
export interface ImportRow {
  /** The row number in the spreadsheet (1 is the first row). */
  line: number;
  code: string;
  description: string | null;
  brand: string | null;
  model: string | null;
  category: string | null;
  subcategory: string | null;
  unit: string | null;
  barcode: string | null;
  tradePrice: number | null;
  listPrice: number | null;
  /** The trade price when there is one, else the list price. */
  cost: number;
}

export interface SkippedRow {
  line: number;
  reason: string;
}

// Headings wholesalers use, lower case with spaces and punctuation taken out.
const GUESSES: Record<ImportFieldKey, RegExp> = {
  code: /^(supplier|stock|item|product|our|catalogue|cat|part|sku)?(code|no|number|num|id|sku)$|^sku$|^itemcode$|^stockcode$|^productcode$/,
  description: /^(item|product|long|short)?(description|desc|name|productname|itemname|title)$/,
  // A customer price report's plain "Price" is your price.
  tradePrice: /^(trade|your|net|nett|account|buy|cost|contract|special|customer|unit)?(price|cost|rate)(exgst|ex|exc|excl|extax)?$|^(trade|nett?|cost)$/,
  listPrice: /^(list|retail|rrp|recommended|sell|standard)(price|retailprice)?(exgst|ex|exc|excl|extax|incgst)?$|^rrp$/,
  pricePer: /^(price)?(per|per(qty|quantity)|priceunit|priceper|perqty|pricingunit|qtyper)$/,
  unit: /^(unit|uom|unitofmeasure|units|sellunit|saleunit|unitmeasure)$/,
  brand: /^(brand|make|manufacturer|mfr|mfg|supplier(brand)?|vendor|brandname)$/,
  model: /^(manufacturer|mfr|mfg|maker|vendor|brand)(part|code|partno|partnumber|productcode|ref|number|no|catalogueno|catno)+$|^(model|modelno|modelnumber|partnumber|partno|mpn)$/,
  category: /^(category|group|productgroup|department|dept|class|maincategory|productcategory|range)$/,
  subcategory: /^(sub(category|group|class|dept)|category2|subcat)$/,
  barcode: /^(barcode|ean|gtin|upc|apn|ean13)$/,
};

const plainHeading = (heading: unknown) => String(heading ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** What each heading probably is: the first column that looks like each field. */
export function guessColumns(headings: string[]): Partial<Record<ImportFieldKey, string>> {
  const guessed: Partial<Record<ImportFieldKey, string>> = {};
  const used = new Set<number>();
  // Most specific first, so "Manufacturer Part No" goes to the part number and not the brand.
  const order: ImportFieldKey[] = ["model", "barcode", "pricePer", "subcategory", "tradePrice", "listPrice", "code", "description", "unit", "brand", "category"];
  for (const key of order) {
    const index = headings.findIndex((heading, position) => !used.has(position) && heading.trim() && GUESSES[key].test(plainHeading(heading)));
    if (index >= 0) {
      guessed[key] = headings[index]!;
      used.add(index);
    }
  }
  return guessed;
}

/**
 * The row with the headings. Some files start with a title or the account's
 * details, so it's the first of the top 20 rows with two or more headings
 * Grid knows (or the saved ones), else the first row.
 */
export function findHeadingRow(cells: unknown[][], saved?: Partial<Record<ImportFieldKey, string>>): number {
  const savedHeadings = new Set(Object.values(saved ?? {}).map(plainHeading));
  for (let index = 0; index < Math.min(cells.length, 20); index++) {
    const row = (cells[index] ?? []).map(plainHeading).filter(Boolean);
    const known = row.filter((heading) => savedHeadings.has(heading) || Object.values(GUESSES).some((pattern) => pattern.test(heading))).length;
    if (known >= 2) return index;
  }
  return 0;
}

/** A price as a number: "$1,234.50" → 1234.5. Null when blank, not a number or below zero. */
export function readPrice(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  const text = String(value ?? "").replace(/[$,\s]/g, "").replace(/^AUD/i, "");
  if (!text || !/^\d*\.?\d+$/.test(text)) return null;
  return Number(text);
}

/** "Price per" as a number: "100", "per 100", "100M" → 100. Blank, zero or nonsense is 1. */
export function readPricePer(value: unknown): number {
  const match = String(value ?? "").match(/\d+(\.\d+)?/);
  const number = match ? Number(match[0]) : 1;
  return number > 0 ? number : 1;
}

const text = (value: unknown, max: number) => {
  const clean = String(value ?? "").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, max) : null;
};

// Wholesalers' unit codes, in words people use.
const UNITS: Record<string, string> = {
  ea: "each", each: "each", ech: "each", pce: "each", pc: "each", piece: "each",
  m: "m", mtr: "m", metre: "m", meter: "m", lm: "m",
  sqm: "m²", sqmtr: "m²", m2: "m²",
  lth: "length", len: "length", length: "length",
  pr: "pair", pair: "pair",
  pk: "pack", pkt: "pack", pack: "pack",
  bx: "box", box: "box",
  rl: "roll", roll: "roll",
  coil: "coil", cl: "coil",
  bdl: "bundle", bundle: "bundle",
  set: "set", kit: "kit",
};

/** A unit in plain words: "EA" → "each", "MTR" → "m", "LTH" → "length". Others lower case as written. */
export function readUnit(value: unknown): string | null {
  const clean = String(value ?? "").trim();
  if (!clean) return null;
  return UNITS[clean.toLowerCase().replace(/[^a-z0-9]/g, "")] ?? clean.toLowerCase().slice(0, 20);
}

/** The brand at the start of a description: "CAROMA RIVIERE…" → "CAROMA". Not a size or number ("2.5MM TPS"). */
export function brandFromDescription(description: string | null): string | null {
  const first = description?.trim().split(/\s+/)[0] ?? "";
  return /^[A-Za-z][A-Za-z&'.-]{1,30}$/.test(first) ? first : null;
}

/** Rounded to 4 decimals, as costs are kept. */
export const roundCost = (value: number) => Math.round(value * 10000) / 10000;

/**
 * The file's rows, read with the mapping. A row needs a code and a price
 * (trade, else list); a row with neither code nor price nor description is
 * a blank line and left out quietly. The same code twice: the first counts.
 */
export function readRows(cells: unknown[][], headingRow: number, mapping: ImportMapping): { rows: ImportRow[]; skipped: SkippedRow[] } {
  const headings = (cells[headingRow] ?? []).map((heading) => String(heading ?? "").trim());
  const position = (key: ImportFieldKey) => {
    const wanted = mapping.columns[key];
    if (!wanted) return -1;
    const exact = headings.indexOf(wanted);
    return exact >= 0 ? exact : headings.findIndex((heading) => plainHeading(heading) === plainHeading(wanted));
  };
  const columns = Object.fromEntries(IMPORT_FIELDS.map((field) => [field.key, position(field.key)])) as Record<ImportFieldKey, number>;
  const cell = (row: unknown[], key: ImportFieldKey) => (columns[key] >= 0 ? row[columns[key]] : undefined);
  const taxFactor = mapping.pricesIncludeTax ? 1 + Math.max(0, mapping.taxPercent) / 100 : 1;

  const rows: ImportRow[] = [];
  const skipped: SkippedRow[] = [];
  const seen = new Map<string, number>();
  for (let index = headingRow + 1; index < cells.length; index++) {
    const row = cells[index] ?? [];
    const line = index + 1;
    const code = text(cell(row, "code"), 100);
    const description = text(cell(row, "description"), 300);
    const per = readPricePer(cell(row, "pricePer"));
    const perUnit = (price: number | null) => (price == null ? null : roundCost(price / per / taxFactor));
    const tradePrice = perUnit(readPrice(cell(row, "tradePrice")));
    const listPrice = perUnit(readPrice(cell(row, "listPrice")));
    if (!code && !description && tradePrice == null && listPrice == null) continue;
    if (!code) {
      skipped.push({ line, reason: "No supplier's code" });
      continue;
    }
    const cost = tradePrice ?? listPrice;
    if (cost == null) {
      skipped.push({ line, reason: `${code}: no trade or list price` });
      continue;
    }
    const key = code.toLowerCase();
    if (seen.has(key)) {
      skipped.push({ line, reason: `${code}: the same code as row ${seen.get(key)}` });
      continue;
    }
    seen.set(key, line);
    rows.push({
      line,
      code,
      description,
      brand: text(cell(row, "brand"), 60) ?? (mapping.brandFromDescription ? brandFromDescription(description) : null),
      model: text(cell(row, "model"), 120),
      category: text(cell(row, "category"), 80),
      subcategory: text(cell(row, "subcategory"), 80),
      unit: readUnit(cell(row, "unit")),
      barcode: text(cell(row, "barcode"), 40),
      tradePrice,
      listPrice,
      cost,
    });
  }
  return { rows, skipped };
}

/** How much a cost moved, in % (null when there was none before or it was 0). */
export function costChangePercent(previous: number | null, next: number): number | null {
  if (previous == null || previous === 0) return null;
  return Math.round(((next - previous) / previous) * 1000) / 10;
}

/** "Cable › TPS", or just "Cable". */
export const categoryPath = (category: string | null, subcategory: string | null) => [category, subcategory].filter(Boolean).join(" › ");
