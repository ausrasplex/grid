// Quote emails a business can design in Settings › Email templates
// (docs/templates-block.md "Email templates"). Each send passes these
// placeholders' values; the subject and words the send writes itself stay
// as the fallback.

import { clientEmailPlaceholders, emailStarter as part, emailTypeParts, placeholder } from "@grid/block-templates/email-types";

const QUOTE_PLACEHOLDERS = [
  placeholder("document_title", "Quote", "What it's called: Quote, Estimate, Tender", "Quote"),
  placeholder("quote_number", "Quote", "The quote's number", "Q-1040"),
  placeholder("quote_title", "Quote", "What it's for", "Switchboard upgrade"),
  placeholder("quote_total", "Quote", "The total, with tax", "$1,980.00"),
  placeholder("tax_name", "Quote", "The tax's name: GST", "GST"),
];

export const sentEmail = emailTypeParts({
  subject: "{document_title} {quote_number}: {quote_title}",
  placeholders: [
    ...clientEmailPlaceholders("Please find attached our quote for Switchboard upgrade."),
    ...QUOTE_PLACEHOLDERS,
    placeholder("valid_until", "Quote", "The last day it can be accepted", "31 Dec 2026"),
    placeholder("revision", "Quote", "Which version this is: A, B, C", "A"),
    placeholder("view_link", "Quote", "The link to view, accept and sign it online (empty when online accepting is off)", "https://grid.example.com/q/abc123"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Your header, the total in a box and a button to accept online",
      isDefault: true,
      subject: "{document_title} {quote_number}: {quote_title}",
      preheader: "{quote_total} incl. {tax_name}, valid until {valid_until}",
      body: [
        part.header(),
        part.text("Hi {client_first_name|there},"),
        part.message(),
        part.details("Total: {quote_total} incl. {tax_name}\nValid until: {valid_until}\n{document_title}: {quote_number}"),
        part.button("View, accept and sign online", "{view_link}", "view_link"),
        part.text("Reply to this email with any questions."),
        part.signature(),
        part.divider(),
        part.footer(),
      ],
    },
    {
      key: "bold",
      name: "Big and bold",
      description: "Centred logo, a big heading and a big button",
      subject: "Your {document_title|lower} from {company_name}: {quote_title}",
      preheader: "{quote_total} incl. {tax_name}",
      body: [
        part.header({ layout: "centred", logoSize: "large", rule: false }),
        { ...part.heading("Your {document_title|lower} is ready", "1"), style: { align: "center", spaceBelow: 6 } },
        { ...part.text("{quote_title}"), style: { align: "center", textColor: "theme:muted", spaceBelow: 18 } },
        part.text("Hi {client_first_name|there},"),
        part.message(),
        part.details("Total: {quote_total} incl. {tax_name}\nValid until: {valid_until}"),
        { ...part.button("View and accept", "{view_link}", "view_link"), options: { label: "View and accept", link: "{view_link}", look: "filled", size: "large", fullWidth: true }, style: { align: "center", spaceBelow: 20 } },
        part.text("Thanks,"),
        part.signature(),
        part.divider(),
        { ...part.footer(), style: { textColor: "theme:muted", align: "center" } },
      ],
    },
  ],
});

export const signedEmail = emailTypeParts({
  subject: "Signed: {document_title} {quote_number} from {company_name}",
  placeholders: [
    placeholder("client_first_name", "Client", "The signer's first name", "Sam"),
    placeholder("signer_name", "Client", "Who signed it", "Sam Taylor"),
    ...QUOTE_PLACEHOLDERS.filter((item) => item.name !== "quote_total"),
    placeholder("quote_total", "Quote", "The total they accepted, with the extras they chose", "$1,980.00"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "Thanks, what they accepted, and their signed copy attached",
      isDefault: true,
      subject: "Signed: {document_title} {quote_number} from {company_name}",
      preheader: "Your signed copy is attached",
      body: [
        part.header(),
        part.text("Hi {client_first_name|there},"),
        part.text("Thanks for accepting {document_title|lower} {quote_number} ({quote_title}). Your signed copy is attached."),
        part.details("Accepted: {quote_total} incl. {tax_name}\nSigned by: {signer_name}"),
        part.text("{company_name} will be in touch about the next steps."),
        part.divider(),
        part.footer(),
      ],
    },
  ],
});

/** The 6-digit code to sign a quote online (sent by Signatures for the quote's signing link). */
export const codeEmail = emailTypeParts({
  subject: "{code} is your code to sign {document_what}",
  placeholders: [
    placeholder("code", "Code", "The 6-digit code", "482913"),
    placeholder("code_minutes", "Code", "How many minutes it works for", "15"),
    placeholder("document_what", "Code", "What it's for: quote Q-1040", "quote Q-1040"),
  ],
  starters: [
    {
      key: "standard",
      name: "Standard",
      description: "The code in big letters",
      isDefault: true,
      subject: "{code} is your code to sign {document_what}",
      preheader: "It works for {code_minutes} minutes",
      body: [
        part.header(),
        part.text("Your code to sign {document_what} from {company_name} is:"),
        part.code(),
        part.note("It works for {code_minutes} minutes. If you didn't ask for it, you can ignore this email."),
        part.divider(),
        part.footer(),
      ],
    },
  ],
});
