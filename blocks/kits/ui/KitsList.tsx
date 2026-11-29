"use client";

// Settings › Kits (docs/kits-block.md): the business's Kits, most used
// first, by category, with their price for one; and, for the Owner, how
// Kits show on quote PDFs and the margin to warn under.

import { useMemo, useState } from "react";
import { Package, Plus } from "lucide-react";
import { ActionButton, Alert, Badge, Button, EmptyState, Field, Label, List, PageHeader, SearchInput, Section, Segmented, SelectField, Stack, Switch, TapRow, api, useAction } from "@grid/ui";
import { formatMoney } from "@grid/block-quotes/money";

export interface KitRowJson {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  pricing: "ADD_UP" | "FIXED";
  sell: number;
  marginPct: number | null;
  marginLow: boolean;
  missing: number;
  timesUsed: number;
  lines: { id: string }[];
}

export interface KitSettingsJson {
  display: "PER_KIT" | "ALWAYS_LINE";
  marginTargetPct: number | null;
  estimatesOn: boolean;
  estimateRangePct: number | null;
}

export function KitsList({
  initial,
  settings: initialSettings,
  canManage,
  canSeeCosts,
  currency,
  locale,
  taxName,
}: {
  initial: KitRowJson[];
  settings: KitSettingsJson;
  canManage: boolean;
  canSeeCosts: boolean;
  currency: string;
  locale: string;
  taxName: string;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const money = (dollars: number) => formatMoney(Math.round(dollars * 100), currency, locale);
  const categories = useMemo(() => [...new Set(initial.map((kit) => kit.category).filter((name): name is string => !!name))].sort(), [initial]);
  const shown = initial.filter((kit) => {
    if (category !== "ALL" && (kit.category ?? "") !== (category === "NONE" ? "" : category)) return false;
    const words = query.trim().toLowerCase();
    return !words || `${kit.name} ${kit.description ?? ""} ${kit.category ?? ""}`.toLowerCase().includes(words);
  });

  return (
    <>
      <PageHeader
        title="Kits"
        subtitle={`Saved bundles of labour and materials for jobs you do over and over. Add a Kit to a quote, say how many, and it's priced from your price list that day. Prices here are ex ${taxName}, for one.`}
        actions={canManage && <ActionButton icon={<Plus />} label="New Kit" onClick={() => (window.location.href = "/kits/new")} />}
      />
      <Stack>
        {canManage && <SettingsCard initial={initialSettings} canSeeCosts={canSeeCosts} />}
        {initial.length > 0 && (
          <div className="flex flex-col gap-3">
            <SearchInput label="Search Kits" placeholder="Name, description or category" value={query} onChange={(event) => setQuery(event.target.value)} />
            {categories.length > 0 && (
              <SelectField
                label="Category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                options={[{ value: "ALL", label: "All categories" }, ...categories.map((name) => ({ value: name, label: name })), ...(initial.some((kit) => !kit.category) ? [{ value: "NONE", label: "No category" }] : [])]}
              />
            )}
          </div>
        )}
        <Section flush>
          {shown.length === 0 ? (
            <EmptyState
              icon={<Package />}
              title={initial.length ? "Nothing matches" : "No Kits yet"}
              action={
                !initial.length &&
                canManage && (
                  <Button onClick={() => (window.location.href = "/kits/new")}>
                    <Plus /> Make your first Kit
                  </Button>
                )
              }
            >
              {!initial.length && "Make one for a job you quote often, like replacing a downlight: the labour, the fitting, the connector and a disposal fee. Or start one from the lines of a quote you've already done."}
            </EmptyState>
          ) : (
            <List>
              {shown.map((kit) => (
                <TapRow
                  key={kit.id}
                  leading={<Package aria-hidden className="size-5 shrink-0 text-primary" />}
                  title={kit.name}
                  meta={[
                    kit.category,
                    `${money(kit.sell)}${kit.pricing === "FIXED" ? " fixed" : ""}`,
                    `${kit.lines.length} ${kit.lines.length === 1 ? "line" : "lines"}`,
                    canSeeCosts && kit.marginPct != null ? `${kit.marginPct}% margin` : null,
                    kit.timesUsed ? `used ${kit.timesUsed}×` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  badges={
                    <>
                      {kit.missing > 0 && <Badge variant="destructive">Needs fixing</Badge>}
                      {kit.marginLow && <Badge variant="warning">Margin low</Badge>}
                    </>
                  }
                  onClick={() => (window.location.href = `/kits/${kit.id}`)}
                />
              ))}
            </List>
          )}
        </Section>
      </Stack>
    </>
  );
}

function SettingsCard({ initial, canSeeCosts }: { initial: KitSettingsJson; canSeeCosts: boolean }) {
  const [settings, setSettings] = useState(initial);
  const [target, setTarget] = useState(initial.marginTargetPct == null ? "" : String(initial.marginTargetPct));
  const [range, setRange] = useState(initial.estimateRangePct == null ? "" : String(initial.estimateRangePct));
  const [saved, setSaved] = useState(false);
  const action = useAction();
  const save = (next: KitSettingsJson) =>
    void action.run(async () => {
      const result = await api<KitSettingsJson>("/kits/settings", { method: "PUT", body: next });
      setSettings(result);
      setSaved(true);
    });
  return (
    <Section title="Settings" description="For every quote in this business.">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label>How Kits show on quote PDFs</Label>
          <Segmented
            label="How Kits show on quote PDFs"
            value={settings.display}
            onChange={(display) => save({ ...settings, display, marginTargetPct: canSeeCosts ? settings.marginTargetPct : initial.marginTargetPct })}
            items={[
              { value: "PER_KIT", label: "Choose per Kit" },
              { value: "ALWAYS_LINE", label: "Always one line" },
            ]}
          />
          <p className="text-sm text-muted-foreground">
            {settings.display === "PER_KIT"
              ? "Each Kit says one line or itemised, and you can change it on a quote."
              : "Every Kit is one line with its description under it, e.g. “Replace downlight × 6 — $540”."}
          </p>
        </div>
        {canSeeCosts && (
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              save({ ...settings, marginTargetPct: target.trim() === "" ? null : Number(target) });
            }}
          >
            <div className="sm:w-56">
              <Field label="Warn when the margin is under %" inputMode="decimal" placeholder="No warning" value={target} onChange={(event) => setTarget(event.target.value)} />
            </div>
            <Button type="submit" variant="outline" disabled={action.busy}>
              Save
            </Button>
          </form>
        )}
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block font-medium">Estimates</span>
            <span className="block text-sm text-muted-foreground">Rough, non-binding prices for any job, turned into a Quote when the client wants to go ahead. Turn off if you only ever quote.</span>
          </span>
          <Switch checked={settings.estimatesOn} onCheckedChange={(estimatesOn) => save({ ...settings, estimatesOn, marginTargetPct: canSeeCosts ? settings.marginTargetPct : initial.marginTargetPct })} />
        </label>
        {settings.estimatesOn && (
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              save({ ...settings, marginTargetPct: canSeeCosts ? settings.marginTargetPct : initial.marginTargetPct, estimateRangePct: range.trim() === "" ? null : Number(range) });
            }}
          >
            <div className="sm:w-56">
              <Field label="New Estimates show a range of ± %" inputMode="decimal" placeholder="One total" value={range} onChange={(event) => setRange(event.target.value)} hint="e.g. 15 shows $6,300 – $7,700 for $7,000" />
            </div>
            <Button type="submit" variant="outline" disabled={action.busy}>
              Save
            </Button>
          </form>
        )}
        {saved && !action.error && <p className="text-sm text-muted-foreground">Saved</p>}
        <Alert variant="error">{action.error}</Alert>
      </div>
    </Section>
  );
}
