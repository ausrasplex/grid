"use client";

// Page art in the editor's page settings (docs/templates-block.md "Page
// art"): waves and bands drawn by Grid in your colours, or your own
// pictures (PNG, JPEG, WebP or SVG), pinned to the paper's edge.

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, Label, NativeSelect } from "@grid/ui";
import { ART_FIELDS, MAX_ART, newArt } from "../art";
import { newId } from "../content";
import type { PageArt } from "../types";
import { ColourField, ImageField, type Palette } from "./fields";

const PLACE_WORDS: Record<string, string> = { top: "Top", bottom: "Bottom", left: "Left side", right: "Right side", full: "Whole page" };
const KIND_WORDS = Object.fromEntries(ART_FIELDS.kind.map((choice) => [choice.value, choice.label]));

function Pick({ label, value, options, onPick }: { label: string; value: string; options: { value: string; label: string }[]; onPick: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <NativeSelect value={value} onChange={(event) => onPick(event.target.value)} options={options} />
    </div>
  );
}

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (value: number) => void }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      <span className="flex justify-between">
        {label}
        <span className="text-muted-foreground tabular-nums">
          {value}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="h-touch accent-primary" />
    </label>
  );
}

export function PageArtOptions({ art, onChange, palette, hasLogo }: { art: PageArt[]; onChange: (art: PageArt[]) => void; palette: Palette; hasLogo: boolean }) {
  const change = (id: string, next: Partial<PageArt>) => onChange(art.map((piece) => (piece.id === id ? { ...piece, ...next } : piece)));
  const move = (index: number, by: number) => {
    const list = [...art];
    const [piece] = list.splice(index, 1);
    list.splice(index + by, 0, piece!);
    onChange(list);
  };

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Page art</h3>
      <p className="text-xs text-muted-foreground">
        Waves, bands and pictures out to the edge of the paper, like your website. The live preview shows them roughly; PDF preview shows exactly where they land on each page.
      </p>
      {art.map((piece, index) => (
        <div key={piece.id} className="flex flex-col gap-3 rounded-lg bg-muted p-3">
          <div className="flex items-center gap-1">
            <span className="flex-1 text-sm font-semibold">
              {KIND_WORDS[piece.kind] ?? "Art"} · {PLACE_WORDS[piece.place] ?? ""}
            </span>
            <Button type="button" size="sm" variant="ghost" className="size-9 px-0" aria-label="Draw it earlier (under the others)" disabled={index === 0} onClick={() => move(index, -1)}>
              <ArrowUp />
            </Button>
            <Button type="button" size="sm" variant="ghost" className="size-9 px-0" aria-label="Draw it later (over the others)" disabled={index === art.length - 1} onClick={() => move(index, 1)}>
              <ArrowDown />
            </Button>
            <Button type="button" size="sm" variant="ghost" className="size-9 px-0" aria-label="Take this art off" onClick={() => onChange(art.filter((other) => other.id !== piece.id))}>
              <Trash2 />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Pick label="What" value={piece.kind} options={ART_FIELDS.kind} onPick={(kind) => change(piece.id, { kind, fit: kind === "picture" ? "cover" : "stretch" })} />
            <Pick label="Where" value={piece.place} options={ART_FIELDS.place} onPick={(place) => change(piece.id, { place })} />
            <Pick label="Pages" value={piece.pages} options={ART_FIELDS.pages} onPick={(pages) => change(piece.id, { pages })} />
            <Pick label="Flip" value={piece.flip} options={ART_FIELDS.flip} onPick={(flip) => change(piece.id, { flip })} />
          </div>
          {piece.kind === "picture" ? (
            <>
              <ImageField label="Picture" value={piece.image} onChange={(image) => change(piece.id, { image })} hasLogo={hasLogo} />
              <Pick label="Fit" value={piece.fit} options={ART_FIELDS.fit} onPick={(fit) => change(piece.id, { fit })} />
            </>
          ) : (
            <>
              <ColourField label="Colour" value={piece.colour} onChange={(colour) => change(piece.id, { colour: colour || "theme:accent" })} palette={palette} inheritLabel="Accent" />
              {piece.kind === "waves" && <ColourField label="Back wave colour" value={piece.colour2} onChange={(colour2) => change(piece.id, { colour2: colour2 || "theme:light" })} palette={palette} inheritLabel="Light grey" />}
            </>
          )}
          {piece.place !== "full" && <Slider label={piece.place === "left" || piece.place === "right" ? "Width" : "Height"} value={piece.size} min={3} max={150} step={1} unit=" mm" onChange={(size) => change(piece.id, { size })} />}
          <Slider label="Strength" value={piece.opacity} min={10} max={100} step={5} unit="%" onChange={(opacity) => change(piece.id, { opacity })} />
          <Pick label="Layer" value={piece.layer} options={ART_FIELDS.layer} onPick={(layer) => change(piece.id, { layer })} />
          {piece.place !== "full" && (
            <label className="flex min-h-touch items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 accent-primary" checked={piece.keepClear} onChange={(event) => change(piece.id, { keepClear: event.target.checked })} />
              <span>
                Keep the text clear of it
                <span className="block text-xs text-muted-foreground">Makes that margin deeper on every page.</span>
              </span>
            </label>
          )}
        </div>
      ))}
      {art.length < MAX_ART && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onChange([...art, newArt(newId(), art.some((piece) => piece.place === "top") ? { place: "bottom", size: 22, flip: "horizontal" } : {})])}>
            <Plus /> Add a wave
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange([...art, newArt(newId(), { kind: "picture", fit: "cover", place: "top", size: 40 })])}>
            <Plus /> Add a picture
          </Button>
        </div>
      )}
    </section>
  );
}
