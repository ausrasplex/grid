"use client";

// A Wallet link with a PIN, before it's typed in: nothing about the
// tickets shows, not even whose they are. The right PIN shows the link on
// this phone or computer for 12 hours.

import { useState } from "react";
import { LockKeyhole } from "lucide-react";
import { Alert, Button, Field } from "@grid/ui";

export function PinBox({ token, lockedUntil }: { token: string; lockedUntil: string | null }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    lockedUntil ? `Too many wrong tries. Try again after ${new Date(lockedUntil).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}.` : null,
  );

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-4 py-10">
      <LockKeyhole aria-hidden className="size-8 text-primary" />
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Enter the PIN</h1>
        <p className="text-muted-foreground">This link has a PIN. Whoever sent the link will have sent it to you separately.</p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const response = await fetch(`/api/public/credentials/w/${token}/unlock`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ pin }),
              credentials: "same-origin",
            });
            if (response.ok) return window.location.reload();
            const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
            setError(response.status === 404 ? "This link isn't working any more." : (body?.error?.message ?? "Couldn't check the PIN. Try again."));
            setPin("");
          } catch {
            setError("Couldn't check the PIN. Check your signal and try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field
          label="PIN"
          type="password"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{4,6}"
          maxLength={6}
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
          required
          autoFocus
        />
        <Alert variant="error">{error}</Alert>
        <Button type="submit" size="lg" disabled={busy || pin.length < 4}>
          {busy ? "Checking…" : "Open"}
        </Button>
      </form>
    </main>
  );
}
