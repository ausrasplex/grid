"use client";

// Settings › Email & web address › Web address (docs/business-email.md
// "Web addresses"): the business's own address for Grid, e.g.
// app.sparkyco.com.au. Type it, add the TXT record and point it at Grid,
// then Check now. Once it works, the team signs in there and only this
// business opens there.

import { useState } from "react";
import { CheckCircle2, Copy } from "lucide-react";
import { Alert, Button, Field, Section, Stack, api, useAction } from "@grid/ui";

export interface BusinessAddressJson {
  hostname: string;
  address: string;
  status: "in-use" | "waiting";
  recordName: string;
  recordValue: string;
  serverAddress: string;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-2 text-sm">{value}</code>
        <Button
          type="button"
          variant="outline"
          className="size-touch px-0"
          aria-label={`Copy ${label}`}
          onClick={() => void navigator.clipboard?.writeText(value).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
        >
          {copied ? <CheckCircle2 /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}

export function BusinessAddressForm({ initial, openedHere }: { initial: BusinessAddressJson | null; openedHere: boolean }) {
  const [address, setAddress] = useState(initial);
  const [typed, setTyped] = useState(initial?.hostname ?? "");
  const [changing, setChanging] = useState(!initial);
  const save = useAction();
  const check = useAction();
  const remove = useAction();

  const description =
    "Your own address for Grid, like app.yourbusiness.com.au. Your team signs in there, only your business opens there, and links in emails to your team use it. Clients' links (quotes, handovers) still use the server's public address.";

  if (changing || !address) {
    return (
      <Section title="Web address" description={description}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save.run(async () => {
              const saved = await api<BusinessAddressJson>("/sending/address", { method: "PUT", body: { hostname: typed } });
              setAddress(saved);
              setTyped(saved.hostname);
              setChanging(false);
            });
          }}
        >
          <Stack>
            <Field label="Web address" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="app.yourbusiness.com.au" autoComplete="off" autoCapitalize="none" spellCheck={false} />
            {address && <Alert>Saving a new address stops {address.hostname} working straight away.</Alert>}
            {save.error && <Alert variant="error">{save.error}</Alert>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" disabled={save.busy || !typed.trim()}>
                {save.busy ? "Saving…" : "Next"}
              </Button>
              {address && (
                <Button type="button" size="lg" variant="outline" onClick={() => (setTyped(address.hostname), setChanging(false))}>
                  Cancel
                </Button>
              )}
            </div>
          </Stack>
        </form>
      </Section>
    );
  }

  const inUse = address.status === "in-use";
  return (
    <Section title="Web address" description={description}>
      <Stack>
        {inUse ? (
          <Alert variant="success">
            Working. Your team signs in at <strong>{address.address}</strong>
            {openedHere ? "." : ". You're on the server's address now, so sign in there once to use it."}
          </Alert>
        ) : (
          <Alert>Not in use yet. Do the two steps below, then Check now. Until it works, your team keeps using the server's address.</Alert>
        )}
        {address.lastError && address.lastCheckedAt && (
          <Alert variant="error">
            {inUse ? `The last check (${when(address.lastCheckedAt)}) didn't pass, but the address keeps working: ` : `Checked ${when(address.lastCheckedAt)}: `}
            {address.lastError}
          </Alert>
        )}

        {!inUse && (
          <>
            <div className="flex flex-col gap-3">
              <h3 className="font-semibold">1. Prove it's yours</h3>
              <p className="text-sm text-muted-foreground">Where your domain's DNS is kept (Cloudflare, your web host), add a TXT record:</p>
              <CopyLine label="Name" value={address.recordName} />
              <CopyLine label="Value" value={address.recordValue} />
            </div>
            <div className="flex flex-col gap-3">
              <h3 className="font-semibold">2. Point it at Grid</h3>
              <p className="text-sm text-muted-foreground">
                Ask whoever looks after this Grid server to add <strong>{address.hostname}</strong> as a public hostname on its Cloudflare Tunnel (or proxy), going to Grid the same way as{" "}
                <strong>{address.serverAddress || "the server's address"}</strong>. Cloudflare adds the CNAME record for you when the domain is on the same account; otherwise add the CNAME it shows.
              </p>
            </div>
          </>
        )}

        {check.error && <Alert variant="error">{check.error}</Alert>}
        {remove.error && <Alert variant="error">{remove.error}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="lg"
            variant={inUse ? "outline" : "default"}
            disabled={check.busy}
            onClick={() => void check.run(async () => setAddress(await api<BusinessAddressJson>("/sending/address/check", { method: "POST" })))}
          >
            {check.busy ? "Checking…" : "Check now"}
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={() => setChanging(true)}>
            Change
          </Button>
          <Button
            type="button"
            size="lg"
            variant="outline"
            disabled={remove.busy}
            onClick={() => {
              const warning = inUse
                ? `Stop using ${address.hostname}? Your team signs in at the server's address again${openedHere ? ", and you'll be signed out here" : ""}.`
                : `Remove ${address.hostname}?`;
              if (!window.confirm(warning)) return;
              void remove.run(async () => {
                await api("/sending/address", { method: "DELETE" });
                if (openedHere && address.serverAddress) window.location.href = address.serverAddress;
                setAddress(null);
                setTyped("");
                setChanging(true);
              });
            }}
          >
            Remove
          </Button>
        </div>
      </Stack>
    </Section>
  );
}
