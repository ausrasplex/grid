"use client";

// Settings › Business email. Pick a provider to fill in the usual server
// details, add the login, save (Grid logs in to check), send a test.

import { useState } from "react";
import { Alert, Button, Field, FormActions, Section, SelectField, Stack, api, useAction } from "@grid/ui";

type Security = "ssl" | "starttls" | "none";

export interface BusinessEmailJson {
  enabled: boolean;
  host: string;
  port: number;
  security: Security;
  username: string;
  hasPassword: boolean;
  fromName: string;
  fromAddress: string;
  status: "in-use" | "not-checked" | "off";
  verifiedAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}

/** Common providers' server details. The login is still yours to fill in. */
const PROVIDERS: Record<string, { label: string; host: string; port: number; security: Security; note?: string }> = {
  google: { label: "Gmail / Google Workspace", host: "smtp.gmail.com", port: 465, security: "ssl", note: "Use an app password (Google Account › Security › App passwords), not your normal password." },
  microsoft: { label: "Microsoft 365 / Outlook", host: "smtp.office365.com", port: 587, security: "starttls", note: "Your Microsoft 365 admin may need to allow \"Authenticated SMTP\" for this mailbox." },
  zoho: { label: "Zoho Mail (Australia)", host: "smtppro.zoho.com.au", port: 465, security: "ssl" },
  icloud: { label: "iCloud Mail", host: "smtp.mail.me.com", port: 587, security: "starttls", note: "Use an app-specific password from your Apple Account." },
  other: { label: "Other (your host's details)", host: "", port: 465, security: "ssl" },
};

function guessProvider(host: string) {
  return Object.entries(PROVIDERS).find(([, provider]) => provider.host && provider.host === host)?.[0] ?? (host ? "other" : "");
}

const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function StatusAlert({ settings }: { settings: BusinessEmailJson }) {
  if (settings.status === "in-use") {
    return (
      <>
        <Alert variant="success">Working. Quotes, invoices and alerts are sent from {settings.fromAddress}.</Alert>
        {settings.lastError && settings.lastErrorAt && (
          <Alert variant="error">
            An email didn't go on {when(settings.lastErrorAt)}. The email server said: {settings.lastError}. This clears once one goes through.
          </Alert>
        )}
      </>
    );
  }
  if (settings.status === "not-checked") {
    return (
      <Alert variant="error">
        Not working yet{settings.lastError ? `. The email server said: ${settings.lastError}` : ". Save to check the details"}. Until it works, Grid sends your emails from the server's address with your business's name.
      </Alert>
    );
  }
  return <Alert>Off. Grid sends your emails from the server's address with your business's name, and replies come to you.</Alert>;
}

