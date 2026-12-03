"use client";

// The Settings page's lists, with a pin on each row: pinned pages show in
// the menu (the desktop sidebar, More on phones and tablets), saved to the
// person's account (User.settings.pinned). docs/navigation.md §5.
// The search box finds a setting by its name, its heading or its search
// words, on the device (Dec 2026). The business's options sit under
// headings (Company, Finance, Jobs…); You and Server are A to Z.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Pin } from "lucide-react";
import { titleCase } from "@grid/core";
import { Alert, EmptyState, Icon, RowIcon, SearchInput, Section, Stack, api, cn, useAction } from "@grid/ui";
import type { SettingsItem, SettingsSection } from "@/components/AppShell";

export function SettingsSections({ sections, pinned: initial }: { sections: SettingsSection[]; pinned: string[] }) {
  const router = useRouter();
  const action = useAction();
  const [pinned, setPinned] = useState(initial);

  const toggle = (id: string) => {
    const before = pinned;
    const next = pinned.includes(id) ? pinned.filter((entry) => entry !== id) : [...pinned, id];
    setPinned(next); // straight away; put back if saving fails
    void action.run(async () => {
      try {
        await api("/users/me", { method: "PATCH", body: { settings: { pinned: next } } });
        router.refresh(); // the menu picks it up
      } catch (error) {
        setPinned(before);
        throw error;
      }
    });
  };

  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = sections
    .map((section) => ({ ...section, items: section.items.filter((item) => matches(item, section, words)) }))
    .filter((section) => section.items.length > 0);
  const onlyMatch = words.length && shown.length === 1 && shown[0]!.items.length === 1 ? shown[0]!.items[0]! : null;

  return (
    <>
      {action.error && (
        <div className="mb-4">
          <Alert variant="error">{action.error}</Alert>
        </div>
      )}
      <SearchInput
        label="Search settings"
        placeholder="Search settings"
        className="mb-4"
        value={search}
        onChange={(changeEvent) => setSearch(changeEvent.target.value)}
        onKeyDown={(keyEvent) => {
          if (keyEvent.key === "Escape") setSearch("");
          // Just one left: Enter opens it.
          if (keyEvent.key === "Enter" && onlyMatch) window.location.href = onlyMatch.href;
        }}
      />
      {/* Each card full width, its options three across on desktop (decided Nov 2026, UI Tweaks). */}
      {shown.length === 0 ? (
        <EmptyState title={`No settings match "${search.trim()}"`}>Try another word, like "GST", "logo" or "team".</EmptyState>
      ) : (
        <Stack>
          {shown.map((section) => (
            <Section key={section.id} title={section.title} description={words.length ? undefined : section.description} flush>
              {/* A little more room inside the card on phones (Dec 2026). */}
              <div className="space-y-4 px-4 pb-4 sm:px-5 sm:pb-5">
                {groupsOf(section).map((group) => (
                  <div key={group.title ?? "all"}>
                    {group.title && <h3 className="mb-2 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>}
                    <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
                      {group.items.map((item) => (
                        <SettingsRow key={item.id} item={item} pinned={pinned.includes(item.id)} onPin={() => toggle(item.id)} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Section>
          ))}
        </Stack>
      )}
    </>
  );
}

/** Every word typed is somewhere in the option's name, heading, search words or card title. */
function matches(item: SettingsItem, section: SettingsSection, words: string[]): boolean {
  if (!words.length) return true;
  const text = [item.label, item.group ?? "", section.title, ...(item.keywords ?? [])].join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

/**
 * The business's options under their headings (they arrive sorted by
 * heading, then A to Z); You and Server have no headings.
 */
function groupsOf(section: SettingsSection): { title: string | null; items: SettingsItem[] }[] {
  if (section.id !== "business") return [{ title: null, items: section.items }];
  const groups: { title: string | null; items: SettingsItem[] }[] = [];
  for (const item of section.items) {
    const title = item.group ?? "Other";
    const last = groups[groups.length - 1];
    if (last?.title === title) last.items.push(item);
    else groups.push({ title, items: [item] });
  }
  return groups;
}

const HOVER = "hover:bg-[color-mix(in_srgb,var(--foreground)_7%,var(--muted))] active:bg-[color-mix(in_srgb,var(--foreground)_10%,var(--muted))]";

/** One option as a rounded button (Settings › List variant="buttons"), with its pin on the right. */
function SettingsRow({ item, pinned, onPin }: { item: SettingsItem; pinned: boolean; onPin: () => void }) {
  // Option names in title case like card titles: "Scheduling & Time Off".
  const label = titleCase(item.label);
  return (
    <li className="relative">
      <a href={item.href} className={cn("flex min-h-touch-lg items-center gap-3 rounded-lg bg-muted py-3 pr-24 pl-3.5 transition-colors sm:pl-4", HOVER)}>
        {item.icon && (
          <RowIcon>
            <Icon name={item.icon} />
          </RowIcon>
        )}
        <span className="min-w-0 flex-1 truncate font-semibold">{label}</span>
      </a>
      {/* Its own button, beside the link rather than inside it. */}
      <div className="pointer-events-none absolute inset-y-0 right-2 flex items-center gap-1">
        <button
          type="button"
          onClick={onPin}
          aria-pressed={pinned}
          aria-label={pinned ? `Remove ${label} from the menu` : `Add ${label} to the menu`}
          title={pinned ? "Remove from the menu" : "Add to the menu"}
          className={cn(
            "pointer-events-auto flex size-touch items-center justify-center rounded-full transition-colors hover:bg-hover [&_svg]:size-[18px]",
            pinned ? "text-primary" : "text-muted-foreground",
          )}
        >
          <Pin aria-hidden className={pinned ? "fill-current" : undefined} />
        </button>
        <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
      </div>
    </li>
  );
}
