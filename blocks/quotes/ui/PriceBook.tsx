"use client";

// Labour & set prices (was the price list; Materials part 5 step 4,
// docs/materials-block.md §8): your labour rates, and things you quote at a
// set price ("Supply and install a GPO $165"). Materials aren't here: quotes
// and invoices pick them from Materials, priced at cost plus your markup.
// Prices here are ex tax; a quote typed incl. tax converts them when you add a line.
import { useEffect, useState } from "react";
import { Plus, Star } from "lucide-react";
import {
  ActionButton,
  Alert,
  Button,
  Checkbox,
  EmptyState,
  Field,
  FormActions,
  List,
  PageHeader,
  SearchInput,
  Section,
  Segmented,
  SelectField,
  Sheet,
  SheetContent,
  Stack,
  TapRow,
  api,
  useAction,
} from "@grid/ui";
import { formatMoney } from "../money";

/** "Labour" or "Set price", as the screens say it. */
export const KIND_WORDS: Record<string, string> = { LABOUR: "Labour", SET: "Set price", MATERIAL: "Material" };

export interface PriceItemRow {
  id: string;
  kind: "LABOUR" | "SET";
  name: string;
  unit: string;
  cost: number | null;
  sell: number;
  taxCodeId: string | null;
  supplier: string | null;
  supplierCode: string | null;
  favourite: boolean;
}

type Codes = { id: string; name: string; active: boolean }[];

