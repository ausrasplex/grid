"use client";

// "Just me" setup (docs/roadmap.md, Phase 1): one screen, then an optional
// "Got your own web address?" (docs/business-email.md "Starting a new
// business"), then Home. Both sizes create the same records; size only picks
// the starting Blocks and where you land.

import { useState, type ReactNode } from "react";
import { capitalWords } from "@grid/core";
import { Alert, Button, Field, Icon, Section, SelectField, api, cn, useAction } from "@grid/ui";
import { tradeOptions } from "@grid/block-companies/trades";

type Size = "solo" | "team";

export function SetupForm({ userName }: { userName: string }) {
  const [name, setName] = useState("");
  const [trade, setTrade] = useState("ELECTRICAL");
  const [size, setSize] = useState<Size>("solo");
  const action = useAction();
  /** Set once the business is made: where they'd land next. */
  const [nextPage, setNextPage] = useState<string | null>(null);

  if (nextPage) return <WebAddressStep later={nextPage} />;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Set up your business</h1>
        <p className="mt-1 text-muted-foreground">Three quick things. You can change all of it later in Settings.</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const body = { name: name.trim() || userName, tradeProfile: trade, size };
          const created = await action.run(() => api<{ id: string }>("/companies", { body }));
          if (!created) return;
          await api("/session/company", { body: { companyId: created.id } });
          setNextPage(size === "team" ? "/business/members" : "/");
        }}
      >
        <Section>
          <Field
            label="Business name"
            autoComplete="organization"
            placeholder={userName}
            hint="Shown on your quotes. Leave it blank to use your own name. No ABN needed yet."
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => setName((current) => capitalWords(current))}
          />
        </Section>

        <Section title="Your trade" description="Picks which Blocks start on and the markup icons you get.">
          <SelectField label="Trade" value={trade} onChange={(event) => setTrade(event.target.value)} options={tradeOptions} hint="Not listed? Pick the closest, or Something else." />
        </Section>

        <Section title="Who's working in it?">
          <div role="radiogroup" aria-label="Business size" className="grid gap-2 sm:grid-cols-2">
            <Choice selected={size === "solo"} onSelect={() => setSize("solo")} tall>
              <Icon name="user" className="size-6" />
              <span className="text-lg font-bold">Just me</span>
              <span className="text-sm text-muted-foreground">Keep it simple. Team screens stay hidden until you add someone.</span>
            </Choice>
            <Choice selected={size === "team"} onSelect={() => setSize("team")} tall>
              <Icon name="users" className="size-6" />
              <span className="text-lg font-bold">With a team</span>
              <span className="text-sm text-muted-foreground">Invite workers or office staff next, and give them roles.</span>
            </Choice>
          </div>
        </Section>

        <Alert variant="error">{action.error}</Alert>
        <Button type="submit" size="lg" disabled={action.busy}>
          {action.busy ? "Setting up…" : size === "solo" ? "Start using Grid" : "Next: invite your team"}
        </Button>
      </form>
    </div>
  );
}

/** The optional last step: their own address for Grid, now or later (Settings › Domain & mail server). */
function WebAddressStep({ later }: { later: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Got your own web address?</h1>
        <p className="mt-1 text-muted-foreground">
          Your team can open Grid at your own address, like app.yourbusiness.com.au, where only your business opens. You&apos;ll need your domain (from your web host or Cloudflare), and whoever looks after this Grid server adds the address on their side.
        </p>
      </div>
      <Section>
        <p className="text-sm text-muted-foreground">Not sure? Skip it. You can add it any time in Settings › Domain &amp; mail server, and everything works on this address meanwhile.</p>
      </Section>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" block onClick={() => (window.location.href = "/sending#web-address")}>
          Add it now
        </Button>
        <Button size="lg" block variant="outline" onClick={() => (window.location.href = later)}>
          Later
        </Button>
      </div>
    </div>
  );
}

function Choice({ selected, onSelect, tall, children }: { selected: boolean; onSelect: () => void; tall?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "relative flex min-h-touch items-center gap-2 rounded-lg border-2 bg-muted/40 px-3 py-2 text-left transition-colors",
        tall && "flex-col items-start gap-1 p-4",
        selected ? "border-primary bg-accent text-accent-foreground" : "border-transparent hover:bg-hover",
      )}
    >
      {children}
      {selected && <Icon name="check" className="absolute top-2 right-2 size-5 text-primary" />}
    </button>
  );
}
