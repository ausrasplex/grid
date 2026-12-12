// Signature elements (docs/templates-block.md "Signatures").
// - "signature": in document and email templates, where the signature of
//   the person it's from goes (the same as typing {signature}).
// - "signature.drawn": in a signature design, the person's own handwritten
//   signature, drawn on their phone in Profile › My signature.

import type { ElementDef } from "../types";
import { SIGNATURE_TOKEN } from "../signature-rules";

/** What a signature design's elements get as their data. */
export interface SignatureData {
  /** The person's drawn signature as a PNG data: URL, if they have one (and it's them). */
  drawn: string | null;
}

const BOX_STYLE = ["colours", "spacing", "border", "alignment"] as const;

export const signatureElement: ElementDef = {
  type: "signature",
  label: "Signature",
  group: "Text",
  description: "The signature of the person it's from, from Settings › Emails › Signatures",
  icon: "Signature",
  styleGroups: [...BOX_STYLE],
  single: false,
  fields: [
    {
      key: "fallback",
      label: "When there's no signature, show",
      kind: "text",
      hint: "Only when nobody has a signature design. Placeholders work: {sender_name}.",
      default: "{sender_name}",
    },
  ],
  render: ({ values, options, fill }) => {
    // Swapped for the drawn design once the whole page is made (signatures.ts).
    if (values.signature) return <div>{SIGNATURE_TOKEN}</div>;
    const fallback = fill(String(options.fallback ?? "")).trim();
    return fallback ? <p style={{ margin: 0 }}>{fallback}</p> : null;
  },
};

export const drawnSignatureElement: ElementDef<SignatureData> = {
  type: "signature.drawn",
  label: "Drawn signature",
  group: "Person",
  description: "Their handwritten signature, drawn on their phone in Profile › My signature. Left out when they haven't drawn one",
  icon: "PenLine",
  styleGroups: [...BOX_STYLE],
  fields: [{ key: "height", label: "Height", kind: "number", min: 24, max: 160, step: 4, unit: "px", default: 56 }],
  render: ({ data, options, values, preview }) => {
    const height = Number(options.height) || 56;
    if (!data?.drawn) return preview ? <div className="empty-hint" style={{ height: height - 22 }}>Their drawn signature goes here</div> : null;
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={data.drawn} alt={typeof values.person_name === "string" ? `Signed by ${values.person_name}` : "Signature"} height={height} style={{ height, width: "auto", maxWidth: "100%", border: 0, display: "inline-block" }} />;
  },
};
