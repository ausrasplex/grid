import { test } from "node:test";
import assert from "node:assert/strict";
import { brandFromDescription, readUnit, categoryPath, costChangePercent, findHeadingRow, guessColumns, readPrice, readPricePer, readRows, type ImportMapping } from "../import.ts";

test("headings wholesalers use are guessed", () => {
  const guessed = guessColumns(["Stock Code", "Description", "Brand", "Manufacturer Part No", "Trade Price (ex GST)", "RRP", "Per", "UOM", "Product Group", "Sub Group", "EAN"]);
  assert.deepEqual(guessed, {
    code: "Stock Code",
    description: "Description",
    brand: "Brand",
    model: "Manufacturer Part No",
    tradePrice: "Trade Price (ex GST)",
    listPrice: "RRP",
    pricePer: "Per",
    unit: "UOM",
    category: "Product Group",
    subcategory: "Sub Group",
    barcode: "EAN",
  });
  assert.deepEqual(guessColumns(["Item Code", "Item Description", "Nett Price", "List Price"]), { code: "Item Code", description: "Item Description", tradePrice: "Nett Price", listPrice: "List Price" });
});

test("the heading row is found under a title", () => {
  const cells = [["Middy's price list for account 12345"], [], ["Code", "Description", "Trade"], ["A1", "Thing", "1"]];
  assert.equal(findHeadingRow(cells), 2);
  assert.equal(findHeadingRow([["Foo", "Bar"], ["1", "2"]]), 0);
  // Saved headings Grid doesn't guess still count.
  assert.equal(findHeadingRow([["x"], ["Widget ref", "Words", "Dollars"]], { code: "Widget ref", description: "Words" }), 1);
});

test("prices are read the way they're written", () => {
  assert.equal(readPrice("$1,234.50"), 1234.5);
  assert.equal(readPrice(" 12 "), 12);
  assert.equal(readPrice(3.2), 3.2);
  assert.equal(readPrice(".5"), 0.5);
  assert.equal(readPrice(""), null);
  assert.equal(readPrice("POA"), null);
  assert.equal(readPrice("-4"), null);
  assert.equal(readPricePer("100"), 100);
  assert.equal(readPricePer("per 100 M"), 100);
  assert.equal(readPricePer(""), 1);
  assert.equal(readPricePer("0"), 1);
});

const mapping: ImportMapping = {
  columns: { code: "Code", description: "Description", tradePrice: "Trade", listPrice: "List", pricePer: "Per", category: "Group", subcategory: "Sub" },
  pricesIncludeTax: false,
  taxPercent: 10,
};

test("rows use the trade price, else the list price, per one unit", () => {
  const cells = [
    ["Code", "Description", "Trade", "List", "Per", "Group", "Sub"],
    ["TPS25", "2.5mm TPS cable", "$95.00", "$150", "100", "Cable", "TPS"],
    ["GPO2", "Double GPO", "", "12.40", "", "Switches", ""],
    ["", "", "", "", "", "", ""],
    ["", "No code", "1", "", "", "", ""],
    ["POA1", "Price on application", "POA", "", "", "", ""],
    ["tps25", "Same again", "1", "", "", "", ""],
  ];
  const { rows, skipped } = readRows(cells, 0, mapping);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.cost, 0.95);
  assert.equal(rows[0]!.listPrice, 1.5);
  assert.equal(rows[0]!.line, 2);
  assert.equal(categoryPath(rows[0]!.category, rows[0]!.subcategory), "Cable › TPS");
  assert.equal(rows[1]!.cost, 12.4);
  assert.equal(rows[1]!.tradePrice, null);
  assert.deepEqual(
    skipped.map((row) => row.line),
    [5, 6, 7],
  );
  assert.match(skipped[2]!.reason, /row 2/);
});

test("prices with GST have it taken off", () => {
  const { rows } = readRows([["Code", "Description", "Trade"], ["A", "Thing", "11"]], 0, { ...mapping, pricesIncludeTax: true });
  assert.equal(rows[0]!.cost, 10);
});

test("a cost's change in %", () => {
  assert.equal(costChangePercent(10, 11), 10);
  assert.equal(costChangePercent(3, 2), -33.3);
  assert.equal(costChangePercent(null, 2), null);
  assert.equal(costChangePercent(0, 2), null);
});

test("Cooks' customer price report", () => {
  const headings = ["Item Code", "Description", "Category", "Unit", "Price"];
  const columns = guessColumns(headings);
  assert.deepEqual(columns, { code: "Item Code", description: "Description", category: "Category", unit: "Unit", tradePrice: "Price" });
  const { rows, skipped } = readRows(
    [headings, ["ACA656", "CAROMA RIVIERE DOUBLE TOWEL RAIL 800MM BRUSHED BRASS", "Fixtures and Accessories", "EA", "194.15"], ["NER4812", "NERO INWALL CISTERN", "Fixtures and Accessories", "EA", ""]],
    0,
    { columns, pricesIncludeTax: false, taxPercent: 10, brandFromDescription: true },
  );
  assert.equal(rows[0]!.brand, "CAROMA");
  assert.equal(rows[0]!.unit, "each");
  assert.equal(rows[0]!.cost, 194.15);
  assert.equal(skipped.length, 1);
});

test("units and brands", () => {
  assert.equal(readUnit("LTH"), "length");
  assert.equal(readUnit("SQMTR"), "m²");
  assert.equal(readUnit("FITT"), "fitt");
  assert.equal(readUnit(""), null);
  assert.equal(brandFromDescription("2.5MM TPS CABLE"), null);
  assert.equal(brandFromDescription("L&H SWITCH"), "L&H");
});
