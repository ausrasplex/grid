"use client";

// Import a supplier's price list (docs/materials-block.md §6): pick the
// supplier and the file (CSV or Excel, read here on the phone or computer),
// check which column is which (remembered per supplier), see what it would
// do, then import. New lines become materials; prices update the costs of
// materials bought from that supplier.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, FileSpreadsheet } from "lucide-react";
import { Alert, Button, Checkbox, Field, FormActions, List, NativeSelect, PageHeader, Section, SelectField, Stack, api, buttonVariants, cn, useAction } from "@grid/ui";
import { IMPORT_FIELDS, findHeadingRow, guessColumns, readRows, type ImportFieldKey, type ImportMapping, type ImportRow, type SkippedRow } from "../import";
import { MATERIAL_TRADES } from "../trades";
import type { ImportPreview } from "../import-service";
import { formatCost } from "./shared";
import type { SupplierJson } from "./Prices";

const NEW_SUPPLIER = "__new";

/**
 * The first sheet of a CSV or Excel file, row by row. A CSV is read as
 * UTF-8, or as Windows text when it isn't (wholesalers' "°" and "Ø"), and
 * its cells stay as typed.
 */
async function readCells(file: File): Promise<unknown[][]> {
  const XLSX = await import("xlsx");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let workbook;
  if (/\.(csv|txt|tsv)$/i.test(file.name)) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
    workbook = XLSX.read(text.replace(/^﻿/, ""), { type: "string", raw: true, dense: true });
  } else {
    workbook = XLSX.read(bytes, { dense: true });
  }
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]!];
  if (!firstSheet) return [];
  return XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, raw: false, defval: "", blankrows: true });
}

const count = (value: number) => value.toLocaleString("en-AU");
const plural = (value: number, one: string, many: string) => `${count(value)} ${value === 1 ? one : many}`;

interface Done {
  supplierId: string;
  supplier: string;
  rows: number;
  added: number;
  linked: number;
  updated: number;
  unchanged: number;
  skipped: number;
  categorised: number;
  costChanged: number;
}