export function BusinessEmailForm({ initial, defaultTestTo }: { initial: BusinessEmailJson; defaultTestTo: string }) {
  const [saved, setSaved] = useState(initial);
  const [settings, setSettings] = useState(initial);
  const [provider, setProvider] = useState(guessProvider(initial.host));
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [testTo, setTestTo] = useState(defaultTestTo);
  const [testResult, setTestResult] = useState<{ ok: boolean; message?: string } | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const save = useAction();
  const test = useAction();
  const set = <K extends keyof BusinessEmailJson>(field: K, value: BusinessEmailJson[K]) => {
    setSettings({ ...settings, [field]: value });
    setJustSaved(false);
  };
  const note = provider ? PROVIDERS[provider]?.note : undefined;
  const passwordField = password ? { password } : clearPassword ? { password: "" } : {};
  const fields = ["enabled", "host", "port", "security", "username", "fromName", "fromAddress"] as const;
  const unsaved = !!password || clearPassword || fields.some((field) => settings[field] !== saved[field]);

  const afterSave = (updated: BusinessEmailJson) => {
    setSaved(updated);
    setSettings(updated);
    setPassword("");
    setClearPassword(false);
  };

  return (
    <Stack>
      <StatusAlert settings={saved} />
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const { enabled, host, port, security, username, fromName, fromAddress } = settings;
          const updated = await save.run(() =>
            api<BusinessEmailJson>("/sending/email", { method: "PUT", body: { enabled, host, port, security, username, fromName, fromAddress, ...passwordField } }),
          );
          if (updated) {
            afterSave(updated);
            setJustSaved(true);
            setTestResult(null);
          }
        }}
      >
        <Stack>
          <Section title="Your email server">
            <div className="flex flex-col gap-4">
              <label className="flex min-h-touch items-center gap-3 font-semibold">
                <input type="checkbox" className="size-5 accent-[var(--color-primary)]" checked={settings.enabled} onChange={(event) => set("enabled", event.target.checked)} />
                Send from our own email
              </label>
              <SelectField
                label="Provider"
                value={provider}
                onChange={(event) => {
                  const chosen = PROVIDERS[event.target.value];
                  setProvider(event.target.value);
                  if (chosen && event.target.value !== "other") setSettings({ ...settings, host: chosen.host, port: chosen.port, security: chosen.security });
                  setJustSaved(false);
                }}
                options={[{ value: "", label: "Choose…" }, ...Object.entries(PROVIDERS).map(([value, option]) => ({ value, label: option.label }))]}
              />
              {note && <Alert>{note}</Alert>}
              <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
                <Field label="Server (SMTP host)" value={settings.host} onChange={(event) => set("host", event.target.value.trim())} placeholder="smtp.example.com" autoComplete="off" />
                <Field label="Port" type="number" inputMode="numeric" value={settings.port} onChange={(event) => set("port", Number(event.target.value))} />
              </div>
              <SelectField
                label="Security"
                value={settings.security}
                onChange={(event) => set("security", event.target.value as Security)}
                options={[
                  { value: "ssl", label: "SSL/TLS (usually port 465)" },
                  { value: "starttls", label: "STARTTLS (usually port 587)" },
                  { value: "none", label: "None (only for a mail server on your own network)" },
                ]}
              />
              <Field label="Username" value={settings.username} onChange={(event) => set("username", event.target.value)} autoComplete="off" hint="Usually the full email address." />
              <Field
                label="Password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setJustSaved(false);
                }}
                placeholder={settings.hasPassword && !clearPassword ? "Saved (leave blank to keep it)" : ""}
                hint="Stored encrypted. It's never shown again."
              />
              {settings.hasPassword && !password && (
                <label className="flex min-h-touch items-center gap-3 text-sm">
                  <input type="checkbox" className="size-5 accent-[var(--color-primary)]" checked={clearPassword} onChange={(event) => setClearPassword(event.target.checked)} />
                  Remove the saved password
                </label>
              )}
            </div>
          </Section>

          <Section title="Sent from">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From name" value={settings.fromName} onChange={(event) => set("fromName", event.target.value)} placeholder="Your business's name" hint="Leave blank to use your business's name." />
              <Field label="From address" type="email" value={settings.fromAddress} onChange={(event) => set("fromAddress", event.target.value.trim())} placeholder="office@example.com.au" hint="Most providers only allow your own address here." />
            </div>
          </Section>

          <Alert variant="error">{save.error}</Alert>
          {justSaved &&
            (saved.status === "in-use" ? (
              <Alert variant="success">Saved. Grid logged in to your email server, so your emails go from {saved.fromAddress} now.</Alert>
            ) : saved.status === "not-checked" ? (
              <Alert variant="error">Saved, but Grid couldn't log in{saved.lastError ? `: ${saved.lastError}` : ""}. Check the details and save again.</Alert>
            ) : (
              <Alert variant="success">Saved. Your emails go from the server's address with your business's name.</Alert>
            ))}
          <FormActions>
            <Button type="submit" size="lg" disabled={save.busy}>
              {save.busy ? "Checking and saving…" : "Save"}
            </Button>
          </FormActions>
        </Stack>
      </form>

      <Section title="Send a test" description={unsaved ? "Save your changes first: the test uses the saved details." : "Sends a real email through your saved details."}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field label="Send it to" type="email" value={testTo} onChange={(event) => setTestTo(event.target.value)} />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={test.busy || unsaved || !saved.host || !saved.fromAddress}
            onClick={() =>
              test.run(async () => {
                setTestResult(null);
                const result = await api<{ ok: boolean; message?: string; settings: BusinessEmailJson }>("/sending/email/test", { body: { to: testTo } });
                setTestResult(result);
                afterSave(result.settings);
                return true;
              })
            }
          >
            {test.busy ? "Sending…" : "Send test email"}
          </Button>
        </div>
        <div className="mt-3">
          <Alert variant="error">{test.error}</Alert>
          {testResult &&
            (testResult.ok ? (
              <Alert variant="success">Sent. Check {testTo} (and its junk folder).{saved.enabled ? "" : " Tick \"Send from our own email\" and save to start using it."}</Alert>
            ) : (
              <Alert variant="error">The email server said: {testResult.message}</Alert>
            ))}
        </div>
      </Section>
    </Stack>
  );
}
