"use client";

// Home's widgets, and edit mode (docs/home-widgets.md, "Edit mode").
// The widgets are drawn on the server; this lays them out and, in edit mode,
// lets the person add, remove, arrange, size, copy, rename and set them up.
// Nothing is saved until Done. New or copied widgets show a placeholder
// until then, because only the server can draw them.

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { WIDGET_SIZE_COLUMNS, type WidgetSettings, type WidgetSize } from "@grid/core";
import {
  Alert,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  Icon,
  Sheet,
  SheetContent,
  WidgetCard,
  api,
  cn,
  newId,
} from "@grid/ui";
import type { WidgetChoice } from "../layout";
import { SettingField } from "./SettingField";

/** How wide each size is in Home's grid: one, two or three columns (two on tablets, one on phones). */
const SIZE_SPAN: Record<WidgetSize, string> = { normal: "", wide: "sm:col-span-2", full: "sm:col-span-2 lg:col-span-3" };

/** What each size is called in the ⋯ menu. */
const SIZE_NAMES: Record<WidgetSize, string> = { normal: "Normal size", wide: "Wide", full: "Full width" };

/** One widget as Home drew it. */
export interface DrawnWidget {
  placementId: string;
  widgetKey: string;
  title: string;
  customTitle: string | null;
  size: WidgetSize;
  settings: WidgetSettings;
  /** What the server drew. False: another widget on this Home shows it right now (On site now inside Today). Null: it failed. */
  node: ReactNode | false | null;
}

/** A widget in edit mode. */
interface DraftWidget {
  /** For React and dragging only. */
  key: string;
  /** Its saved id when it's already on the person's own Home. */
  savedId: string | null;
  widgetKey: string;
  title: string;
  customTitle: string | null;
  size: WidgetSize;
  settings: WidgetSettings;
  /** Null for widgets added or copied in this edit (drawn after Done). */
  node: ReactNode | false | null;
  isNew: boolean;
}

