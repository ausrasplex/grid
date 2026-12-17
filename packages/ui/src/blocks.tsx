// Mobile-first building blocks every block page uses, so all blocks
// share the same layout rules:
//   - phones: single column, rounded cards inset from the screen edge,
//     header actions as icon buttons beside the title
//   - sm (640px+): header actions show their labels, row actions sit inline
//   - md (768px+, tablets): two-column grids where useful
import type { ReactNode } from "react";
import { ArrowLeft, ChevronRight, Inbox, Plus } from "lucide-react";
import { titleCase } from "@grid/core";
import { cn } from "./lib/utils";
import { Button, type ButtonProps } from "./components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/card";
import { InfoTip } from "./components/info-tip";
import { isLongDescription } from "./lib/info-tip-length";

/**
 * Page title with optional:
 *  - meta: a short muted line right under the title (counts, status), e.g. "12 members · 2 invited"
 *  - subtitle: a sentence describing the page
 *  - actions: kept beside the title on every screen size (use ActionButton)
 */
export function PageHeader({
  title,
  status,
  meta,
  subtitle,
  actions,
  back,
}: {
  title: string;
  /**
   * Where the page came from, shown above the title as "← Job name" (decided
   * Dec 2026: every page reached from a job looks like the invoice page).
   */
  back?: { href: string; label: string };
  /**
   * A status chip on its own line between the title and the meta line (a job's
   * "Active • Scheduled"). With one, the title stays on one line ("…" when too
   * long), the three lines have equal gaps and the buttons sit level with the
   * middle of them.
   */
  status?: ReactNode;
  meta?: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const tipped = isLongDescription(subtitle);
  // The buttons sit centred on the whole title block (title, back link, meta), not on the top line (Dec 2026).
  const header = (
    <header className="mb-4 flex items-center justify-between gap-3 sm:mb-6">
      <div className={cn("min-w-0", status && "flex flex-col items-start gap-2")}>
        {/* With a status chip (the job page) the title stays on one line, ending in "…" when it's too long. */}
        <h1
          title={status ? title : undefined}
          className={cn(
            "text-2xl font-bold leading-tight tracking-tight sm:text-3xl soft:text-[1.625rem] soft:tracking-[-0.02em] soft:sm:text-[1.625rem]",
            status ? "max-w-full truncate" : "break-words",
          )}
        >
          {title}
          {/* A long subtitle goes behind a "?" beside the title (Dec 2026). */}
          {tipped && (
            <InfoTip label={`About ${title}`} className="ml-2 align-middle">
              {subtitle}
            </InfoTip>
          )}
        </h1>
        {status}
        {meta && <p className={cn("text-xs font-medium text-muted-foreground", !status && "mt-0.5")}>{meta}</p>}
        {subtitle && !tipped && <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
  if (!back) return header;
  return (
    <>
      <a href={back.href} className="mb-2 inline-flex min-h-touch max-w-full items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4 shrink-0" aria-hidden /> <span className="truncate">{back.label}</span>
      </a>
      {header}
    </>
  );
}

/**
 * A page-level action: icon-only square button on phones, icon + label
 * from sm up. The label is always the accessible name.
 */
export function ActionButton({
  icon,
  label,
  className,
  ...props
}: Omit<ButtonProps, "children" | "size"> & { icon: ReactNode; label: string }) {
  return (
    <Button aria-label={label} title={label} className={cn("size-touch px-0 sm:w-auto sm:px-4", className)} {...props}>
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}

/** Vertical rhythm between sections of a page. */
export function Stack({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col gap-4 sm:gap-6", className)}>{children}</div>;
}

/** One column on phones, two from tablet width. */
export function Grid({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("grid gap-4 md:grid-cols-2 sm:gap-6 2xl:grid-cols-3", className)}>{children}</div>;
}

/** A card with an optional heading. `flush` removes padding for lists that run edge to edge. */
export function Section({
  title,
  description,
  actions,
  leading,
  top,
  flush = false,
  children,
}: {
  /** Something above the title inside the card, e.g. a business's logo on its sign-in screen. */
  top?: ReactNode;
  title?: string;
  description?: string;
  actions?: ReactNode;
  /** A button across from the actions, where the title goes (used when there's no title). */
  leading?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}) {
  // Only with a title to sit beside; a card with no title keeps its description.
  const tipped = !!title && isLongDescription(description);
  return (
    <Card>
      {(title || description || actions || leading || top) && (
        <CardHeader className={cn(flush && "pb-3")}>
          {top}
          {/* The buttons sit level with the title; the description runs underneath. */}
          {(title || actions || leading) && (
            // Buttons too wide to sit beside the title on a phone wrap underneath it rather than squashing it.
            <div className="flex min-h-touch flex-wrap items-center justify-between gap-x-3 gap-y-2">
              {title ? (
                <div className="flex max-w-full min-w-0 shrink-0 items-center gap-1.5">
                  <CardTitle className="min-w-0">{titleCase(title)}</CardTitle>
                  {/* A long description goes behind a "?" beside the title (Dec 2026). */}
                  {tipped && <InfoTip label={`About ${titleCase(title)}`}>{description}</InfoTip>}
                </div>
              ) : leading ? (
                <div className="flex min-w-0 items-center gap-2">{leading}</div>
              ) : (
                <span />
              )}
              {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
            </div>
          )}
          {description && !tipped && <CardDescription>{description}</CardDescription>}
        </CardHeader>
      )}
      {flush ? children : <CardContent>{children}</CardContent>}
    </Card>
  );
}

/**
 * A list inside a flush Section.
 *   rows (default): divided rows edge to edge (no top border when it's the first thing in the card).
 *   buttons: inset, each row a rounded filled button with a gap between (Settings; Folio's option rows).
 */
export function List({ variant = "rows", children }: { variant?: "rows" | "buttons"; children: ReactNode }) {
  if (variant === "buttons") {
    return (
      <ul
        className={cn(
          "flex flex-col gap-2 px-3 pb-3 sm:px-4 sm:pb-4",
          // Each LinkRow's link becomes the button.
          "[&>li>a]:rounded-lg [&>li>a]:bg-muted [&>li>a]:px-3 sm:[&>li>a]:px-4",
          "[&>li>a]:hover:bg-[color-mix(in_srgb,var(--foreground)_7%,var(--muted))] [&>li>a]:active:bg-[color-mix(in_srgb,var(--foreground)_10%,var(--muted))]",
        )}
      >
        {children}
      </ul>
    );
  }
  return <ul className={rowLines}>{children}</ul>;
}

/**
 * Lines between rows, Docket's way: they stop short of the card's edges
 * (lined up with the row text, 16px in, 20px from sm) and there's none
 * above the first row. Put it on a card's list (ul, ol, dl) in place of
 * `divide-y`; each row is drawn with the line on top of it.
 *
 * The list sits 6px in from the card's edges and each row (and the link or
 * button filling it) has rounded corners, so a hovered row is a rounded
 * block inside the card rather than a band across it, which looked like a
 * line through the card in the Soft themes (Dec 2026).
 */
export const rowLines =
  "p-1.5 [&>*]:rounded-lg [&>*>:is(a,button,label)]:rounded-lg [&>*]:relative [&>*+*]:before:pointer-events-none [&>*+*]:before:absolute [&>*+*]:before:top-0 [&>*+*]:before:h-px [&>*+*]:before:bg-border [&>*+*]:before:inset-x-4 sm:[&>*+*]:before:inset-x-5";

/**
 * rowLines for the smaller boxed lists in sheets and pickers (a bordered
 * box of choices, rows 12px in): 4px in from the box's edge, rounded rows,
 * the lines between lined up with the row text (Dec 2026, in place of
 * `divide-y`, whose hover ran edge to edge).
 */
export const pickerLines =
  "p-1 [&>*]:rounded-md [&>*>:is(a,button,label)]:rounded-md [&>*]:relative [&>*+*]:before:pointer-events-none [&>*+*]:before:absolute [&>*+*]:before:top-0 [&>*+*]:before:h-px [&>*+*]:before:bg-border [&>*+*]:before:inset-x-3";

/** Small rounded labels on a row's own line under the meta (Docket's chips): "📷 3", "From plans". */
export function RowChips({ children }: { children: ReactNode }) {
  return <span className="mt-1.5 flex flex-wrap items-center gap-1.5">{children}</span>;
}

/** One small rounded label for RowChips. */
export function RowChip({ className, children, title }: { className?: string; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold [&_svg]:size-3.5", className)}>
      {children}
    </span>
  );
}

/**
 * A list row. On phones the actions drop below the text and go full
 * width, so buttons are easy to hit; from sm up they sit on the right.
 */
export function ListRow({
  title,
  meta,
  badges,
  chips,
  actions,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  badges?: ReactNode;
  /** RowChip labels on their own line under the meta. */
  chips?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <li className={cn("flex min-h-touch-lg flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5", className)}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-semibold">{title}</span>
          {badges}
        </div>
        {meta && <div className="mt-0.5 truncate text-sm text-muted-foreground">{meta}</div>}
        {chips && <RowChips>{chips}</RowChips>}
      </div>
      {actions && <div className="flex flex-col gap-2 sm:flex-row sm:items-center [&>*]:w-full sm:[&>*]:w-auto">{actions}</div>}
    </li>
  );
}

/**
 * A compact tappable row that opens something in place (usually a bottom
 * sheet with the row's details and actions). Keeps phone lists to one
 * line per item instead of stacking buttons under every row.
 *
 * On the right is a › chevron, or, when the row has quick actions worth
 * reaching without opening it (Remove, Move…), a ⋯ `menu` instead: pass a
 * DropdownMenu whose trigger is a ghost icon Button.
 */
export function TapRow({
  leading,
  title,
  meta,
  badges,
  chips,
  menu,
  onClick,
  className,
}: {
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  badges?: ReactNode;
  /** RowChip labels on their own line under the meta. */
  chips?: ReactNode;
  /** A ⋯ menu shown in place of the chevron. */
  menu?: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <li className={cn("flex items-center transition-colors hover:bg-hover", className)}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "flex min-h-touch-lg min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left active:bg-hover sm:pl-5",
          menu ? "pr-1" : "pr-4 sm:pr-5",
        )}
      >
        {leading}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold">{title}</span>
            {badges}
          </span>
          {meta && <span className="mt-0.5 block truncate text-sm text-muted-foreground">{meta}</span>}
          {chips && <RowChips>{chips}</RowChips>}
        </span>
        {!menu && <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
      </button>
      {menu && <span className="shrink-0 pr-2 sm:pr-3">{menu}</span>}
    </li>
  );
}

/** Round avatar for people lists: their picture when they have one, else initials. */
export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  if (src) return <img src={src} alt="" aria-hidden className={cn("size-10 shrink-0 rounded-full bg-muted object-cover", className)} />;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground",
        className,
      )}
    >
      {initials || "?"}
    </span>
  );
}

/**
 * Type for headings, the same everywhere (decided Nov 2026, UI Tweaks):
 *   - card titles: CardTitle / Section title, `text-lg font-semibold`, in title case
 *     ("Name & Address"; Section does it with titleCase from @grid/core);
 *   - a heading inside a card ("Routines", a note's title): `font-semibold`;
 *   - a small label over a group of cards or rows ("WORK AREAS", "ON THIS PHONE"): groupLabel.
 * Row titles are `font-semibold`, their meta line `text-sm text-muted-foreground`.
 */
export const groupLabel = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";

/** The square icon tile at the start of a row (jobs, sites, Settings, Name & address): the same size everywhere. */
export function RowIcon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground [&_svg]:size-5", className)}>
      {children}
    </span>
  );
}