export function PriceBook({
  initial,
  codes,
  defaultTaxCodeId,
  taxName,
  currency,
  locale,
  canManage,
  canSeeCosts,
}: {
  initial: PriceItemRow[];
  codes: Codes;
  defaultTaxCodeId: string | null;
  taxName: string;
  currency: string;
  locale: string;
  canManage: boolean;
  canSeeCosts: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [kind, setKind] = useState<"ALL" | "LABOUR" | "SET">("ALL");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Partial<PriceItemRow> | null>(null);

  const load = async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (kind !== "ALL") params.set("kind", kind);
    setRows(await api<PriceItemRow[]>(`/quotes/items?${params}`));
  };
  useEffect(() => {
    const timer = setTimeout(() => void load().catch(() => {}), 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, kind]);

  const money = (dollars: number) => formatMoney(Math.round(dollars * 100), currency, locale);
  return (
    <>
      <PageHeader
        title="Labour & set prices"
        subtitle={`Your labour rates, and anything you quote at a set price. Prices are ex ${taxName}. Starred items come first when quoting. Materials come from Materials, at cost plus your markup.`}
        actions={canManage && <ActionButton icon={<Plus />} label="Add" onClick={() => setEditing({ kind: kind === "SET" ? "SET" : "LABOUR" })} />}
      />
      <Stack>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Segmented
            label="Kind"
            value={kind}
            onChange={setKind}
            items={[
              { value: "ALL", label: "All" },
              { value: "LABOUR", label: "Labour" },
              { value: "SET", label: "Set prices" },
            ]}
          />
          <SearchInput label="Search labour and set prices" placeholder="Name, supplier or code" value={query} onChange={(event) => setQuery(event.target.value)} className="flex-1" />
        </div>
        <Section flush>
          {rows.length === 0 ? (
            <EmptyState title={query ? "Nothing matches" : "Nothing here yet"}>
              {!query && canManage && (
                <>
                  Add your hourly rates and anything you quote at a set price, then add them to quotes with a tap. Materials are in{" "}
                  <a href="/materials" className="font-semibold text-primary">
                    Materials
                  </a>
                  .
                </>
              )}
            </EmptyState>
          ) : (
            <List>
              {rows.map((row) => (
                <TapRow
                  key={row.id}
                  leading={row.favourite ? <Star aria-label="Starred" className="size-4 shrink-0 fill-current text-warning" /> : <span className="size-4 shrink-0" />}
                  title={row.name}
                  meta={`${KIND_WORDS[row.kind] ?? "Item"} · ${money(row.sell)} / ${row.unit}${canSeeCosts && row.cost != null ? ` · cost ${money(row.cost)}` : ""}${row.supplier ? ` · ${row.supplier}` : ""}`}
                  onClick={() => canManage && setEditing(row)}
                />
              ))}
            </List>
          )}
        </Section>
      </Stack>
      {editing && (
        <ItemSheet
          item={editing}
          codes={codes}
          defaultTaxCodeId={defaultTaxCodeId}
          taxName={taxName}
          canSeeCosts={canSeeCosts}
          onClose={() => setEditing(null)}
          onSaved={async () => (setEditing(null), await load())}
        />
      )}
    </>
  );
}

function ItemSheet({
  item,
  codes,
  defaultTaxCodeId,
  taxName,
  canSeeCosts,
  onClose,
  onSaved,
}: {
  item: Partial<PriceItemRow>;
  codes: Codes;
  defaultTaxCodeId: string | null;
  taxName: string;
  canSeeCosts: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    kind: item.kind ?? "LABOUR",
    name: item.name ?? "",
    unit: item.unit ?? (item.kind === "SET" ? "each" : "hr"),
    cost: item.cost == null ? "" : String(item.cost),
    markup: "",
    sell: item.sell == null ? "" : String(item.sell),
    taxCodeId: item.taxCodeId ?? defaultTaxCodeId ?? "",
    supplier: item.supplier ?? "",
    supplierCode: item.supplierCode ?? "",
    favourite: item.favourite ?? false,
  });
  const action = useAction();
  const toNumber = (text: string) => (text.trim() === "" ? null : Number(text.replace(/[$,\s]/g, "")));
  const applyMarkup = (markup: string, cost = form.cost) => {
    const costValue = toNumber(cost);
    const markupPercent = toNumber(markup);
    return costValue != null && markupPercent != null && Number.isFinite(costValue) && Number.isFinite(markupPercent) ? (Math.round(costValue * (1 + markupPercent / 100) * 100) / 100).toFixed(2) : form.sell;
  };
  const isSet = form.kind === "SET";
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={item.id ? (isSet ? "Set price" : "Labour rate") : isSet ? "New set price" : "New labour rate"}>
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const body = {
              kind: form.kind,
              name: form.name,
              unit: form.unit || "each",
              cost: canSeeCosts ? toNumber(form.cost) : (item.cost ?? null),
              sell: toNumber(form.sell) ?? 0,
              taxCodeId: form.taxCodeId || null,
              supplier: form.supplier,
              supplierCode: form.supplierCode,
              favourite: form.favourite,
            };
            const result = await action.run(() => (item.id ? api(`/quotes/items/${item.id}`, { method: "PUT", body }) : api("/quotes/items", { body })));
            if (result) onSaved();
          }}
        >
          <Segmented
            label="Kind"
            value={form.kind}
            onChange={(kind) => setForm({ ...form, kind, unit: form.unit === "hr" || form.unit === "each" ? (kind === "LABOUR" ? "hr" : "each") : form.unit })}
            items={[
              { value: "LABOUR", label: "Labour" },
              { value: "SET", label: "Set price" },
            ]}
          />
          <Field
            label="Name"
            placeholder={isSet ? "e.g. Supply and install a GPO" : "e.g. Electrician"}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            hint={isSet ? "Quoted at this price, never marked up. For a material on its own, use Materials." : undefined}
            required
            autoFocus={!item.id}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Unit" placeholder="hr, each, m" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} />
            {canSeeCosts && (
              <Field label="Your cost" inputMode="decimal" value={form.cost} onChange={(event) => setForm({ ...form, cost: event.target.value, sell: form.markup ? applyMarkup(form.markup, event.target.value) : form.sell })} />
            )}
            {canSeeCosts && <Field label="Markup %" inputMode="decimal" placeholder="e.g. 30" hint="Works out the price once" value={form.markup} onChange={(event) => setForm({ ...form, markup: event.target.value, sell: applyMarkup(event.target.value) })} />}
            <Field label={`Price ex ${taxName}`} inputMode="decimal" value={form.sell} onChange={(event) => setForm({ ...form, sell: event.target.value })} required />
          </div>
          <SelectField label="Tax" value={form.taxCodeId} onChange={(event) => setForm({ ...form, taxCodeId: event.target.value })} options={[{ value: "", label: "No tax" }, ...codes.filter((code) => code.active).map((code) => ({ value: code.id, label: code.name }))]} />
          {isSet && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Supplier" value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} />
              <Field label="Supplier code" value={form.supplierCode} onChange={(event) => setForm({ ...form, supplierCode: event.target.value })} />
            </div>
          )}
          <label className="flex items-center gap-3">
            <Checkbox checked={form.favourite} onCheckedChange={(checked) => setForm({ ...form, favourite: checked === true })} />
            <span>Star it (shows first when quoting, for everyone)</span>
          </label>
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            {item.id && (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                onClick={async () => {
                  const result = await action.run(() => api(`/quotes/items/${item.id}`, { method: "DELETE" }));
                  if (result) onSaved();
                }}
              >
                Remove
              </Button>
            )}
            <Button type="submit" disabled={action.busy}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}
