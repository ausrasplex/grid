"use client";

// Choosing a font in the template editor (docs/templates-block.md "Fonts"):
// three groups in one sheet.
//
//   Default     Grid's own fonts, and any put in the fonts folder (appdata/grid/fonts)
//   Downloaded  Google Fonts already on the server, for every business on it
//   Google      everything else on Google Fonts; picking one downloads it
//
// Each font is shown in itself: downloaded and folder fonts from the
// server, Google's from Google (just the letters of its name).

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronRight, Download, Loader2, Search, Trash2 } from "lucide-react";
import { Alert, Button, Input, Label, Sheet, SheetContent, api, cn, useAction } from "@grid/ui";
import { FONT_CATEGORIES, fontLabel } from "../fonts-rules";

/** What the font picker needs from the editor around it. */
export const FontContext = createContext<{ kind: "document" | "email"; canManage: boolean }>({ kind: "document", canManage: false });

interface FontChoice {
  value: string;
  label: string;
  category: string;
  stack: string;
  id?: string;
  bytes?: number;
}
interface FontList {
  defaults: FontChoice[];
  downloaded: FontChoice[];
  /** Where to put your own fonts. */
  folder: string;
}
interface GoogleFamily {
  family: string;
  category: string;
  styles: string[];
  popularity: number;
}

// One copy of each list for the whole editor.
let fontList: Promise<FontList> | null = null;
let googleList: Promise<{ families: GoogleFamily[]; reachable: boolean }> | null = null;
const loadFonts = (fresh = false) => (fresh || !fontList ? (fontList = api<FontList>("/templates/fonts")) : fontList);
const loadGoogle = () => (googleList ??= api<{ families: GoogleFamily[]; reachable: boolean }>("/templates/fonts/google").catch((error) => {
  googleList = null;
  throw error;
}));

