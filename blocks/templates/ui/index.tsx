// Templates pages:
//   /templates/branding          Settings › Branding (logo, colour, details)
//   /templates/documents         Settings › Document templates (the list)
//   /templates/documents/<id>    the template editor
//   /templates/emails            Settings › Email templates (the emails clients get)
//   /templates/emails/<id>       the same editor, for an email
//   /templates/signatures        Settings › Emails › Signatures (designs, who uses them, team details)
//   /templates/signatures/<id>   the same editor, for a signature design
//   /templates/my-signature      Profile › My signature (drawn signature, the design I use)
import { type BlockPages } from "@grid/ui";
import { redirect } from "next/navigation";
import { can, type RequestContext } from "@grid/core";
import { editorKit, getTemplate, listTemplates, typeParts, type TemplateKind } from "../documents";
import { getTheme, themeFor } from "../service";
import { SIGNATURE_DOC_TYPE } from "../signature-rules";
import { getDrawnSignature, mySignature, signaturesOverview } from "../signatures";
import { MySignature, type MySignatureJson } from "./MySignature";
import { SignaturesSettings, type SignaturesJson } from "./SignaturesSettings";
import { Branding } from "./Branding";
import { TemplateEditor, type KitJson, type TemplateJson } from "./TemplateEditor";
import { TemplatesList, type StarterJson, type TemplateGroupJson } from "./TemplatesList";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

async function templatesPage(ctx: RequestContext, id: string | undefined, kind: TemplateKind) {
  if (!can(ctx, "templates.view")) return <p>You can&apos;t see {kind === "email" ? "email templates" : kind === "signature" ? "signatures" : "document templates"} in this business.</p>;
  if (id) {
    const template = await getTemplate(ctx, id);
    const [kit, theme] = await Promise.all([editorKit(ctx, template.docType), themeFor(ctx.companyId!)]);
    // An email opened from Document templates (or the other way) goes to its own list's address.
    if (kit.kind !== kind) redirect(`/templates/${kit.kind === "email" ? "emails" : kit.kind === "signature" ? "signatures" : "documents"}/${id}`);
    return (
      <TemplateEditor
        key={template.id}
        initial={json<TemplateJson>(template)}
        kit={json<KitJson>(kit)}
        palette={{ accent: theme.accentColor, text: "#111827", muted: "#6b7280" }}
        hasLogo={!!theme.logoFileId}
        canManage={can(ctx, "templates.manage")}
      />
    );
  }
  if (kind === "signature") {
    const starters = (await typeParts(SIGNATURE_DOC_TYPE)).starters.map((starter) => ({ key: starter.key, name: starter.name, description: starter.description }));
    return <SignaturesSettings initial={json<SignaturesJson>(await signaturesOverview(ctx))} starters={starters} canManage={can(ctx, "templates.manage")} />;
  }
  const groups = await listTemplates(ctx, kind);
  const starters: Record<string, StarterJson[]> = {};
  for (const group of groups) starters[group.id] = (await typeParts(group.id)).starters.map((starter) => ({ key: starter.key, name: starter.name, description: starter.description }));
  return <TemplatesList initial={json<TemplateGroupJson[]>(groups)} starters={starters} canManage={can(ctx, "templates.manage")} kind={kind} />;
}

export const pages: BlockPages = {
  branding: async ({ ctx }) => {
    if (!can(ctx, "templates.theme.manage")) return <p>Only the Owner can change branding.</p>;
    return <Branding initial={await getTheme(ctx)} />;
  },
  documents: async ({ ctx, params: [id] }) => templatesPage(ctx, id, "document"),
  emails: async ({ ctx, params: [id] }) => templatesPage(ctx, id, "email"),
  signatures: async ({ ctx, params: [id] }) => templatesPage(ctx, id, "signature"),
  "my-signature": async ({ ctx }) => {
    const drawn = await getDrawnSignature(ctx);
    const mine = ctx.companyId ? json<MySignatureJson>(await mySignature(ctx, { drawPreviews: true })) : null;
    return <MySignature initial={mine} initialDrawn={drawn.image} hasBusiness={!!ctx.companyId} userId={ctx.userId} />;
  },
};
