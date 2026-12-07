// Holds every block compiled into the app, checks they fit together,
// and answers: what's enabled for this company, what permissions exist,
// what goes in each menu slot.

import {
  SYSTEM_ROLES,
  type MenuItem,
  type MenuSlot,
  type BlockDefinition,
  type DocumentTypeDef,
  type Permission,
  type PermissionDef,
  type RequestContext,
  type SystemRole,
} from "./block.ts";
import { EventBus, type EnabledCheck } from "./events.ts";
import { WIDGET_SIZES, canSeeWidget, cleanWidgetSettings, isAllowedSetting, type HomeWidgetDef } from "./home-widgets.ts";

/**
 * First words of addresses the app itself uses, so no block can take them
 * for its pages (block pages live at /<address>/..., docs/navigation.md §8).
 */
export const RESERVED_ADDRESSES: ReadonlySet<string> = new Set([
  "api", "b", "p", "q", "s", "h", "w", "i", "go", "verify", "scan", "settings", "sign-in", "setup", "reset-password", "join",
  "icon", "apple-icon", "manifest.webmanifest", "favicon.ico", "_next",
]);

export class BlockRegistry {
  /** Blocks in dependency order (a block always comes after what it depends on). */
  readonly blocks: readonly BlockDefinition[];
  private readonly byId: Map<string, BlockDefinition>;
  private readonly byAddress = new Map<string, BlockDefinition>();

  constructor(definitions: BlockDefinition[]) {
    this.byId = new Map();
    for (const definition of definitions) {
      if (this.byId.has(definition.id)) throw new Error(`Block "${definition.id}" registered twice`);
      this.byId.set(definition.id, definition);
    }
    for (const definition of definitions) {
      for (const dependency of definition.dependsOn ?? []) {
        if (!this.byId.has(dependency)) throw new Error(`Block "${definition.id}" depends on missing block "${dependency}"`);
      }
      if (definition.required) {
        for (const dependency of definition.dependsOn ?? []) {
          if (!this.byId.get(dependency)!.required) {
            throw new Error(`Required block "${definition.id}" can't depend on optional block "${dependency}"`);
          }
        }
      }
    }
    this.blocks = this.sort(definitions);
    this.checkUnique();
  }

  private sort(definitions: BlockDefinition[]): BlockDefinition[] {
    const out: BlockDefinition[] = [];
    const state = new Map<string, "visiting" | "done">();
    const visit = (definition: BlockDefinition, path: string[]) => {
      const visitState = state.get(definition.id);
      if (visitState === "done") return;
      if (visitState === "visiting") throw new Error(`Block dependency cycle: ${[...path, definition.id].join(" -> ")}`);
      state.set(definition.id, "visiting");
      for (const dependency of definition.dependsOn ?? []) visit(this.byId.get(dependency)!, [...path, definition.id]);
      state.set(definition.id, "done");
      out.push(definition);
    };
    for (const definition of definitions) visit(definition, []);
    return out;
  }