function useFontList(): [FontList | null, () => void] {
  const [list, setList] = useState<FontList | null>(null);
  useEffect(() => {
    let current = true;
    loadFonts()
      .then((loaded) => current && setList(loaded))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);
  const reload = () => {
    loadFonts(true)
      .then(setList)
      .catch(() => undefined);
  };
  return [list, reload];
}

/** The name a font is previewed under, so it never clashes with the app's own fonts. */
const previewFamily = (value: string) => `Grid preview ${value.replace(/[^A-Za-z0-9 ]/g, " ")}`;

/** @font-face rules for previewing server fonts (downloaded and folder), one file each. */
function PreviewFaces({ fonts }: { fonts: FontChoice[] }) {
  const css = fonts
    .filter((font) => font.value.includes(":"))
    .map((font) => `@font-face { font-family: "${previewFamily(font.value)}"; src: url("/api/templates/fonts/preview?font=${encodeURIComponent(font.value)}"); font-display: swap; }`)
    .join("\n");
  return css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null;
}

const previewStack = (font: FontChoice) => (font.value.includes(":") ? `"${previewFamily(font.value)}", ${font.stack}` : font.stack);

/** Google's letters for one family's name only: a few kilobytes each. */
function GooglePreview({ families }: { families: string[] }) {
  useEffect(() => {
    const links = families.map((family) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}&text=${encodeURIComponent(family)}&display=swap`;
      document.head.appendChild(link);
      return link;
    });
    return () => links.forEach((link) => link.remove());
  }, [families]);
  return null;
}

const sizeText = (bytes = 0) => (bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);
const PAGE = 60;

export function FontField({
  label,
  value,
  onChange,
  inheritLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** "Template's font": the choice that means "the same as around it" (""). */
  inheritLabel?: string;
}) {
  const { kind, canManage } = useContext(FontContext);
  const [open, setOpen] = useState(false);
  const [list, reload] = useFontList();
  const [google, setGoogle] = useState<{ families: GoogleFamily[]; reachable: boolean } | null>(null);
  const [googleError, setGoogleError] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("");
  const [shownCount, setShownCount] = useState(PAGE);
  const [busyFamily, setBusyFamily] = useState<string | null>(null);
  const action = useAction();

  useEffect(() => {
    if (!open || google) return;
    loadGoogle()
      .then(setGoogle)
      .catch(() => setGoogleError(true));
  }, [open, google]);
  useEffect(() => setShownCount(PAGE), [search, category]);

  const all = useMemo(() => [...(list?.defaults ?? []), ...(list?.downloaded ?? [])], [list]);
  const current = all.find((font) => font.value === value);
  const words = search.trim().toLowerCase();
  const matches = (name: string, fontCategory: string) => (!words || name.toLowerCase().includes(words)) && (!category || fontCategory === category);
  // Default fonts have no Google kind, so they show when no kind is picked.
  const defaults = category ? [] : (list?.defaults ?? []).filter((font) => !words || font.label.toLowerCase().includes(words));
  const downloaded = (list?.downloaded ?? []).filter((font) => matches(font.label, font.category));
  const downloadedNames = useMemo(() => new Set((list?.downloaded ?? []).map((font) => font.label)), [list]);
  const googleMatches = useMemo(
    () => (google?.families ?? []).filter((family) => !downloadedNames.has(family.family) && (!words || family.family.toLowerCase().includes(words)) && (!category || family.category === category)),
    [google, downloadedNames, words, category],
  );
  const googleShown = googleMatches.slice(0, shownCount);
  const googleNames = useMemo(() => googleShown.map((family) => family.family), [googleShown]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  const download = (family: string) =>
    action.run(async () => {
      setBusyFamily(family);
      try {
        const result = await api<{ value: string }>("/templates/fonts/google", { method: "POST", body: { family } });
        reload();
        pick(result.value);
      } finally {
        setBusyFamily(null);
      }
    });
  const remove = (font: FontChoice) =>
    action.run(async () => {
      if (!window.confirm(`Remove ${font.label} from the server? Templates in every business on this server would have to download it again to use it.`)) return;
      await api(`/templates/fonts/${font.id}`, { method: "DELETE" });
      reload();
    });

  const shownLabel = value === "" && inheritLabel ? inheritLabel : (current?.label ?? fontLabel(value));
  const Row = ({ font, chosen, onPick, extra }: { font: FontChoice; chosen: boolean; onPick: () => void; extra?: ReactNode }) => (
    <li className="flex items-center gap-1">
      <button type="button" onClick={onPick} className={cn("flex min-h-touch flex-1 items-center gap-3 rounded-lg px-2 text-left hover:bg-hover", chosen && "bg-muted")}>
        <span className="flex-1 truncate text-lg" style={{ fontFamily: previewStack(font) }}>
          {font.label}
        </span>
        {chosen && <Check className="size-4 shrink-0 text-primary" aria-label="Chosen" />}
      </button>
      {extra}
    </li>
  );

  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {list && <PreviewFaces fonts={all} />}
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-touch items-center justify-between gap-2 rounded-lg border bg-background px-3 text-left hover:bg-hover">
        <span className="truncate text-base" style={{ fontFamily: current && !(value === "" && inheritLabel) ? previewStack(current) : undefined }}>
          {shownLabel}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" title={label} description="Default fonts, fonts already downloaded to this server, and all of Google Fonts.">
          <div className="flex flex-col gap-3 px-2 pb-6">
            {open && googleNames.length > 0 && <GooglePreview families={googleNames} />}
            {kind === "email" && (
              <Alert>Gmail and Outlook show their own font instead. Apple Mail and iPhones show Google Fonts; a font from the fonts folder only shows if the reader has it on their device too.</Alert>
            )}
            <Alert variant="error">{action.error}</Alert>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search fonts" className="pl-9" aria-label="Search fonts" />
            </div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind of font">
              {["", ...FONT_CATEGORIES].map((name) => (
                <button
                  key={name || "all"}
                  type="button"
                  role="radio"
                  aria-checked={category === name}
                  onClick={() => setCategory(name)}
                  className={cn("inline-flex min-h-9 items-center rounded-full border px-3 text-sm", category === name ? "border-primary bg-primary text-primary-foreground" : "hover:bg-hover")}
                >
                  {name || "All"}
                </button>
              ))}
            </div>

            {inheritLabel && !words && !category && (
              <ul>
                <Row font={{ value: "", label: inheritLabel, category: "", stack: "inherit" }} chosen={value === ""} onPick={() => pick("")} />
              </ul>
            )}

            {!category && (
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Default</h3>
              {!list ? (
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              ) : defaults.length ? (
                <ul>
                  {defaults.map((font) => (
                    <Row key={font.value} font={font} chosen={value === font.value} onPick={() => pick(font.value)} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No matches.</p>
              )}
              {list && !words && <p className="mt-1 text-xs text-muted-foreground">Add your own: put .ttf, .otf or .woff2 files in {list.folder} on the server.</p>}
            </section>
            )}

            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Downloaded</h3>
              {downloaded.length ? (
                <ul>
                  {downloaded.map((font) => (
                    <Row
                      key={font.value}
                      font={font}
                      chosen={value === font.value}
                      onPick={() => pick(font.value)}
                      extra={
                        canManage ? (
                          <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${font.label} (${sizeText(font.bytes)})`} title={`Remove (${sizeText(font.bytes)})`} onClick={() => remove(font)} disabled={action.busy}>
                            <Trash2 />
                          </Button>
                        ) : null
                      }
                    />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{list?.downloaded.length ? "No matches." : "None yet. Pick one from Google Fonts below and it's downloaded to the server for everyone."}</p>
              )}
            </section>

            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Google Fonts</h3>
              {googleError || (google && !google.reachable && !google.families.length) ? (
                <p className="text-sm text-muted-foreground">Grid can&apos;t reach Google Fonts right now. Default and Downloaded fonts still work.</p>
              ) : !google ? (
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              ) : (
                <>
                  {!canManage && <p className="mb-1 text-xs text-muted-foreground">Ask someone who can change templates to download one.</p>}
                  <ul>
                    {googleShown.map((family) => (
                      <li key={family.family} className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!canManage || !!busyFamily}
                          onClick={() => download(family.family)}
                          className="flex min-h-touch flex-1 items-center gap-3 rounded-lg px-2 text-left hover:bg-hover disabled:hover:bg-transparent"
                          aria-label={`Download ${family.family} and use it`}
                        >
                          <span className="flex-1 truncate text-lg" style={{ fontFamily: `"${family.family}", sans-serif` }}>
                            {family.family}
                          </span>
                          <span className="hidden text-xs text-muted-foreground sm:inline">{family.category}</span>
                          {busyFamily === family.family ? <Loader2 className="size-4 animate-spin" /> : canManage && <Download className="size-4 text-muted-foreground" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {!googleMatches.length && <p className="text-sm text-muted-foreground">No matches.</p>}
                  {googleMatches.length > shownCount && (
                    <Button type="button" variant="outline" className="mt-2 self-start" onClick={() => setShownCount((count) => count + PAGE)}>
                      Show more ({googleMatches.length - shownCount} left)
                    </Button>
                  )}
                </>
              )}
            </section>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

