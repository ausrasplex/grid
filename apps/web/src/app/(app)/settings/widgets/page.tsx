// Settings › Widgets (docs/home-widgets.md): the business's default Home,
// a switch per widget for everyone, and business-wide widget settings.
// Owners and Admins (home.widgets.manage).
import { redirect } from "next/navigation";
import { Alert } from "@grid/ui";
import { businessDefaultLayout, listWidgetSwitches } from "@grid/block-home";
import { WidgetsSettings } from "@grid/block-home/settings";
import { getContext } from "@/lib/context";

export const metadata = { title: "Widgets · Grid" };

export default async function WidgetsSettingsPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/sign-in");
  if (!ctx.companyId || !ctx.permissions.has("home.widgets.manage")) return <Alert variant="error">Only the Owner can set up the business's widgets.</Alert>;
  const [switches, defaultHome] = await Promise.all([listWidgetSwitches(ctx), businessDefaultLayout(ctx)]);
  return (
    <WidgetsSettings
      initialSwitches={switches}
      defaultHome={{ source: defaultHome.source === "business" ? "business" : "builtIn", widgetNames: defaultHome.widgets.map((widget) => widget.title) }}
    />
  );
}
