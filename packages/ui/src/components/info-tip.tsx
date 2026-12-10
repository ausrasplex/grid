"use client";

// The round "?" beside a title whose description is long (decided Dec 2026,
// to cut clutter on phones). Tap or click it and the description opens in a
// small box; tap anywhere else or press Esc to close it. It's a popover, not
// a hover tooltip, so it works the same with a finger.
import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { CircleHelp } from "lucide-react";
import { cn } from "../lib/utils";
import { isLongDescription } from "../lib/info-tip-length";

export function InfoTip({
  label,
  children,
  className,
  inLabel = false,
}: {
  /** What it's about, read out by screen readers: "About Email tracking". */
  label: string;
  children: React.ReactNode;
  className?: string;
  /**
   * Inside a <label> (a switch row): drawn as a span, so tapping the row's
   * words still flips the switch, and tapping the ? doesn't.
   */
  inLabel?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  // Opened by hand, never through the label, a sheet's drag strip or a row link around it.
  const toggle = (event: React.SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setOpen((wasOpen) => !wasOpen);
  };
  const look = cn(
    // 24px to look at, with a 44px area to tap (the after: box).
    "relative inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full align-middle text-muted-foreground transition-colors after:absolute after:-inset-2.5 hover:bg-hover hover:text-foreground data-[state=open]:bg-hover data-[state=open]:text-foreground",
    className,
  );
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        {inLabel ? (
          <span
            role="button"
            tabIndex={0}
            aria-label={label}
            className={look}
            onClick={toggle}
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") toggle(event);
            }}
          >
            <CircleHelp className="size-5" aria-hidden />
          </span>
        ) : (
          <button type="button" aria-label={label} className={look} onClick={toggle} onPointerDown={(event) => event.stopPropagation()}>
            <CircleHelp className="size-5" aria-hidden />
          </button>
        )}
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          side="bottom"
          sideOffset={6}
          collisionPadding={12}
          onClick={(event) => event.stopPropagation()}
          className={cn(
            "z-[60] w-(--radix-popover-content-available-width) max-w-80 rounded-xl border bg-popover p-3 text-sm leading-relaxed font-normal text-popover-foreground shadow-xl",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * A switch row's words (decided Dec 2026): its name, and its description
 * under it when short, else behind a ? beside the name. Put it inside the
 * row's <label> in place of the two spans.
 */
export function SwitchText({ title, description }: { title: React.ReactNode; description?: React.ReactNode }) {
  const tipped = typeof description === "string" && isLongDescription(description);
  return (
    <span className="min-w-0">
      <span className="flex items-center gap-1.5 font-medium">
        <span className="min-w-0">{title}</span>
        {tipped && (
          <InfoTip inLabel label={typeof title === "string" ? `About ${title}` : "More about this"}>
            {description}
          </InfoTip>
        )}
      </span>
      {description && !tipped && <span className="block text-sm text-muted-foreground">{description}</span>}
    </span>
  );
}