/** A tappable list row that navigates (settings-style), with a chevron. Same text as TapRow. */
export function LinkRow({ href, icon, label, description }: { href: string; icon?: ReactNode; label: string; description?: string }) {
  return (
    <li>
      <a
        href={href}
        className="flex min-h-touch-lg items-center gap-3 px-4 py-3 transition-colors hover:bg-hover active:bg-hover sm:px-5"
      >
        {icon && <RowIcon>{icon}</RowIcon>}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{label}</span>
          {description && <span className="mt-0.5 block truncate text-sm text-muted-foreground">{description}</span>}
        </span>
        <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
      </a>
    </li>
  );
}

/**
 * The top line of a small link card on the job page (Plans, Photos & notes,
 * Documents, Handover): icon and title on the left, a short description on the
 * right. The description stays on one line ("…" when it doesn't fit) and keeps
 * a wide gap from the title.
 */
export function CardLink({ href, icon, title, description }: { href: string; icon: ReactNode; title: string; description?: string }) {
  return (
    // 60px tall: room for a 44px button with 8px around it (Invoices' New invoice), so every small card matches.
    <a href={href} className="flex min-h-15 items-center gap-8 px-4 py-3 hover:bg-hover">
      <span className="flex shrink-0 items-center gap-3">
        {icon}
        <span className="font-semibold">{title}</span>
      </span>
      {description && <span className="min-w-0 flex-1 truncate text-right text-sm text-muted-foreground">{description}</span>}
    </a>
  );
}

