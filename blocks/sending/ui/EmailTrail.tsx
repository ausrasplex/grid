"use client";

// The Emails card on a quote or invoice (docs/business-email.md "Email
// tracking"): each email sent to the client, when it was opened and when a
// link in it was opened. Tap an email for each open.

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
  views: { how: "OPENED" | "LINK"; at: string; link: string | null; ip: string | null; userAgent: string | null }[];
}

/** "Tue 2 Dec, 9:14 am". */
export function emailWhen(value: string): string {
  const date = new Date(value);
  return `${date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${date.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`;
}

const times = (count: number) => (count === 1 ? "once" : count === 2 ? "twice" : `${count} times`);

/** The short line under an email: "Link opened Tue 2 Dec, 9:15 am · Opened 3 times". */
function statusOf(email: TrackedEmailJson): { badge: { label: string; variant: "success" | "secondary" | "outline" }; lines: string[] } {
  const lines: string[] = [];
  if (email.firstLinkAt) lines.push(`Link opened ${emailWhen(email.firstLinkAt)}${email.linkCount > 1 ? `, ${times(email.linkCount)} in all` : ""}`);
  if (email.firstOpenedAt) lines.push(`Opened ${emailWhen(email.firstOpenedAt)}${email.openCount > 1 ? `, ${times(email.openCount)} in all` : ""}`);
  if (email.firstLinkAt) return { badge: { label: "Viewed", variant: "success" }, lines };
  if (email.firstOpenedAt) return { badge: { label: "Opened", variant: "secondary" }, lines };
  return { badge: { label: "Not opened yet", variant: "outline" }, lines: ["Not opened yet, or their mail app hides pictures."] };
}

export function EmailTrail({ emails, title = "Emails" }: { emails: TrackedEmailJson[]; title?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!emails.length) return null;
  return (
    <Section
      title={title}
      description="When the client opens an email, and when they open a link in it. Some mail apps open emails by themselves, so a link opened is the surer sign."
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
                <div className="flex flex-col gap-2 px-4 pb-4 sm:px-5">
                  <p className="text-xs text-muted-foreground">Subject: {email.subject}</p>
                  {email.views.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nothing yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-1.5">
                      {email.views.map((view, index) => (
                        <li key={`${view.at}-${index}`} className="flex flex-col text-sm">
                          <span>
                            {view.how === "LINK" ? "Opened a link" : "Opened the email"} · {emailWhen(view.at)}
                          </span>
                          <span className="text-xs break-all text-muted-foreground">
                            {[view.userAgent ? describeDevice(view.userAgent) : null, view.ip, view.link].filter(Boolean).join(" · ") || "No device recorded"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
