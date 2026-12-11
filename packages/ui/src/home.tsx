// Pieces for Home's widgets (docs/home-widgets.md) and the Soft look.
//   <WidgetCard>   the card every list widget sits in, in either look
//   <NumberWidget> a single number with a line under it (Active jobs, Quotes out)
//   <HomeTile>     what's inside a number widget
//   <AttentionRow> one row in "Needs attention" (panel slot "home.attention")
// Widgets say what's in them; Home places and sizes them.

import type { ReactNode } from "react";
import { Icon } from "./icons";
import { cn } from "./lib/utils";
import { rowLines } from "./blocks";

export function HomeTile({
  label,
  value,
  foot,
  progress,
  badge,
  href,
}: {
  label: string;
  value: string;
  foot?: string;
  /** 0–1: a bar under the foot line (e.g. share of tickets current). */
  progress?: number;
  badge?: string;
  href?: string;
}) {
  const body = (
    <>
      <span className="flex items-center gap-2 text-sm font-medium">
        {label}
        {badge && <span className="rounded-full bg-black/10 px-2 py-0.5 text-[11px] font-semibold">{badge}</span>}
      </span>
      <span className="mt-1 block text-3xl font-bold tracking-tight tabular-nums">{value}</span>
      <span className="flex-1" />
      {foot && <span className="mt-6 block text-xs opacity-80">{foot}</span>}
      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-black/15">
        <span className="block h-full rounded-full bg-current" style={{ width: `${Math.round(Math.max(0, Math.min(1, progress ?? 1)) * 100)}%` }} />
      </span>
    </>
  );
  return href ? (
    <a href={href} className="flex h-full flex-col hover:opacity-90">
      {body}
    </a>
  ) : (
    <div className="flex h-full flex-col">{body}</div>
  );
}

export function AttentionRow({
  title,
  description,
  badge,
  tone = "default",
  href,
}: {
  title: string;
  description?: string;
  badge?: string;
  tone?: "default" | "warning" | "destructive";
  href: string;
}) {
  return (
    <li>
      <a href={href} className="flex min-h-touch-lg items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover sm:px-6">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{title}</span>
            {badge && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-semibold",
                  tone === "destructive" ? "bg-destructive/15 text-destructive" : tone === "warning" ? "bg-warning/20 text-foreground" : "bg-muted text-foreground",
                )}
              >
                {badge}
              </span>
            )}
          </span>
          {description && <span className="mt-0.5 block text-sm text-muted-foreground">{description}</span>}
        </span>
        <Icon name="chevron-right" className="size-5 shrink-0 text-muted-foreground" />
      </a>
    </li>
  );
}

/** The "Needs attention" card around AttentionRows. */
export function AttentionList({ children, subtitle }: { children: ReactNode; subtitle?: string }) {
  return (
    <section className="overflow-hidden rounded-[24px] bg-card">
      <div className="px-4 pt-5 pb-2 sm:px-6">
        <h2 className="text-xl font-semibold tracking-tight">Needs attention</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <ul className={`${rowLines} pb-2`}>{children}</ul>
    </section>
  );
}

/**
 * The card a widget sits in. Grid look: a flat card like every Section.
 * Soft look: the rounded card with the outline button. When `empty` is set,
 * it's shown instead of the children (a widget never just disappears).
 */
export function WidgetCard({
  look,
  title,
  subtitle,
  href,
  linkLabel = "View all",
  empty,
  children,
}: {
  look: "grid" | "soft";
  title: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  /** Words to show when there's nothing in it ("No visits today"). */
  empty?: string | null;
  children?: ReactNode;
}) {
  const body = empty ? <p className={cn("text-muted-foreground", look === "soft" ? "px-5 pb-5" : "px-4 pb-4 sm:px-6")}>{empty}</p> : children;
  return (
    <section data-slot="widget" className={cn("h-full overflow-hidden bg-card", look === "soft" ? "rounded-[24px]" : "rounded-xl")}>
      <div className={cn("flex min-h-touch items-center justify-between gap-3", look === "soft" ? "px-5 pt-4 pb-2" : "px-4 pt-3 pb-2 sm:px-6")}>
        <div className="min-w-0">
          <h2 className={cn("font-semibold tracking-tight", look === "soft" ? "text-xl" : "text-lg")}>{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {href && (
          <a
            href={href}
            className={cn(
              "-my-1 inline-flex min-h-touch shrink-0 items-center gap-1 text-sm font-semibold",
              look === "soft" ? "rounded-full border border-border px-4 hover:bg-hover" : "text-primary hover:underline",
            )}
          >
            {linkLabel}
            {look === "grid" && <Icon name="chevron-right" className="size-4" />}
          </a>
        )}
      </div>
      {/* Lists that bring their own card (JobRows) sit flat inside a widget. */}
      <div className="[&_[data-slot=card]]:rounded-none [&_[data-slot=card]]:bg-transparent">{body}</div>
    </section>
  );
}

const TILE_COLOURS = ["bg-tile-1", "bg-tile-2", "bg-tile-3"] as const;

/**
 * A number widget: a HomeTile in its own card. In the Soft look it takes one
 * of the three tile colours (`colour` 1–3), as the hero's tiles did.
 */
export function NumberWidget({ look, colour = 1, children }: { look: "grid" | "soft"; colour?: 1 | 2 | 3; children: ReactNode }) {
  return (
    <div
      data-slot="widget"
      className={cn(
        "flex h-full min-h-44 flex-col p-4 sm:p-5",
        look === "soft" ? cn("rounded-[16px] text-tile-foreground", TILE_COLOURS[colour - 1]) : "rounded-xl bg-card",
      )}
    >
      {children}
    </div>
  );
}