/**
 * The quick buttons row under a job's or site's header: always four equal
 * slots, so a tile is the same size however many there are (a site's lone
 * Directions is one quarter wide).
 */
export function QuickButtons({ children }: { children: ReactNode }) {
  return (
    <nav aria-label="Quick buttons" className="grid grid-cols-4 gap-2">
      {children}
    </nav>
  );
}

/**
 * One of the quick buttons (Call, Directions, Photo, Note): an icon over a
 * short label, in the QuickButtons row.
 */
export function QuickTile({ href, icon, label, newTab = false }: { href: string; icon: ReactNode; label: string; newTab?: boolean }) {
  return (
    <a
      href={href}
      className="flex h-18 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl bg-card px-1 text-[0.8125rem] font-semibold hover:bg-hover [&_svg]:size-5.5 [&_svg]:text-primary"
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {icon}
      <span className="max-w-full truncate">{label}</span>
    </a>
  );
}

/**
 * A "+ Plans" chip in the job page's Add more card: a Block with nothing on
 * the job yet offers this instead of an empty card.
 */
export function AddMoreChip({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="inline-flex h-touch items-center gap-1.5 rounded-full bg-muted px-4 text-sm font-semibold hover:bg-hover">
      <Plus className="size-4 text-primary" aria-hidden />
      {label}
    </a>
  );
}

/** Form buttons: stacked full width on phones (primary nearest the thumb), inline from sm. */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">{children}</div>;
}

/**
 * Nothing here yet, Docket's way (decided Nov 2026): a soft rounded box set
 * in from the card's edges, an icon on the left, what's missing in a line
 * and a muted sentence under it. The button to add the first one goes
 * under the box (`action`), not inside it. It brings its own padding for a
 * flush card; `padded={false}` inside a card that's already padded.
 */
export function EmptyState({
  title,
  icon,
  action,
  padded = true,
  children,
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  padded?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col items-start gap-3", padded && "px-4 pb-4 first:pt-4 sm:px-5 sm:pb-5 sm:first:pt-5")}>
      <div className="flex w-full items-start gap-3 rounded-xl bg-muted px-4 py-3.5 text-sm">
        <span aria-hidden className="mt-px shrink-0 text-muted-foreground [&_svg]:size-5">
          {icon ?? <Inbox />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title}</p>
          {children && <div className="mt-0.5 text-muted-foreground [&_a]:font-semibold [&_a]:text-foreground [&_a]:underline-offset-4 [&_a:hover]:underline">{children}</div>}
        </div>
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-touch-lg animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}