export function ImportPriceList({ suppliers, defaultTrade }: { suppliers: SupplierJson[]; defaultTrade: string }) {
  const [supplierChoice, setSupplierChoice] = useState(suppliers[0]?.id ?? NEW_SUPPLIER);
  // From a supplier's Import button: /materials/import?supplier=<id>.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("supplier");
    if (wanted && suppliers.some((entry) => entry.id === wanted)) setSupplierChoice(wanted);
  }, [suppliers]);
  const [newSupplierName, setNewSupplierName] = useState("");
  const supplier = suppliers.find((entry) => entry.id === supplierChoice) ?? null;
  const [fileName, setFileName] = useState<string | null>(null);
  const [cells, setCells] = useState<unknown[][] | null>(null);
  const [headingRow, setHeadingRow] = useState(0);
  const [mapping, setMapping] = useState<ImportMapping>({ columns: {}, pricesIncludeTax: false, taxPercent: 10 });
  const [trade, setTrade] = useState(defaultTrade);
  const [read, setRead] = useState<{ rows: ImportRow[]; skipped: SkippedRow[] } | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const action = useAction();
  const previewRef = useRef<HTMLDivElement>(null);
  // Show what it would do as soon as it's worked out.
  useEffect(() => {
    if (preview) previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [preview]);

  const headings = useMemo(() => (cells?.[headingRow] ?? []).map((heading) => String(heading ?? "").trim()), [cells, headingRow]);
  const example = useMemo(() => cells?.slice(headingRow + 1).find((row) => row.some((cell) => String(cell ?? "").trim())) ?? [], [cells, headingRow]);
  const dataRows = cells ? cells.length - headingRow - 1 : 0;

  // A change to the columns or options means the preview is out of date.
  const changeMapping = (changes: Partial<ImportMapping>) => {
    setMapping((current) => ({ ...current, ...changes }));
    setPreview(null);
  };

  const pick = (picked: File) =>
    action.run(async () => {
      setPreview(null);
      setDone(null);
      setFileName(picked.name);
      const found = await readCells(picked).catch(() => {
        throw new Error("Grid couldn't read that file. Use a CSV or Excel file (the first sheet is read).");
      });
      // The supplier's saved columns when its headings are in this file, else Grid's guess.
      const saved = supplier?.mapping as ImportMapping | null | undefined;
      const row = findHeadingRow(found, saved?.columns);
      const fileHeadings = (found[row] ?? []).map((heading) => String(heading ?? "").trim());
      const savedFits = saved && Object.values(saved.columns).every((heading) => !heading || fileHeadings.includes(heading));
      setCells(found);
      setHeadingRow(row);
      const columns = savedFits ? saved.columns : guessColumns(fileHeadings);
      setMapping({
        columns,
        pricesIncludeTax: saved?.pricesIncludeTax ?? false,
        taxPercent: saved?.taxPercent ?? 10,
        // Off until ticked: a first word isn't always a brand ("ABRASIVE DISC").
        brandFromDescription: saved?.brandFromDescription ?? false,
      });
    });

  const missing = IMPORT_FIELDS.filter((field) => field.required && !mapping.columns[field.key]).map((field) => field.label);
  const noPrice = !mapping.columns.tradePrice && !mapping.columns.listPrice;
  const supplierReady = supplierChoice !== NEW_SUPPLIER || !!newSupplierName.trim();
  const body = (rows: ImportRow[], skipped: number) => ({
    supplierId: supplierChoice === NEW_SUPPLIER ? null : supplierChoice,
    supplierName: supplierChoice === NEW_SUPPLIER ? newSupplierName.trim() : null,
    fileName,
    mapping,
    trade,
    rows,
    skipped,
  });

  const check = () =>
    action.run(async () => {
      if (!cells) return;
      const result = readRows(cells, headingRow, mapping);
      setRead(result);
      setPreview(await api<ImportPreview>("/materials/import/preview", { body: body(result.rows, result.skipped.length) }));
    });

  const save = () =>
    action.run(async () => {
      if (!read) return;
      setDone(await api<Done>("/materials/import", { body: body(read.rows, read.skipped.length) }));
      setPreview(null);
    });

  if (done) {
    return (
      <>
        <PageHeader title="Import a price list" />
        <Section title="Done">
          <Stack>
            <p>
              {done.supplier}:{" "}
              {[
                done.added && `${plural(done.added, "new material", "new materials")} added`,
                done.linked && `${plural(done.linked, "material", "materials")} already in Grid matched`,
                done.costChanged && `${plural(done.costChanged, "cost", "costs")} changed`,
                done.unchanged && `${count(done.unchanged)} the same`,
                done.skipped && `${count(done.skipped)} skipped`,
              ]
                .filter(Boolean)
                .join(", ") || "nothing needed changing"}
              .
            </p>
            {done.categorised > 0 && <p className="text-sm text-muted-foreground">{plural(done.categorised, "material", "materials")} without a category got the file&apos;s.</p>}
            {done.costChanged > 0 && <p className="text-sm text-muted-foreground">Price list items for these materials now have the new costs. Quotes already made keep theirs.</p>}
            <FormActions>
              <a href="/materials/suppliers" className={buttonVariants({ variant: "outline" })}>
                Suppliers
              </a>
              <a href="/materials" className={buttonVariants()}>
                Back to Materials
              </a>
            </FormActions>
          </Stack>
        </Section>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Import a price list" subtitle="A CSV or Excel file from your wholesaler's trade portal. Grid shows what it would do before anything is saved." />
      <Stack>
        <Section title="Supplier">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              label="Who's it from?"
              value={supplierChoice}
              onChange={(event) => {
                setSupplierChoice(event.target.value);
                setPreview(null);
              }}
              options={[...suppliers.map((entry) => ({ value: entry.id, label: entry.name })), { value: NEW_SUPPLIER, label: "A new supplier…" }]}
            />
            {supplierChoice === NEW_SUPPLIER && <Field label="Supplier's name" placeholder="e.g. Cooks Plumbing Supplies" value={newSupplierName} onChange={(event) => setNewSupplierName(event.target.value)} required />}
          </div>
        </Section>

        <Section title="File">
          <Stack>
            <label className={cn(buttonVariants(), "w-full cursor-pointer sm:w-auto sm:self-start", action.busy && "pointer-events-none opacity-50")}>
              <FileSpreadsheet /> {fileName ? "Pick another file" : "Pick a file"}
              <input
                type="file"
                accept=".csv,.xlsx,.xls,.ods,.txt,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void pick(file);
                }}
              />
            </label>
            {fileName && <p className="truncate text-sm">{action.busy && !cells ? `Reading ${fileName}…` : `${fileName}: ${plural(dataRows, "line", "lines")}`}</p>}
          </Stack>
        </Section>

        {cells && (
          <Section title="Columns" description={supplier?.mapping ? `Remembered from ${supplier.name}'s last file. Check they're still right.` : "Grid guessed these from the headings. Check each one; they're remembered for this supplier's next file."} flush>
            <List>
              {IMPORT_FIELDS.map((field) => {
                const heading = mapping.columns[field.key] ?? "";
                const position = heading ? headings.indexOf(heading) : -1;
                const sample = position >= 0 ? String(example[position] ?? "").trim() : "";
                return (
                  <li key={field.key} className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center sm:px-5">
                    <span>
                      <span className="block font-medium">
                        {field.label}
                        {field.required && <span className="text-muted-foreground"> (needed)</span>}
                      </span>
                      {field.hint && <span className="block text-sm text-muted-foreground">{field.hint}</span>}
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      <NativeSelect
                        aria-label={`Column for ${field.label}`}
                        value={heading}
                        onChange={(event) => changeMapping({ columns: { ...mapping.columns, [field.key]: event.target.value || undefined } as Partial<Record<ImportFieldKey, string>> })}
                        options={[{ value: "", label: "Not in this file" }, ...headings.filter(Boolean).map((option) => ({ value: option, label: option }))]}
                      />
                      {sample && <span className="truncate text-sm text-muted-foreground">e.g. {sample}</span>}
                    </span>
                  </li>
                );
              })}
            </List>
            <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
              <label className="flex min-h-touch items-center gap-3">
                <Checkbox checked={mapping.pricesIncludeTax} onCheckedChange={(checked) => changeMapping({ pricesIncludeTax: checked === true })} />
                <span>Prices in this file include GST (Grid takes {mapping.taxPercent}% off: costs are kept ex GST)</span>
              </label>
              {!mapping.columns.brand && (
                <label className="flex min-h-touch items-center gap-3">
                  <Checkbox checked={!!mapping.brandFromDescription} onCheckedChange={(checked) => changeMapping({ brandFromDescription: checked === true })} />
                  <span>The brand is the first word of the description{example.length && mapping.columns.description ? ` (e.g. ${String(example[headings.indexOf(mapping.columns.description)] ?? "").split(/\s+/)[0]})` : ""}</span>
                </label>
              )}
              <SelectField
                label="Trade for new materials"
                value={trade}
                onChange={(event) => {
                  setTrade(event.target.value);
                  setPreview(null);
                }}
                options={MATERIAL_TRADES.map((option) => ({ value: option.id, label: option.name }))}
              />
              {(missing.length > 0 || noPrice) && (
                <Alert variant="notice">
                  {[missing.length > 0 && `Pick the column for: ${missing.join(", ")}.`, noPrice && "Pick a trade price or list price column."].filter(Boolean).join(" ")}
                </Alert>
              )}
              <Button className="sm:self-start" disabled={action.busy || missing.length > 0 || noPrice || !supplierReady} onClick={() => void check()}>
                {action.busy && !preview ? "Checking…" : "Check what it would do"}
              </Button>
            </div>
          </Section>
        )}

        {action.error && <Alert variant="error">{action.error}</Alert>}

        {preview && read && (
          <>
            <div ref={previewRef} className="scroll-mt-20" />
            <Section title="What it would do">
              <Stack>
                <ul className="flex flex-col gap-1">
                  <li>
                    <strong>{count(preview.added)}</strong> new {preview.added === 1 ? "material" : "materials"} added
                  </li>
                  {preview.linked > 0 && (
                    <li>
                      <strong>{count(preview.linked)}</strong> already in Materials (same maker&apos;s part number or barcode): this supplier&apos;s price added
                    </li>
                  )}
                  <li>
                    <strong>{count(preview.costChanged)}</strong> {preview.costChanged === 1 ? "cost changes" : "costs change"}
                    {preview.costChanged > 0 && (
                      <span className="text-muted-foreground">
                        {" "}
                        ({count(preview.rises)} up, {count(preview.falls)} down)
                      </span>
                    )}
                  </li>
                  {preview.unchanged > 0 && <li className="text-muted-foreground">{count(preview.unchanged)} the same as last time</li>}
                  {preview.otherPrices > 0 && <li className="text-muted-foreground">{count(preview.otherPrices)} new prices for materials bought from another supplier (kept, cost not changed)</li>}
                  {preview.newBrandCount > 0 && (
                    <li>
                      <strong>{count(preview.newBrandCount)}</strong> new {preview.newBrandCount === 1 ? "brand" : "brands"}
                      <span className="text-muted-foreground">: {preview.newBrands.slice(0, 8).join(", ")}{preview.newBrandCount > 8 ? "…" : ""}</span>
                    </li>
                  )}
                  {preview.newCategoryCount > 0 && (
                    <li>
                      <strong>{count(preview.newCategoryCount)}</strong> new {preview.newCategoryCount === 1 ? "category" : "categories"}
                      <span className="text-muted-foreground">: {preview.newCategories.slice(0, 8).join(", ")}{preview.newCategoryCount > 8 ? "…" : ""}</span>
                    </li>
                  )}
                  {read.skipped.length > 0 && <li className="text-muted-foreground">{plural(read.skipped.length, "line", "lines")} skipped (below)</li>}
                </ul>
                <p className="text-sm text-muted-foreground">Names and details of materials already in Grid aren&apos;t changed. Your markup isn&apos;t touched: it stays on quotes and Kits.</p>
              </Stack>
            </Section>

            {preview.samples.costChanges.length > 0 && (
              <Section title="Costs that change" description={preview.costChanged > preview.samples.costChanges.length ? `The biggest ${preview.samples.costChanges.length} of ${count(preview.costChanged)}.` : "Biggest change first."} flush>
                <List>
                  {preview.samples.costChanges.map((change) => (
                    <li key={change.code} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{change.name}</span>
                        <span className="block text-muted-foreground">{change.code}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        {change.from != null && <span className="text-muted-foreground line-through">{formatCost(change.from)}</span>} {formatCost(change.to)}
                        {change.percent != null && <span className={cn("block text-xs", change.percent > 0 ? "text-destructive" : "text-success")}>{change.percent > 0 ? `+${change.percent}` : change.percent}%</span>}
                      </span>
                    </li>
                  ))}
                </List>
              </Section>
            )}

            {preview.samples.added.length > 0 && (
              <Section title="New materials" description={preview.added > preview.samples.added.length ? `The first ${preview.samples.added.length} of ${count(preview.added)}.` : undefined} flush>
                <List>
                  {preview.samples.added.map((row) => (
                    <li key={row.code} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{row.name}</span>
                        <span className="block truncate text-muted-foreground">{[row.code, row.brand, row.category].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        {formatCost(row.cost)}
                        {row.unit && row.unit !== "each" && <span className="block text-xs text-muted-foreground">per {row.unit}</span>}
                      </span>
                    </li>
                  ))}
                </List>
              </Section>
            )}

            {read.skipped.length > 0 && (
              <Section title={`Lines skipped (${count(read.skipped.length)})`} description="Fix these in the file and import it again if you want them." flush>
                <List>
                  {read.skipped.slice(0, 200).map((row) => (
                    <li key={row.line} className="flex gap-3 px-4 py-2.5 text-sm sm:px-5">
                      <span className="shrink-0 font-medium tabular-nums">Row {row.line}</span>
                      <span className="min-w-0 text-muted-foreground">{row.reason}</span>
                    </li>
                  ))}
                </List>
              </Section>
            )}

            <FormActions>
              <a href="/materials" className={buttonVariants({ variant: "outline" })}>
                Cancel
              </a>
              <Button disabled={action.busy || (!preview.added && !preview.linked && !preview.costChanged && !preview.otherPrices)} onClick={() => void save()}>
                <ArrowDownUp /> {action.busy ? "Importing…" : `Import ${count(read.rows.length)} lines`}
              </Button>
            </FormActions>
          </>
        )}
      </Stack>
    </>
  );
}
