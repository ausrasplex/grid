"use client";

// The QR tag on a tool's page: the code to scan, the code to type in when a
// camera won't read the sticker, and Print tag. Anyone else who scans it
// sees "This belongs to…" (Tag settings say what it shows).
import { useState } from "react";
import { Printer, Settings } from "lucide-react";
import { Button, Section, buttonVariants, cn } from "@grid/ui";
import { PrintTagsSheet } from "./PrintTagsSheet";

export function TagCard({ assetId, number, tagCode, qr }: { assetId: string; number: number; tagCode: string; qr: string | null }) {
  const [printing, setPrinting] = useState(false);
  return (
    <Section title="Tag" description="Scan it with any phone camera: it opens this page for you. Anyone else sees who it belongs to.">
      <div className="flex items-center gap-4">
        {qr && <div className="paper size-28 shrink-0 rounded-lg bg-white p-2 [&_svg]:size-full" aria-label={`QR tag for Tool No. ${number}`} role="img" dangerouslySetInnerHTML={{ __html: qr }} />}
        <div className="flex min-w-0 flex-col gap-2">
          <p className="font-mono text-sm font-semibold tracking-wide break-all">{tagCode}</p>
          <p className="text-sm text-muted-foreground">The code to type in when a camera won&apos;t read the sticker.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPrinting(true)}>
              <Printer /> Print tag
            </Button>
            <a href="/my-assets/settings" className={cn(buttonVariants({ variant: "ghost" }))}>
              <Settings /> What others see
            </a>
          </div>
        </div>
      </div>
      {printing && <PrintTagsSheet assetIds={[assetId]} onClose={() => setPrinting(false)} />}
    </Section>
  );
}
