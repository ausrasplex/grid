"use client";

// Settings › Widgets (docs/home-widgets.md, "Owner controls"): the
// business's default Home, a switch per widget for everyone, and widgets'
// business-wide settings (the weekly earnings goal). Owners and Admins.

import { useState } from "react";
import type { WidgetSettings } from "@grid/core";
import { Alert, Button, Icon, PageHeader, Section, Stack, Switch, api, buttonVariants, cn, useAction } from "@grid/ui";
import type { WidgetSwitch } from "../layout";
import { SettingField } from "./SettingField";

export function WidgetsSettings({
  initialSwitches,
  defaultHome,
}: {
  initialSwitches: WidgetSwitch[];
  /** The business's default Home: its own, or Grid's built-in one; and the names of its widgets. */
  defaultHome: { source: "business" | "builtIn"; widgetNames: string[] };
}) {
  const [switches, setSwitches] = useState(initialSwitches);
  const replace = (updated: WidgetSwitch) => setSwitches((current) => current.map((item) => (item.widgetKey === updated.widgetKey ? updated : item)));
  const groups = new Map<string, WidgetSwitch[]>();
  for (const item of switches) groups.set(item.blockName, [...(groups.get(item.blockName) ?? []), item]);

  return (
    <>
      <PageHeader title="Widgets" subtitle="What everyone in the business starts with on Home, and which widgets they can use." />
      <Stack>
        <Section title="Default Home" description="New members start with this. Everyone can change their own Home, and Reset to default brings this back.">
          <div className="flex flex-col gap-3">
            <p>
              <span className="font-semibold">{defaultHome.source === "business" ? "Your business's own" : "Grid's built-in Home"}</span>
              <span className="text-muted-foreground"> · {defaultHome.widgetNames.length ? defaultHome.widgetNames.join(", ") : "no widgets"}</span>
            </p>
            <div>
              <a href="/settings/widgets/default" className={buttonVariants({ variant: "outline" })}>
                <Icon name="edit" /> Edit the default Home
              </a>
            </div>
          </div>
        </Section>

        <Section title="Widgets" description="Switch a widget off and nobody in the business can add it, and it leaves every Home. Switch it back on and it returns to the same spots with the same settings.">
          <div className="flex flex-col gap-5">
            {[...groups].map(([blockName, items]) => (
              <section key={blockName}>
                <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{blockName}</h3>
                <ul className="flex flex-col divide-y">
                  {items.map((item) => (
                    <WidgetSwitchRow key={item.widgetKey} item={item} onSaved={replace} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Section>
      </Stack>
    </>
  );
}

function WidgetSwitchRow({ item, onSaved }: { item: WidgetSwitch; onSaved: (updated: WidgetSwitch) => void }) {
  const action = useAction();
  const [values, setValues] = useState<WidgetSettings>(item.companySettingValues);
  const [saved, setSaved] = useState(false);
  const save = (body: { isEnabled?: boolean; companyWidgetSettings?: WidgetSettings }) =>
    action.run(async () => {
      setSaved(false);
      const updated = await api<WidgetSwitch>(`/home/switches/${encodeURIComponent(item.widgetKey)}`, { method: "PUT", body });
      onSaved(updated);
      if (body.companyWidgetSettings) {
        setValues(updated.companySettingValues);
        setSaved(true);
      }
    });
  const switchId = `widget-${item.widgetKey}`;
  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex items-start gap-3">
        <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted", !item.isEnabled && "opacity-50")}>
          <Icon name={item.icon} className="size-5" />
        </span>
        <label htmlFor={switchId} className="min-w-0 flex-1">
          <span className={cn("block font-semibold", !item.isEnabled && "text-muted-foreground")}>{item.name}</span>
          <span className="block text-sm text-muted-foreground">{item.description}</span>
          {!item.blockIsOn && <span className="mt-1 block text-sm text-muted-foreground">Add {item.blockName} from the Store to use it.</span>}
        </label>
        <Switch
          id={switchId}
          checked={item.isEnabled}
          disabled={action.busy}
          aria-label={`${item.name}: ${item.isEnabled ? "on" : "off"} for everyone`}
          onCheckedChange={(checked) => void save({ isEnabled: checked })}
          className="mt-1"
        />
      </div>
      {item.companySettings.length > 0 && item.isEnabled && (
        <form
          className="flex flex-col gap-3 sm:pl-12"
          onSubmit={(event) => {
            event.preventDefault();
            void save({ companyWidgetSettings: values });
          }}
        >
          {item.companySettings.map((setting) => (
            <SettingField key={setting.key} setting={setting} value={values[setting.key] ?? setting.defaultValue} onChange={(value) => setValues({ ...values, [setting.key]: value })} />
          ))}
          <div className="flex items-center gap-3">
            <Button type="submit" variant="outline" disabled={action.busy}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
            {saved && <span className="text-sm text-muted-foreground">Saved.</span>}
          </div>
        </form>
      )}
      <Alert variant="error">{action.error}</Alert>
    </li>
  );
}
