// Invoice emails a business can design in Settings › Email templates
// (docs/templates-block.md "Email templates"). Values come from
// email-values.ts; each send's own words stay as the fallback.

import { clientEmailPlaceholders, emailStarter as part, emailTypeParts, placeholder } from "@grid/block-templates/email-types";
import type { ElementNode, PlaceholderDef } from "@grid/block-templates/types";

const INVOICE_PLACEHOLDERS: PlaceholderDef[] = [
  placeholder("document_title", "Invoice", "What it's called: Tax invoice, Invoice", "Tax invoice"),
  placeholder("invoice_number", "Invoice", "The invoice's number", "INV-0042"),
  placeholder("invoice_title", "Invoice", "What it's for", "Switchboard upgrade"),
  placeholder("invoice_total", "Invoice", "The total, with tax", "$1,980.00"),
  placeholder("tax_name", "Invoice", "The tax's name: GST", "GST"),
  placeholder("due_date", "Invoice", "When it's due (empty once it's paid)", "17 Dec 2026"),
  placeholder("paid_so_far", "Payment", "Paid so far, when part of it is paid", ""),
  placeholder("still_to_pay", "Payment", "Still to pay, when part of it is paid", ""),
  placeholder("pay_link", "Payment", "Pay online link, from Xero (empty without one, or once paid)", "https://in.xero.com/abc123"),
  placeholder("payment_details", "Payment", "How to pay, from Settings › Invoicing (empty once paid)", "BSB 063-000  Account 1234 5678\nReference: INV-0042"),
  placeholder("files_link", "Files", "The link to the job's photos and files (empty when none were attached)", "https://grid.example.com/i/abc123"),
  placeholder("files_count", "Files", "How many photos and files", "6"),
];

/** How to pay, the Pay online button, and the photos and files: the same in every invoice email. */
const paying = (): ElementNode[] => [
  part.button("Pay online", "{pay_link}", "pay_link"),
  { ...part.heading("How to pay", "3"), showWhen: "payment_details" },
  { ...part.message("{payment_details}"), showWhen: "payment_details" },
];
const files = (): ElementNode[] => [
  { ...part.text("Photos and files for this job ({files_count}):"), showWhen: "files_link", style: { spaceBelow: 8 } },
  { ...part.button("See photos and files", "{files_link}", "files_link"), options: { label: "See photos and files", link: "{files_link}", look: "outline", size: "medium", fullWidth: true } },
  { ...part.note("You'll be asked for a code, which we'll email to this address."), showWhen: "files_link" },
];
const signOff = (): ElementNode[] => [part.text("Reply to this email with any questions.\n\n{sender_name}"), part.divider(), part.footer()];

export const invoiceEmail = emailTypeParts({
  subject: "{document_title} {invoice_number}: {invoice_title}",
  placeholders: [...clientEmailPlaceholders("Please find attached tax invoice INV-0042 for Switchboard upgrade."), ...INVOICE_PLACEHOLDERS],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Your header, the total and due date in a box, how to pay",
      isDefault: true,
      subject: "{document_title} {invoice_number}: {invoice_title}",
      preheader: "{invoice_total} incl. {tax_name}, due {due_date}",
      body: [
        part.header(),
        part.text("Hi {client_first_name|there},"),
        part.message(),
        part.details("Total: {invoice_total} incl. {tax_name}\nDue: {due_date}\n{document_title}: {invoice_number}"),
        ...paying(),
        ...files(),
        ...signOff(),
      ],
    },
  ],
});

export const copyEmail = emailTypeParts({
  subject: "{document_title} {invoice_number}: {invoice_title}",
  placeholders: [...clientEmailPlaceholders("Here's tax invoice INV-0042 for Switchboard upgrade again."), ...INVOICE_PLACEHOLDERS],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Send again, when it isn't overdue: a copy with what's still to pay",
      isDefault: true,
      subject: "{document_title} {invoice_number}: {invoice_title}",
      preheader: "A copy of {document_title|lower} {invoice_number}",
      body: [
        part.header(),
        part.text("Hi {client_first_name|there},"),
        part.message(),
        part.details("Total: {invoice_total} incl. {tax_name}\nPaid so far: {paid_so_far}\nStill to pay: {still_to_pay}\nDue: {due_date}"),
        ...paying(),
        ...files(),
        ...signOff(),
      ],
    },
  ],
});

