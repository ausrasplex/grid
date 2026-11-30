"use client";

// My Assets (/my-assets, docs/worker-assets-block.md): a worker's own tools,
// laid out like Docket's Fixtures and Company Assets. Cards grouped by
// category, each with its picture, name, number and make, and chips for a
// loan, a test due, the warranty and parts. Search, scan and In use /
// Lent out / Due / Archived above. Select → Print tags in the header.
import { useEffect, useMemo, useState } from "react";
import { CheckSquare, ChevronRight, HandCoins, Plus, Printer, Puzzle, ScanLine, Settings, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { ActionButton, Button, Checkbox, EmptyState, PageHeader, SearchInput, Segmented, Stack, api, buttonVariants, cn } from "@grid/ui";
import { WORKER_ASSET_CATEGORIES } from "../categories";
import { AssetForm } from "./AssetForm";
import { PrintTagsSheet } from "./PrintTagsSheet";
import { AssetTile, Chip, WARRANTY_TONE, type AssetJson, type WarrantyJson } from "./shared";

type Show = "active" | "lent" | "due" | "archived";

function WarrantyIcon({ tone }: { tone: WarrantyJson["tone"] }) {
  const Icon = tone === "expired" ? ShieldX : tone === "soon" ? ShieldAlert : ShieldCheck;
  return <Icon aria-hidden />;
}

function AssetCard({ row, selecting, picked, onToggle }: { row: AssetJson; selecting: boolean; picked: boolean; onToggle: () => void }) {
  const makeModel = [row.make, row.model].filter(Boolean).join(" ");
  const subtitle = [`No. ${row.number}`, makeModel || row.categoryName].filter(Boolean).join(" · ");
  const showWarranty = row.warranty.tone === "soon" || row.warranty.tone === "expired" || row.warranty.tone === "ok";
  const body = (
    <>
      <div className="flex items-center gap-3">
        {selecting && <Checkbox checked={picked} onCheckedChange={onToggle} aria-label={`Tool No. ${row.number}`} />}
        <AssetTile icon={row.categoryIcon} photoFileId={row.photoFileId} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-bold">{row.name}</span>
          <span className="truncate text-xs font-medium text-muted-foreground">{subtitle}</span>
        </span>
        {!selecting && <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />}
      </div>
      {(row.loan || row.serviceDue || showWarranty || row.partCount > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {row.loan && (
            <Chip tone={row.loan.late ? "overdue" : "soon"}>
              <HandCoins aria-hidden />
              {row.loan.text}
            </Chip>
          )}
          {row.serviceDue && <Chip tone={row.serviceDue.tone}>{row.serviceDue.text}</Chip>}
          {showWarranty && (
            <Chip tone={WARRANTY_TONE[row.warranty.tone]} title={row.warranty.text}>
              <WarrantyIcon tone={row.warranty.tone} />
              {row.warranty.tone === "ok" ? "Warranty" : row.warranty.text}
            </Chip>
          )}
          {row.partCount > 0 && (
            <Chip title={`${row.partCount} part${row.partCount === 1 ? "" : "s"}`}>
              <Puzzle aria-hidden />
              {row.partCount}
              <span className="sr-only"> {row.partCount === 1 ? "part" : "parts"}</span>
            </Chip>
          )}
        </div>
      )}
    </>
  );
  const card = "group flex flex-col gap-3 rounded-xl bg-card p-4 transition-colors hover:bg-muted/60";
  return selecting ? (
    <label className={cn(card, "cursor-pointer", picked && "ring-2 ring-primary")}>{body}</label>
  ) : (
    <a href={`/my-assets/${row.id}`} className={card}>
      {body}
    </a>
  );
}

const matches = (row: AssetJson, words: string) =>
  [row.name, String(row.number), row.make, row.model, row.serial, row.categoryName, row.lentTo].some((value) => value?.toLowerCase().includes(words));

export function MyAssets({ initial }: { initial: AssetJson[] }) {
  const [active] = useState(initial);
  const [archived, setArchived] = useState<AssetJson[] | null>(null);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("active");
  const [adding, setAdding] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [printing, setPrinting] = useState(false);

  // Home's "test due" row opens this with ?show=due; a menu's Add with ?add=1.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("show") === "due") setShow("due");
    if (params.get("add") === "1") setAdding(true);
  }, []);

  useEffect(() => {
    if (show !== "archived" || archived) return;
    void api<AssetJson[]>("/workerassets?archived=1")
      .then(setArchived)
      .catch(() => setArchived([]));
  }, [show, archived]);

  const rows = useMemo(() => {
    const words = query.trim().toLowerCase();
    const base = show === "archived" ? (archived ?? []) : show === "lent" ? active.filter((row) => row.loan) : show === "due" ? active.filter((row) => row.serviceDue) : active;
    return words ? base.filter((row) => matches(row, words)) : base;
  }, [active, archived, query, show]);

  const groups = WORKER_ASSET_CATEGORIES.map((category) => ({ ...category, rows: rows.filter((row) => row.category === category.id) })).filter((group) => group.rows.length);
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const lentCount = active.filter((row) => row.loan).length;
  const dueCount = active.filter((row) => row.serviceDue).length;

  return (
    <>
      <PageHeader
        title="My Assets"
        meta={`${active.length} ${active.length === 1 ? "tool" : "tools"}${lentCount ? ` · ${lentCount} lent out` : ""}`}
        subtitle="Your own tools and gear. Yours, not the business's: only you can see them, and they stay with you if you change jobs."
        actions={
          <>
            <a href="/my-assets/settings" className={cn(buttonVariants({ variant: "outline" }), "size-touch px-0 sm:w-auto sm:px-4")} aria-label="Tag settings" title="What someone sees when they scan one of your tags">
              <Settings /> <span className="hidden sm:inline">Tag settings</span>
            </a>
            {active.length > 0 && <ActionButton variant="outline" icon={<CheckSquare />} label={selecting ? "Done" : "Select"} onClick={() => (setSelecting(!selecting), setPicked(new Set()))} />}
            <ActionButton icon={<Plus />} label="Add tool" onClick={() => setAdding(true)} />
          </>
        }
      />
      <Stack>
        <div className="flex gap-2">
          <SearchInput className="flex-1" label="Search your tools" placeholder="Name, number, make, model, serial" value={query} onChange={(event) => setQuery(event.target.value)} />
          <a href="/scan" className={cn(buttonVariants({ variant: "outline" }), "size-touch shrink-0 px-0")} aria-label="Scan a tag" title="Scan a tag">
            <ScanLine />
          </a>
        </div>
        <Segmented
          label="Show"
          value={show}
          onChange={(value) => (setShow(value), setPicked(new Set()))}
          items={[
            { value: "active", label: "In use" },
            { value: "lent", label: "Lent out", ...(lentCount ? { count: lentCount } : {}) },
            { value: "due", label: "Due", ...(dueCount ? { count: dueCount } : {}) },
            { value: "archived", label: "Archived" },
          ]}
        />
        {selecting && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3">
            <span className="flex-1 text-sm font-semibold">{picked.size ? `${picked.size} picked` : "Tick the tools to print tags for"}</span>
            <Button variant="ghost" onClick={() => setPicked(picked.size === rows.length ? new Set() : new Set(rows.map((row) => row.id)))}>
              {picked.size === rows.length ? "None" : "All"}
            </Button>
            <Button disabled={!picked.size} onClick={() => setPrinting(true)}>
              <Printer /> Print tags
            </Button>
          </div>
        )}
        {rows.length === 0 ? (
          <div className="rounded-xl bg-card">
            <EmptyState
              title={query.trim() ? "Nothing matches" : show === "archived" ? (archived ? "Nothing archived" : "Loading…") : show === "lent" ? "Nothing lent out" : show === "due" ? "No tests due in the next 30 days" : "No tools yet"}
            >
              {!query.trim() && show === "active" && "Add your own tools: a photo, the make and model, the serial number. Add the batteries, charger and case as parts, keep the manual and receipt, then print a QR tag to stick on it."}
            </EmptyState>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.id} className="flex flex-col gap-3">
              <h2 className="text-lg leading-tight font-semibold">
                {group.name}
                <span className="ml-2 text-sm font-medium text-muted-foreground">{group.rows.length}</span>
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {group.rows.map((row) => (
                  <AssetCard key={row.id} row={row} selecting={selecting} picked={picked.has(row.id)} onToggle={() => toggle(row.id)} />
                ))}
              </div>
            </section>
          ))
        )}
      </Stack>
      {adding && <AssetForm asset={null} startName={query.trim()} onClose={() => setAdding(false)} onSaved={(saved) => (window.location.href = `/my-assets/${saved.id}`)} />}
      {printing && <PrintTagsSheet assetIds={[...picked]} onClose={() => setPrinting(false)} />}
    </>
  );
}
