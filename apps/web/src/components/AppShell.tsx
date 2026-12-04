// Gathers every menu item from the blocks (filtered by what's switched on
// and the user's permissions) and hands them to the client-side nav.
// Where each item shows is set by its `prominence` (docs/navigation.md §5).
import { Fragment, type ReactNode } from "react";
import type { MenuItem, SettingsGroup } from "@grid/core";
import type { AppContext } from "@/lib/context";
import { SETTINGS_GROUPS } from "@grid/core";
import { registry, resolvePanels } from "@/blocks";
import { ShellNav, type NavItem } from "./ShellNav";

/** Core settings page (not a Block): password and signed-in devices. */
export const SECURITY: SettingsItem = {
  id: "core.security",
  label: "Sign-in & devices",
  href: "/settings/security",
  icon: "key",
  keywords: ["password", "passkey", "two-factor", "sign out", "sessions"],
};

/**
 * Settings for the whole server, for the server admin (Settings › Server).
 * No descriptions on the Settings page (Dec 2026): each page explains itself.
 * What the descriptions said is kept as search words.
 */
export const SERVER_SETTINGS: SettingsItem[] = [
  { id: "core.email", label: "Email", href: "/settings/email", icon: "mail", keywords: ["email server", "SMTP", "sign-in links", "password resets"] },
  { id: "core.backups", label: "Backups", href: "/settings/backups", icon: "archive", keywords: ["database", "photos", "schedule", "back up now", "downloads", "restore"] },
  { id: "core.storage", label: "Storage", href: "/settings/storage", icon: "archive", keywords: ["space used", "clean-up", "disk", "history"] },
  { id: "core.maps", label: "Maps", href: "/settings/maps", icon: "map", keywords: ["Google", "address suggestions", "API key"] },
  { id: "core.rendering", label: "Plans & PDFs", href: "/settings/plans-pdfs", icon: "layers", keywords: ["sharpness", "quality", "documents", "quote PDFs"] },
  { id: "core.accounts", label: "Accounts & devices", href: "/settings/accounts", icon: "users", keywords: ["users", "everyone", "devices", "businesses", "companies"] },
];

/** One option on the Settings page: a menu item plus its heading and search words. */
export type SettingsItem = NavItem & { group?: SettingsGroup; keywords?: string[] };

const toNav = (item: MenuItem): NavItem => ({ id: item.id, label: item.label, href: item.href, icon: item.icon, activeFor: item.activeFor });
const toSettingsItem = (item: MenuItem): SettingsItem => ({ ...toNav(item), group: item.group, keywords: item.keywords });

/**
 * The raised centre button (docs/navigation.md §5a).
 *  - Sole trader with the Photos block: Take a photo.
 *  - Otherwise: Scan.
 *  - Later (phases 7–8): an Actions menu (shell.quick) once checked in to a site.
 */
function centreButton(ctx: AppContext): NavItem {
  if (ctx.solo && ctx.enabledBlocks.has("photos")) {
    return { id: "core.photo", label: "Take a photo", href: "/photos/capture", icon: "camera" };
  }
  return { id: "core.scan", label: "Scan", href: "/scan", icon: "scan" };
}

/**
 * Every page that belongs under Settings, for its "Settings › Backups" trail.
 * Unlike the Settings page's own list, nothing is left out because it's
 * hidden right now (team-only while solo, someone else's permission, the
 * server pages): whoever lands on the page sees the same trail. Plus the
 * settings-type pages Settings doesn't list (Switch business).
 */
function settingsPages(ctx: AppContext): NavItem[] {
  const fromBlocks = registry.blocks
    .filter((block) => block.required || ctx.enabledBlocks.has(block.id))
    .flatMap((block) => block.menus ?? [])
    .filter((item) => item.slot === "settings.user" || item.slot === "settings.company")
    // Two items to one page (Members, and "Add a team member" while solo): the page's own name wins.
    .sort((first, second) => Number(!!first.soloOnly) - Number(!!second.soloOnly))
    .map((item) => ({ ...toNav(item), label: ctx.solo && item.soloLabel ? item.soloLabel : item.label }));
  const all = [...fromBlocks, SECURITY, ...SERVER_SETTINGS, { id: "core.switch", label: "Switch business", href: "/business/switch", icon: "building" }];
  return all.filter((item, index) => all.findIndex((other) => other.href === item.href) === index);
}