  private checkUnique(): void {
    const permissionKeys = new Set<string>();
    for (const block of this.blocks) {
      for (const permission of block.permissions ?? []) {
        if (permissionKeys.has(permission.key)) throw new Error(`Permission "${permission.key}" declared twice`);
        permissionKeys.add(permission.key);
      }
    }
    for (const block of this.blocks) {
      const address = this.addressOf(block.id);
      if (!/^[a-z][a-z0-9-]*$/.test(address)) throw new Error(`Block "${block.id}" has an address with odd characters: "${address}"`);
      if (RESERVED_ADDRESSES.has(address)) throw new Error(`Block "${block.id}" can't use the address "/${address}": the app uses it`);
      const taken = this.byAddress.get(address);
      if (taken) throw new Error(`Blocks "${taken.id}" and "${block.id}" both use the address "/${address}"`);
      this.byAddress.set(address, block);
    }
    const documentTypes = new Set<string>();
    for (const block of this.blocks) {
      for (const documentType of block.documentTypes ?? []) {
        if (!documentType.id.startsWith(`${block.id}.`)) throw new Error(`Document type "${documentType.id}" must start with "${block.id}."`);
        if (documentTypes.has(documentType.id)) throw new Error(`Document type "${documentType.id}" registered twice`);
        if (documentType.permission && !permissionKeys.has(documentType.permission)) {
          throw new Error(`Document type "${documentType.id}" needs undeclared permission "${documentType.permission}"`);
        }
        documentTypes.add(documentType.id);
      }
    }
    const widgets = new Set<string>();
    for (const block of this.blocks) {
      for (const widget of block.homeWidgets ?? []) {
        if (!widget.id.startsWith(`${block.id}.`)) throw new Error(`Home widget "${widget.id}" must start with "${block.id}."`);
        if (widgets.has(widget.id)) throw new Error(`Home widget "${widget.id}" registered twice`);
        if (widget.permission && !permissionKeys.has(widget.permission)) {
          throw new Error(`Home widget "${widget.id}" needs undeclared permission "${widget.permission}"`);
        }
        if (!widget.sizes.length || widget.sizes.some((size) => !WIDGET_SIZES.includes(size))) throw new Error(`Home widget "${widget.id}" has odd sizes`);
        if (!widget.sizes.includes(widget.defaultSize)) throw new Error(`Home widget "${widget.id}": default size "${widget.defaultSize}" isn't one of its sizes`);
        for (const settingList of [widget.settings ?? [], widget.companySettings ?? []]) {
          const keys = new Set<string>();
          for (const setting of settingList) {
            if (keys.has(setting.key)) throw new Error(`Home widget "${widget.id}" has the setting "${setting.key}" twice`);
            keys.add(setting.key);
            if (setting.defaultValue !== null && !isAllowedSetting(setting, setting.defaultValue)) {
              throw new Error(`Home widget "${widget.id}": the default for "${setting.key}" isn't allowed by its own options`);
            }
          }
        }
        widgets.add(widget.id);
      }
    }
    const menus = new Set<string>();
    for (const block of this.blocks) {
      for (const item of block.menus ?? []) {
        if (menus.has(item.id)) throw new Error(`Menu id "${item.id}" used twice`);
        menus.add(item.id);
        if (item.permission && !permissionKeys.has(item.permission)) {
          throw new Error(`Menu "${item.id}" needs undeclared permission "${item.permission}"`);
        }
      }
    }
  }

  get(id: string): BlockDefinition | undefined {
    return this.byId.get(id);
  }

  /** The first word of a block's page addresses: its `address`, or its id. */
  addressOf(id: string): string {
    return this.byId.get(id)?.address ?? id;
  }

  /** The block whose pages live at /<address>/... */
  atAddress(address: string): BlockDefinition | undefined {
    return this.byAddress.get(address);
  }

  /** Every permission in the app, grouped by block, for the role editor. */
  permissionCatalog(): { blockId: string; blockName: string; permissions: PermissionDef[] }[] {
    return this.blocks
      .filter((block) => (block.permissions ?? []).length > 0)
      .map((block) => ({ blockId: block.id, blockName: block.name, permissions: block.permissions ?? [] }));
  }

  /** Default permission set for a built-in role. ADMIN gets everything, OWNER everything but `adminOnly` permissions. */
  grantsFor(role: SystemRole): Permission[] {
    if (!SYSTEM_ROLES.includes(role)) throw new Error(`Unknown role ${role}`);
    const out: Permission[] = [];
    for (const block of this.blocks) {
      if (role === "ADMIN") out.push(...(block.permissions ?? []).map((permission) => permission.key));
      else if (role === "OWNER") out.push(...(block.permissions ?? []).filter((permission) => !permission.adminOnly).map((permission) => permission.key));
      else out.push(...(block.grants?.[role] ?? []));
    }
    return out;
  }

  /**
   * Which blocks are actually on for a company, given the optional
   * blocks it has switched on. Required blocks are always on; a block
   * is off if anything it depends on is off.
   */
  effectiveEnabled(companyEnabled: Iterable<string>): Set<string> {
    const wanted = new Set(companyEnabled);
    const on = new Set<string>();
    for (const block of this.blocks) {
      const selfOn = block.required || wanted.has(block.id);
      const dependenciesOn = (block.dependsOn ?? []).every((dependency) => on.has(dependency));
      if (selfOn && dependenciesOn) on.add(block.id);
    }
    return on;
  }

  /** Enabled blocks that would break if `id` were switched off. */
  dependentsOf(id: string, enabled: ReadonlySet<string>): string[] {
    return this.blocks.filter((block) => enabled.has(block.id) && (block.dependsOn ?? []).includes(id)).map((block) => block.id);
  }

