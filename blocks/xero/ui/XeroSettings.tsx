"use client";

// Settings › Xero (docs/invoices-block.md §4): the Xero app's details,
// Connect and Disconnect, the webhook key, and matching Grid's tax codes
// and an income account to Xero's.

import { useEffect, useState } from "react";
import { CheckCircle2, Copy, Link2, RefreshCw, Unplug } from "lucide-react";
import { Alert, Badge, Button, Field, FormActions, PageHeader, Section, SelectField, Stack, api, useAction } from "@grid/ui";
import type { SettingsView } from "../service";

type Json<T> = T extends Date ? string : T extends (infer U)[] ? Json<U>[] : T extends object ? { [K in keyof T]: Json<T[K]> } : T;
export type XeroSettingsJson = Json<SettingsView>;

interface OptionsJson {
  taxRates: { taxType: string; name: string; rate: number | null }[];
  accounts: { code: string; name: string }[];
}

const when = (value: string | null) => (value ? new Date(value).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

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

/** Connect goes to the business's own web address when it has one: say so when that isn't where this page is open. */
function ConnectsElsewhere({ connectUrl }: { connectUrl: string }) {
  const [elsewhere, setElsewhere] = useState<string | null>(null);
  useEffect(() => {
    try {
      const target = new URL(connectUrl, window.location.href);
      if (target.origin !== window.location.origin) setElsewhere(target.host);
    } catch {
      setElsewhere(null);
    }
  }, [connectUrl]);
  if (!elsewhere) return null;
  return <p className="text-sm text-muted-foreground">Connect opens at your business&apos;s own address, {elsewhere}. Sign in there first if you haven&apos;t.</p>;
}

export function XeroSettings({ initial }: { initial: XeroSettingsJson }) {
  const [settings, setSettings] = useState(initial);
  // Back from Xero's sign-in: ?connected=1 or ?error=…, shown once.
  const [notice, setNotice] = useState<{ connected: boolean; error: string | null }>({ connected: false, error: null });
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (!query.has("connected") && !query.has("error")) return;
    setNotice({ connected: query.get("connected") === "1", error: query.get("error") });
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const [app, setApp] = useState({ clientId: initial.clientId ?? "", clientSecret: "", webhookKey: "" });
  const [matching, setMatching] = useState({ salesAccountCode: initial.salesAccountCode, taxTypes: Object.fromEntries(initial.taxCodes.map((code) => [code.id, code.xeroTaxType])) });
  const [options, setOptions] = useState<OptionsJson | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const action = useAction();
  const connected = settings.state === "CONNECTED";

  useEffect(() => {
    if (!connected) return;
    api<OptionsJson>("/xero/options")
      .then(setOptions)
      .catch((error: Error) => setOptionsError(error.message));
  }, [connected]);

  const save = (body: Record<string, unknown>, message: string) =>
    void action.run(async () => {
      setSaved(null);
      const result = await api<XeroSettingsJson>("/xero/settings", {
        method: "PUT",
        body: { clientId: app.clientId || null, salesAccountCode: matching.salesAccountCode, taxTypes: matching.taxTypes, ...body },
      });
      setSettings(result);
      setApp({ clientId: result.clientId ?? "", clientSecret: "", webhookKey: "" });
      setSaved(message);
    });

  const taxOptions = (current: string) => {
    const fromXero = options?.taxRates.map((rate) => ({ value: rate.taxType, label: `${rate.name}${rate.rate != null ? ` (${rate.rate}%)` : ""}` })) ?? [];
    return fromXero.some((option) => option.value === current) ? fromXero : [{ value: current, label: current }, ...fromXero];
  };
  const accountOptions = () => {
    const fromXero = options?.accounts.map((account) => ({ value: account.code, label: `${account.code} · ${account.name}` })) ?? [];
    return fromXero.some((option) => option.value === matching.salesAccountCode) ? fromXero : [{ value: matching.salesAccountCode, label: matching.salesAccountCode }, ...fromXero];
  };

  return (
    <>
      <PageHeader
        title="Xero"
        meta={
          settings.state === "CONNECTED" ? (
            <Badge variant="success">Connected{settings.tenantName ? ` to ${settings.tenantName}` : ""}</Badge>
          ) : settings.state === "NEEDS_RECONNECT" ? (
            <Badge variant="destructive">Needs connecting again</Badge>
          ) : (
            <Badge variant="outline">Not connected</Badge>
          )
        }
        subtitle="Hand invoices to Xero. Choose how in Settings › Invoicing › Send with."
      />
      <Stack>
        {notice.connected && <Alert>Xero is connected. Anything that was waiting is on its way.</Alert>}
        {notice.error && <Alert variant="error">{notice.error}</Alert>}
        {settings.lastError && (
          <Alert variant="error">
            Last problem{settings.lastErrorAt ? ` (${when(settings.lastErrorAt)})` : ""}: {settings.lastError}
          </Alert>
        )}
        {settings.waitingCount > 0 && <Alert>{settings.waitingCount === 1 ? "1 invoice is" : `${settings.waitingCount} invoices are`} waiting to get to Xero.</Alert>}

        <Section title="1. Your Xero app" description="Make a Web app at developer.xero.com (My Apps › New app), with this redirect URI. Then copy its client id and make a client secret.">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              save({ ...(app.clientSecret ? { clientSecret: app.clientSecret } : {}) }, "Saved the app's details.");
            }}
          >
            <CopyLine label="Redirect URI" value={settings.redirectUri} />
            <Field label="Client id" value={app.clientId} onChange={(event) => setApp({ ...app, clientId: event.target.value })} autoComplete="off" disabled={settings.state !== "NOT_CONNECTED"} hint={settings.state !== "NOT_CONNECTED" ? "Disconnect to change the app." : undefined} />
            <Field
              label="Client secret"
              type="password"
              value={app.clientSecret}
              onChange={(event) => setApp({ ...app, clientSecret: event.target.value })}
              autoComplete="new-password"
              placeholder={settings.hasSecret ? "Saved (type a new one to change it)" : ""}
            />
            <FormActions>
              <Button type="submit" variant="outline" size="lg" disabled={action.busy}>
                Save app details
              </Button>
            </FormActions>
          </form>
        </Section>

        <Section title="2. Connect">
          <div className="flex flex-col gap-3">
            {connected ? (
              <p className="text-sm">
                Connected to <strong>{settings.tenantName}</strong>
                {settings.connectedAt ? ` since ${when(settings.connectedAt)}` : ""}. {settings.lastSyncAt ? `Last checked ${when(settings.lastSyncAt)}.` : ""} Grid checks Xero every 30 minutes for payments.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Xero asks you to sign in and pick the organisation. Grid asks to make invoices and contacts, and to read your tax rates and accounts.</p>
            )}
            <FormActions>
              {settings.state !== "NOT_CONNECTED" && (
                <Button
                  variant="outline"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      if (!window.confirm("Disconnect from Xero? Invoices already in Xero stay there. Invoices set to Xero will wait until you connect again.")) return;
                      setSettings(await api<XeroSettingsJson>("/xero/disconnect", { method: "POST", body: {} }));
                      setOptions(null);
                    })
                  }
                >
                  <Unplug /> Disconnect
                </Button>
              )}
              {connected && (
                <Button
                  variant="outline"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      setSettings(await api<XeroSettingsJson>("/xero/check", { method: "POST", body: {} }));
                      setSaved("Checked Xero.");
                    })
                  }
                >
                  <RefreshCw /> Check now
                </Button>
              )}
              {!connected && (
                <Button size="lg" asChild disabled={!settings.clientId || !settings.hasSecret}>
                  <a href={settings.clientId && settings.hasSecret ? settings.connectUrl : undefined} aria-disabled={!settings.clientId || !settings.hasSecret}>
                    <Link2 /> {settings.state === "NEEDS_RECONNECT" ? "Connect again" : "Connect to Xero"}
                  </a>
                </Button>
              )}
            </FormActions>
            {!connected && (!settings.clientId || !settings.hasSecret) && <p className="text-sm text-muted-foreground">Save the app&apos;s client id and secret first.</p>}
            {!connected && <ConnectsElsewhere connectUrl={settings.connectUrl} />}
          </div>
        </Section>

        <Section title="3. Matching" description="Where invoice lines go in Xero. Missing ones use GST on Income (with GST) and GST Free Income (0%).">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              save({}, "Saved the matching.");
            }}
          >
            {optionsError && <Alert variant="error">Couldn&apos;t read Xero&apos;s tax rates and accounts: {optionsError}</Alert>}
            {connected ? (
              <SelectField label="Income account" value={matching.salesAccountCode} onChange={(event) => setMatching({ ...matching, salesAccountCode: event.target.value })} options={accountOptions()} />
            ) : (
              <Field label="Income account code" value={matching.salesAccountCode} onChange={(event) => setMatching({ ...matching, salesAccountCode: event.target.value })} hint="200 is Sales in a new Xero organisation." />
            )}
            {settings.taxCodes.map((code) =>
              connected ? (
                <SelectField
                  key={code.id}
                  label={`${code.name} in Grid`}
                  value={matching.taxTypes[code.id] ?? code.xeroTaxType}
                  onChange={(event) => setMatching({ ...matching, taxTypes: { ...matching.taxTypes, [code.id]: event.target.value } })}
                  options={taxOptions(matching.taxTypes[code.id] ?? code.xeroTaxType)}
                />
              ) : (
                <Field
                  key={code.id}
                  label={`${code.name} in Grid → Xero tax type`}
                  value={matching.taxTypes[code.id] ?? code.xeroTaxType}
                  onChange={(event) => setMatching({ ...matching, taxTypes: { ...matching.taxTypes, [code.id]: event.target.value } })}
                />
              ),
            )}
            <p className="text-sm text-muted-foreground">Clients are matched to the Xero contact with exactly the same name the first time they&apos;re invoiced, or a new contact is made.</p>
            <FormActions>
              <Button type="submit" variant="outline" size="lg" disabled={action.busy}>
                Save matching
              </Button>
            </FormActions>
          </form>
        </Section>

        <Section title="Webhooks (optional)" description="Payments show in Grid straight away instead of within 30 minutes. Only works when Xero can reach Grid from the internet (like through your Cloudflare Tunnel).">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              save({ webhookKey: app.webhookKey || null }, app.webhookKey ? "Saved the webhook key." : "Took the webhook key off.");
            }}
          >
            <p className="text-sm">In your Xero app, open Webhooks, tick Invoices, and use this delivery URL. Then paste the webhook key here and press Send &quot;Intent to receive&quot; in Xero.</p>
            <CopyLine label="Delivery URL" value={settings.webhookUrl} />
            <Field
              label="Webhook key"
              type="password"
              value={app.webhookKey}
              onChange={(event) => setApp({ ...app, webhookKey: event.target.value })}
              autoComplete="new-password"
              placeholder={settings.hasWebhookKey ? "Saved (type a new one to change it)" : ""}
              hint={settings.hasWebhookKey ? "Saving it empty takes the key off." : undefined}
            />
            <FormActions>
              <Button type="submit" variant="outline" size="lg" disabled={action.busy}>
                Save webhook key
              </Button>
            </FormActions>
          </form>
        </Section>

        <Alert variant="error">{action.error}</Alert>
        {saved && <Alert>{saved}</Alert>}
      </Stack>
    </>
  );
}
