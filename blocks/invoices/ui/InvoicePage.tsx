"use client";

// One invoice (docs/invoices-block.md §3): a draft to check and change,
// then Approve; once approved, what was sent, its payments, Void, and
// how it's going in Xero.

import { useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, Boxes, Download, FileText, ListPlus, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Field, FormActions, Label, LineStandards, PageHeader, Section, SelectField, Sheet, SheetContent, Stack, StandardsPicker, Switch, api, newId, useAction, SwitchText } from "@grid/ui";
import { lineStandardText, type LineStandard } from "@grid/core";
import { ClientPicker } from "@grid/block-clients/components";
import { formatMoney } from "@grid/block-quotes/money";
import { PriceBookPicker, type PriceItemJson } from "@grid/block-quotes/price-book-picker";
import { MaterialPicker } from "@grid/block-materials/components";
import { invoiceTotals } from "../maths";
import { StatusBadge } from "./StatusBadge";
import { SEND_WITH_WORDS, dayText, todayIso, type InvoiceJson } from "./shared";
import { EmailTrail } from "@grid/block-sending/trail";
import { InvoiceAttachments } from "./InvoiceAttachments";
import { SignaturePicker } from "@grid/block-templates/signature-picker";

interface LineForm {
  key: string;
  section: string;
  description: string;
  qty: string;
  unit: string;
  unitPrice: string;
  taxCodeId: string;
  /** Picked from Materials (Materials part 5): the server keeps its cost and markup. */
  materialId?: string | null;
  /** Where its markup came from ("Job 15%"): only for people who see costs. */
  markupLabel?: string | null;
  /** Standards it's done to (docs/standards-block.md). */
  standards?: LineStandard[];
}

/** A material as a new line (POST /api/invoices/:id/material-lines). */
interface MaterialLineJson {
  materialId: string;
  description: string;
  unit: string;
  unitPrice: number;
  taxCodeId: string | null;
  markupLabel: string | null;
  noCost: boolean;
}

