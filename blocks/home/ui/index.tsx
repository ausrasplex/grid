// The two widgets that gather from other Blocks (docs/home-widgets.md):
// Needs attention (every Block's "home.attention" rows) and Shortcuts
// (menu items in the "home.shortcuts" slot).
import { app } from "@grid/core";
import { Icon, LinkRow, List, WidgetCard, rowLines, type BlockHomeWidgets } from "@grid/ui";

export const homeWidgets: BlockHomeWidgets = {
  "home.needsAttention": async ({ look, title, panels }) => {
    const rows = await panels("home.attention");
    return (
      <WidgetCard look={look} title={title} subtitle={rows.length ? "Across your tickets, quotes and jobs" : undefined} empty={rows.length ? null : "Nothing needs you right now."}>
        <ul className={`${rowLines} pb-2`}>{rows}</ul>
      </WidgetCard>
    );
  },
  "home.shortcuts": async ({ ctx, look, title }) => {
    const shortcuts = app().registry.menusFor("home.shortcuts", ctx);
    return (
      <WidgetCard look={look} title={title} empty={shortcuts.length ? null : "No shortcuts yet. Blocks you add from the Store can put theirs here."}>
        <List>
          {shortcuts.map((shortcut) => (
            <LinkRow key={shortcut.id} href={shortcut.href} label={shortcut.label} icon={<Icon name={shortcut.icon} />} />
          ))}
        </List>
      </WidgetCard>
    );
  },
};
