"use client";

// The template editor's left side: the elements to add (drag them in, or
// tap to add under the selected one) and the outline of the template,
// where elements are dragged up and down, into columns and sections.

import { useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Briefcase,
  Building2,
  Columns3,
  GripVertical,
  Heading,
  Image,
  KeyRound,
  Landmark,
  ListPlus,
  MessageSquareText,
  Minus,
  MousePointerClick,
  MoveVertical,
  PanelTop,
  PenLine,
  Pilcrow,
  Plus,
  Receipt,
  RectangleHorizontal,
  Rows3,
  ScrollText,
  SeparatorHorizontal,
  Sigma,
  Signature,
  Square,
  Table,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@grid/ui";
import type { ElementMeta, ElementNode } from "../types";
import { ROOT, flatten } from "./tree";

const ICONS: Record<string, LucideIcon> = {
  Briefcase,
  Building2,
  Columns3,
  Heading,
  Image,
  KeyRound,
  Landmark,
  ListPlus,
  MessageSquareText,
  Minus,
  MousePointerClick,
  MoveVertical,
  PanelTop,
  PenLine,
  Pilcrow,
  Receipt,
  RectangleHorizontal,
  Rows3,
  ScrollText,
  SeparatorHorizontal,
  Sigma,
  Signature,
  Table,
  UserRound,
};

export function ElementIcon({ name, className }: { name: string; className?: string }) {
  const IconComponent = ICONS[name] ?? Square;
  return <IconComponent className={cn("size-4 shrink-0", className)} />;
}

/** A short line about an element for the outline: its heading or text. */
export function summaryOf(node: ElementNode): string {
  const text = node.options.text ?? node.options.heading ?? node.options.label ?? node.options.title;
  if (typeof text === "string" && text.trim()) return text.trim();
  const content = node.options.content as { content?: { content?: { text?: string }[] }[] } | undefined;
  const first = content?.content?.[0]?.content?.find((part) => part.text)?.text;
  return first ? first.slice(0, 40) : "";
}

/** Where a drag ended: an element (go before it) or an empty list's drop zone. */
export type DropTarget = { listId: string; index: number };

/**
 * The innermost place under the pointer wins (a column inside a row, not
 * the row around it); away from everything, the nearest.
 */
const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args).filter((hit) => hit.id !== args.active.id);
  if (!within.length) return closestCenter(args);
  const area = (id: string | number) => {
    const rect = args.droppableRects.get(id);
    return rect ? rect.width * rect.height : Infinity;
  };
  return [...within].sort((first, second) => area(first.id) - area(second.id));
};

// ---------------------------------------------------------------------

function PaletteItem({ element, onAdd }: { element: ElementMeta; onAdd: () => void }) {
  // Tap adds it; drag (past a few pixels) carries it into the outline.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `new:${element.type}`, data: { kind: "new", type: element.type } });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      {...attributes}
      onClick={onAdd}
      title={`${element.description}. Tap to add, or drag into the outline.`}
      className={cn("flex min-h-touch touch-none items-center gap-2 rounded-lg border bg-card px-2 py-1 text-left text-sm hover:bg-hover", isDragging && "opacity-50")}
    >
      <ElementIcon name={element.icon} className="text-muted-foreground" />
      <span className="min-w-0 flex-1 leading-tight font-medium">{element.label}</span>
    </button>
  );
}

function SortableRow({
  node,
  listId,
  meta,
  depth,
  selected,
  onSelect,
  children,
}: {
  node: ElementNode;
  listId: string;
  meta: ElementMeta | undefined;
  depth: number;
  selected: boolean;
  onSelect: () => void;
  children?: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: node.id, data: { kind: "node", listId } });
  const summary = summaryOf(node);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "opacity-40")}>
      <div className={cn("flex items-center rounded-lg", selected ? "bg-primary/15 ring-1 ring-primary" : "hover:bg-hover")}>
        <span {...listeners} {...attributes} aria-label={`Move ${meta?.label ?? node.type}`} className="flex h-touch w-8 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground">
          <GripVertical className="size-4" />
        </span>
        <button type="button" onClick={onSelect} className="flex min-h-touch min-w-0 flex-1 items-center gap-2 pr-2 text-left text-sm" aria-current={selected || undefined}>
          <ElementIcon name={meta?.icon ?? ""} className="text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{meta?.label ?? node.type}</span>
            {summary && <span className="block truncate text-xs text-muted-foreground">{summary}</span>}
          </span>
          {node.showWhen && <span className="text-[10px] text-muted-foreground" title={`Only when {${node.showWhen}} has a value`}>if</span>}
        </button>
      </div>
      {children && <div className={cn("ml-4 border-l pl-2", depth > 2 && "ml-2")}>{children}</div>}
    </li>
  );
}

function DropList({ listId, label, empty, children }: { listId: string; label?: string; empty: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `list:${listId}`, data: { kind: "list", listId } });
  return (
    <div ref={setNodeRef} className={cn("rounded-lg", isOver && "bg-primary/10")}>
      {label && <p className="px-2 pt-1 text-xs font-semibold text-muted-foreground">{label}</p>}
      {empty ? <p className={cn("m-1 rounded-md border border-dashed px-2 py-3 text-center text-xs text-muted-foreground", isOver && "border-primary")}>Drag elements here</p> : children}
    </div>
  );
}

