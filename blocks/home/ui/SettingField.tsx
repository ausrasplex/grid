"use client";

// One of a widget's settings, drawn by its type (docs/home-widgets.md):
// a list for choices, a switch for on/off, a box for numbers and money.
// Used by edit mode's ⋯ → Settings and by Settings › Widgets.

import { useState } from "react";
import type { WidgetSettingDef, WidgetSettings } from "@grid/core";
import { Field, Label, SelectField, Switch } from "@grid/ui";

/** One of a widget's settings, drawn by its type. */
export function SettingField({ setting, value, onChange }: { setting: WidgetSettingDef; value: WidgetSettings[string]; onChange: (value: WidgetSettings[string]) => void }) {
  if (setting.type === "choice") {
    const options = setting.options ?? [];
    return (
      <SelectField
        label={setting.label}
        options={options.map((option) => ({ value: String(option.value), label: option.label }))}
        value={String(value ?? "")}
        onChange={(event) => {
          const picked = options.find((option) => String(option.value) === event.target.value);
          if (picked) onChange(picked.value);
        }}
      />
    );
  }
  if (setting.type === "toggle") {
    return (
      <div className="flex min-h-touch items-center justify-between gap-3">
        <Label htmlFor={`setting-${setting.key}`}>{setting.label}</Label>
        <Switch id={`setting-${setting.key}`} checked={value === true} onCheckedChange={(checked) => onChange(checked)} />
      </div>
    );
  }
  return <NumberSetting setting={setting} value={value} onChange={onChange} />;
}

/** Numbers and money. Money is kept in cents and typed in dollars ("6000" or "6,000.50"); empty means not set. */
function NumberSetting({ setting, value, onChange }: { setting: WidgetSettingDef; value: WidgetSettings[string]; onChange: (value: WidgetSettings[string]) => void }) {
  const isMoney = setting.type === "money";
  const [typed, setTyped] = useState(typeof value === "number" ? String(isMoney ? value / 100 : value) : "");
  const tooLow = setting.minimum !== undefined && typeof value === "number" && value < setting.minimum;
  return (
    <Field
      label={setting.label}
      inputMode="decimal"
      value={typed}
      placeholder="Not set"
      error={tooLow ? "That's below what's allowed." : undefined}
      onChange={(event) => {
        setTyped(event.target.value);
        const cleaned = event.target.value.replace(/[$,\s]/g, "");
        if (!cleaned) return onChange(setting.defaultValue);
        const number = Number(cleaned);
        if (Number.isFinite(number)) onChange(isMoney ? Math.round(number * 100) : number);
      }}
    />
  );
}