const textArea = "w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring";
const toNumber = (text: string) => {
  const value = Number(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(value) ? value : 0;
};

function TextBox({ id, label, hint, value, onChange, rows = 3 }: { id: string; label: string; hint?: string; value: string; onChange: (value: string) => void; rows?: number }) {
  return (
    <div className="flex flex-col gap-2 lg:max-w-2xl">
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={rows} value={value} onChange={(event) => onChange(event.target.value)} className={textArea} />
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Row({ label, children, strong = false }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between gap-3 border-t pt-2 text-base font-bold" : "flex justify-between gap-3 text-sm"}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  );
}

export function InvoicePage({
  initial,
  canEdit,
  canSend,
  canDelete,
  canAddMaterials = false,
}: {
  initial: InvoiceJson;
  canEdit: boolean;
  canSend: boolean;
  canDelete: boolean;
  /** Can make a new material from the Materials picker (materials.manage). */
  canAddMaterials?: boolean;
}) {
  const [invoice, setInvoice] = useState(initial);
  const money = (cents: number) => formatMoney(cents, invoice.currency, invoice.locale);
  const draft = invoice.status === "DRAFT";
  const editable = draft && canEdit;

  // ---- the draft form ----
  const formFrom = (from: InvoiceJson) => ({
    title: from.title,
    client: from.client ? { id: from.client.id, name: from.client.name } : null,
    clientEmail: from.client?.email ?? null,
    dueDate: from.dueDate ?? "",
    pricesIncludeTax: from.pricesIncludeTax,
    notes: from.notes ?? "",
    internalNotes: from.internalNotes ?? "",
    lines: from.lines.map(
      (line): LineForm => ({
        key: line.id,
        section: line.section ?? "",
        description: line.description,
        qty: String(line.qty),
        unit: line.unit,
        unitPrice: line.unitPrice.toFixed(2),
        taxCodeId: line.taxCodeId ?? "",
        materialId: line.materialId ?? null,
        markupLabel: line.markupLabel ?? null,
        standards: line.standards ?? [],
      }),
    ),
  });
  const [form, setForm] = useState(() => formFrom(initial));
  const [dirty, setDirty] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Add materials (Materials part 5): stays open, counting what's been added.
  const [addedMaterials, setAddedMaterials] = useState<Record<string, number> | null>(null);
  const [materialError, setMaterialError] = useState<string | null>(null);
  /** A material as a new line, priced by the server for this job and client; the same one again adds one more. */
  const addMaterial = async (materialId: string) => {
    setMaterialError(null);
    setAddedMaterials((current) => ({ ...current, [materialId]: (current?.[materialId] ?? 0) + 1 }));
    const same = form.lines.find((line) => line.materialId === materialId);
    if (same) return setLine(same.key, { qty: String(toNumber(same.qty) + 1) });
    try {
      const [line] = await api<MaterialLineJson[]>(`/invoices/${invoice.id}/material-lines`, { body: { materialIds: [materialId] } });
      if (!line) return setMaterialError("That material isn't in your Materials any more.");
      setForm((current) => {
        // Tapped twice before the price came back: one line, one more.
        const already = current.lines.find((existing) => existing.materialId === materialId);
        if (already) return { ...current, lines: current.lines.map((existing) => (existing.key === already.key ? { ...existing, qty: String(toNumber(existing.qty) + 1) } : existing)) };
        return {
          ...current,
          lines: [
            ...current.lines,
            { key: newId(), section: "", description: line.description, qty: "1", unit: line.unit, unitPrice: line.unitPrice.toFixed(2), taxCodeId: line.taxCodeId ?? "", materialId: line.materialId, markupLabel: line.markupLabel },
          ],
        };
      });
      setDirty(true);
    } catch (error) {
      setMaterialError(error instanceof Error ? error.message : "Couldn't add that material");
    }
  };
  const change = (next: Partial<typeof form>) => {
    setForm({ ...form, ...next });
    setDirty(true);
  };
  /** A price list item as a new line: its name, unit and sell price (with tax added when this invoice's prices include it). */
  const addFromPriceList = (item: PriceItemJson) => {
    const taxCodeId = item.taxCodeId ?? invoice.defaultTaxCodeId ?? "";
    const rate = invoice.taxCodes.find((code) => code.id === taxCodeId)?.rate ?? 0;
    setForm((current) => {
      const unitPrice = (current.pricesIncludeTax ? item.sell * (1 + rate) : item.sell).toFixed(2);
      return { ...current, lines: [...current.lines, { key: newId(), section: "", description: item.name, qty: "1", unit: item.unit, unitPrice, taxCodeId }] };
    });
    setDirty(true);
  };
  const setLine = (key: string, next: Partial<LineForm>) => change({ lines: form.lines.map((line) => (line.key === key ? { ...line, ...next } : line)) });
  const codeOf = (id: string) => invoice.taxCodes.find((code) => code.id === id);
  const liveTotals = useMemo(
    () =>
      invoiceTotals(
        form.lines.map((line) => ({ qty: toNumber(line.qty), unitCents: Math.round(toNumber(line.unitPrice) * 100), taxLabel: codeOf(line.taxCodeId)?.label ?? "", taxRate: codeOf(line.taxCodeId)?.rate ?? 0 })),
        form.pricesIncludeTax,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.lines, form.pricesIncludeTax, invoice.taxCodes],
  );
  const save = useAction();
  const saveDraft = async () => {
    const result = await api<InvoiceJson>(`/invoices/${invoice.id}`, {
      method: "PUT",
      body: {
        title: form.title,
        clientId: form.client?.id ?? null,
        pricesIncludeTax: form.pricesIncludeTax,
        dueDate: form.dueDate || null,
        notes: form.notes,
        internalNotes: form.internalNotes,
        lines: form.lines.map((line) => ({
          section: line.section || null,
          description: line.description,
          qty: toNumber(line.qty),
          unit: line.unit || "each",
          unitPrice: Math.round(toNumber(line.unitPrice) * 100) / 100,
          taxCodeId: line.taxCodeId || null,
          materialId: line.materialId ?? null,
          standards: line.standards ?? [],
        })),
      },
    });
    setInvoice(result);
    setForm(formFrom(result));
    setDirty(false);
    return result;
  };

  // ---- approve ----
  const [approveOpen, setApproveOpen] = useState(false);
  const [how, setHow] = useState<"email" | "manual">("email");
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [signatureDesignId, setSignatureDesignId] = useState<string | null>(null);
  const approve = useAction();
  const sendWith = SEND_WITH_WORDS[invoice.sendWithNow] ?? SEND_WITH_WORDS.GRID!;

  // ---- payments and void ----
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payment, setPayment] = useState({ amount: "", paidOn: todayIso(), method: "Bank transfer", reference: "" });
  const pay = useAction();
  const [voidOpen, setVoidOpen] = useState<null | "void" | "redo">(null);
  const [reason, setReason] = useState("");
  const voiding = useAction();
  const other = useAction();

  // ---- the receipt (paid invoices) ----
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptTo, setReceiptTo] = useState("");
  const sendingReceipt = useAction();
  // Send again (docs/invoices-block.md §3c): a copy, or a reminder when it's overdue.
  const [againOpen, setAgainOpen] = useState(false);
  const [againTo, setAgainTo] = useState("");
  const [againMessage, setAgainMessage] = useState("");
  const sendingAgain = useAction();
  const reminder = invoice.overdue && invoice.owingCents > 0;
  const canSendAgain = canSend && (invoice.status === "SENT" || invoice.status === "PART_PAID" || invoice.status === "PAID");
  const openSendAgain = () => {
    setAgainTo(invoice.sentTo ?? invoice.client?.email ?? "");
    setAgainMessage(invoice.sendAgain.message ?? "");
    setAgainOpen(true);
  };

  const external = invoice.external;
  const inXero = invoice.sendWith === "XERO" || invoice.sendWith === "GRID_COPY_XERO";
  const shownTotals = draft ? liveTotals : invoice.totals;

  return (
    <>
      <a href={invoice.job ? `/jobs/${invoice.job.id}` : "/invoices"} className="mb-2 inline-flex min-h-touch items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {invoice.job ? invoice.job.name : "Invoices"}
      </a>
      <PageHeader
        title={invoice.number ? `${invoice.number} · ${invoice.title}` : draft ? "Draft invoice" : invoice.title}
        meta={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge status={invoice.status} overdue={invoice.overdue} />
            {money(shownTotals.totalCents)}
            {invoice.status === "PART_PAID" && ` · ${money(invoice.owingCents)} owing`}
          </span>
        }
        actions={
          <Button variant="outline" asChild>
            <a href={`/invoices/${invoice.id}/pdf`} aria-label="See the PDF">
              <FileText /> <span className="hidden sm:inline">PDF</span>
            </a>
          </Button>
        }
      />
      <Stack>
        {/* How it's going in Xero */}
        {inXero && external && (
          <Alert variant={external.error ? "error" : undefined}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>
                {external.error
                  ? external.error
                  : external.id
                    ? `In Xero${external.number ? ` as ${external.number}` : ""}${external.status ? ` (${external.status.toLowerCase()})` : ""}.${external.syncedAt ? ` Checked ${new Date(external.syncedAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.` : ""}`
                    : invoice.status === "VOID"
                      ? "Voided before it got to Xero."
                      : "On its way to Xero."}
                {external.url && (
                  <>
                    {" "}
                    <a className="font-semibold underline underline-offset-4" href={external.url} target="_blank" rel="noreferrer">
                      Client&apos;s pay link
                    </a>
                  </>
                )}
              </span>
              {canSend && invoice.status !== "VOID" && (external.error || !external.id || invoice.status === "WAITING") && (
                <Button variant="outline" disabled={other.busy} onClick={() => void other.run(async () => setInvoice(await api<InvoiceJson>(`/invoices/${invoice.id}/retry`, { method: "POST", body: {} })))}>
                  <RefreshCw /> Try again
                </Button>
              )}
            </div>
          </Alert>
        )}
        <Alert variant="error">{other.error}</Alert>
        {reminder && (
          <Alert variant="notice" heading="Overdue">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>
                Was due {invoice.dueDate ? dayText(invoice.dueDate) : ""}. {money(invoice.owingCents)} still to pay.
                {invoice.sendAgain.lastAt && ` Last emailed ${new Date(invoice.sendAgain.lastAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}.`}
              </span>
              {canSendAgain && (
                <Button variant="outline" onClick={openSendAgain}>
                  <Send /> Send reminder…
                </Button>
              )}
            </div>
          </Alert>
        )}
        {invoice.status === "VOID" && (
          <Alert variant="notice" heading="Voided">
            {invoice.voidReason ? `Reason: ${invoice.voidReason}. ` : ""}It stays on the list as a record.
          </Alert>
        )}
        {/* Owners and Admins: a voided invoice can go to Recently deleted; its number is never used again (docs/recently-deleted.md). */}
        {invoice.status === "VOID" && canDelete && (
          <div className="flex flex-col items-center gap-2">
            <Alert variant="error">{other.error}</Alert>
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={other.busy}
              onClick={() =>
                void other.run(async () => {
                  if (!window.confirm(`Delete ${invoice.number ?? "this voided invoice"}? It's hidden from everyone. An Admin can put it back from Settings › Recently deleted until it's removed for good. Its number is never used again.`)) return;
                  await api(`/invoices/${invoice.id}`, { method: "DELETE" });
                  window.location.href = invoice.job ? `/jobs/${invoice.job.id}` : "/invoices";
                })
              }
            >
              Delete voided invoice
            </Button>
          </div>
        )}

        {editable ? (
          <>
            <Section title="Invoice">
              <div className="flex flex-col gap-4">
                <Field label="What's it for?" value={form.title} onChange={(event) => change({ title: event.target.value })} required />
                <ClientPicker value={form.client} onChange={(client) => change({ client: client ? { id: client.id, name: client.label } : null, clientEmail: client?.email ?? client?.business?.email ?? null })} />
                <Field label="Due" type="date" value={form.dueDate} onChange={(event) => change({ dueDate: event.target.value })} hint="Left empty, it's the days to pay in Settings › Invoicing from the day it's approved." />
                <label className="flex min-h-touch items-center justify-between gap-3 lg:max-w-2xl">
                  <SwitchText title={<>Prices include {invoice.taxName}</>} description={"The unit prices below already have it in."} />
                  <Switch checked={form.pricesIncludeTax} onCheckedChange={(checked) => change({ pricesIncludeTax: checked })} />
                </label>
              </div>
            </Section>

            <Section
              title="Lines"
              actions={
                <div className="flex flex-wrap gap-2">
                  {/* Straight from Materials, priced for this job and client (Materials part 5 step 3). */}
                  <Button variant="outline" onClick={() => setAddedMaterials({})}>
                    <Boxes /> Materials
                  </Button>
                  <Button variant="outline" onClick={() => setPickerOpen(true)}>
                    <ListPlus /> Labour & set prices
                  </Button>
                  <Button variant="outline" onClick={() => change({ lines: [...form.lines, { key: newId(), section: "", description: "", qty: "1", unit: "each", unitPrice: "0.00", taxCodeId: invoice.defaultTaxCodeId ?? "" }] })}>
                    <Plus /> Add line
                  </Button>
                </div>
              }
            >
              {form.lines.length === 0 && <p className="text-sm text-muted-foreground">No lines yet. This job had no accepted quote, so add what you&apos;re charging for.</p>}
              {materialError && <Alert variant="error">{materialError}</Alert>}
              <ul className="flex flex-col gap-4">
                {form.lines.map((line, index) => {
                  const amount = Math.round(toNumber(line.qty) * Math.round(toNumber(line.unitPrice) * 100));
                  return (
                    <li key={line.key} className="flex flex-col gap-3 rounded-lg bg-muted p-3">
                      <div className="flex items-start gap-2">
                        <div className="flex-1">
                          <Field label={`Line ${index + 1}`} value={line.description} onChange={(event) => setLine(line.key, { description: event.target.value })} placeholder="What it was" />
                        </div>
                        <Button variant="ghost" className="mt-7 size-touch px-0" aria-label={`Take line ${index + 1} off`} onClick={() => change({ lines: form.lines.filter((other) => other.key !== line.key) })}>
                          <Trash2 />
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Field label="Qty" inputMode="decimal" value={line.qty} onChange={(event) => setLine(line.key, { qty: event.target.value })} />
                        <Field label="Unit" value={line.unit} onChange={(event) => setLine(line.key, { unit: event.target.value })} />
                        <Field label="Unit price" inputMode="decimal" value={line.unitPrice} onChange={(event) => setLine(line.key, { unitPrice: event.target.value })} />
                        <SelectField
                          label="Tax"
                          value={line.taxCodeId}
                          onChange={(event) => setLine(line.key, { taxCodeId: event.target.value })}
                          options={[{ value: "", label: "None" }, ...invoice.taxCodes.filter((code) => code.active || code.id === line.taxCodeId).map((code) => ({ value: code.id, label: code.name }))]}
                        />
                      </div>
                      <div className="flex items-end justify-between gap-3">
                        <div className="flex-1">
                          <Field label="Section (optional)" value={line.section} onChange={(event) => setLine(line.key, { section: event.target.value })} />
                        </div>
                        <span className="flex flex-col items-end gap-1 pb-3">
                          {line.markupLabel && <Badge variant={line.markupLabel.startsWith("At cost") || line.markupLabel.startsWith("No cost") ? "warning" : "secondary"}>{line.markupLabel}</Badge>}
                          <span className="font-semibold tabular-nums">{money(amount)}</span>
                        </span>
                      </div>
                      {invoice.standardsOn && (
                        <div className="flex flex-col gap-1">
                          <LineStandards standards={line.standards ?? []} onRemove={(gone) => setLine(line.key, { standards: (line.standards ?? []).filter((standard) => standard !== gone) })} />
                          <StandardsPicker jobId={invoice.job?.id ?? null} picked={line.standards ?? []} onPick={(standard) => setLine(line.key, { standards: [...(line.standards ?? []), standard] })} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Section>

            {addedMaterials && (
              <MaterialPicker title="Add materials" canAdd={canAddMaterials} added={addedMaterials} onClose={() => setAddedMaterials(null)} onPick={(material) => void addMaterial(material.id)} />
            )}
            <PriceBookPicker
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              onPick={addFromPriceList}
              includesTax={form.pricesIncludeTax}
              codes={invoice.taxCodes}
              money={money}
            />

            <Section title="Notes">
              <div className="flex flex-col gap-4">
                <TextBox id="invoice-notes" label="Notes on the invoice" value={form.notes} onChange={(notes) => change({ notes })} />
                <TextBox id="invoice-internal" label="Notes for you" hint="Never on the PDF." value={form.internalNotes} onChange={(internalNotes) => change({ internalNotes })} rows={2} />
              </div>
            </Section>
          </>
        ) : (
          <Section title="Details" flush>
            <ul className="flex flex-col">
              {(invoice.frozenLines ?? invoice.lines.map((line) => ({ ...line, amountCents: Math.round(line.qty * Math.round(line.unitPrice * 100)), unitCents: Math.round(line.unitPrice * 100) }))).map((line, index) => (
                <li key={index} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0">
                    <span className="block font-medium">{line.description}</span>
                    {(line.standards ?? []).map((standard) => {
                      const text = typeof standard === "string" ? standard : lineStandardText(standard);
                      return (
                        <span key={text} className="block text-sm text-muted-foreground">
                          {text}
                        </span>
                      );
                    })}
                    <span className="block text-sm text-muted-foreground">
                      {[line.section, `${line.qty} ${line.unit !== "each" ? line.unit : ""} × ${money(line.unitCents)}`, line.taxLabel].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{money(line.amountCents)}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {/* Photos, documents and quotes from the job, and the files link once approved (docs/invoices-block.md §3d). */}
        <InvoiceAttachments invoice={invoice} editable={editable} canSend={canSend} onChange={setInvoice} />

        <Section title="Totals">
          <div className="flex flex-col gap-1.5 lg:max-w-md">
            <Row label={`Subtotal (ex ${invoice.taxName})`}>{money(shownTotals.subtotalExCents)}</Row>
            <Row label={invoice.taxName}>{money(shownTotals.taxCents)}</Row>
            <Row label="Total" strong>
              {money(shownTotals.totalCents)}
            </Row>
            {!draft && invoice.paidCents > 0 && (
              <>
                <Row label="Paid">{money(invoice.paidCents)}</Row>
                <Row label="Owing" strong>
                  {money(invoice.owingCents)}
                </Row>
              </>
            )}
            {!draft && invoice.issueDate && <Row label="Date">{dayText(invoice.issueDate)}</Row>}
            {!draft && invoice.dueDate && <Row label="Due">{dayText(invoice.dueDate)}</Row>}
            {!draft && invoice.sentTo && <Row label="Sent to">{invoice.sentTo}</Row>}
            {invoice.sendAgain.count > 0 && invoice.sendAgain.lastAt && (
              <Row label="Emailed again">
                {invoice.sendAgain.count === 1 ? "Once" : `${invoice.sendAgain.count} times`}, last {new Date(invoice.sendAgain.lastAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}
              </Row>
            )}
          </div>
          {canSendAgain && !reminder && (
            <div className="mt-4">
              <Button variant="outline" onClick={openSendAgain}>
                <Send /> Send again…
              </Button>
            </div>
          )}
        </Section>

        {!draft && (invoice.payments.length > 0 || (invoice.sendWith === "GRID" && (invoice.status === "SENT" || invoice.status === "PART_PAID"))) && (
          <Section
            title="Payments"
            description={inXero ? "From Xero: reconcile the payment in Xero and it shows here." : undefined}
            actions={
              canSend &&
              invoice.sendWith === "GRID" &&
              (invoice.status === "SENT" || invoice.status === "PART_PAID") && (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Add payment"
                  onClick={() => {
                    setPayment({ amount: (invoice.owingCents / 100).toFixed(2), paidOn: todayIso(), method: "Bank transfer", reference: "" });
                    setPaymentOpen(true);
                  }}
                >
                  <Plus />
                </Button>
              )
            }
          >
            {invoice.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing paid yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {invoice.payments.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 text-sm">
                      <span className="font-semibold tabular-nums">{money(item.amountCents)}</span> on {dayText(item.paidOn)}
                      <span className="text-muted-foreground">{[item.method, item.reference].filter(Boolean).length ? ` · ${[item.method, item.reference].filter(Boolean).join(" · ")}` : ""}</span>
                    </span>
                    {canSend && item.source === "GRID" && (
                      <Button
                        variant="ghost"
                        className="size-touch px-0"
                        aria-label="Take this payment off"
                        disabled={other.busy}
                        onClick={() => void other.run(async () => setInvoice(await api<InvoiceJson>(`/invoices/${invoice.id}/payments/${item.id}`, { method: "DELETE" })))}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {invoice.status === "PAID" && (
          <Section
            title={invoice.receipt.title}
            actions={
              <Button variant="outline" size="icon" aria-label={`Download the ${invoice.receipt.title.toLowerCase()}`} asChild>
                <a href={`/api/invoices/${invoice.id}/receipt/pdf`} download>
                  <Download />
                </a>
              </Button>
            }
          >
            <div className="flex flex-col gap-3">
              <p className="text-sm">
                {invoice.receipt.sentAt ? (
                  <>
                    Emailed to <strong>{invoice.receipt.sentTo}</strong> on{" "}
                    {new Date(invoice.receipt.sentAt).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}.
                  </>
                ) : invoice.receipt.automatic ? (
                  "Not emailed yet. It goes by itself in a moment; if it can't, History says why."
                ) : (
                  "Not emailed. Receipts don't go by themselves (Settings › Invoicing)."
                )}
              </p>
              {canSend && (
                <div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setReceiptTo(invoice.receipt.sentTo ?? invoice.sentTo ?? invoice.client?.email ?? "");
                      setReceiptOpen(true);
                    }}
                  >
                    <Send /> {invoice.receipt.sentAt ? "Send again…" : "Send receipt…"}
                  </Button>
                </div>
              )}
            </div>
          </Section>
        )}

        {editable && (
          <>
            <Alert variant="error">{save.error}</Alert>
            <FormActions>
              {/* Same size as Save and Approve, outlined in red with a bin, like the client form's Delete (Dec 2026). */}
              <Button
                variant="outline"
                size="lg"
                className="border-destructive/40 text-destructive hover:text-destructive"
                disabled={other.busy}
                onClick={() =>
                  void other.run(async () => {
                    if (!window.confirm("Delete this draft? An Admin can put it back from Settings › Recently deleted.")) return;
                    await api(`/invoices/${invoice.id}`, { method: "DELETE" });
                    window.location.href = invoice.job ? `/jobs/${invoice.job.id}` : "/invoices";
                  })
                }
              >
                <Trash2 /> Delete draft
              </Button>
              <Button variant="outline" size="lg" disabled={save.busy || !dirty} onClick={() => void save.run(saveDraft)}>
                {save.busy ? "Saving…" : dirty ? "Save" : "Saved"}
              </Button>
              {canSend && (
                <Button
                  size="lg"
                  disabled={save.busy}
                  onClick={() =>
                    void save.run(async () => {
                      if (dirty) await saveDraft();
                      setTo(form.clientEmail ?? "");
                      setHow(form.clientEmail ? "email" : "manual");
                      setApproveOpen(true);
                    })
                  }
                >
                  <Send /> Approve…
                </Button>
              )}
            </FormActions>
          </>
        )}

        {!draft && canSend && invoice.status !== "VOID" && invoice.payments.length === 0 && (
          <FormActions>
            <Button variant="outline" onClick={() => (setReason(""), setVoidOpen("void"))}>
              Void
            </Button>
            <Button variant="outline" onClick={() => (setReason(""), setVoidOpen("redo"))}>
              Void and redo
            </Button>
          </FormActions>
        )}

        {invoice.internalNotes && !editable && (
          <Section title="Notes for you">
            <p className="text-sm whitespace-pre-line">{invoice.internalNotes}</p>
          </Section>
        )}

        <EmailTrail emails={invoice.emails} />

        <Section title="History">
          <ul className="flex flex-col gap-2 text-sm">
            {invoice.events.map((event) => (
              <li key={event.id}>
                <span className="text-muted-foreground">{new Date(event.at).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span> · {event.note ?? event.type.toLowerCase()}
                {event.by ? <span className="text-muted-foreground"> · {event.by}</span> : null}
              </li>
            ))}
          </ul>
        </Section>
      </Stack>

      {/* Approve */}
      <Sheet open={approveOpen} onOpenChange={setApproveOpen}>
        <SheetContent
          title="Approve and send"
          description={`Send with ${sendWith.label}: ${sendWith.detail}`}
          footer={
            <FormActions>
              <Button variant="outline" onClick={() => setApproveOpen(false)}>
                Not yet
              </Button>
              <Button
                size="lg"
                disabled={approve.busy}
                onClick={() =>
                  void approve.run(async () => {
                    const result = await api<InvoiceJson>(`/invoices/${invoice.id}/approve`, { method: "POST", body: { how, ...(how === "email" ? { to, signatureDesignId } : {}), message: message || null } });
                    setInvoice(result);
                    setApproveOpen(false);
                  })
                }
              >
                {approve.busy ? "Approving…" : how === "email" ? (invoice.sendWithNow === "XERO" ? "Approve, Xero emails it" : "Approve and email") : "Approve"}
              </Button>
            </FormActions>
          }
        >
          <div className="flex flex-col gap-4 px-4 pb-4">
            <p className="text-sm">
              Once approved it can&apos;t be changed. <strong>{money(liveTotals.totalCents)}</strong> to {form.client?.name ?? "nobody yet"}.
            </p>
            <div className="flex flex-col gap-2">
              <label className="flex min-h-touch items-center gap-3">
                <input type="radio" className="size-5 accent-primary" checked={how === "email"} onChange={() => setHow("email")} />
                <span>{invoice.sendWithNow === "XERO" ? "Xero emails it to the client" : "Email it with the PDF"}</span>
              </label>
              <label className="flex min-h-touch items-center gap-3">
                <input type="radio" className="size-5 accent-primary" checked={how === "manual"} onChange={() => setHow("manual")} />
                <span>I&apos;ll send it myself</span>
              </label>
            </div>
            {how === "email" && (
              <>
                <Field label="To" type="email" value={to} onChange={(event) => setTo(event.target.value)} required hint={invoice.sendWithNow === "XERO" ? "The client's contact in Xero gets this email address." : undefined} />
                {invoice.sendWithNow !== "XERO" && <TextBox id="approve-message" label="Message (optional)" value={message} onChange={setMessage} />}
                {invoice.sendWithNow !== "XERO" && <SignaturePicker emailType="invoices.invoiceEmail" message={message} value={signatureDesignId} onChange={setSignatureDesignId} />}
              </>
            )}
            {invoice.attachments.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {invoice.attachments.length} attachment{invoice.attachments.length === 1 ? "" : "s"}{" "}
                {how === "manual"
                  ? "will be on a private link you can copy from the invoice once it's approved."
                  : invoice.sendWithNow === "XERO"
                    ? "go as a private link that Grid emails separately (Xero's email can't carry it)."
                    : "go as a private link in the email. The client opens it with a code we email to them."}
              </p>
            )}
            <Alert variant="error">{approve.error}</Alert>
          </div>
        </SheetContent>
      </Sheet>

      {/* Add payment */}
      <Sheet open={paymentOpen} onOpenChange={setPaymentOpen}>
        <SheetContent
          title="Add payment"
          footer={
            <FormActions>
              <Button variant="outline" onClick={() => setPaymentOpen(false)}>
                Cancel
              </Button>
              <Button
                size="lg"
                disabled={pay.busy}
                onClick={() =>
                  void pay.run(async () => {
                    const result = await api<InvoiceJson>(`/invoices/${invoice.id}/payments`, {
                      method: "POST",
                      body: { amount: Math.round(toNumber(payment.amount) * 100) / 100, paidOn: payment.paidOn, method: payment.method || null, reference: payment.reference || null },
                    });
                    setInvoice(result);
                    setPaymentOpen(false);
                  })
                }
              >
                {pay.busy ? "Adding…" : "Add payment"}
              </Button>
            </FormActions>
          }
        >
          <div className="flex flex-col gap-4 px-4 pb-4">
            <Field label="Amount" inputMode="decimal" value={payment.amount} onChange={(event) => setPayment({ ...payment, amount: event.target.value })} />
            <Field label="Paid on" type="date" value={payment.paidOn} onChange={(event) => setPayment({ ...payment, paidOn: event.target.value })} />
            <Field label="How" value={payment.method} onChange={(event) => setPayment({ ...payment, method: event.target.value })} placeholder="Bank transfer, card, cash" />
            <Field label="Reference (optional)" value={payment.reference} onChange={(event) => setPayment({ ...payment, reference: event.target.value })} />
            <Alert variant="error">{pay.error}</Alert>
          </div>
        </SheetContent>
      </Sheet>

      {/* Send the receipt (again) */}
      <Sheet open={receiptOpen} onOpenChange={setReceiptOpen}>
        <SheetContent
          title={invoice.receipt.sentAt ? `Send the ${invoice.receipt.title.toLowerCase()} again` : `Send the ${invoice.receipt.title.toLowerCase()}`}
          description="Emailed with the PDF attached, saying it's paid in full."
          footer={
            <FormActions>
              <Button variant="outline" onClick={() => setReceiptOpen(false)}>
                Cancel
              </Button>
              <Button
                size="lg"
                disabled={sendingReceipt.busy}
                onClick={() =>
                  void sendingReceipt.run(async () => {
                    setInvoice(await api<InvoiceJson>(`/invoices/${invoice.id}/receipt`, { method: "POST", body: receiptTo.trim() ? { to: receiptTo.trim() } : {} }));
                    setReceiptOpen(false);
                  })
                }
              >
                {sendingReceipt.busy ? "Sending…" : "Send"}
              </Button>
            </FormActions>
          }
        >
          <div className="flex flex-col gap-4 px-4 pb-4">
            <Field label="To" type="email" value={receiptTo} onChange={(event) => setReceiptTo(event.target.value)} required />
            <Alert variant="error">{sendingReceipt.error}</Alert>
          </div>
        </SheetContent>
      </Sheet>

      {/* Send again: a copy, or a reminder when it's overdue */}
      <Sheet open={againOpen} onOpenChange={setAgainOpen}>
        <SheetContent
          title={reminder ? "Send a reminder" : "Send it again"}
          description={
            invoice.sendWith === "XERO"
              ? "Xero emails it again to the client's email in Xero, with Xero's own PDF and message."
              : reminder
                ? "Emailed with the PDF attached, saying it's overdue and what's still to pay."
                : "Emailed with the PDF attached, as it was approved."
          }
          footer={
            <FormActions>
              <Button variant="outline" onClick={() => setAgainOpen(false)}>
                Cancel
              </Button>
              <Button
                size="lg"
                disabled={sendingAgain.busy}
                onClick={() =>
                  void sendingAgain.run(async () => {
                    const body = invoice.sendWith === "XERO" ? {} : { ...(againTo.trim() ? { to: againTo.trim() } : {}), message: againMessage.trim() || null, signatureDesignId };
                    setInvoice(await api<InvoiceJson>(`/invoices/${invoice.id}/send-again`, { method: "POST", body }));
                    setAgainOpen(false);
                  })
                }
              >
                {sendingAgain.busy ? "Sending…" : reminder ? "Send reminder" : "Send"}
              </Button>
            </FormActions>
          }
        >
          <div className="flex flex-col gap-4 px-4 pb-4">
            {invoice.sendWith !== "XERO" && (
              <>
                <Field label="To" type="email" value={againTo} onChange={(event) => setAgainTo(event.target.value)} required />
                <TextBox id="send-again-message" label="Message" value={againMessage} onChange={setAgainMessage} rows={5} />
                <SignaturePicker emailType="invoices.copyEmail" message={againMessage} value={signatureDesignId} onChange={setSignatureDesignId} />
                <p className="text-sm text-muted-foreground">
                  Under your message: the total{invoice.paidCents > 0 && invoice.owingCents > 0 ? ", what's been paid and what's still to pay" : ""}
                  {invoice.owingCents > 0 ? ", the due date and how to pay" : ""}.
                </p>
              </>
            )}
            <Alert variant="error">{sendingAgain.error}</Alert>
          </div>
        </SheetContent>
      </Sheet>

      {/* Void */}
      <Sheet open={voidOpen !== null} onOpenChange={(open) => !open && setVoidOpen(null)}>
        <SheetContent
          title={voidOpen === "redo" ? "Void and redo" : "Void this invoice"}
          description={
            (voidOpen === "redo" ? "Voids this one and opens a new draft with the same lines, to change and approve again." : "It stays on the list, marked Void.") +
            (inXero ? " Its copy in Xero is voided too." : "")
          }
          footer={
            <FormActions>
              <Button variant="outline" onClick={() => setVoidOpen(null)}>
                Keep it
              </Button>
              <Button
                variant="destructive"
                size="lg"
                disabled={voiding.busy}
                onClick={() =>
                  void voiding.run(async () => {
                    const result = await api<{ id: string; redoId: string | null }>(`/invoices/${invoice.id}/void`, { method: "POST", body: { reason: reason || null, redo: voidOpen === "redo" } });
                    if (result.redoId) window.location.href = `/invoices/${result.redoId}`;
                    else {
                      setInvoice(await api<InvoiceJson>(`/invoices/${invoice.id}`));
                      setVoidOpen(null);
                    }
                  })
                }
              >
                {voiding.busy ? "Voiding…" : voidOpen === "redo" ? "Void and redo" : "Void"}
              </Button>
            </FormActions>
          }
        >
          <div className="flex flex-col gap-4 px-4 pb-4">
            <Field label="Why (optional)" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Wrong client, price changed…" />
            <Alert variant="error">{voiding.error}</Alert>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