export const reminderEmail = emailTypeParts({
  subject: "Reminder: {document_title} {invoice_number} is overdue",
  placeholders: [
    ...clientEmailPlaceholders("Just a reminder that tax invoice INV-0042 for Switchboard upgrade was due on 17 Dec 2026 and hasn't been paid in full yet. If you've already paid, thank you, and please ignore this email."),
    ...INVOICE_PLACEHOLDERS,
    placeholder("overdue", "Invoice", "The word \"overdue\" (reminders are only sent for overdue invoices)", "overdue"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Send again, when it's overdue and still owing",
      isDefault: true,
      subject: "Reminder: {document_title} {invoice_number} is overdue",
      preheader: "It was due on {due_date}",
      body: [
        part.header(),
        part.text("Hi {client_first_name|there},"),
        part.message(),
        part.details("Still to pay: {still_to_pay}\nTotal: {invoice_total} incl. {tax_name}\nPaid so far: {paid_so_far}\nWas due: {due_date}"),
        ...paying(),
        ...files(),
        ...signOff(),
      ],
    },
  ],
});

export const receiptEmail = emailTypeParts({
  subject: "{receipt_title} for {invoice_number}: {invoice_title}",
  placeholders: [
    ...clientEmailPlaceholders("Thanks for your payment. Tax invoice INV-0042 for Switchboard upgrade is now paid in full."),
    ...INVOICE_PLACEHOLDERS.filter((item) => !["due_date", "paid_so_far", "still_to_pay", "pay_link", "payment_details", "files_link", "files_count"].includes(item.name)),
    placeholder("receipt_title", "Receipt", "What it's called: Receipt (Settings › Invoicing)", "Receipt"),
    placeholder("paid_amount", "Receipt", "What was paid, with tax", "$1,980.00"),
    placeholder("paid_on", "Receipt", "The day it was paid in full", "20 Dec 2026"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Thanks, what was paid and when, the receipt attached",
      isDefault: true,
      subject: "{receipt_title} for {invoice_number}: {invoice_title}",
      preheader: "Paid in full: thank you",
      body: [
        part.header(),
        part.text("Hi {client_first_name|there},"),
        part.message(),
        part.details("Paid: {paid_amount} incl. {tax_name}\nPaid on: {paid_on}\n{document_title}: {invoice_number}"),
        part.text("Your {receipt_title|lower} is attached."),
        ...signOff(),
      ],
    },
  ],
});

export const filesEmail = emailTypeParts({
  subject: "Photos and files for {invoice_title}",
  placeholders: [
    placeholder("document_title", "Invoice", "What it's called: Tax invoice, Invoice", "Tax invoice"),
    placeholder("invoice_title", "Invoice", "What it's for", "Switchboard upgrade"),
    placeholder("files_link", "Files", "The link to the job's photos and files", "https://grid.example.com/i/abc123"),
    placeholder("files_count", "Files", "How many photos and files", "6"),
    placeholder("sender_name", "Email", "Who sent it", "Jamie Spark"),
    placeholder("sender_email", "Email", "Their email (replies go there)", "jamie@sparks.com.au"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Sent with Xero: the files link in its own email, while Xero sends the invoice",
      isDefault: true,
      subject: "Photos and files for {invoice_title}",
      preheader: "{files_count} photos and files from the job",
      body: [
        part.header(),
        part.text("Hi,"),
        part.text("Your {document_title|lower} for {invoice_title} is on its way in a separate email."),
        ...files(),
        part.text("{sender_name}"),
        part.divider(),
        part.footer(),
      ],
    },
  ],
});

export const filesCodeEmail = emailTypeParts({
  subject: "{code} is your code to open {document_what}",
  placeholders: [
    placeholder("code", "Code", "The 6-digit code", "482913"),
    placeholder("code_minutes", "Code", "How many minutes it works for", "15"),
    placeholder("document_what", "Code", "What it opens: invoice INV-0042", "invoice INV-0042"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "The code in big letters",
      isDefault: true,
      subject: "{code} is your code to open {document_what}",
      preheader: "It works for {code_minutes} minutes",
      body: [
        part.header(),
        part.text("Your code to open {document_what} and its photos and files from {company_name} is:"),
        part.code(),
        part.note("It works for {code_minutes} minutes. If you didn't ask for it, you can ignore this email."),
        part.divider(),
        part.footer(),
      ],
    },
  ],
});
