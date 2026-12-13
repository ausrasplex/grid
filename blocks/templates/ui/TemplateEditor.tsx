"use client";

// The template editor (Settings › Document templates › a template),
// docs/templates-block.md "Template editor". Elements on the left, the
// live preview in the middle (the server's real HTML in a sandboxed frame),
// the chosen element's options on the right. Changes are kept as you go
// (unsaved changes survive leaving the page); Save makes a new version.
// Phones get the preview and the outline, read-only. Emails use the same
// editor (Settings › Email templates): the preview is the email in an inbox
// frame, on a computer or a phone, with Send a test email to me.
// Full screen hides Grid's menus for a focused editing space.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, FileText, History, Loader2, Maximize2, Minimize2, Monitor, Redo2, Save, Send, Smartphone, Trash2, Undo2 } from "lucide-react";
import { Alert, Badge, Button, Input, Label, NativeSelect, PageViewer, Sheet, SheetContent, api, cn, useAction } from "@grid/ui";
import { FONT_SIZES, PAGE_FIELDS, STYLE_FIELDS, STYLE_GROUP_LABELS, newElement, newId } from "../content";
import type { ElementMeta, ElementNode, FieldDef, FieldValues, PlaceholderDef, TemplateContent } from "../types";
import { FontContext, FontField } from "./FontField";
import { ColourField, ContrastWarning, FieldControl, TextWithPlaceholders, visibleFields, type Palette } from "./fields";
import { ElementIcon, Outline, type DropTarget } from "./Outline";
import { ROOT, cloneNode, findNode, insertNode, locate, moveNode, removeNode, resizeSlots, updateNode } from "./tree";

export interface TemplateJson {
  id: string;
  docType: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  saved: { content: TemplateContent; settings: FieldValues; number: number };
  draft: { content: TemplateContent; settings: FieldValues; updatedAt: string | null } | null;
  versions: { id: string; number: number; note: string | null; createdAt: string; by: string | null }[];
}

export interface KitJson {
  docType: string;
  name: string;
  /** "email": an email template (Settings › Email templates). "signature": a signature design (Settings › Emails › Signatures). */
  kind: "document" | "email" | "signature";
  elements: ElementMeta[];
  placeholders: PlaceholderDef[];
  footerPlaceholders: PlaceholderDef[];
  settings: FieldDef[];
  recent: { id: string; label: string }[];
}

type Status = "saved" | "unsaved" | "keeping" | "kept" | "saving" | "error";

/** What the preview says about an email: its subject, preview line and missing business details. */
interface EmailInfo {
  from: string;
  subject: string;
  preheader: string;
  missing: string[];
}

/** Email widths in the preview: a computer's email app, or a phone. */
const EMAIL_FRAME = { desktop: 680, phone: 390 } as const;