function NodeList({ nodes, listId, depth, metas, selectedId, onSelect }: { nodes: ElementNode[]; listId: string; depth: number; metas: Map<string, ElementMeta>; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <SortableContext id={listId} items={nodes.map((node) => node.id)} strategy={verticalListSortingStrategy}>
      <ul className="flex flex-col gap-0.5">
        {nodes.map((node) => (
          <SortableRow key={node.id} node={node} listId={listId} meta={metas.get(node.type)} depth={depth} selected={selectedId === node.id} onSelect={() => onSelect(node.id)}>
            {node.children
              ? node.children.map((slot, index) => (
                  <DropList key={index} listId={`${node.id}:${index}`} label={node.children!.length > 1 ? `Column ${index + 1}` : undefined} empty={!slot.length}>
                    <NodeList nodes={slot} listId={`${node.id}:${index}`} depth={depth + 1} metas={metas} selectedId={selectedId} onSelect={onSelect} />
                  </DropList>
                ))
              : null}
          </SortableRow>
        ))}
      </ul>
    </SortableContext>
  );
}

export function Outline({
  body,
  elements,
  selectedId,
  onSelect,
  onMove,
  onAdd,
  readOnly,
}: {
  body: ElementNode[];
  elements: ElementMeta[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** An element dropped somewhere new. */
  onMove: (id: string, target: DropTarget) => void;
  /** A new element: dropped at a place, or tapped (no target: under the selected one). */
  onAdd: (type: string, target: DropTarget | null) => void;
  readOnly?: boolean;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const metas = new Map(elements.map((element) => [element.type, element]));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const flat = flatten(body);

  const targetFrom = (event: DragEndEvent): DropTarget | null => {
    const over = event.over;
    if (!over) return null;
    const data = over.data.current as { kind: string; listId: string } | undefined;
    if (data?.kind === "list") {
      const list = data.listId === ROOT ? body : (flat.find((entry) => entry.node.id === data.listId.split(":")[0])?.node.children?.[Number(data.listId.split(":")[1])] ?? []);
      return { listId: data.listId, index: list.length };
    }
    const entry = flat.find((row) => row.node.id === over.id);
    if (!entry) return null;
    const list = entry.listId === ROOT ? body : (flat.find((row) => row.node.id === entry.listId.split(":")[0])?.node.children?.[Number(entry.listId.split(":")[1])] ?? []);
    return { listId: entry.listId, index: list.findIndex((node) => node.id === over.id) };
  };

  const groups = [...new Set(elements.map((element) => element.group))];
  const draggingMeta = dragging?.startsWith("new:") ? metas.get(dragging.slice(4)) : metas.get(flat.find((entry) => entry.node.id === dragging)?.node.type ?? "");

  if (readOnly) {
    return (
      <ul className="flex flex-col gap-0.5">
        {flat.map(({ node, depth }) => (
          <li key={node.id} className="flex min-h-10 items-center gap-2 text-sm" style={{ paddingLeft: depth * 16 }}>
            <ElementIcon name={metas.get(node.type)?.icon ?? ""} className="text-muted-foreground" />
            <span className="font-medium">{metas.get(node.type)?.label ?? node.type}</span>
            <span className="truncate text-muted-foreground">{summaryOf(node)}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(event: DragStartEvent) => setDragging(String(event.active.id))}
      onDragCancel={() => setDragging(null)}
      onDragEnd={(event) => {
        setDragging(null);
        const target = targetFrom(event);
        if (!target) return;
        const activeId = String(event.active.id);
        if (activeId.startsWith("new:")) onAdd(activeId.slice(4), target);
        else if (activeId !== String(event.over?.id)) onMove(activeId, target);
      }}
    >
      <div className="flex flex-col gap-3">
        <details open className="group rounded-xl border p-2">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-1 text-sm font-semibold">
            <Plus className="size-4" /> Add elements
          </summary>
          <p className="px-1 pb-1 text-xs text-muted-foreground">Tap one to add it under the selected element, or drag it into the outline.</p>
          <div className="mt-1 flex flex-col gap-2">
            {groups.map((group) => (
              <div key={group}>
                <p className="mb-1 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group}</p>
                <div className="grid grid-cols-2 gap-1">
                  {elements
                    .filter((element) => element.group === group)
                    .map((element) => (
                      <PaletteItem key={element.type} element={element} onAdd={() => onAdd(element.type, null)} />
                    ))}
                </div>
              </div>
            ))}
          </div>
        </details>
        <div>
          <p className="mb-1 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Outline</p>
          <DropList listId={ROOT} empty={!body.length}>
            <NodeList nodes={body} listId={ROOT} depth={0} metas={metas} selectedId={selectedId} onSelect={(id) => onSelect(id)} />
          </DropList>
        </div>
      </div>
      <DragOverlay>
        {draggingMeta ? (
          <div className="flex min-h-touch items-center gap-2 rounded-lg border bg-popover px-3 text-sm font-medium shadow-lg">
            <ElementIcon name={draggingMeta.icon} /> {draggingMeta.label}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
