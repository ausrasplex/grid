"use client";

// The Signature picker on a Send screen (docs/templates-block.md
// "Signatures"): when someone is allowed more than one signature design,
// they can use a different one just for this email (e.g. the short one).
// It only shows when the email's template or the typed message uses
// {signature}. Also warns when both do, so it isn't sent twice.
//
//   <SignaturePicker emailType="quotes.sentEmail" message={message} value={designId} onChange={setDesignId} />
//
// The Send route takes the picked id as `signatureDesignId` and puts it on
// the mail: `signature: { userId: ctx.userId, designId }`.

import { useEffect, useState } from "react";
import { Label, NativeSelect, api } from "@grid/ui";

interface Mine {
  designs: { id: string; name: string; isDefault: boolean }[];
  uses: string | null;
  templateShowsSignature: boolean;
}

const asks = (text: string) => /\{signature[|}]/.test(text);

export function SignaturePicker({ emailType, message, value, onChange }: { emailType: string; message: string; value: string | null; onChange: (designId: string | null) => void }) {
  const [mine, setMine] = useState<Mine | null>(null);
  useEffect(() => {
    let current = true;
    api<Mine>(`/templates/signatures/mine?emailType=${encodeURIComponent(emailType)}`)
      .then((result) => current && setMine(result))
      .catch(() => current && setMine(null));
    return () => {
      current = false;
    };
  }, [emailType]);
  if (!mine) return null;
  const typed = asks(message);
  const used = mine.templateShowsSignature || typed;
  return (
    <div className="flex flex-col gap-1.5">
      {used && mine.designs.length > 1 && (
        <>
          <Label htmlFor={`signature-${emailType}`}>Signature</Label>
          <NativeSelect
            id={`signature-${emailType}`}
            value={value ?? ""}
            onChange={(event) => onChange(event.target.value || null)}
            options={[
              { value: "", label: `My usual (${mine.designs.find((design) => design.id === mine.uses)?.name ?? "Default"})` },
              ...mine.designs.filter((design) => design.id !== mine.uses).map((design) => ({ value: design.id, label: `${design.name}, just for this email` })),
            ]}
          />
        </>
      )}
      {typed && mine.templateShowsSignature && <p className="text-sm text-warning">Your signature is already in this email. Take {"{signature}"} out of the message so it isn&apos;t there twice.</p>}
    </div>
  );
}