function useMedia(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

const when = (date: string) => new Date(date).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

// ---------------------------------------------------------------------
// The live preview
// ---------------------------------------------------------------------

/** The page width in CSS pixels at 96 dpi (A4 210 mm, Letter 8.5 in), so the preview lays out like the PDF. */
function pageWidthPx(content: TemplateContent) {
  const portrait = content.page.size === "Letter" ? 816 : 794;
  const landscape = content.page.size === "Letter" ? 1056 : 1123;
  return content.page.orientation === "landscape" ? landscape : portrait;
}

function Preview({ html, pageWidth, selectedId, onSelect, busy }: { html: string | null; pageWidth: number; selectedId: string | null; onSelect?: (id: string | null) => void; busy: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  const selected = useRef(selectedId);
  selected.current = selectedId;
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Drawn at the page's real width and scaled to fit, so it looks like the PDF on any screen.
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const scale = size.width ? Math.min(1, size.width / pageWidth) : 1;

  const mark = useCallback((scrollTo: boolean) => {
    const document = frame.current?.contentDocument;
    if (!document) return;
    document.querySelectorAll(".selected").forEach((element) => element.classList.remove("selected"));
    if (!selected.current) return;
    const element = document.querySelector(`[data-element="${CSS.escape(selected.current)}"]`);
    element?.classList.add("selected");
    if (scrollTo && element) element.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  useEffect(() => mark(true), [selectedId, mark]);

  return (
    <div ref={box} className="paper relative h-full overflow-hidden rounded-xl border bg-white">
      {busy && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1 rounded-full bg-neutral-900/80 px-2 py-1 text-xs text-white">
          <Loader2 className="size-3 animate-spin" /> Updating
        </div>
      )}
      {html && size.width > 0 ? (
        <iframe
          ref={frame}
          title="Preview"
          // The page has no scripts (everything is escaped by the server); same-origin only so Grid can see which element was tapped.
          sandbox="allow-same-origin"
          srcDoc={html}
          style={{ width: pageWidth, height: size.height / scale, transform: `scale(${scale})`, transformOrigin: "top left", border: 0, marginLeft: Math.max(0, (size.width - pageWidth * scale) / 2) }}
          onLoad={() => {
            const document = frame.current?.contentDocument;
            if (!document) return;
            document.scrollingElement?.scrollTo(0, scroll.current);
            document.addEventListener("scroll", () => (scroll.current = document.scrollingElement?.scrollTop ?? 0), { passive: true });
            document.addEventListener("click", (event) => {
              event.preventDefault();
              const element = (event.target as HTMLElement).closest("[data-element]");
              onSelect?.(element?.getAttribute("data-element") ?? null);
            });
            mark(false);
          }}
        />
      ) : (
        <div className="flex h-full items-center justify-center text-sm text-neutral-500">
          <Loader2 className="mr-2 size-4 animate-spin" /> Drawing the preview…
        </div>
      )}
    </div>
  );
}

/** An email's inbox line above its preview: who from, the subject and the preview line. */
function InboxHeader({ info }: { info: EmailInfo | null }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border bg-card px-3 py-2 text-sm">
      <p className="truncate">
        <span className="text-muted-foreground">From </span>
        <span className="font-semibold">{info?.from || "…"}</span>
      </p>
      <p className="truncate">
        <span className="text-muted-foreground">Subject </span>
        <span className="font-semibold">{info?.subject || <span className="font-normal text-muted-foreground italic">No subject yet</span>}</span>
      </p>
      {info?.preheader && <p className="truncate text-muted-foreground">{info.preheader}</p>}
    </div>
  );
}

function DeviceToggle({ device, onChange }: { device: keyof typeof EMAIL_FRAME; onChange: (device: keyof typeof EMAIL_FRAME) => void }) {
  return (
    <div role="radiogroup" aria-label="Preview on" className="flex gap-1 rounded-lg bg-muted p-1">
      {(["desktop", "phone"] as const).map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={device === value}
          onClick={() => onChange(value)}
          className={cn("flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold", device === value ? "bg-card shadow-sm" : "text-muted-foreground")}
        >
          {value === "desktop" ? <Monitor className="size-4" /> : <Smartphone className="size-4" />}
          {value === "desktop" ? "Computer" : "Phone"}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------
// Options for the selected element
// ---------------------------------------------------------------------

function ElementOptions({
  node,
  meta,
  kind,
  placeholders,
  palette,
  hasLogo,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
}: {
  node: ElementNode;
  meta: ElementMeta;
  kind: KitJson["kind"];
  placeholders: PlaceholderDef[];
  palette: Palette;
  hasLogo: boolean;
  onChange: (node: ElementNode) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const setOption = (key: string, value: unknown) => {
    let next: ElementNode = { ...node, options: { ...node.options, [key]: value } };
    // Columns: two or three, keeping what's in them.
    if (meta.container && key === "count") next = resizeSlots(next, value === "3" ? 3 : 2);
    onChange(next);
  };
  const setStyle = (key: string, value: unknown) => onChange({ ...node, style: { ...node.style, [key]: value } });
  const fieldProps = { placeholders, palette, hasLogo };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <ElementIcon name={meta.icon} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{meta.label}</p>
          <p className="text-xs text-muted-foreground">{meta.description}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button type="button" size="sm" variant="outline" onClick={() => onMove(-1)} aria-label="Move up">
          <ArrowUp />
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onMove(1)} aria-label="Move down">
          <ArrowDown />
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDuplicate} disabled={meta.single}>
          <Copy /> Duplicate
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDelete} className="text-destructive">
          <Trash2 /> Delete
        </Button>
      </div>

      {visibleFields(meta.fields, node.options).map((field) => (
        <FieldControl key={field.key} field={field} value={node.options[field.key]} onChange={(value) => setOption(field.key, value)} {...fieldProps} />
      ))}

      {meta.styleGroups.map((group) => (
        <details key={group} className="rounded-lg border px-3 py-1">
          <summary className="flex min-h-10 cursor-pointer items-center text-sm font-semibold">{STYLE_GROUP_LABELS[group]}</summary>
          <div className="flex flex-col gap-3 pt-1 pb-3">
            {STYLE_FIELDS[group].map((field) => (
              <FieldControl key={field.key} field={field} value={node.style[field.key]} onChange={(value) => setStyle(field.key, value)} {...fieldProps} />
            ))}
            {group === "colours" && <ContrastWarning text={String(node.style.textColor ?? "")} background={String(node.style.backgroundColor ?? "")} palette={palette} />}
          </div>
        </details>
      ))}

      <details className="rounded-lg border px-3 py-1">
        <summary className="flex min-h-10 cursor-pointer items-center text-sm font-semibold">Visibility</summary>
        <div className="flex flex-col gap-3 pt-1 pb-3">
          <div className="flex flex-col gap-1.5">
            <Label>Show</Label>
            <NativeSelect
              value={node.showWhen ?? ""}
              onChange={(event) => onChange({ ...node, showWhen: event.target.value || null })}
              options={[{ value: "", label: "Always" }, ...placeholders.filter((placeholder) => placeholder.kind !== "image").map((placeholder) => ({ value: placeholder.name, label: `Only when {${placeholder.name}} has a value`, group: placeholder.group }))]}
            />
          </div>
          {kind === "document" && (
          <div className="flex flex-col gap-1.5">
            <Label>Where</Label>
            <NativeSelect
              value={node.showIn ?? "both"}
              onChange={(event) => onChange({ ...node, showIn: event.target.value as ElementNode["showIn"] })}
              options={[
                { value: "both", label: "On the PDF and the online view" },
                { value: "pdf", label: "Only on the PDF" },
                { value: "online", label: "Only on the online view" },
              ]}
            />
          </div>
          )}
        </div>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------
// Page, defaults, footer and the document type's settings
// ---------------------------------------------------------------------

function PageOptions({
  content,
  settings,
  kit,
  palette,
  hasLogo,
  warnings,
  onContent,
  onSettings,
  missing = [],
}: {
  content: TemplateContent;
  settings: FieldValues;
  kit: KitJson;
  palette: Palette;
  hasLogo: boolean;
  warnings: string[];
  onContent: (content: TemplateContent) => void;
  onSettings: (settings: FieldValues) => void;
  /** Emails: business details Branding has that the email doesn't show. */
  missing?: string[];
}) {
  const page = (key: keyof TemplateContent["page"], value: string) => onContent({ ...content, page: { ...content.page, [key]: value } });
  const defaults = (key: keyof TemplateContent["defaults"], value: string) => onContent({ ...content, defaults: { ...content.defaults, [key]: value } });
  const select = (label: string, value: string, options: { value: string; label: string }[], onPick: (value: string) => void) => (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <NativeSelect value={value} onChange={(event) => onPick(event.target.value)} options={options} />
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      {warnings.length > 0 && (
        <Alert variant="error">
          Placeholders Grid doesn&apos;t know: {warnings.map((name) => `{${name}}`).join(", ")}. They&apos;ll be left empty. Check the spelling, or pick from the placeholder list.
        </Alert>
      )}
      {kit.kind === "email" && (
        <section className="flex flex-col gap-2 rounded-lg border p-3">
          <h3 className="text-sm font-semibold">Required in every client email</h3>
          <p className="text-xs text-muted-foreground">Your business name, a phone or email, and your address (when Branding has them). The Business details element covers all three.</p>
          <ul className="flex flex-col gap-1 text-sm">
            {["Business name", "Phone or email", "Address"].map((item) => (
              <li key={item} className={cn("flex items-center gap-2", missing.includes(item) ? "text-destructive" : "text-muted-foreground")}>
                <span aria-hidden>{missing.includes(item) ? "✕" : "✓"}</span> {item}
                {missing.includes(item) && <span className="text-xs">(missing: Grid adds a plain line at the bottom)</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {kit.settings.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{kit.kind === "email" ? "In the inbox" : `${kit.name} settings`}</h3>
          {visibleFields(kit.settings, settings).map((field) => (
            <FieldControl key={field.key} field={field} value={settings[field.key]} onChange={(value) => onSettings({ ...settings, [field.key]: value })} placeholders={kit.placeholders} palette={palette} hasLogo={hasLogo} />
          ))}
        </section>
      )}
      {kit.kind === "signature" ? (
        <section className="flex flex-col gap-2 rounded-lg border p-3">
          <h3 className="text-sm font-semibold">One design for everyone</h3>
          <p className="text-xs text-muted-foreground">
            Person placeholders ({"{person_name}"}, {"{person_job_title}"}, {"{person_mobile}"}…) fill in for whoever it&apos;s from, and a line whose value is empty is left out. Pick someone in Preview as to see theirs.
          </p>
        </section>
      ) : kit.kind === "email" ? (
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Email</h3>
          <ColourField label="Background around the email" value={content.page.background} onChange={(value) => page("background", value)} palette={palette} inheritLabel="Light grey" />
        </section>
      ) : (
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Page</h3>
        <div className="grid grid-cols-2 gap-2">
          {select("Paper", content.page.size, PAGE_FIELDS.size, (value) => page("size", value))}
          {select("Way up", content.page.orientation, PAGE_FIELDS.orientation, (value) => page("orientation", value))}
          {select("Margins", content.page.margins, PAGE_FIELDS.margins, (value) => page("margins", value))}
          {select("Content width", content.defaults.contentWidth, PAGE_FIELDS.contentWidth, (value) => defaults("contentWidth", value))}
        </div>
        <ColourField label="Page background" value={content.page.background} onChange={(value) => page("background", value)} palette={palette} inheritLabel="White" />
      </section>
      )}
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Text</h3>
        <div className="grid grid-cols-2 gap-2">
          <FontField label="Font" value={content.defaults.fontFamily} onChange={(value) => defaults("fontFamily", value)} />
          {select("Size", content.defaults.fontSize, FONT_SIZES, (value) => defaults("fontSize", value))}
        </div>
        <ColourField label="Text colour" value={content.defaults.textColor} onChange={(value) => defaults("textColor", value)} palette={palette} inheritLabel="Normal" />
        <ColourField label="Accent colour (headings, table headings, totals)" value={content.defaults.accentColor} onChange={(value) => defaults("accentColor", value)} palette={palette} inheritLabel="Branding colour" />
        <ContrastWarning text={content.defaults.textColor} background={kit.kind === "document" ? content.page.background : ""} palette={palette} />
      </section>
      {kit.kind === "document" && (
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Footer on every page</h3>
        <TextWithPlaceholders
          label="Footer text"
          hint="Empty uses the footer from Branding. {page} and {pages} work here."
          value={content.footer.text}
          onChange={(value) => onContent({ ...content, footer: { ...content.footer, text: value } })}
          placeholders={[...kit.placeholders, ...kit.footerPlaceholders]}
        />
        <FieldControl
          field={{ key: "pageNumbers", label: "Page x of y on the right", kind: "toggle", default: true }}
          value={content.footer.pageNumbers}
          onChange={(value) => onContent({ ...content, footer: { ...content.footer, pageNumbers: !!value } })}
          placeholders={kit.placeholders}
          palette={palette}
          hasLogo={hasLogo}
        />
        <p className="text-xs text-muted-foreground">The footer only shows on the PDF, not in this preview.</p>
      </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// The editor
// ---------------------------------------------------------------------

export function TemplateEditor({ initial, kit, palette, hasLogo, canManage }: { initial: TemplateJson; kit: KitJson; palette: Palette; hasLogo: boolean; canManage: boolean }) {
  const tablet = useMedia("(min-width: 768px)");
  const wide = useMedia("(min-width: 1024px)");
  const editable = canManage && tablet;

  const [template, setTemplate] = useState(initial);
  const start = initial.draft ?? initial.saved;
  const [content, setContent] = useState<TemplateContent>(start.content);
  const [settings, setSettings] = useState<FieldValues>(start.settings);
  const [past, setPast] = useState<{ content: TemplateContent; settings: FieldValues }[]>([]);
  const [future, setFuture] = useState<{ content: TemplateContent; settings: FieldValues }[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"element" | "page">("page");
  const [sideTab, setSideTab] = useState<"elements" | "options">("elements");
  const [status, setStatus] = useState<Status>(initial.draft ? "kept" : "saved");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [recordId, setRecordId] = useState("");
  const [html, setHtml] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ number: number; id: string; content: TemplateContent; settings?: FieldValues } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pdf, setPdf] = useState<{ open: boolean; key?: string; pages?: [number, number][]; error?: string }>({ open: false });
  const [name, setName] = useState(initial.name);
  const action = useAction();
  const isEmail = kit.kind === "email";
  // Signature designs are drawn like emails: same widths, same Send test, no inbox line.
  const isSignature = kit.kind === "signature";
  const emailLike = isEmail || isSignature;
  const fontContext = useMemo(() => ({ kind: kit.kind === "signature" ? ("email" as const) : kit.kind, canManage }), [kit.kind, canManage]);
  const listHref = isSignature ? "/templates/signatures" : isEmail ? "/templates/emails" : "/templates/documents";
  const [device, setDevice] = useState<keyof typeof EMAIL_FRAME>("desktop");
  // On a phone, show the email as it looks on a phone.
  const phoneScreen = useMedia("(max-width: 640px)");
  useEffect(() => {
    if (phoneScreen) setDevice("phone");
  }, [phoneScreen]);
  const [emailInfo, setEmailInfo] = useState<EmailInfo | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);

  // --- full screen: Grid's menus hidden, the editor fills the screen -------
  const [focused, setFocused] = useState(false);
  const toggleFocus = useCallback(() => {
    setFocused((current) => {
      const next = !current;
      // The browser's own full screen too, where it's allowed (not on iPhones): the whole page, so sheets still show.
      try {
        if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => undefined);
        if (!next && document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
      } catch {
        // Full screen not allowed here: the editor still fills the window.
      }
      return next;
    });
  }, []);
  useEffect(() => {
    if (!focused) return;
    // Leaving the browser's full screen (Esc) leaves focus mode too.
    const left = () => !document.fullscreenElement && setFocused(false);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement && !document.querySelector("[role=dialog]")) setFocused(false);
    };
    document.addEventListener("fullscreenchange", left);
    window.addEventListener("keydown", escape);
    // No scrolling the page behind.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", left);
      window.removeEventListener("keydown", escape);
      document.body.style.overflow = overflow;
    };
  }, [focused]);

  const metas = useMemo(() => new Map(kit.elements.map((element) => [element.type, element])), [kit.elements]);
  const shapeFor = (type: string) => {
    const meta = metas.get(type)!;
    return { type, fields: meta.fields, styleGroups: meta.styleGroups, slots: meta.container ? (options: FieldValues) => (type === "columns" ? (options.count === "3" ? 3 : 2) : 1) : undefined };
  };

  // --- changes, Undo and Redo --------------------------------------------
  const change = useCallback(
    (next: { content?: TemplateContent; settings?: FieldValues }) => {
      setPast((list) => [...list.slice(-99), { content, settings }]);
      setFuture([]);
      if (next.content) setContent(next.content);
      if (next.settings) setSettings(next.settings);
      setStatus("unsaved");
    },
    [content, settings],
  );
  const undo = useCallback(() => {
    const last = past.at(-1);
    if (!last) return;
    setFuture((list) => [{ content, settings }, ...list]);
    setPast((list) => list.slice(0, -1));
    setContent(last.content);
    setSettings(last.settings);
    setStatus("unsaved");
  }, [past, content, settings]);
  const redo = useCallback(() => {
    const next = future[0];
    if (!next) return;
    setPast((list) => [...list, { content, settings }]);
    setFuture((list) => list.slice(1));
    setContent(next.content);
    setSettings(next.settings);
    setStatus("unsaved");
  }, [future, content, settings]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable=true]")) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z" && event.key.toLowerCase() !== "y") return;
      event.preventDefault();
      if (event.key.toLowerCase() === "y" || event.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [undo, redo]);

  // --- keeping unsaved changes on the server -----------------------------
  const body = useMemo(() => JSON.stringify({ content, settings }), [content, settings]);
  useEffect(() => {
    if (status !== "unsaved" || !editable) return;
    const timer = setTimeout(() => {
      setStatus("keeping");
      api<{ warnings: string[] }>(`/templates/documents/${template.id}/draft`, { method: "PUT", body: { content, settings } })
        .then((result) => {
          setWarnings(result.warnings);
          setStatus((current) => (current === "keeping" ? "kept" : current));
        })
        .catch(() => setStatus("error"));
    }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, status, editable]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (status === "unsaved" || status === "keeping") event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  // --- the live preview ----------------------------------------------------
  const shown = viewing?.content ?? content;
  const shownSettings = viewing?.settings ?? settings;
  const shownJson = useMemo(() => JSON.stringify({ shown, shownSettings }), [shown, shownSettings]);
  useEffect(() => {
    let current = true;
    setPreviewBusy(true);
    const timer = setTimeout(() => {
      api<{ html: string; email?: EmailInfo }>("/templates/documents/preview", { method: "POST", body: { docType: template.docType, content: shown, settings: shownSettings, recordId: recordId || null } })
        .then((result) => {
          if (!current) return;
          setHtml(result.html);
          setEmailInfo(result.email ?? null);
          setPreviewError(null);
        })
        .catch((error: Error) => current && setPreviewError(error.message))
        .finally(() => current && setPreviewBusy(false));
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownJson, recordId, template.docType]);

  // --- element changes ------------------------------------------------------
  const selected = selectedId ? findNode(content.body, selectedId) : null;
  const select = (id: string | null) => {
    if (viewing) return;
    setSelectedId(id);
    setPanel(id ? "element" : "page");
    if (id) setSideTab("options");
  };
  const setBody = (nodes: ElementNode[]) => change({ content: { ...content, body: nodes } });
  const add = (type: string, target: DropTarget | null) => {
    const meta = metas.get(type);
    if (!meta) return;
    if (meta.single && content.body.some(function has(node): boolean {
      return node.type === type || (node.children ?? []).some((slot) => slot.some(has));
    })) {
      action.setError(`There can only be one ${meta.label} in a template.`);
      return;
    }
    const node = newElement(shapeFor(type));
    let place = target;
    if (!place) {
      const at = selectedId ? locate(content.body, selectedId) : null;
      place = at ? { listId: at.listId, index: at.index + 1 } : { listId: ROOT, index: content.body.length };
    }
    setBody(insertNode(content.body, place.listId, place.index, node));
    select(node.id);
  };
  const moveBy = (direction: -1 | 1) => {
    if (!selectedId) return;
    const at = locate(content.body, selectedId);
    if (!at) return;
    setBody(moveNode(content.body, selectedId, at.listId, Math.max(0, at.index + direction)));
  };

  // --- saving ---------------------------------------------------------------
  const save = () =>
    action.run(async () => {
      setStatus("saving");
      const result = await api<{ number: number; warnings: string[]; template: TemplateJson }>(`/templates/documents/${template.id}/save`, { method: "POST", body: { content, settings } }).catch((error) => {
        setStatus("unsaved");
        throw error;
      });
      setTemplate(result.template);
      setContent(result.template.saved.content);
      setSettings(result.template.saved.settings);
      setWarnings(result.warnings);
      setStatus("saved");
    });
  const discard = () =>
    action.run(async () => {
      if (!window.confirm("Throw away the changes since the last save?")) return;
      const result = await api<TemplateJson>(`/templates/documents/${template.id}/draft`, { method: "DELETE" });
      setTemplate(result);
      setContent(result.saved.content);
      setSettings(result.saved.settings);
      setPast([]);
      setFuture([]);
      setSelectedId(null);
      setStatus("saved");
    });
  const rename = () =>
    action.run(async () => {
      if (!name.trim() || name.trim() === template.name) return setName(template.name);
      const result = await api<TemplateJson>(`/templates/documents/${template.id}`, { method: "PATCH", body: { name: name.trim() } });
      setTemplate((current) => ({ ...current, name: result.name }));
    });
  const showVersion = (version: TemplateJson["versions"][number]) =>
    action.run(async () => {
      const result = await api<{ content: TemplateContent; settings: FieldValues }>(`/templates/documents/${template.id}/versions/${version.id}`);
      setViewing({ number: version.number, id: version.id, content: result.content, settings: result.settings });
      setSelectedId(null);
      setHistoryOpen(false);
    });
  const restore = (versionId: string, number: number) =>
    action.run(async () => {
      if (!window.confirm(`Make version ${number} the newest version? Unsaved changes are thrown away.`)) return;
      const result = await api<TemplateJson>(`/templates/documents/${template.id}/restore/${versionId}`, { method: "POST" });
      setTemplate(result);
      setContent(result.saved.content);
      setSettings(result.saved.settings);
      setViewing(null);
      setPast([]);
      setFuture([]);
      setStatus("saved");
    });
  const sendTest = () =>
    action.run(async () => {
      setTestNote(null);
      const result = await api<{ sentTo: string }>(`/templates/documents/${template.id}/test`, { method: "POST", body: { content: shown, settings: shownSettings } });
      setTestNote(isSignature ? `Test email sent to ${result.sentTo}, with your own details.` : `Test email sent to ${result.sentTo}, with sample details.`);
    });
  const previewWidth = emailLike ? EMAIL_FRAME[device] : pageWidthPx(shown);
  const openPdf = () => {
    setPdf({ open: true });
    api<{ key: string; pages: [number, number][] }>("/templates/documents/preview/pages", { method: "POST", body: { docType: template.docType, content: shown, recordId: recordId || null } })
      .then((result) => setPdf({ open: true, ...result }))
      .catch((error: Error) => setPdf({ open: true, error: error.message }));
  };

  const statusText: Record<Status, string> = {
    saved: `Saved · version ${template.saved.number}`,
    unsaved: "Changes not saved",
    keeping: "Keeping your changes…",
    kept: "Changes kept, not saved yet",
    saving: "Saving…",
    error: "Couldn't keep your changes",
  };

  // --- the pieces -------------------------------------------------------
  const outline = (
    <Outline
      body={content.body}
      elements={kit.elements}
      selectedId={selectedId}
      onSelect={select}
      onMove={(id, target) => setBody(moveNode(content.body, id, target.listId, target.index))}
      onAdd={add}
      readOnly={!editable || !!viewing}
    />
  );
  const options =
    panel === "element" && selected && metas.get(selected.type) ? (
      <ElementOptions
        key={selected.id}
        node={selected}
        meta={metas.get(selected.type)!}
        kind={kit.kind}
        placeholders={kit.placeholders}
        palette={palette}
        hasLogo={hasLogo}
        onChange={(node) => setBody(updateNode(content.body, node.id, () => node))}
        onMove={moveBy}
        onDuplicate={() => {
          const at = locate(content.body, selected.id);
          if (!at) return;
          const copy = cloneNode(selected, newId);
          setBody(insertNode(content.body, at.listId, at.index + 1, copy));
          select(copy.id);
        }}
        onDelete={() => {
          setBody(removeNode(content.body, selected.id));
          select(null);
        }}
      />
    ) : (
      <PageOptions
        content={content}
        settings={settings}
        kit={kit}
        palette={palette}
        hasLogo={hasLogo}
        warnings={warnings}
        missing={emailInfo?.missing ?? []}
        onContent={(next) => change({ content: next })}
        onSettings={(next) => change({ settings: next })}
      />
    );
  const optionsTabs = (
    <div role="tablist" aria-label="Options" className="mb-3 flex gap-1 rounded-lg bg-muted p-1">
      <button type="button" role="tab" aria-selected={panel === "element"} disabled={!selected} onClick={() => setPanel("element")} className={cn("flex h-10 flex-1 items-center justify-center rounded-md text-sm font-semibold disabled:opacity-40", panel === "element" ? "bg-card shadow-sm" : "text-muted-foreground")}>
        Selected element
      </button>
      <button type="button" role="tab" aria-selected={panel === "page"} onClick={() => setPanel("page")} className={cn("flex h-10 flex-1 items-center justify-center rounded-md text-sm font-semibold", panel === "page" ? "bg-card shadow-sm" : "text-muted-foreground")}>
        {isSignature ? "Design" : isEmail ? "Email & subject" : "Page & settings"}
      </button>
    </div>
  );

  const previewPane = (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {isEmail && <InboxHeader info={emailInfo} />}
      <div className="min-h-0 flex-1">
        <Preview html={html} pageWidth={previewWidth} selectedId={selectedId} onSelect={editable && !viewing ? select : undefined} busy={previewBusy} />
      </div>
    </div>
  );
  // In full screen the editor fills what's left of the screen; otherwise it fits under Grid's menus.
  const bodyHeight = focused ? undefined : { height: "calc(100vh - 15rem)", minHeight: 560 };

  return (
    <FontContext.Provider value={fontContext}>
    <div className={cn("flex flex-col gap-3", focused && "fixed inset-0 z-[45] overflow-hidden bg-background p-3 pt-[max(0.75rem,env(safe-area-inset-top))]")}>
      {!focused && (
        <a href={listHref} className="inline-flex min-h-touch items-center gap-1 self-start text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {isSignature ? "Signatures" : isEmail ? "Email templates" : "Document templates"}
        </a>
      )}

      {/* Top bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 basis-80 items-center gap-2">
          {editable ? (
            <Input aria-label="Template name" value={name} onChange={(event) => setName(event.target.value)} onBlur={rename} onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()} className="max-w-xs min-w-40 text-lg font-semibold" />
          ) : (
            <h1 className="truncate text-xl font-bold">{template.name}</h1>
          )}
          {template.isDefault && !isSignature && <Badge variant="secondary">Default</Badge>}
          <span className={cn("hidden text-sm whitespace-nowrap sm:inline", status === "error" ? "text-destructive" : "text-muted-foreground")}>{statusText[status]}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {editable && (
            <>
              <Button type="button" variant="ghost" size="icon" onClick={undo} disabled={!past.length || !!viewing} aria-label="Undo">
                <Undo2 />
              </Button>
              <Button type="button" variant="ghost" size="icon" onClick={redo} disabled={!future.length || !!viewing} aria-label="Redo">
                <Redo2 />
              </Button>
            </>
          )}
          <Button type="button" variant="outline" onClick={() => setHistoryOpen(true)}>
            <History /> <span className="hidden lg:inline">History</span>
          </Button>
          {emailLike ? (
            <Button type="button" variant="outline" onClick={sendTest} disabled={action.busy}>
              <Send /> <span className="hidden lg:inline">Send test</span>
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={openPdf}>
              <FileText /> PDF
            </Button>
          )}
          <Button type="button" variant="outline" size="icon" onClick={toggleFocus} aria-label={focused ? "Leave full screen" : "Full screen"} aria-pressed={focused} title={focused ? "Leave full screen (Esc)" : "Full screen"}>
            {focused ? <Minimize2 /> : <Maximize2 />}
          </Button>
          {editable && (template.draft || status !== "saved") && (
            <Button type="button" variant="ghost" onClick={discard} disabled={action.busy || status === "saved"}>
              Discard
            </Button>
          )}
          {editable && (
            <Button type="button" onClick={save} disabled={action.busy || status === "saved" || !!viewing}>
              <Save /> Save
            </Button>
          )}
        </div>
      </div>
      <Alert variant="error">{action.error}</Alert>
      {testNote && <Alert>{testNote}</Alert>}
      <Alert variant="error">{previewError && `Couldn't draw the preview: ${previewError}`}</Alert>
      {!tablet && <Alert>Look at templates here on your phone. To change one, open it on a tablet or computer.</Alert>}
      {viewing && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary bg-primary/10 p-3 text-sm">
          <span className="flex-1">Looking at version {viewing.number}. Your current changes are untouched.</span>
          {editable && (
            <Button type="button" size="sm" onClick={() => restore(viewing.id, viewing.number)}>
              Restore this version
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => setViewing(null)}>
            Back to editing
          </Button>
        </div>
      )}

      {(kit.recent.length > 0 || emailLike) && (
        <div className="flex flex-wrap items-center gap-2">
          {kit.recent.length > 0 && (
            <>
              <Label htmlFor="preview-with" className="text-sm text-muted-foreground">
                {isSignature ? "Preview as" : "Preview with"}
              </Label>
              <div className="w-64 max-w-full">
                <NativeSelect id="preview-with" value={recordId} onChange={(event) => setRecordId(event.target.value)} options={[{ value: "", label: isSignature ? "Sample person" : "Sample details" }, ...kit.recent.map((record) => ({ value: record.id, label: record.label }))]} />
              </div>
            </>
          )}
          {emailLike && (
            <>
              {isEmail && <span className="text-sm text-muted-foreground">Shown with sample details.</span>}
              <div className="ml-auto">
                <DeviceToggle device={device} onChange={setDevice} />
              </div>
            </>
          )}
        </div>
      )}

      {/* Body: three columns on a computer, preview + one side panel on a tablet, stacked on a phone */}
      {wide ? (
        <div className={cn("grid grid-cols-[17rem_minmax(0,1fr)_20rem] gap-4", focused && "min-h-0 flex-1")} style={bodyHeight}>
          <div className="overflow-y-auto pr-1">{outline}</div>
          {previewPane}
          <div className="overflow-y-auto pr-1">
            {optionsTabs}
            {!viewing && editable && options}
          </div>
        </div>
      ) : tablet ? (
        <div className={cn("grid grid-cols-[minmax(0,1fr)_20rem] gap-3", focused && "min-h-0 flex-1")} style={focused ? undefined : { height: "calc(100vh - 15rem)", minHeight: 520 }}>
          {previewPane}
          <div className="overflow-y-auto pr-1">
            <div role="tablist" aria-label="Side panel" className="mb-3 flex gap-1 rounded-lg bg-muted p-1">
              {(["elements", "options"] as const).map((value) => (
                <button key={value} type="button" role="tab" aria-selected={sideTab === value} onClick={() => setSideTab(value)} className={cn("flex h-10 flex-1 items-center justify-center rounded-md text-sm font-semibold", sideTab === value ? "bg-card shadow-sm" : "text-muted-foreground")}>
                  {value === "elements" ? "Elements" : "Options"}
                </button>
              ))}
            </div>
            {sideTab === "elements" ? (
              outline
            ) : (
              <>
                {optionsTabs}
                {!viewing && editable && options}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className={cn("flex flex-col gap-3", focused && "min-h-0 flex-1 overflow-y-auto")}>
          {isEmail && <InboxHeader info={emailInfo} />}
          <div style={{ height: "70vh" }}>
            <Preview html={html} pageWidth={previewWidth} selectedId={null} busy={previewBusy} />
          </div>
          <section className="rounded-xl bg-card p-3">
            <h2 className="mb-2 font-semibold">What&apos;s in it</h2>
            {outline}
          </section>
        </div>
      )}

      {/* History */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="right" title="History" description={isSignature ? "Every save is kept. New emails and documents use the newest version; ones already sent keep theirs." : isEmail ? "Every save is kept. New emails use the newest version." : "Every save is kept. Documents already sent keep the version they were made with."}>
          <ul className="flex flex-col gap-1 px-2">
            {template.versions.map((version) => (
              <li key={version.id} className="flex flex-wrap items-center gap-2 rounded-lg p-2 hover:bg-hover">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    Version {version.number}
                    {version.number === template.saved.number && <span className="ml-2 text-xs text-muted-foreground">(current)</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">{[when(version.createdAt), version.by, version.note].filter(Boolean).join(" · ")}</p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => showVersion(version)}>
                  Look
                </Button>
                {editable && version.number !== template.saved.number && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => restore(version.id, version.number)}>
                    Restore
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>

      {/* The PDF, inside Grid */}
      <Sheet open={pdf.open} onOpenChange={(open) => setPdf((current) => ({ ...current, open }))}>
        <SheetContent side="right" className="sm:max-w-3xl" title="PDF preview" description={recordId ? "With a real one, as it would be drawn now." : "With sample details. The footer and page breaks show here."}>
          <div className="px-2">
            {pdf.error ? (
              <Alert variant="error">Couldn&apos;t make the PDF: {pdf.error}</Alert>
            ) : !pdf.pages ? (
              <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
                <Loader2 className="size-5 animate-spin" /> Making the PDF…
              </div>
            ) : (
              <PageViewer title={`${template.name}.pdf`} pages={pdf.pages.map(([width, height], index) => ({ src: `/api/templates/documents/preview/pages/${pdf.key}/p${index + 1}.jpg`, width, height }))} />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
    </FontContext.Provider>
  );
}
