"use client";

// Settings › Accounts & devices › Invite a new Owner (server admin,
// docs/business-email.md "Starting a new business"). A link for someone to
// make an account and set up their own business on this server, emailed when
// the server's email is set up, and always shown to copy or share by text.

import { useState } from "react";
import { Check, Copy, Plus, Share2 } from "lucide-react";
import { Alert, Badge, Button, Field, List, ListRow, Loading, Section, Stack, api, useAction, useApi } from "@grid/ui";

interface Invite {
  id: string;
  email: string;
  name: string;
  status: "waiting" | "used" | "expired" | "cancelled";
  link: string | null;
  expiresAt: string;
  createdAt: string;
  usedAt: string | null;
  emailed?: boolean;
}

const when = (value: string) => new Date(value).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

const STATUS: Record<Invite["status"], { label: string; variant: "success" | "outline" | "destructive" }> = {
  waiting: { label: "Waiting", variant: "outline" },
  used: { label: "Used", variant: "success" },
  expired: { label: "Ran out", variant: "outline" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

function LinkBox({ invite }: { invite: Invite }) {
  const [copied, setCopied] = useState(false);
  if (!invite.link) return null;
  const link = invite.link;
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="flex flex-col gap-2">
      <input
        readOnly
        aria-label={`Start link for ${invite.email}`}
        value={link}
        onFocus={(event) => event.target.select()}
        className="h-touch w-full rounded-md border border-input bg-card px-3 font-mono text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(link).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
        </Button>
        {canShare && (
          <Button type="button" variant="outline" onClick={() => void navigator.share({ title: "Start your business on Grid", text: `${invite.name || invite.email}, here's your link to start your business on Grid:`, url: link }).catch(() => undefined)}>
            <Share2 /> Share
          </Button>
        )}
      </div>
    </div>
  );
}

export function OwnerInvites() {
  const { data, error, loading, reload } = useApi<Invite[]>("/server/owner-invites");
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [made, setMade] = useState<Invite | null>(null);
  const action = useAction();

  const send = (body: Record<string, string>) =>
    action.run(async () => {
      const invite = await api<Invite>("/server/owner-invites", { body });
      setMade(invite);
      await reload();
    });

  return (
    <Section
      title="Invite a new Owner"
      description="For someone starting their own business on this server. Their link makes their account and takes them to Set up your business. It works once, for 14 days, and doesn't put them in any business you run."
      actions={
        !open && (
          <Button variant="outline" onClick={() => (setOpen(true), setMade(null))}>
            <Plus /> Invite
          </Button>
        )
      }
    >
      <Stack>
        <Alert variant="error">{action.error}</Alert>

        {made && (
          <div className="flex flex-col gap-3">
            <Alert variant="success">
              {made.emailed
                ? `Emailed the link to ${made.email}. You can also send it yourself:`
                : `Here's ${made.email}'s link. The server's email isn't set up (Settings › Email), so send it by text or email yourself:`}
            </Alert>
            <LinkBox invite={made} />
          </div>
        )}

        {open && (
          <form
            className="flex flex-col gap-4"
            onSubmit={async (event) => {
              event.preventDefault();
              if (await send({ email, name })) {
                setOpen(false);
                setEmail("");
                setName("");
              }
            }}
          >
            <Field label="Their email" type="email" inputMode="email" autoCapitalize="none" value={email} onChange={(event) => setEmail(event.target.value)} required autoFocus />
            <Field label="Their name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} hint="Optional. They can change it." />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" disabled={action.busy || !email.trim()}>
                {action.busy ? "Making the link…" : "Make the link"}
              </Button>
              <Button type="button" size="lg" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {loading && !data ? (
          <Loading rows={2} />
        ) : error ? (
          <Alert variant="error">{error}</Alert>
        ) : data && data.length > 0 ? (
          <List>
            {data.map((invite) => (
              <ListRow
                key={invite.id}
                title={invite.name || invite.email}
                badges={<Badge variant={STATUS[invite.status].variant}>{STATUS[invite.status].label}</Badge>}
                meta={
                  invite.status === "used" && invite.usedAt
                    ? `${invite.email} · started ${when(invite.usedAt)}`
                    : invite.status === "waiting"
                      ? `${invite.email} · link works until ${when(invite.expiresAt)}`
                      : `${invite.email} · invited ${when(invite.createdAt)}`
                }
                actions={
                  invite.status === "waiting" || invite.status === "expired" ? (
                    <>
                      <Button variant="outline" disabled={action.busy} onClick={() => void send({ id: invite.id, action: "renew" })}>
                        New link
                      </Button>
                      {invite.status === "waiting" && (
                        <Button variant="outline" disabled={action.busy} onClick={() => void action.run(async () => (await api("/server/owner-invites", { body: { id: invite.id, action: "cancel" } }), await reload()))}>
                          Cancel
                        </Button>
                      )}
                    </>
                  ) : undefined
                }
              />
            ))}
          </List>
        ) : null}
      </Stack>
    </Section>
  );
}