export function HomeEditor({
  look,
  source,
  widgets,
  choices,
  target = "mine",
}: {
  look: "grid" | "soft";
  /** Where the widgets came from: the person's own Home, the business default, or Grid's built-in Home. */
  source: "mine" | "business" | "builtIn";
  widgets: DrawnWidget[];
  choices: WidgetChoice[];
  /** "mine": the person's own Home. "business": the business's default Home (Settings › Widgets, always editing). */
  target?: "mine" | "business";
}) {
  const router = useRouter();
  const forBusiness = target === "business";
  // Saved rows of what's being edited keep their ids; anything drawn from a default starts new.
  const ownSource = forBusiness ? "business" : "mine";
  const toDraft = (): DraftWidget[] =>
    widgets.map((widget) => ({
      key: widget.placementId,
      savedId: source === ownSource ? widget.placementId : null,
      widgetKey: widget.widgetKey,
      title: widget.title,
      customTitle: widget.customTitle,
      size: widget.size,
      settings: widget.settings,
      node: widget.node,
      isNew: false,
    }));
  const [draft, setDraft] = useState<DraftWidget[] | null>(forBusiness ? toDraft : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ widget: DraftWidget; index: number } | null>(null);
  const choiceOf = useMemo(() => new Map(choices.map((choice) => [choice.widgetKey, choice])), [choices]);
  const gap = look === "soft" ? "gap-5" : "gap-4 sm:gap-6";

  const startEditing = () => {
    setError(null);
    setDraft(toDraft());
  };

  const stopEditing = () => {
    setRemoved(null);
    setAdding(false);
    setSettingsFor(null);
    // The business default is only ever edited: leaving goes back to Settings › Widgets.
    if (forBusiness) return router.push("/settings/widgets");
    setDraft(null);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await api(forBusiness ? "/home/default" : "/home/layout", {
        method: "PUT",
        body: {
          placements: draft.map((widget) => ({
            id: widget.savedId,
            widgetKey: widget.widgetKey,
            customTitle: widget.customTitle,
            size: widget.size,
            widgetSettings: widget.settings,
          })),
        },
      });
      stopEditing();
      router.refresh();
    } catch {
      setError(forBusiness ? "Couldn't save the default Home. Check your connection and press Done again." : "Couldn't save your Home. Check your connection and press Done again.");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setSaving(true);
    setError(null);
    try {
      await api(forBusiness ? "/home/default/reset" : "/home/layout/reset", { method: "POST" });
      setConfirmingReset(false);
      stopEditing();
      router.refresh();
    } catch {
      setError("Couldn't reset your Home. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  // Not editing: just the widgets, and Edit Home at the bottom.
  if (!draft) {
    return (
      <>
        <div className={cn("grid grid-cols-1 items-stretch sm:grid-cols-2 lg:grid-cols-3", gap)}>
          {/* false: the widget left it to another on this Home (On site now's greeting heads Today). */}
          {widgets
            .filter((widget) => widget.node !== false)
            .map((widget) => (
              <div key={widget.placementId} data-widget={widget.widgetKey} className={cn("min-w-0", SIZE_SPAN[widget.size])}>
                {widget.node ?? <WidgetCard look={look} title={widget.title} empty="Couldn't load this widget. Try again in a minute." />}
              </div>
            ))}
        </div>
        {!widgets.length && (
          <WidgetCard look={look} title="Your Home is empty" empty="Press Edit Home and add the widgets you want to see here." />
        )}
        <div className="flex justify-center pt-2">
          <Button variant="outline" onClick={startEditing}>
            <Icon name="edit" /> Edit Home
          </Button>
        </div>
      </>
    );
  }

  const update = (key: string, change: Partial<DraftWidget>) => setDraft((current) => current!.map((widget) => (widget.key === key ? { ...widget, ...change } : widget)));

  const move = (key: string, step: -1 | 1) =>
    setDraft((current) => {
      const index = current!.findIndex((widget) => widget.key === key);
      const target = index + step;
      if (index < 0 || target < 0 || target >= current!.length) return current;
      return arrayMove(current!, index, target);
    });

  const remove = (key: string) => {
    const index = draft.findIndex((widget) => widget.key === key);
    if (index < 0) return;
    setRemoved({ widget: draft[index]!, index });
    setDraft(draft.filter((widget) => widget.key !== key));
  };

  const undoRemove = () => {
    if (!removed) return;
    setDraft((current) => {
      const next = [...current!];
      next.splice(Math.min(removed.index, next.length), 0, removed.widget);
      return next;
    });
    setRemoved(null);
  };

  const duplicate = (key: string) => {
    const index = draft.findIndex((widget) => widget.key === key);
    const original = draft[index];
    if (!original) return;
    const copy: DraftWidget = { ...original, key: newId(), savedId: null, node: null, isNew: true, customTitle: null, title: choiceOf.get(original.widgetKey)?.name ?? original.title };
    setDraft([...draft.slice(0, index + 1), copy, ...draft.slice(index + 1)]);
  };

  const add = (choice: WidgetChoice) => {
    const settings: WidgetSettings = {};
    for (const setting of choice.settings) settings[setting.key] = setting.defaultValue;
    setDraft([...draft, { key: newId(), savedId: null, widgetKey: choice.widgetKey, title: choice.name, customTitle: null, size: choice.defaultSize, settings, node: null, isNew: true }]);
    setAdding(false);
  };

  const onHome = new Map<string, number>();
  for (const widget of draft) onHome.set(widget.widgetKey, (onHome.get(widget.widgetKey) ?? 0) + 1);
  const editingSettings = settingsFor ? draft.find((widget) => widget.key === settingsFor) : undefined;

  return (
    <>
      <div className="rounded-xl bg-primary/10 px-4 py-3 text-sm">
        <p className="font-semibold">{forBusiness ? "Editing the business's default Home" : "Editing your Home"}</p>
        <p className="text-muted-foreground">
          {forBusiness
            ? "New members start with this, and Reset to default brings it back. Widgets show as they look for you. Drag by the handle to move, or a widget's right edge to resize. Nothing changes until you press Done."
            : "Drag widgets by their handle to move them, or drag a widget's right edge to make it wider or narrower. ⋯ also moves, sizes, copies and sets them up. Nothing changes until you press Done."}
        </p>
      </div>
      {error && <Alert variant="error">{error}</Alert>}

      <EditableGrid draft={draft} gap={gap} onReorder={setDraft}>
        {draft.map((widget, index) => {
          const choice = choiceOf.get(widget.widgetKey);
          return (
            <EditableWidget key={widget.key} widget={widget} look={look} sizes={choice?.sizes ?? [widget.size]} onSize={(size) => update(widget.key, { size })}>
              <WidgetToolbar
                title={widget.customTitle ?? widget.title}
                canMoveUp={index > 0}
                canMoveDown={index < draft.length - 1}
                sizes={choice?.sizes ?? [widget.size]}
                size={widget.size}
                hasSettings
                canCopy={!!choice?.allowsMultipleCopies}
                onMove={(step) => move(widget.key, step)}
                onSize={(size) => update(widget.key, { size })}
                onSettings={() => setSettingsFor(widget.key)}
                onCopy={() => duplicate(widget.key)}
                onRemove={() => remove(widget.key)}
              />
            </EditableWidget>
          );
        })}
      </EditableGrid>

      {!draft.length && <WidgetCard look={look} title="No widgets" empty="Your Home is empty. Add a widget, or Reset to default." />}

      <div className="flex flex-col items-center gap-2 pt-2 pb-28 md:pb-20">
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Icon name="plus" /> Add widget
        </Button>
        <Button variant="ghost" className="text-muted-foreground" onClick={() => setConfirmingReset(true)} disabled={saving}>
          <Icon name="reopen" /> {forBusiness ? "Back to Grid's built-in Home" : "Reset to default"}
        </Button>
      </div>

      {/* Done and Cancel stay in reach while scrolling. */}
      <div className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-md items-center gap-2 rounded-xl border bg-card p-2 shadow-lg md:bottom-6">
        <Button variant="ghost" className="flex-1" onClick={stopEditing} disabled={saving}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Done"}
        </Button>
      </div>

      {removed && <UndoBar text={`Removed “${removed.widget.customTitle ?? removed.widget.title}”`} onUndo={undoRemove} onDone={() => setRemoved(null)} />}

      <AddWidgetSheet open={adding} onClose={() => setAdding(false)} choices={choices} onHome={onHome} onAdd={add} />

      {editingSettings && (
        <WidgetSettingsSheet
          widget={editingSettings}
          choice={choiceOf.get(editingSettings.widgetKey)}
          onClose={() => setSettingsFor(null)}
          onSave={(change) => {
            const settingsChanged = JSON.stringify(change.settings) !== JSON.stringify(editingSettings.settings);
            // New settings need the server to draw it again: show the placeholder until Done.
            update(editingSettings.key, settingsChanged ? { ...change, node: null, isNew: true } : change);
            setSettingsFor(null);
          }}
        />
      )}

      <Sheet open={confirmingReset} onOpenChange={(open) => !open && setConfirmingReset(false)}>
        <SheetContent
          desktop="dialog"
          title={forBusiness ? "Go back to Grid's built-in Home?" : "Reset Home to the default?"}
          description={
            forBusiness
              ? "The business's own default goes, and new members start with Grid's built-in Home. Nobody's own Home changes."
              : source === "mine"
                ? "Your own layout goes, and you get the business's default Home."
                : "You already have the default Home. This undoes the changes in this edit."
          }
          footer={
            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={() => setConfirmingReset(false)}>
                {forBusiness ? "Keep it" : "Keep mine"}
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={
                  source === ownSource
                    ? reset
                    : () => {
                        setConfirmingReset(false);
                        startEditing();
                      }
                }
                disabled={saving}
              >
                Reset
              </Button>
            </div>
          }
        >
          <span />
        </SheetContent>
      </Sheet>
    </>
  );
}

/** The grid in edit mode: drag by the handle (mouse, finger or keyboard). */
function EditableGrid({ draft, gap, onReorder, children }: { draft: DraftWidget[]; gap: string; onReorder: (next: DraftWidget[]) => void; children: ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = draft.findIndex((widget) => widget.key === active.id);
    const to = draft.findIndex((widget) => widget.key === over.id);
    if (from >= 0 && to >= 0) onReorder(arrayMove(draft, from, to));
  };
  // A fixed id, so the drag's screen-reader ids are the same on the server and in the browser.
  const dragId = useId();
  return (
    <DndContext id={dragId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={draft.map((widget) => widget.key)} strategy={rectSortingStrategy}>
        <div className={cn("grid grid-cols-1 items-stretch sm:grid-cols-2 lg:grid-cols-3", gap)}>{children}</div>
      </SortableContext>
    </DndContext>
  );
}

/**
 * The allowed size nearest to a number of columns, on a grid this many
 * columns across. On a two-column grid "wide" and "full" look the same, so
 * the one it already is stays.
 */
function sizeForColumns(columns: number, gridColumns: number, sizes: WidgetSize[], current: WidgetSize): WidgetSize {
  const columnsOf = (size: WidgetSize) => Math.min(WIDGET_SIZE_COLUMNS[size], gridColumns);
  const ranked = [...sizes].sort(
    (first, second) =>
      Math.abs(columnsOf(first) - columns) - Math.abs(columnsOf(second) - columns) ||
      Number(second === current) - Number(first === current) ||
      WIDGET_SIZE_COLUMNS[first] - WIDGET_SIZE_COLUMNS[second],
  );
  return ranked[0] ?? current;
}

/**
 * Drag the right edge of a widget to resize it (decided Dec 2026): it snaps
 * to whole columns as you go, to the sizes the widget comes in. With a
 * keyboard, the arrow keys on the edge make it narrower or wider. Tablets
 * and up only: phones show every widget full width.
 */
function ResizeEdge({ title, sizes, size, onSize }: { title: string; sizes: WidgetSize[]; size: WidgetSize; onSize: (size: WidgetSize) => void }) {
  const [resizing, setResizing] = useState(false);
  const start = useRef<{ pointerX: number; width: number; columnWidth: number; columnGap: number; gridColumns: number } | null>(null);
  if (sizes.length < 2) return null;

  const begin = (pointerEvent: React.PointerEvent<HTMLDivElement>) => {
    const widgetBox = pointerEvent.currentTarget.closest<HTMLElement>("[data-widget]");
    const grid = widgetBox?.parentElement;
    if (!widgetBox || !grid) return;
    const gridStyle = getComputedStyle(grid);
    const gridColumns = gridStyle.gridTemplateColumns.split(" ").filter(Boolean).length;
    const columnGap = parseFloat(gridStyle.columnGap) || 0;
    const columnWidth = (grid.clientWidth - columnGap * (gridColumns - 1)) / gridColumns;
    start.current = { pointerX: pointerEvent.clientX, width: widgetBox.getBoundingClientRect().width, columnWidth, columnGap, gridColumns };
    pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId);
    setResizing(true);
  };

  const follow = (pointerEvent: React.PointerEvent<HTMLDivElement>) => {
    const from = start.current;
    if (!from) return;
    const wanted = from.width + (pointerEvent.clientX - from.pointerX);
    const columns = Math.min(from.gridColumns, Math.max(1, Math.round((wanted + from.columnGap) / (from.columnWidth + from.columnGap))));
    const next = sizeForColumns(columns, from.gridColumns, sizes, size);
    if (next !== size) onSize(next);
  };

  const finish = () => {
    start.current = null;
    setResizing(false);
  };

  const step = (direction: -1 | 1) => {
    const index = sizes.indexOf(size);
    const next = sizes[Math.min(sizes.length - 1, Math.max(0, index + direction))];
    if (next && next !== size) onSize(next);
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`Width of ${title}`}
      aria-valuemin={0}
      aria-valuemax={sizes.length - 1}
      aria-valuenow={sizes.indexOf(size)}
      aria-valuetext={SIZE_NAMES[size]}
      title="Drag to make it wider or narrower"
      onPointerDown={begin}
      onPointerMove={follow}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyDown={(keyEvent) => {
        if (keyEvent.key === "ArrowRight" || keyEvent.key === "ArrowUp") {
          keyEvent.preventDefault();
          step(1);
        } else if (keyEvent.key === "ArrowLeft" || keyEvent.key === "ArrowDown") {
          keyEvent.preventDefault();
          step(-1);
        }
      }}
      className="group absolute top-11 right-0 bottom-0 z-20 hidden w-4 cursor-ew-resize touch-none items-center justify-center sm:flex"
    >
      <span className={cn("h-12 w-1.5 rounded-full bg-primary/50 transition-colors group-hover:bg-primary", resizing && "bg-primary")} />
    </div>
  );
}

/** One widget in edit mode: its toolbar, then what it shows (dimmed, can't be tapped), with its right edge to drag for size. */
function EditableWidget({
  widget,
  look,
  sizes,
  onSize,
  children,
}: {
  widget: DraftWidget;
  look: "grid" | "soft";
  sizes: WidgetSize[];
  onSize: (size: WidgetSize) => void;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: widget.key });
  return (
    <div
      ref={setNodeRef}
      data-widget={widget.widgetKey}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden ring-2 ring-primary/40 ring-dashed",
        look === "soft" ? "rounded-[24px]" : "rounded-xl",
        SIZE_SPAN[widget.size],
        isDragging && "z-10 opacity-80 shadow-xl",
      )}
    >
      <ResizeEdge title={widget.customTitle ?? widget.title} sizes={sizes} size={widget.size} onSize={onSize} />
      <div className="flex items-center gap-1 bg-muted/60 pr-1">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Drag ${widget.customTitle ?? widget.title} to move it`}
          className="flex size-touch shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground active:cursor-grabbing"
        >
          <Icon name="grip" className="size-5" />
        </button>
        {children}
      </div>
      <div aria-hidden className="pointer-events-none flex-1 opacity-60 select-none">
        {widget.isNew || widget.node === null ? (
          <WidgetCard look={look} title={widget.customTitle ?? widget.title} empty="Shows here when you press Done." />
        ) : widget.node === false ? (
          <WidgetCard look={look} title={widget.customTitle ?? widget.title} empty="Shown inside another widget right now (On site now's greeting heads Today)." />
        ) : (
          widget.node
        )}
      </div>
    </div>
  );
}

function WidgetToolbar({
  title,
  canMoveUp,
  canMoveDown,
  sizes,
  size,
  hasSettings,
  canCopy,
  onMove,
  onSize,
  onSettings,
  onCopy,
  onRemove,
}: {
  title: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  sizes: WidgetSize[];
  size: WidgetSize;
  hasSettings: boolean;
  canCopy: boolean;
  onMove: (step: -1 | 1) => void;
  onSize: (size: WidgetSize) => void;
  onSettings: () => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`More for ${title}`}>
            <Icon name="more" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {hasSettings && (
            <DropdownMenuItem onSelect={onSettings}>
              <Icon name="sliders" /> Settings
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={!canMoveUp} onSelect={() => onMove(-1)}>
            <Icon name="arrow-up" /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canMoveDown} onSelect={() => onMove(1)}>
            <Icon name="arrow-down" /> Move down
          </DropdownMenuItem>
          {sizes.length > 1 && (
            <>
              <DropdownMenuSeparator />
              {sizes.map((choice) => (
                <DropdownMenuItem key={choice} onSelect={() => onSize(choice)}>
                  <Icon name="grid" /> <span className="flex-1">{SIZE_NAMES[choice]}</span>
                  {choice === size && <Icon name="check" className="text-primary" />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          )}
          {canCopy && (
            <DropdownMenuItem onSelect={onCopy}>
              <Icon name="copy" /> Duplicate
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onRemove}>
            <Icon name="trash" /> Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="ghost" size="icon" aria-label={`Remove ${title}`} onClick={onRemove} className="text-destructive">
        <Icon name="minus" />
      </Button>
    </>
  );
}

/** "+ Add widget": every widget the person could add, grouped by Block. */
function AddWidgetSheet({
  open,
  onClose,
  choices,
  onHome,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  choices: WidgetChoice[];
  onHome: ReadonlyMap<string, number>;
  onAdd: (choice: WidgetChoice) => void;
}) {
  const groups = new Map<string, WidgetChoice[]>();
  for (const choice of choices) groups.set(choice.blockName, [...(groups.get(choice.blockName) ?? []), choice]);
  return (
    <Sheet open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent title="Add widget" description="It goes at the bottom of Home. Move it from there.">
        <div className="flex flex-col gap-4 px-2 pb-4">
          {[...groups].map(([blockName, group]) => (
            <section key={blockName}>
              <h3 className="mb-1 px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{blockName}</h3>
              <ul className="flex flex-col gap-1">
                {group.map((choice) => {
                  const count = onHome.get(choice.widgetKey) ?? 0;
                  const locked = choice.status === "locked";
                  const full = count > 0 && !choice.allowsMultipleCopies;
                  return (
                    <li key={choice.widgetKey}>
                      <button
                        type="button"
                        disabled={locked || full}
                        onClick={() => onAdd(choice)}
                        className="flex min-h-touch w-full items-start gap-3 rounded-md px-2 py-2.5 text-left hover:bg-hover disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted", locked && "opacity-50")}>
                          <Icon name={choice.icon} className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn("block font-semibold", locked && "text-muted-foreground")}>{choice.name}</span>
                          <span className="block text-sm text-muted-foreground">
                            {locked ? `Add ${blockName} from the Store to unlock this.` : choice.description}
                          </span>
                        </span>
                        {count > 0 && (
                          <span className="mt-1 shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                            On Home{count > 1 ? ` ×${count}` : ""}
                          </span>
                        )}
                        {locked && <Icon name="key" className="mt-1 size-4 shrink-0 text-muted-foreground" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** ⋯ → Settings: a name of its own, and the widget's own settings. */
function WidgetSettingsSheet({
  widget,
  choice,
  onClose,
  onSave,
}: {
  widget: DraftWidget;
  choice: WidgetChoice | undefined;
  onClose: () => void;
  onSave: (change: { customTitle: string | null; settings: WidgetSettings }) => void;
}) {
  const [name, setName] = useState(widget.customTitle ?? "");
  const [settings, setSettings] = useState<WidgetSettings>(widget.settings);
  const defaultName = choice?.name ?? widget.title;
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={`${widget.customTitle ?? widget.title} settings`}
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button className="flex-1" onClick={() => onSave({ customTitle: name.trim() || null, settings })}>
              Save
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 px-4 pb-4">
          <Field label="Name" hint={`Leave it empty to use “${defaultName}”.`} placeholder={defaultName} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
          {(choice?.settings ?? []).map((setting) => (
            <SettingField key={setting.key} setting={setting} value={settings[setting.key] ?? setting.defaultValue} onChange={(value) => setSettings({ ...settings, [setting.key]: value })} />
          ))}
          {!choice?.settings.length && <p className="text-sm text-muted-foreground">This widget has no other settings.</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** "Removed “Today” · Undo", for a few seconds after a widget is removed. */
function UndoBar({ text, onUndo, onDone }: { text: string; onUndo: () => void; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), 6000);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <div role="status" className="fixed inset-x-4 bottom-44 z-40 mx-auto flex max-w-md items-center gap-3 rounded-lg border bg-card py-1 pr-1 pl-4 shadow-lg md:bottom-24">
      <span className="min-w-0 flex-1 truncate text-sm">{text}</span>
      <Button variant="ghost" className="text-primary" onClick={onUndo}>
        Undo
      </Button>
    </div>
  );
}
