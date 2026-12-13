import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "templates",
  name: "Document templates",
  version: "1.0.0",
  description: "Your logo, colour and business details on quotes, reports and the emails clients get, and turning documents into PDFs. Part of the core.",
  required: true,
  dependsOn: ["companies"],
  permissions: [
    { key: "templates.theme.manage", label: "Change branding on documents", description: "Logo, colour and the business details printed on quotes and reports" },
    { key: "templates.view", label: "See document templates", description: "Look at templates and preview them with sample details" },
    { key: "templates.manage", label: "Change document and email templates", description: "Design, save and choose the default templates for quotes, other documents and the emails clients get" },
  ],
  grants: {
    FOREMAN: ["templates.view"],
  },
  menus: [
    {
      id: "templates.branding",
      group: "Clients & quotes",
      keywords: ["logo", "colours", "letterhead", "PDF"],
      slot: "settings.company",
      label: "Branding",
      icon: "file",
      href: "/templates/branding",
      permission: "templates.theme.manage",
      order: 40,
    },
    {
      id: "templates.documents",
      group: "Clients & quotes",
      keywords: ["PDF", "layout", "quote template", "invoice template", "receipt", "report"],
      slot: "settings.company",
      label: "Document templates",
      icon: "file",
      href: "/templates/documents",
      permission: "templates.view",
      activeFor: ["/templates/documents"],
      order: 41,
    },
    // Settings › Emails (Dec 2026): Email templates, Signatures and Email tracking (the sending Block's).
    {
      id: "templates.emails",
      group: "Emails",
      keywords: ["email", "email template", "branding", "logo", "quote email", "invoice email", "receipt email", "reminder"],
      slot: "settings.company",
      label: "Email templates",
      icon: "mail",
      href: "/templates/emails",
      permission: "templates.view",
      activeFor: ["/templates/emails"],
      order: 42,
    },
    {
      id: "templates.signatures",
      group: "Emails",
      keywords: ["signature", "email signature", "sign-off", "job title", "mobile", "drawn signature"],
      slot: "settings.company",
      label: "Signatures",
      icon: "signature",
      href: "/templates/signatures",
      permission: "templates.view",
      activeFor: ["/templates/signatures"],
      order: 43,
    },
    // Each person's own (Settings › You): their drawn signature and the design they use.
    { id: "templates.mySignature", keywords: ["signature", "draw", "handwritten", "sign"], slot: "settings.user", label: "My signature", icon: "signature", href: "/templates/my-signature", order: 35 },
  ],
  // Signature designs (docs/templates-block.md "Signatures"): made in the email editor, listed in Settings › Emails › Signatures.
  documentTypes: [{ id: "templates.signature", name: "Signature", kind: "signature", load: async () => (await import("./signatures")).signatureType }],
  routes: async () => (await import("./routes")).routes,
  // Recently deleted running out (none here), and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeCompany: purge.purgeCompany };
  },
  // The logo, and pictures used in templates.
  fileAccess: async () => {
    const [{ canReadLogo }, { canReadTemplatePicture }] = await Promise.all([import("./service"), import("./documents")]);
    return async (ctx, fileId) => (await canReadLogo(ctx, fileId)) || (await canReadTemplatePicture(ctx, fileId));
  },
});
