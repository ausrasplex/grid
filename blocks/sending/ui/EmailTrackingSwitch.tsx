"use client";

// Settings › Business email › Email tracking: the business's privacy switch
// (docs/business-email.md "Email tracking"). Saves as soon as it's flipped.

import { useState } from "react";
import { Alert, Section, Switch, api, useAction } from "@grid/ui";

export function EmailTrackingSwitch({ initialOn }: { initialOn: boolean }) {
  const [on, setOn] = useState(initialOn);
  const save = useAction();
  return (
    <Section
      title="Email tracking"
      description="When it's on, quotes, invoices, handover links and signing codes you email to clients record when they're opened and each time a link in them is clicked, with the date, time and IP address. You see it on the quote or invoice and in Settings › Activity."
    >
      <label className="flex min-h-touch items-center justify-between gap-3 text-sm font-medium">
        Track when clients open emails and click links
        <Switch
          checked={on}
          disabled={save.busy}
          aria-label="Email tracking"
          onCheckedChange={(checked) =>
            void save.run(async () => {
              const result = await api<{ on: boolean }>("/sending/tracking", { method: "PUT", body: { on: checked } });
              setOn(result.on);
            })
          }
        />
      </label>
      {save.error && <Alert variant="error">{save.error}</Alert>}
      <p className="text-sm text-muted-foreground">
        {on
          ? "Emails to clients carry a tiny invisible picture, and their links go through Grid first. Some mail apps open emails or check links by themselves, so treat a single open as a hint, not proof."
          : "Off: emails to clients go as plain emails, and nothing is recorded, including opens and clicks on emails sent while it was on."}
      </p>
    </Section>
  );
}
