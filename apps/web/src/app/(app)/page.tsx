import { can } from "@grid/core";
import { Alert, Button, Icon, PageHeader, Stack, WidgetCard, buttonVariants, cn } from "@grid/ui";
import { homeLayout } from "@grid/block-home";
import { getContext } from "@/lib/context";
import { drawHomeWidgets } from "@/blocks";

export default async function HomePage() {
  const ctx = (await getContext())!; // layout guarantees signed in
  const firstName = ctx.user.name.split(" ")[0] ?? ctx.user.name;

  if (!ctx.company) {
    return (
      <Stack>
        <PageHeader title={`G'day, ${firstName}`} />
        <Alert>You've been invited to a business. Accept the invite to start, or set up your own.</Alert>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild size="lg" block>
            <a href="/business/switch">See invites</a>
          </Button>
          <Button asChild size="lg" variant="outline" block>
            <a href="/setup">Set up my own business</a>
          </Button>
        </div>
      </Stack>
    );
  }

  // Home is the person's widgets (docs/home-widgets.md): their own layout,
  // else the business's default, else Grid's built-in Home. The greeting and
  // New job stay fixed above them.
  const look = ctx.user.look === "soft" ? "soft" : "grid";
  const layout = await homeLayout(ctx);
  const drawn = await drawHomeWidgets(ctx, layout.widgets, look);
  const canStart = can(ctx, "projects.create");
  const newJob = canStart ? (
    <a href="/jobs/new" aria-label="New job" className={cn(buttonVariants(), "size-touch px-0 sm:w-auto", look === "soft" ? "sm:px-5" : "sm:px-4")}>
      <Icon name="plus" />
      <span className="hidden sm:inline">New job</span>
    </a>
  ) : undefined;

  return (
    <div className={cn("flex flex-col", look === "soft" ? "gap-5" : "gap-4 sm:gap-6")}>
      {look === "soft" ? (
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[1.625rem] leading-tight font-bold tracking-[-0.02em]">
              {greeting()}, {firstName}
            </h1>
            <p className="mt-1 text-muted-foreground">{new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          </div>
          {newJob}
        </header>
      ) : (
        <PageHeader title={`G'day, ${firstName}`} meta={new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })} actions={newJob} />
      )}

      {/* Phones: one column. Tablets: two. Computers: three. Wide widgets span two from tablet up. */}
      <div className={cn("grid grid-cols-1 items-stretch sm:grid-cols-2 lg:grid-cols-3", look === "soft" ? "gap-5" : "gap-4 sm:gap-6")}>
        {/* false: the widget left it to another on this Home (On site now's greeting heads Today). */}
        {drawn.filter(({ node }) => node !== false).map(({ widget, node }) => (
          <div key={widget.placementId} data-widget={widget.widgetKey} className={cn("min-w-0", widget.size === "wide" && "sm:col-span-2")}>
            {node ?? <WidgetCard look={look} title={widget.title} empty="Couldn't load this widget. Try again in a minute." />}
          </div>
        ))}
      </div>
    </div>
  );
}

/** "Good morning", by the server's clock (TZ, Australia/Melbourne by default). */
function greeting(): string {
  const hour = Number(new Intl.DateTimeFormat("en-AU", { hour: "numeric", hourCycle: "h23", timeZone: process.env.TZ || undefined }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
