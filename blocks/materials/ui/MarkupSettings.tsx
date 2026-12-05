"use client";

// Settings › Materials › Markups (docs/materials-block.md §8): the business
// markup, a markup per category, and the order Grid tries the places a
// markup can come from, dragged by the handle (or moved with ▲ ▼). Line is
// locked first: a % typed on one line always wins.
import { useId, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Lock, RotateCcw } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Alert, Button, Field, FormActions, Icon, PageHeader, Section, Stack, api, cn, useAction } from "@grid/ui";
import { DEFAULT_MARKUP_ORDER, MARKUP_SOURCE_WORDS, chooseMarkup, isDefaultMarkupOrder, markupLabel, type MarkupSource } from "../markups";

interface MarkupSettingsJson {
  businessPct: number | null;
  order: MarkupSource[];
  isDefaultOrder: boolean;
  categories: { id: string; name: string; parentId: string | null; markupPct: number | null }[];
}

/** "15" → 15, "" → null (not set here). */
const percentFromText = (text: string) => (text.trim() === "" ? null : Number(text));
const textFromPercent = (percent: number | null) => (percent == null ? "" : String(percent));

export function MarkupSettings({ initial }: { initial: MarkupSettingsJson }) {
  const [businessText, setBusinessText] = useState(textFromPercent(initial.businessPct));
  const [order, setOrder] = useState<MarkupSource[]>(initial.order);
  const [categoryText, setCategoryText] = useState<Record<string, string>>(() => Object.fromEntries(initial.categories.map((category) => [category.id, textFromPercent(category.markupPct)])));
  const [saved, setSaved] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();

  const business = percentFromText(businessText);
  const badNumber = [businessText, ...Object.values(categoryText)].some((text) => text.trim() !== "" && !(Number(text) >= 0));
  const orderChanged = order.join() !== saved.order.join();
  const changed =
    orderChanged ||
    business !== saved.businessPct ||
    saved.categories.some((category) => percentFromText(categoryText[category.id] ?? "") !== category.markupPct);

  /** A category's % as it'll be used: its own, else its parent's. */
  const categoryPercent = (id: string): { percent: number | null; from: string | null } => {
    const category = saved.categories.find((entry) => entry.id === id);
    if (!category) return { percent: null, from: null };
    const own = percentFromText(categoryText[id] ?? "");
    if (own != null) return { percent: own, from: category.name };
    const parent = category.parentId ? saved.categories.find((entry) => entry.id === category.parentId) : null;
    const parentPercent = parent ? percentFromText(categoryText[parent.id] ?? "") : null;
    return parentPercent != null ? { percent: parentPercent, from: parent!.name } : { percent: null, from: null };
  };

  const save = async () => {
    const result = await action.run(() =>
      api<MarkupSettingsJson>("/materials/markups", {
        method: "PUT",
        body: {
          businessPct: business,
          order,
          categories: saved.categories.map((category) => ({ id: category.id, markupPct: percentFromText(categoryText[category.id] ?? "") })),
        },
      }),
    );
    if (!result) return;
    setSaved(result);
    setOrder(result.order);
    setNotice(orderChanged ? "Saved. New prices use the new order. Sent quotes never change; drafts keep their prices until you update them." : "Saved. New prices use these markups. Sent quotes never change.");
  };

  return (
    <>
      <PageHeader
        title="Markups"
        subtitle="What you add on top of a material's cost when you quote or invoice it. Materials keep their costs only; the markup comes from the first place in your order that has one."
      />
      <Stack>
        <Section title="Business markup" description="Used for any material line when nothing above it in your order has a markup.">
          <div>
            <Field label="Business markup %" inputMode="decimal" placeholder="Not set" value={businessText} onChange={(event) => setBusinessText(event.target.value)} hint="Leave empty for none. 0% sells at cost." />
          </div>
        </Section>

        <Section
          title="Order"
          description="Grid tries each place from the top and uses the first one with a markup. Drag by the handle to change the order."
          actions={
            !isDefaultMarkupOrder(order) && (
              <Button variant="ghost" onClick={() => setOrder([...DEFAULT_MARKUP_ORDER])}>
                <RotateCcw aria-hidden /> Reset to Grid's order
              </Button>
            )
          }
        >
          <MarkupOrderList order={order} onChange={setOrder} businessSet={business != null} />
          <MarkupExample order={order} business={business} categoryPercent={categoryPercent} categories={saved.categories} />
        </Section>

        <Section title="Categories" description="A markup per category, if you want one. A subcategory with none uses its category's. Empty: not set, so the next place in your order is used.">
          {saved.categories.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No categories yet. <a className="font-semibold text-primary" href="/materials/categories">Add categories</a> to give them their own markup.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {saved.categories.map((category) => {
                const inherited = category.parentId && percentFromText(categoryText[category.id] ?? "") == null ? categoryPercent(category.id) : null;
                return (
                  <li key={category.id} className={cn("flex min-h-touch-lg items-center gap-3 py-2", category.parentId && "pl-5")}>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate", !category.parentId && "font-semibold")}>{category.name}</span>
                      {inherited?.percent != null && <span className="block text-sm text-muted-foreground">Uses {inherited.from} ({inherited.percent}%)</span>}
                    </span>
                    <label className="flex shrink-0 items-center gap-1.5">
                      <span className="sr-only">Markup % for {category.name}</span>
                      <input
                        inputMode="decimal"
                        placeholder={inherited?.percent != null ? String(inherited.percent) : "—"}
                        value={categoryText[category.id] ?? ""}
                        onChange={(event) => setCategoryText((current) => ({ ...current, [category.id]: event.target.value }))}
                        className="h-touch w-20 rounded-md border border-input bg-background px-3 text-right tabular-nums placeholder:text-muted-foreground/60"
                      />
                      <span className="text-muted-foreground">%</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {badNumber && <Alert variant="error">A markup must be a number, 0 or more.</Alert>}
        <Alert variant="error">{action.error}</Alert>
        {notice && !changed && (
          <p role="status" className="rounded-lg bg-success/10 px-4 py-3 text-sm">
            {notice}
          </p>
        )}
        <FormActions>
          {changed && <span className="mr-auto self-center text-sm text-muted-foreground">Sent quotes never change. Drafts keep their prices until you update them.</span>}
          <Button size="lg" onClick={save} disabled={!changed || badNumber || action.busy}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </FormActions>
      </Stack>
    </>
  );
}

/** The order as a list: Line locked at the top, the rest dragged by the handle or moved with ▲ ▼. */
function MarkupOrderList({ order, onChange, businessSet }: { order: MarkupSource[]; onChange: (next: MarkupSource[]) => void; businessSet: boolean }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  // A fixed id, so the drag's screen-reader ids are the same on the server and in the browser.
  const dragId = useId();
  const movable = order.slice(1);
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = movable.indexOf(active.id as MarkupSource);
    const to = movable.indexOf(over.id as MarkupSource);
    if (from >= 0 && to >= 0) onChange(["LINE", ...arrayMove(movable, from, to)]);
  };
  const move = (source: MarkupSource, step: -1 | 1) => {
    const from = movable.indexOf(source);
    const to = from + step;
    if (from < 0 || to < 0 || to >= movable.length) return;
    onChange(["LINE", ...arrayMove(movable, from, to)]);
  };
  const businessIndex = order.indexOf("BUSINESS");

  return (
    <ol className="flex flex-col gap-2 pb-3" aria-label="Markup order">
      <OrderRow position={1} source="LINE" locked>
        <span className="flex size-touch shrink-0 items-center justify-center text-muted-foreground" title="Always first: it's typed on that line">
          <Lock className="size-4" aria-hidden />
        </span>
      </OrderRow>
      <DndContext id={dragId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={movable} strategy={verticalListSortingStrategy}>
          {movable.map((source, index) => (
            <SortableOrderRow
              key={source}
              source={source}
              position={index + 2}
              first={index === 0}
              last={index === movable.length - 1}
              onMove={(step) => move(source, step)}
              note={
                source === "BUSINESS"
                  ? businessSet
                    ? businessIndex < order.length - 1
                      ? "Used whenever nothing above has a markup, so the places below it only count when no business markup is set."
                      : "Used whenever nothing above has a markup."
                    : "No business markup set, so Grid carries on down the list."
                  : null
              }
            />
          ))}
        </SortableContext>
      </DndContext>
    </ol>
  );
}

function SortableOrderRow({ source, position, first, last, onMove, note }: { source: MarkupSource; position: number; first: boolean; last: boolean; onMove: (step: -1 | 1) => void; note: string | null }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: source });
  const name = MARKUP_SOURCE_WORDS[source].name;
  return (
    <OrderRow
      position={position}
      source={source}
      note={note}
      rowRef={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      dragging={isDragging}
      trailing={
        <span className="flex shrink-0 items-center">
          <button type="button" onClick={() => onMove(-1)} disabled={first} aria-label={`Move ${name} up`} className="flex h-touch w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-hover disabled:opacity-30">
            <ArrowUp className="size-4" aria-hidden />
          </button>
          <button type="button" onClick={() => onMove(1)} disabled={last} aria-label={`Move ${name} down`} className="flex h-touch w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-hover disabled:opacity-30">
            <ArrowDown className="size-4" aria-hidden />
          </button>
        </span>
      }
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag ${name} to move it`}
        className="flex size-touch shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground active:cursor-grabbing"
      >
        <Icon name="grip" className="size-5" />
      </button>
    </OrderRow>
  );
}

function OrderRow({
  position,
  source,
  locked = false,
  note = null,
  rowRef,
  style,
  dragging = false,
  trailing,
  children,
}: {
  position: number;
  source: MarkupSource;
  locked?: boolean;
  note?: string | null;
  rowRef?: (element: HTMLLIElement | null) => void;
  style?: React.CSSProperties;
  dragging?: boolean;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li ref={rowRef} style={style} className={cn("flex items-center gap-1 rounded-lg bg-muted/50 pr-1", dragging && "relative z-10 opacity-90 shadow-xl", locked && "bg-muted/30")}>
      {children}
      <span className="w-5 shrink-0 text-center text-sm font-semibold text-muted-foreground tabular-nums">{position}</span>
      <span className="min-w-0 flex-1 py-2 pl-1.5">
        <span className="block font-semibold">
          {MARKUP_SOURCE_WORDS[source].name}
          {locked && <span className="ml-2 text-sm font-normal text-muted-foreground">Always first</span>}
        </span>
        <span className="block text-sm leading-snug text-muted-foreground">{MARKUP_SOURCE_WORDS[source].what}</span>
        {note && <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>}
      </span>
      {trailing}
    </li>
  );
}

/**
 * A live example under the order: a cable line for a builder with their own
 * markup, on a job with its own, priced with the order as it is now.
 */
function MarkupExample({
  order,
  business,
  categoryPercent,
  categories,
}: {
  order: MarkupSource[];
  business: number | null;
  categoryPercent: (id: string) => { percent: number | null; from: string | null };
  categories: MarkupSettingsJson["categories"];
}) {
  const example = useMemo(() => {
    const withPercent = categories.map((category) => ({ category, ...categoryPercent(category.id) })).find((entry) => entry.percent != null);
    const categoryName = withPercent?.from ?? "Cable";
    const category = withPercent?.percent ?? 10;
    const businessPercent = business ?? 25;
    const cases = [
      { what: `A ${categoryName} line for a client at 18%, on a job at 15%`, candidates: { JOB: 15, CLIENT: 18, CATEGORY: category, BUSINESS: businessPercent } },
      { what: `The same line on one of their jobs with no job markup`, candidates: { CLIENT: 18, CATEGORY: category, BUSINESS: businessPercent } },
      { what: `A ${categoryName} line for a client with no markup`, candidates: { CATEGORY: category, BUSINESS: businessPercent } },
    ];
    return cases.map((entry) => {
      const choice = chooseMarkup(entry.candidates, order);
      return { what: entry.what, gets: choice ? markupLabel(choice, { clientName: null, categoryName }) : "No markup" };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, business, categories, categoryPercent]);

  return (
    <div className="rounded-lg border border-dashed border-border p-3 text-sm" aria-live="polite">
      <p className="mb-2 font-semibold">With this order</p>
      <ul className="flex flex-col gap-1.5">
        {example.map((entry) => (
          <li key={entry.what} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-muted-foreground">{entry.what}</span>
            <span className="font-semibold">→ {entry.gets}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
