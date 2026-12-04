"use client";

// Fit a photo to the card: after taking or picking a photo of a card, drag it
// into the card-shaped frame, zoom, straighten (a few degrees either way) or
// turn it a quarter. Saves just the card, at 1712 × 1080 (card shape, sharp
// on any screen), so the Wallet can show the photo as the card.
// "Use whole photo" skips this and keeps the photo as it was taken.

import { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { Button, FormActions, Sheet, SheetContent } from "@grid/ui";

/** What's saved: twice the drawn card's size (85.6 × 54 mm ×20). */
const OUTPUT_WIDTH = 1712;
const OUTPUT_HEIGHT = 1080;

interface Placement {
  /** How far the photo has been dragged from the middle, in saved-picture pixels. */
  offsetX: number;
  offsetY: number;
  /** 1 = the photo just covers the card. */
  zoom: number;
  /** Straighten, in degrees. */
  tilt: number;
  /** Quarter turns, 0–3. */
  quarterTurns: number;
}

const START: Placement = { offsetX: 0, offsetY: 0, zoom: 1, tilt: 0, quarterTurns: 0 };

/** Draws the photo where it's been placed, filling the card. */
function drawCard(canvas: HTMLCanvasElement, photo: HTMLImageElement, placement: Placement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const turnedSideways = placement.quarterTurns % 2 === 1;
  const photoWidth = turnedSideways ? photo.naturalHeight : photo.naturalWidth;
  const photoHeight = turnedSideways ? photo.naturalWidth : photo.naturalHeight;
  // Big enough to cover the card, then the chosen zoom.
  const coverScale = Math.max(OUTPUT_WIDTH / photoWidth, OUTPUT_HEIGHT / photoHeight);
  context.save();
  context.fillStyle = "#111317";
  context.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  context.translate(OUTPUT_WIDTH / 2 + placement.offsetX, OUTPUT_HEIGHT / 2 + placement.offsetY);
  context.rotate(((placement.quarterTurns * 90 + placement.tilt) * Math.PI) / 180);
  context.scale(coverScale * placement.zoom, coverScale * placement.zoom);
  context.drawImage(photo, -photo.naturalWidth / 2, -photo.naturalHeight / 2);
  context.restore();
}

export function CardCropper({ file, label, onDone, onWholePhoto, onCancel }: { file: File; label: string; onDone: (cropped: File) => void; onWholePhoto: () => void; onCancel: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [placement, setPlacement] = useState<Placement>(START);
  const [failed, setFailed] = useState(false);
  const dragStart = useRef<{ pointerX: number; pointerY: number; offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    const address = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => setPhoto(image);
    image.onerror = () => setFailed(true);
    image.src = address;
    return () => URL.revokeObjectURL(address);
  }, [file]);

  useEffect(() => {
    if (photo && canvasRef.current) drawCard(canvasRef.current, photo, placement);
  }, [photo, placement]);

  /** Screen pixels → saved-picture pixels (the frame is drawn smaller than it's saved). */
  const toPicturePixels = (screenPixels: number) => {
    const frame = canvasRef.current?.getBoundingClientRect();
    return frame?.width ? (screenPixels * OUTPUT_WIDTH) / frame.width : screenPixels;
  };

  const save = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) return setFailed(true);
        const name = `${file.name.replace(/\.[^.]+$/, "") || "card"}-card.jpg`;
        onDone(new File([blob], name, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  };

  return (
    <Sheet open onOpenChange={(value) => !value && onCancel()}>
      <SheetContent title={`Fit the ${label.toLowerCase()}`} description="Drag the photo so the card fills the frame. Zoom in and straighten it if you need to.">
        <div className="flex flex-col gap-4 px-2">
          {failed ? (
            <p className="text-sm text-destructive">Couldn&apos;t open that photo here. Use whole photo to keep it as it is.</p>
          ) : (
            <canvas
              ref={canvasRef}
              width={OUTPUT_WIDTH}
              height={OUTPUT_HEIGHT}
              className="mx-auto aspect-[1.6] w-full max-w-md cursor-grab touch-none rounded-[4%/6.3%] bg-muted shadow-md ring-2 ring-primary active:cursor-grabbing"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                dragStart.current = { pointerX: event.clientX, pointerY: event.clientY, offsetX: placement.offsetX, offsetY: placement.offsetY };
              }}
              onPointerMove={(event) => {
                const start = dragStart.current;
                if (!start) return;
                setPlacement((current) => ({
                  ...current,
                  offsetX: start.offsetX + toPicturePixels(event.clientX - start.pointerX),
                  offsetY: start.offsetY + toPicturePixels(event.clientY - start.pointerY),
                }));
              }}
              onPointerUp={() => (dragStart.current = null)}
              onPointerCancel={() => (dragStart.current = null)}
              onWheel={(event) => setPlacement((current) => ({ ...current, zoom: Math.min(4, Math.max(1, current.zoom - event.deltaY / 500)) }))}
            />
          )}
          <label className="flex flex-col gap-1 text-sm font-medium">
            Zoom
            <input type="range" min={1} max={4} step={0.01} value={placement.zoom} onChange={(event) => setPlacement((current) => ({ ...current, zoom: Number(event.target.value) }))} className="h-touch accent-[var(--color-primary)]" />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Straighten {placement.tilt ? `(${placement.tilt > 0 ? "+" : ""}${placement.tilt.toFixed(1)}°)` : ""}
            <input type="range" min={-15} max={15} step={0.1} value={placement.tilt} onChange={(event) => setPlacement((current) => ({ ...current, tilt: Number(event.target.value) }))} className="h-touch accent-[var(--color-primary)]" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setPlacement((current) => ({ ...current, quarterTurns: (current.quarterTurns + 1) % 4, offsetX: 0, offsetY: 0 }))}>
              <RotateCw /> Turn
            </Button>
            <Button type="button" variant="ghost" onClick={() => setPlacement(START)}>
              Start again
            </Button>
          </div>
          <FormActions>
            <Button type="button" variant="outline" size="lg" onClick={onWholePhoto}>
              Use whole photo
            </Button>
            <Button type="button" size="lg" disabled={!photo || failed} onClick={save}>
              Use this
            </Button>
          </FormActions>
        </div>
      </SheetContent>
    </Sheet>
  );
}
