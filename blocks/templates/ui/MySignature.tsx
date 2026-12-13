"use client";

// Profile › My signature (docs/templates-block.md "Signatures"): draw your
// handwritten signature (it's yours, like the Wallet: no business can draw
// or change it), pick the design you use from the ones you're allowed, and
// your job title and mobile when the business lets you change them.

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Field, PageHeader, Section, api, cn, useAction } from "@grid/ui";

export interface MySignatureJson {
  designs: { id: string; name: string; description: string | null; isDefault: boolean; preview: string | null }[];
  uses: string | null;
  defaultId: string | null;
  details: { jobTitle: string; mobile: string; profilePhone: string; canEdit: boolean };
  hasDrawn: boolean;
}

const INK = "#111827";

/** Where something was drawn, so the saved picture is cropped to the signature with a little room around it. */
interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function DrawPad({ onDone, busy }: { onDone: (dataUrl: string) => void; busy: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const bounds = useRef<Bounds | null>(null);
  const [hasInk, setHasInk] = useState(false);

  const setUp = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext("2d")!;
    context.scale(ratio, ratio);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = INK;
    context.lineWidth = 2.6;
    bounds.current = null;
    setHasInk(false);
  }, []);
  useEffect(() => {
    setUp();
  }, [setUp]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const grow = (x: number, y: number) => {
    const current = bounds.current;
    bounds.current = current ? { left: Math.min(current.left, x), top: Math.min(current.top, y), right: Math.max(current.right, x), bottom: Math.max(current.bottom, y) } : { left: x, top: y, right: x, bottom: y };
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const here = point(event);
    last.current = here;
    const context = event.currentTarget.getContext("2d")!;
    context.beginPath();
    context.arc(here.x, here.y, 1.2, 0, Math.PI * 2);
    context.fillStyle = INK;
    context.fill();
    grow(here.x, here.y);
    setHasInk(true);
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const here = point(event);
    const context = event.currentTarget.getContext("2d")!;
    context.beginPath();
    context.moveTo(last.current.x, last.current.y);
    context.lineTo(here.x, here.y);
    context.stroke();
    last.current = here;
    grow(here.x, here.y);
  };
  const end = () => {
    drawing.current = false;
    last.current = null;
  };

  /** The signature cropped to what was drawn, on a clear background. */
  const cropped = (): string | null => {
    const canvas = canvasRef.current;
    const drawn = bounds.current;
    if (!canvas || !drawn) return null;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const room = 8;
    const left = Math.max(0, Math.floor((drawn.left - room) * ratio));
    const top = Math.max(0, Math.floor((drawn.top - room) * ratio));
    const width = Math.min(canvas.width - left, Math.ceil((drawn.right - drawn.left + room * 2) * ratio));
    const height = Math.min(canvas.height - top, Math.ceil((drawn.bottom - drawn.top + room * 2) * ratio));
    const out = document.createElement("canvas");
    out.width = Math.max(1, width);
    out.height = Math.max(1, height);
    out.getContext("2d")!.drawImage(canvas, left, top, width, height, 0, 0, width, height);
    return out.toDataURL("image/png");
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="paper relative overflow-hidden rounded-lg border bg-card">
        <canvas
          ref={canvasRef}
          aria-label="Draw your signature here"
          className="block h-48 w-full touch-none select-none"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
        />
        {!hasInk && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-gray-400">Sign here with your finger or a stylus</p>}
        <div className="pointer-events-none absolute right-6 bottom-10 left-6 border-b border-dashed border-gray-300" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={setUp} disabled={!hasInk || busy}>
          <Eraser /> Clear
        </Button>
        <Button
          type="button"
          disabled={!hasInk || busy}
          onClick={() => {
            const image = cropped();
            if (image) onDone(image);
          }}
        >
          {busy ? "Saving…" : "Save signature"}
        </Button>
      </div>
    </div>
  );
}

/** A design drawn for me, in a little white frame (no scripts), as tall as the signature. */
function DesignPreview({ html }: { html: string | null }) {
  const [height, setHeight] = useState(120);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const measure = useCallback(() => {
    const body = frameRef.current?.contentDocument?.body;
    if (body?.scrollHeight) setHeight(Math.ceil(body.scrollHeight) + 4);
  }, []);
  // The frame can finish loading before the page is ready to hear about it.
  useEffect(() => {
    measure();
    const timer = setTimeout(measure, 400);
    return () => clearTimeout(timer);
  }, [html, measure]);
  if (!html) return <p className="text-sm text-muted-foreground">Nothing to show: every line in it is empty for you.</p>;
  return (
    <iframe
      ref={frameRef}
      title="Signature preview"
      sandbox="allow-same-origin"
      className="w-full rounded-md border bg-white"
      style={{ height }}
      onLoad={measure}
      srcDoc={`<!doctype html><html><body style="margin:0;padding:14px;background:#fff">${html}</body></html>`}
    />
  );
}

export function MySignature({ initial, initialDrawn, hasBusiness, userId }: { initial: MySignatureJson | null; initialDrawn: string | null; hasBusiness: boolean; userId: string }) {
  const [data, setData] = useState(initial);
  const [drawn, setDrawn] = useState(initialDrawn);
  const [redrawing, setRedrawing] = useState(!initialDrawn);
  const [jobTitle, setJobTitle] = useState(initial?.details.jobTitle ?? "");
  const [mobile, setMobile] = useState(initial?.details.mobile ?? "");
  const drawAction = useAction();
  const pick = useAction();
  const details = useAction();
  const reload = async () => setData(await api<MySignatureJson>("/templates/signatures/mine?previews=1"));

  return (
    <>
      <PageHeader title="My signature" subtitle="Your handwritten signature, and how your signature looks on emails and documents you send." />
      <div className="flex flex-col gap-6">
        <Section title="Drawn signature" description="It's yours: it goes with you, never stays with a business, and only you can draw, change or remove it. It shows where your business's signature design has a Drawn signature.">
          {drawn && !redrawing ? (
            <div className="flex flex-col gap-3">
              <div className="paper flex h-32 items-center justify-center rounded-lg border bg-card p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={drawn} alt="Your signature" className="max-h-full max-w-full" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setRedrawing(true)}>
                  Draw it again
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive"
                  disabled={drawAction.busy}
                  onClick={() =>
                    drawAction.run(async () => {
                      if (!window.confirm("Remove your drawn signature? Emails and documents already sent keep it.")) return;
                      await api("/templates/signatures/drawn", { method: "DELETE" });
                      setDrawn(null);
                      setRedrawing(true);
                      if (hasBusiness) await reload();
                    })
                  }
                >
                  <Trash2 /> Remove
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <DrawPad
                busy={drawAction.busy}
                onDone={(image) =>
                  drawAction.run(async () => {
                    const result = await api<{ image: string | null }>("/templates/signatures/drawn", { method: "PUT", body: { image } });
                    setDrawn(result.image);
                    setRedrawing(false);
                    if (hasBusiness) await reload();
                  })
                }
              />
              {drawn && (
                <Button type="button" variant="ghost" className="self-start" onClick={() => setRedrawing(false)}>
                  Keep the one I have
                </Button>
              )}
            </div>
          )}
          <Alert variant="error">{drawAction.error}</Alert>
        </Section>

        {hasBusiness && data && (
          <>
            <Section title="The signature I use" description="From the designs your business lets you use. You can still pick another when you send something.">
              {!data.designs.length ? (
                <Alert>Your business hasn&apos;t given you a signature design yet. Ask the Owner (Settings › Emails › Signatures).</Alert>
              ) : (
                <fieldset className="flex flex-col gap-3">
                  <legend className="sr-only">The signature I use</legend>
                  {data.designs.map((design) => (
                    <label key={design.id} className={cn("flex cursor-pointer flex-col gap-2 rounded-lg border p-3", data.uses === design.id && "border-primary bg-primary/10")}>
                      <span className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="design"
                          className="size-4 accent-[var(--color-primary)]"
                          checked={data.uses === design.id}
                          disabled={pick.busy}
                          onChange={() => pick.run(async () => setData(await api<MySignatureJson>("/templates/signatures/mine", { method: "PUT", body: { templateId: design.id } })))}
                        />
                        <span className="font-medium">{design.name}</span>
                        {design.isDefault && <Badge variant="secondary">Your Default</Badge>}
                      </span>
                      {design.description && <span className="text-sm text-muted-foreground">{design.description}</span>}
                      <DesignPreview html={design.preview} />
                    </label>
                  ))}
                </fieldset>
              )}
              <Alert variant="error">{pick.error}</Alert>
            </Section>

            <Section title="My details" description={data.details.canEdit ? "What fills in your signature in this business. An empty mobile uses the phone on your Profile." : "Set by the Owner in Settings › Emails › Signatures."}>
              {data.details.canEdit ? (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void details.run(async () => {
                      await api(`/templates/signatures/people/${userId}`, { method: "PUT", body: { jobTitle, mobile } });
                      await reload();
                    });
                  }}
                >
                  <Field label="Job title" value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} placeholder="e.g. Electrician" />
                  <Field label="Mobile" inputMode="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} placeholder={data.details.profilePhone || "0412 345 678"} />
                  <Button type="submit" className="self-start" disabled={details.busy}>
                    {details.busy ? "Saving…" : "Save details"}
                  </Button>
                  <Alert variant="error">{details.error}</Alert>
                </form>
              ) : (
                <p className="text-sm">{[data.details.jobTitle, data.details.mobile || data.details.profilePhone].filter(Boolean).join(" · ") || "No details yet."}</p>
              )}
            </Section>
          </>
        )}
      </div>
    </>
  );
}