/** A group on the Settings page: You, the business, Server. */
export interface SettingsSection {
  id: "you" | "business" | "server";
  title: string;
  description?: string;
  /** In order: A to Z, or for the business, by heading then A to Z (Dec 2026). */
  items: SettingsItem[];
}

/**
 * What the Settings page lists for this person right now (permissions,
 * solo, server admin). Also where pinned pages come from, so a pin only
 * shows while its page is still yours to open.
 */
export function settingsSections(ctx: AppContext): SettingsSection[] {
  const sections: SettingsSection[] = [{ id: "you", title: "You", items: byName([...registry.menusFor("settings.user", ctx).map(toSettingsItem), SECURITY]) }];
  if (ctx.company) sections.push({ id: "business", title: ctx.company.name, items: byGroup(registry.menusFor("settings.company", ctx).map(toSettingsItem)) });
  // Settings for the whole server (every business on it). Changed in the
  // app, not the Unraid template, so they need no restart.
  if (ctx.user.serverAdmin) sections.push({ id: "server", title: "Server", description: "You're the server admin.", items: byName(SERVER_SETTINGS) });
  return sections;
}

/** A to Z by name. */
function byName(items: SettingsItem[]): SettingsItem[] {
  return [...items].sort((first, second) => first.label.localeCompare(second.label, "en-AU"));
}

/** By heading in SETTINGS_GROUPS order ("Other" last), then A to Z. */
function byGroup(items: SettingsItem[]): SettingsItem[] {
  const groupIndex = (item: SettingsItem) => (item.group ? SETTINGS_GROUPS.indexOf(item.group) : SETTINGS_GROUPS.length);
  return byName(items).sort((first, second) => groupIndex(first) - groupIndex(second));
}

/** Settings pages this person pinned (Settings, the pin on each row), in the order they pinned them. */
function pinnedPages(ctx: AppContext): NavItem[] {
  const available = settingsSections(ctx).flatMap((section) => section.items);
  return ctx.user.pinned.flatMap((id) => {
    const item = available.find((entry) => entry.id === id);
    return item ? [{ id: item.id, label: item.label, href: item.href, icon: item.icon, activeFor: item.activeFor }] : [];
  });
}

/** Grid's own colours (Grid, Grid light, or a theme started from them) get the graphite and yellow G in the menus; the Soft themes keep the navy one. */
function usesGridColours(ctx: AppContext): boolean {
  const theme = ctx.user.customTheme ? ctx.user.customTheme.startedFrom : ctx.user.theme;
  return theme === "grid" || theme === "grid-light";
}

export async function AppShell({ ctx, children }: { ctx: AppContext; children: ReactNode }) {
  const items = registry.menusFor("sidebar.main", ctx);
  // Panel slot "shell.background": things a Block keeps running on every
  // page, drawing nothing, e.g. Photos sending photos saved on the phone
  // whichever page you go to (Dec 2026).
  const background = await resolvePanels(ctx, "shell.background", {});

  return (
    <ShellNav
      home={{ id: "core.home", label: "Home", href: "/", icon: "home" }}
      primary={items.filter((item) => item.prominence === "primary").map(toNav)}
      main={items.filter((item) => item.prominence === "main").map(toNav)}
      more={[
        ...items.filter((item) => !item.prominence).map(toNav),
        // Pinned settings pages (docs/navigation.md §5): sidebar on desktop, More on phones and tablets.
        ...pinnedPages(ctx),
        { id: "core.settings", label: "Settings", href: "/settings", icon: "settings" },
      ]}
      scan={centreButton(ctx)}
      headerActions={registry.menusFor("header.actions", ctx).map(toNav)}
      account={[...registry.menusFor("settings.user", ctx).map(toNav), SECURITY]}
      // Every page reached from Settings, for its "Settings › …" breadcrumb.
      settings={settingsPages(ctx)}
      user={ctx.user}
      company={ctx.company}
      look={ctx.user.look}
      gridMark={usesGridColours(ctx)}
    >
      {children}
      {background.map((panel) => (
        <Fragment key={panel.blockId}>{panel.node}</Fragment>
      ))}
    </ShellNav>
  );
}
