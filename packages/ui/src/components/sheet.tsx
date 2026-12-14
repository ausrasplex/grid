"use client";

import * as React from "react";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "../lib/utils";
import { InfoTip } from "./info-tip";
import { isLongDescription } from "../lib/info-tip-length";

// shadcn/ui sheet. On phones a bottom drawer (thumb-reachable). From tablet
// width up (768px) it becomes, by `desktop`:
//   "drawer" (default)  slides in from the right: details, lists, pickers, longer editors
//   "dialog"            a centred box: short forms and questions ("Delete Level 3?")
// side="right" / "left" stay that side everywhere.
// A bottom sheet's handle (and title row) can be dragged down to close it.
export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

const layouts = {
  bottom: "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl border-t pb-safe data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom",
  right: "inset-y-0 right-0 h-full w-[85vw] max-w-md border-l pt-safe pb-safe data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right",
  left: "inset-y-0 left-0 h-full w-[85vw] max-w-md border-r pt-safe pb-safe data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left",
  dialog:
    "top-1/2 left-1/2 max-h-[85dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border pb-2 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
} as const;

const WIDE = "(min-width: 48rem)";

/** Let go past this share of the sheet's height (or flick faster than CLOSE_SPEED) and it closes. */
const CLOSE_SHARE = 0.25;
/** Pixels per millisecond: a quick flick down closes even a short drag. */
const CLOSE_SPEED = 0.5;

/**
 * Drag a bottom sheet down by its handle (or title) to close it. The sheet
 * follows the finger; let go far enough or fast enough and it slides away and
 * closes, otherwise it springs back. Moves the sheet directly (no re-render
 * per frame).
 */
function useDragToClose(sheetRef: React.RefObject<HTMLDivElement | null>, closeRef: React.RefObject<HTMLButtonElement | null>) {
  const drag = React.useRef<{ pointerId: number; startY: number; distance: number; lastY: number; lastTime: number; speed: number } | null>(null);

  const moveSheet = (distance: number, animated: boolean) => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = animated ? "transform 200ms ease-out" : "none";
    sheet.style.transform = distance ? `translateY(${distance}px)` : "";
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    // Not from the close button, and only the main button / a finger.
    if ((event.target as HTMLElement).closest("button") || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, startY: event.clientY, distance: 0, lastY: event.clientY, lastTime: event.timeStamp, speed: 0 };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    // Down follows the finger; up doesn't move it past where it opened.
    current.distance = Math.max(0, event.clientY - current.startY);
    const elapsed = event.timeStamp - current.lastTime;
    if (elapsed > 0) current.speed = (event.clientY - current.lastY) / elapsed;
    current.lastY = event.clientY;
    current.lastTime = event.timeStamp;
    moveSheet(current.distance, false);
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    const sheet = sheetRef.current;
    if (!sheet || current.distance === 0) return moveSheet(0, false);
    const farEnough = current.distance > sheet.offsetHeight * CLOSE_SHARE;
    const flicked = current.speed > CLOSE_SPEED && current.distance > 8;
    if (farEnough || flicked) {
      moveSheet(sheet.offsetHeight, true);
      // Close once it has slid away. It's already off screen, so no slide-out
      // as well (set on this sheet only: it's gone once closed).
      window.setTimeout(() => {
        sheet.style.animation = "none";
        closeRef.current?.click();
      }, 200);
    } else {
      moveSheet(0, true);
    }
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };
}

/** True from tablet width up. False on the server (sheets only open after a tap anyway). */
function useWide(): boolean {
  return React.useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

export function SheetContent({
  className,
  children,
  side = "bottom",
  desktop = "drawer",
  title,
  description,
  footer,
  headerActions,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "bottom" | "right" | "left";
  /** How a bottom sheet shows from tablet width up. */
  desktop?: "drawer" | "dialog";
  title: string;
  description?: string;
  /** The main buttons (Cancel, Save), pinned to the bottom while the form scrolls. */
  footer?: React.ReactNode;
  /** Small icon buttons beside the close button (the Filters dialog's Save). */
  headerActions?: React.ReactNode;
}) {
  const wide = useWide();
  const tipped = isLongDescription(description);
  const layout = side === "bottom" && wide ? (desktop === "dialog" ? "dialog" : "right") : side;
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const dragHandlers = useDragToClose(sheetRef, closeRef);
  // Phones' bottom sheet: the handle strip and the title row can be dragged down to close.
  const draggable = layout === "bottom" ? { ...dragHandlers, className: "touch-none select-none" } : null;
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <SheetPrimitive.Content
        ref={sheetRef}
        className={cn(
          "fixed z-50 flex flex-col gap-2 overflow-y-auto overscroll-contain bg-popover text-popover-foreground shadow-xl",
          "data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=closed]:animate-out data-[state=closed]:duration-200",
          layout === "dialog" && "data-[state=open]:duration-200 data-[state=closed]:duration-150",
          layouts[layout],
          className,
        )}
        {...props}
      >
        {/* The handle: a full-width strip, so it's easy to grab. */}
        {draggable && (
          <div aria-hidden {...draggable} className={cn("-mb-2 flex h-6 shrink-0 cursor-grab items-end justify-center active:cursor-grabbing", draggable.className)}>
            <div className="h-1.5 w-12 rounded-full bg-muted" />
          </div>
        )}
        <div
          {...draggable}
          className={cn("flex items-center justify-between gap-2 px-4", layout === "bottom" ? "pt-2" : "pt-3", draggable?.className)}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <SheetPrimitive.Title className="text-lg font-semibold">{title}</SheetPrimitive.Title>
            {/* A long description goes behind a ? beside the title (Dec 2026). */}
            {tipped && <InfoTip label={`About ${title}`}>{description}</InfoTip>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
          {headerActions}
          <SheetPrimitive.Close ref={closeRef} className="inline-flex size-touch shrink-0 items-center justify-center rounded-full hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </SheetPrimitive.Close>
          </div>
        </div>
        {description ? (
          <SheetPrimitive.Description className={tipped ? "sr-only" : "px-4 text-sm text-muted-foreground"}>{description}</SheetPrimitive.Description>
        ) : (
          <SheetPrimitive.Description className="sr-only">{title}</SheetPrimitive.Description>
        )}
        <div className={cn("px-2", footer ? "pb-2" : "pb-4")}>{children}</div>
        {footer && (
          <div className="sticky bottom-0 mt-auto flex gap-2 border-t bg-popover px-4 pt-3 pb-4 [&>*]:flex-1">{footer}</div>
        )}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}
