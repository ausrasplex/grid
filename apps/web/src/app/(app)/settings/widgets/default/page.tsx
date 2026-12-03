// Settings › Widgets › Default Home: the business's default Home in edit
// mode (docs/home-widgets.md). Widgets are drawn as they look for the Owner.
import { redirect } from "next/navigation";
import { Alert, PageHeader } from "@grid/ui";
import { businessDefaultLayout, homeWidgetChoices } from "@grid/block-home";
import { HomeEditor } from "@grid/block-home/editor";
import { drawHomeWidgets } from "@/blocks";
import { getContext } from "@/lib/context";

export const metadata = { title: "Default Home · Grid" };

export default async function DefaultHomePage() {
  const ctx = await getContext();
  if (!ctx) redirect("/sign-in");
  if (!ctx.companyId || !ctx.permissions.has("home.widgets.manage")) return <Alert variant="error">Only the Owner can change the business's default Home.</Alert>;
  const look = ctx.user.look === "soft" ? "soft" : "grid";
  const [layout, choices] = await Promise.all([businessDefaultLayout(ctx), homeWidgetChoices(ctx)]);
  const drawn = await drawHomeWidgets(ctx, layout.widgets, look);
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="Default Home" subtitle="What new members see on Home until they change their own." />
      <HomeEditor
        look={look}
        source={layout.source}
        target="business"
        choices={choices}
        widgets={drawn.map(({ widget, node }) => ({
          placementId: widget.placementId,
          widgetKey: widget.widgetKey,
          title: widget.title,
          customTitle: widget.customTitle,
          size: widget.size,
          settings: widget.settings,
          node,
        }))}
      />
    </div>
  );
}