  /** Menu items for a slot that this user should see, sorted. */
  /** Menu items for a slot, filtered by Blocks switched on, permissions and team/solo. Solo items get their soloLabel. */
  menusFor(slot: MenuSlot, ctx: Pick<RequestContext, "permissions" | "enabledBlocks"> & { solo?: boolean }): MenuItem[] {
    const items: MenuItem[] = [];
    for (const block of this.blocks) {
      if (!ctx.enabledBlocks.has(block.id)) continue;
      for (const item of block.menus ?? []) {
        if (item.slot !== slot) continue;
        if (item.permission && !ctx.permissions.has(item.permission)) continue;
        if (item.teamOnly && ctx.solo) continue;
        if (item.soloOnly && !ctx.solo) continue;
        items.push(ctx.solo && item.soloLabel ? { ...item, label: item.soloLabel } : item);
      }
    }
    return items.sort((first, second) => (first.order ?? 100) - (second.order ?? 100) || first.label.localeCompare(second.label));
  }

  /** Document types from the blocks that are on, with the block that owns each. */
  documentTypesFor(enabledBlocks: ReadonlySet<string>): (DocumentTypeDef & { blockId: string })[] {
    return this.blocks.filter((block) => enabledBlocks.has(block.id)).flatMap((block) => (block.documentTypes ?? []).map((documentType) => ({ ...documentType, blockId: block.id })));
  }

  /** One document type, whether or not its block is on (saved templates are kept when it's off). */
  documentType(id: string): (DocumentTypeDef & { blockId: string }) | undefined {
    for (const block of this.blocks) {
      const found = block.documentTypes?.find((documentType) => documentType.id === id);
      if (found) return { ...found, blockId: block.id };
    }
    return undefined;
  }

  /** Every Home widget in the app, with the Block it belongs to, whether or not the Block is on (the Add sheet shows those as locked). */
  allHomeWidgets(): (HomeWidgetDef & { blockId: string; blockName: string })[] {
    return this.blocks.flatMap((block) => (block.homeWidgets ?? []).map((widget) => ({ ...widget, blockId: block.id, blockName: block.name })));
  }

  /** One Home widget, whether or not its Block is on (saved layouts keep it while it's off). */
  homeWidget(id: string): (HomeWidgetDef & { blockId: string }) | undefined {
    for (const block of this.blocks) {
      const found = block.homeWidgets?.find((widget) => widget.id === id);
      if (found) return { ...found, blockId: block.id };
    }
    return undefined;
  }

  /**
   * Grid's own Home for someone with no layout of their own and no company
   * default: every widget with a `defaultOrder` they can see, in that order,
   * at its default size and settings.
   */
  builtInHomeLayout(ctx: Pick<RequestContext, "permissions" | "enabledBlocks" | "solo">): { widgetKey: string; size: HomeWidgetDef["defaultSize"]; settings: Record<string, unknown> }[] {
    return this.allHomeWidgets()
      .filter((widget) => widget.defaultOrder !== undefined && canSeeWidget(widget, ctx))
      .sort((first, second) => first.defaultOrder! - second.defaultOrder! || first.id.localeCompare(second.id))
      .map((widget) => ({ widgetKey: widget.id, size: widget.defaultSize, settings: cleanWidgetSettings(widget.settings, {}) }));
  }

  /** Where a route code's target opens, or null if no block claims that entity type. */
  routeTarget(entityType: string, entityId: string): string | null {
    for (const block of this.blocks) {
      const targetFor = block.routeTargets?.[entityType];
      if (targetFor) return targetFor(entityId);
    }
    return null;
  }

  /** Where a code opens for someone who isn't signed in, or null when it needs signing in (publicRouteTargets). */
  publicRouteTarget(entityType: string, entityId: string, code: string): string | null {
    for (const block of this.blocks) {
      const targetFor = block.publicRouteTargets?.[entityType];
      if (targetFor) return targetFor(entityId, code);
    }
    return null;
  }

  /** Builds an event bus with every block's `on` handlers subscribed. */
  createEventBus(isEnabled?: EnabledCheck): EventBus {
    const bus = new EventBus({ isEnabled });
    for (const block of this.blocks) {
      for (const [event, handler] of Object.entries(block.on ?? {})) bus.on(event, block.id, handler);
    }
    return bus;
  }
}
