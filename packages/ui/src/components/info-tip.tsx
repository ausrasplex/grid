"use client";

// The round "?" beside a title whose description is long (decided Dec 2026,
// to cut clutter on phones). Tap or click it and the description opens in a
// small box; tap anywhere else or press Esc to close it. It's a popover, not
// a hover tooltip, so it works the same with a finger.
import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { CircleHelp } from "lucide-react";
import { cn } from "../lib/utils";

export function InfoTip({ label, children, className }: { /** What it's about, read out by screen readers: "About Email tracking". */ label: string; children: React.ReactNode; className?: string }) {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            // 24px to look at, with a 44px area to tap (the after: box).
            "relative inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors after:absolute after:-inset-2.5 hover:bg-hover hover:text-foreground data-[state=open]:bg-hover data-[state=open]:text-foreground",
            className,
          )}
        >
          <CircleHelp className="size-5" aria-hidden />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          side="bottom"
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            "z-50 w-(--radix-popover-content-available-width) max-w-80 rounded-xl border bg-popover p-3 text-sm leading-relaxed font-normal text-popover-foreground shadow-xl",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
