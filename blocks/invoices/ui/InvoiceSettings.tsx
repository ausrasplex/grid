"use client";

// Settings › Invoicing (docs/invoices-block.md §2): numbers, days to pay,
// a draft when a job is finished, the PDF's title and How to pay, and
// Send with (the Xero choices only while the Xero Block is on).

import { useState } from "react";
import { Alert, Button, Field, FormActions, Label, PageHeader, Section, SelectField, Stack, Switch, api, useAction } from "@grid/ui";
import { formatNumber } from "../maths";
import { SEND_WITH_WORDS, type SettingsJson } from "./shared";

/** Keep-the-link choices: days after the invoice is paid in full. */
const LINK_DAYS = [
  { value: "30", label: "30 days after it's paid" },
  { value: "90", label: "90 days after it's paid" },
  { value: "365", label: "A year after it's paid" },
  { value: "always", label: "Always (until you turn it off)" },
];

/** The form without fields that are only for the screen. */
const withoutFormOnly = <T extends { filesLinkDays: string }>({ filesLinkDays: _filesLinkDays, ...rest }: T) => rest;

const textArea = "w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function InvoiceSettings({ initial }: { initial: SettingsJson }) {
  const [form, setForm] = useState({
    prefix: initial.prefix,
    nextNumber: String(initial.nextNumber),
    dueDays: String(initial.dueDays),
    draftOnComplete: initial.draftOnComplete,
    documentTitle: initial.documentTitle,
    paymentDetails: initial.paymentDetails ?? "",
    footerNote: initial.footerNote ?? "",
    sendWith: initial.sendWith,
    receiptOnPaid: initial.receiptOnPaid,
    receiptTitle: initial.receiptTitle,
    receiptMessage: initial.receiptMessage ?? "",
    removePhotoLocation: initial.removePhotoLocation,
    filesLinkDays: initial.filesLinkDaysAfterPaid == null ? "always" : String(initial.filesLinkDaysAfterPaid),
  });
  const [saved, setSaved] = useState(false);
  const action = useAction();
  const choices = (initial.xeroAvailable ? ["GRID", "XERO", "GRID_COPY_XERO"] : ["GRID"]) as SettingsJson["sendWith"][];
  const clashes = form.sendWith === "GRID_COPY_XERO" && form.prefix.trim().toUpperCase() === initial.xeroDefaultPrefix;

  return (
    <>
      <PageHeader title="Invoicing" subtitle="How invoices are numbered, sent and paid. Changes apply to invoices approved from now on." />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          void action.run(async () => {
            const result = await api<SettingsJson>("/invoices/settings", {
              method: "PUT",
              body: { ...withoutFormOnly(form), filesLinkDaysAfterPaid: form.filesLinkDays === "always" ? null : Number(form.filesLinkDays), nextNumber: Number(form.nextNumber), dueDays: Number(form.dueDays), paymentDetails: form.paymentDetails || null, footerNote: form.footerNote || null, receiptMessage: form.receiptMessage || null },
            });
            setForm({ ...form, nextNumber: String(result.nextNumber) });
            setSaved(true);
          });
        }}
      >
        <Stack>
          <Section title="Send with" description="Who numbers each invoice, sends it, and keeps track of payments.">
            <div className="flex flex-col gap-2">
              {choices.map((choice) => (
                <label key={choice} className="flex min-h-touch items-start gap-3 rounded-lg bg-muted px-3 py-3">
                  <input type="radio" name="sendWith" className="mt-0.5 size-5 accent-primary" checked={form.sendWith === choice} onChange={() => setForm({ ...form, sendWith: choice })} />
                  <span>
                    <span className="block font-semibold">{SEND_WITH_WORDS[choice]!.label}</span>
                    <span className="block text-sm text-muted-foreground">{SEND_WITH_WORDS[choice]!.detail}</span>
                  </span>
                </label>
              ))}
              {!initial.xeroAvailable && <p className="text-sm text-muted-foreground">Use Xero? Add the Xero Block in the Store, then connect it in Settings › Xero.</p>}
              {initial.xeroAvailable && form.sendWith !== "GRID" && (
                <p className="text-sm text-muted-foreground">
                  If Xero can&apos;t be reached, invoices wait for it and Grid tells you. Grid never quietly sends them itself instead. <a className="font-semibold underline underline-offset-4" href="/xero/settings">Settings › Xero</a>
                </p>
              )}
            </div>
          </Section>

          <Section title="Numbers" description={form.sendWith === "XERO" ? "Xero numbers the invoices while Send with is Xero; these are used when Grid numbers them." : undefined}>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3 lg:max-w-2xl">
                <Field label="Starts with" value={form.prefix} onChange={(event) => setForm({ ...form, prefix: event.target.value })} />
                <Field label="Next number" inputMode="numeric" value={form.nextNumber} onChange={(event) => setForm({ ...form, nextNumber: event.target.value.replace(/\D/g, "") })} />
              </div>
              <p className="text-sm text-muted-foreground">The next one will be {formatNumber(form.prefix, Number(form.nextNumber) || 1)}.</p>
              {clashes && (
                <Alert>
                  {initial.xeroDefaultPrefix} is Xero&apos;s own starting letters. Invoices made in Xero could get the same numbers as Grid&apos;s copies. Use your own, like &quot;GRID-&quot;.
                </Alert>
              )}
              <Field label="Days to pay" inputMode="numeric" value={form.dueDays} onChange={(event) => setForm({ ...form, dueDays: event.target.value.replace(/\D/g, "") })} hint="The due date is this many days after the invoice is approved. Each invoice can have its own." />
              <label className="flex min-h-touch items-center justify-between gap-3 lg:max-w-2xl">
                <span>
                  <span className="block font-medium">Make a draft when a job is finished</span>
                  <span className="block text-sm text-muted-foreground">From the job&apos;s accepted quotes. You check it before it&apos;s sent.</span>
                </span>
                <Switch checked={form.draftOnComplete} onCheckedChange={(checked) => setForm({ ...form, draftOnComplete: checked })} />
              </label>
            </div>
          </Section>

          <Section title="On the invoice">
            <div className="flex flex-col gap-4">
              <Field label="Title" value={form.documentTitle} onChange={(event) => setForm({ ...form, documentTitle: event.target.value })} required hint="An Australian invoice for GST needs the words Tax invoice." />
              <div className="flex flex-col gap-2 lg:max-w-2xl">
                <Label htmlFor="payment-details">How to pay</Label>
                <textarea id="payment-details" rows={4} className={textArea} value={form.paymentDetails} onChange={(event) => setForm({ ...form, paymentDetails: event.target.value })} placeholder={"Bank: …\nBSB: …\nAccount: …"} />
                <p className="text-sm text-muted-foreground">Your bank details, on every invoice and its email.</p>
              </div>
              <Field label="Note at the bottom (optional)" value={form.footerNote} onChange={(event) => setForm({ ...form, footerNote: event.target.value })} placeholder="Thanks for your business" />
            </div>
          </Section>

          <Section title="Receipts" description="When an invoice is paid in full, the client gets a receipt with the PDF attached.">
            <div className="flex flex-col gap-4">
              <label className="flex min-h-touch items-center justify-between gap-3 lg:max-w-2xl">
                <span>
                  <span className="block font-medium">Email a receipt when it&apos;s paid</span>
                  <span className="block text-sm text-muted-foreground">
                    {form.sendWith === "GRID" ? "As soon as the last payment is added." : "As soon as Xero tells Grid it's paid."} Once per invoice. You can always send one from the invoice.
                  </span>
                </span>
                <Switch checked={form.receiptOnPaid} onCheckedChange={(checked) => setForm({ ...form, receiptOnPaid: checked })} />
              </label>
              <Field label="Title" value={form.receiptTitle} onChange={(event) => setForm({ ...form, receiptTitle: event.target.value })} required hint="On the PDF and the email's subject." />
              <div className="flex flex-col gap-2 lg:max-w-2xl">
                <Label htmlFor="receipt-message">Message (optional)</Label>
                <textarea id="receipt-message" rows={3} className={textArea} value={form.receiptMessage} onChange={(event) => setForm({ ...form, receiptMessage: event.target.value })} placeholder="Thanks for your payment. INV-0007 is now paid in full." />
                <p className="text-sm text-muted-foreground">Said in the email instead of the standard thank-you. The amount, date and PDF are always included.</p>
              </div>
            </div>
          </Section>

          <Section title="Attachments" description="Photos, documents and quotes from the job can go with an invoice, on a private link opened with a code emailed to the client.">
            <div className="flex flex-col gap-4">
              <label className="flex min-h-touch items-center justify-between gap-3 lg:max-w-2xl">
                <span>
                  <span className="block font-medium">Remove location from photos</span>
                  <span className="block text-sm text-muted-foreground">
                    Takes the GPS position out of each photo&apos;s copy when the invoice is approved. The picture isn&apos;t changed. Leave it off to keep where each photo was taken as a record. Photos taken with Grid&apos;s camera already have none.
                  </span>
                </span>
                <Switch checked={form.removePhotoLocation} onCheckedChange={(checked) => setForm({ ...form, removePhotoLocation: checked })} />
              </label>
              <div className="lg:max-w-2xl">
                <SelectField
                  label="Keep the files link working"
                  value={form.filesLinkDays}
                  onChange={(event) => setForm({ ...form, filesLinkDays: event.target.value })}
                  options={initial.filesLinkDaysAfterPaid != null && !LINK_DAYS.some((choice) => choice.value === String(initial.filesLinkDaysAfterPaid)) ? [...LINK_DAYS, { value: String(initial.filesLinkDaysAfterPaid), label: `${initial.filesLinkDaysAfterPaid} days after it's paid` }] : LINK_DAYS}
                  hint="Unpaid invoices' links keep working. A voided invoice's link stops straight away."
                />
              </div>
            </div>
          </Section>

          <Alert variant="error">{action.error}</Alert>
          {saved && <Alert>Saved.</Alert>}
          <FormActions>
            <Button type="submit" size="lg" disabled={action.busy}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </FormActions>
        </Stack>
      </form>
    </>
  );
}
