"use client";

// The Emails card on a quote or invoice (docs/business-email.md "Email
// tracking"): each email sent to the client, when it was opened and each
// time a link in it was clicked. Tap an email for every click (date, time,
// IP address and device) and the latest opens. Clicks that look like an
// email system checking the link (Outlook's Safe Links and the like) are
// shown greyed, with why, and don't count as Viewed.

import { useState } from "react";
import { Badge, Section, describeDevice, rowLines } from "@grid/ui";

/** A tracked email as JSON (TrackedEmailView from the server). */
export interface TrackedEmailJson {
  id: string;
  kind: string;
  to: string;
  subject: string;
  sentAt: string;
  sentBy: string | null;
  firstOpenedAt: string | null;
  lastOpenedAt: string | null;
  openCount: number;
  firstLinkAt: string | null;
  lastLinkAt: string | null;
  linkCount: number;
  checkerCount: number;
  views: { how: "OPENED" | "LINK"; at: string; link: string | null; ip: string | null; userAgent: string | null; hostname: string | null; checkerReason: string | null }[];
}

/** "Tue 2 Dec, 9:14 am". */
export function emailWhen(value: string): string {
  const date = new Date(value);
  return `${date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${date.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`;
}

/** "Tue 1 Dec 2026, 7:48:12 am": a click's exact time. */
export function exactWhen(value: string): string {
  const date = new Date(value);
  return `${date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}, ${date.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", second: "2-digit" })}`;
}

type View = TrackedEmailJson["views"][number];

function ViewList({ title, views, empty }: { title: string; views: View[]; empty: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      {views.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {views.map((view, index) => (
            <li key={`${view.at}-${index}`} className={view.checkerReason ? "flex flex-col text-sm text-muted-foreground" : "flex flex-col text-sm"}>
              <span>
                {exactWhen(view.at)} · IP {view.ip ?? "unknown"}
              </span>
              {view.checkerReason && (
                <span className="flex flex-wrap items-center gap-1.5 py-0.5 text-xs">
                  <Badge variant="outline">Probably a link checker</Badge>
                  {view.checkerReason}
                </span>
              )}
              <span className="text-xs break-all text-muted-foreground">
                {[view.userAgent ? describeDevice(view.userAgent) : "Device not known", view.hostname, view.link].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const times = (count: number) => (count === 1 ? "once" : count === 2 ? "twice" : `${count} times`);

/** The short line under an email: "Link opened Tue 2 Dec, 9:15 am · Opened 3 times". */
function statusOf(email: TrackedEmailJson): { badge: { label: string; variant: "success" | "secondary" | "outline" }; lines: string[] } {
  const lines: string[] = [];
  if (email.firstLinkAt && email.lastLinkAt)
    lines.push(email.linkCount > 1 ? `Link clicked ${times(email.linkCount)}, last ${emailWhen(email.lastLinkAt)}` : `Link clicked ${emailWhen(email.firstLinkAt)}`);
  if (email.firstOpenedAt) lines.push(`Opened ${emailWhen(email.firstOpenedAt)}${email.openCount > 1 ? `, ${times(email.openCount)} in all` : ""}`);
  if (email.checkerCount) lines.push(`Link checker visits: ${email.checkerCount} (not counted)`);
  if (email.firstLinkAt) return { badge: { label: "Viewed", variant: "success" }, lines };
  if (email.firstOpenedAt) return { badge: { label: "Opened", variant: "secondary" }, lines };
  return { badge: { label: "Not opened yet", variant: "outline" }, lines: ["Not opened yet, or their mail app hides pictures.", ...lines] };
}

export function EmailTrail({ emails, title = "Emails" }: { emails: TrackedEmailJson[]; title?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!emails.length) return null;
  return (
    <Section
      title={title}
      description="When the client opens an email, and each time they click a link in it. Some mail apps open emails by themselves, so a link clicked is the surer sign. Work email systems sometimes check links before the client sees them: those visits are greyed and not counted."
      flush
    >
      <ul className={rowLines}>
        {emails.map((email) => {
          const status = statusOf(email);
          const expanded = open === email.id;
          return (
            <li key={email.id}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : email.id)}
                className="flex min-h-touch-lg w-full flex-col gap-1 px-4 py-3 text-left hover:bg-muted sm:px-5"
              >
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold">{email.kind}</span>
                  <Badge variant={status.badge.variant}>{status.badge.label}</Badge>
                </span>
                <span className="text-sm text-muted-foreground">
                  Sent {emailWhen(email.sentAt)} to {email.to}
                  {email.sentBy ? ` by ${email.sentBy}` : ""}
                </span>
                {status.lines.map((line) => (
                  <span key={line} className="text-sm">
                    {line}
                  </span>
                ))}
              </button>
              {expanded && (
                <div className="flex flex-col gap-4 px-4 pb-4 sm:px-5">
                  <p className="text-xs text-muted-foreground">Subject: {email.subject}</p>
                  <ViewList title="Link clicks" views={email.views.filter((view) => view.how === "LINK")} empty="No links clicked yet." />
                  <ViewList title="Opens" views={email.views.filter((view) => view.how === "OPENED")} empty="Not opened yet, or their mail app hides pictures." />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
