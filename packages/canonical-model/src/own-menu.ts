import { z } from 'zod';
import { compareCodeUnits } from './diagnostics.js';
import { ownPagesOf } from './own-page.js';
import { unplacedThings } from './placed-things.js';
import { active, rows, target } from './record-fact.js';
import { hasSource } from './source-list.js';
import { withoutLastWord } from './words-at-end.js';

/**
 * ARRANGE-MENU-1: the menu as a company arranged it. One optional v6 key,
 * `ownMenu`: groups with their names, icons and entries, all in order, what
 * stands above the groups, and what has no link. It decides for every entry it
 * names. An entry it does not name (a list that came later, a page made since)
 * stands where the design puts it, at the end. What it names and is no longer
 * there is passed over.
 *
 * It is no right: no permission, query, page or address is written, and what
 * has no link opens, is found and is read as before.
 *
 * `arrangedMenu` is the one place that says where an entry stands, for the
 * compiler, the forms, the approver's words and the counts. Without the key it
 * says the menu of the design.
 */
export const OWN_MENU_SURFACE_READER = 425;
export const MAX_MENU_GROUPS = 24;
const MAX_MENU_ENTRIES = 500;
export const MAX_GROUP_NAME = 40;

const once = (all: readonly unknown[]) => new Set(all).size === all.length;
export const groupNameKey = (name: string) => name.trim().toLowerCase();

export const ownMenuSchemas = (
  id: z.ZodType<string>,
  icon: z.ZodType<string>,
) => {
  const entries = z.array(id).max(MAX_MENU_ENTRIES);
  return {
    ownMenu: z
      .strictObject({
        schemaVersion: z.literal('v6'),
        /** Above the groups, in this order. */
        top: entries,
        groups: z
          .array(
            z.strictObject({
              /** That of the module whose group it was, or one of its own. */
              groupId: id,
              label: z.string().trim().min(1).max(MAX_GROUP_NAME),
              icon: icon.optional(),
              entries: entries.min(1),
            }),
          )
          .max(MAX_MENU_GROUPS)
          .refine(
            (all) => once(all.map(({ groupId }) => groupId)),
            'A group stands once',
          )
          .refine(
            (all) => once(all.map(({ label }) => groupNameKey(label))),
            'Each group has a name of its own',
          ),
        /** They have no link. */
        noLink: entries,
      })
      .refine(
        ({ top, groups, noLink }) =>
          once([...top, ...groups.flatMap((one) => one.entries), ...noLink]),
        'An entry stands in one place',
      )
      .optional(),
  };
};
export interface MenuGroup {
  readonly groupId: string;
  readonly label: string;
  readonly icon?: string;
  readonly entries: readonly string[];
}
export interface MenuPlaces {
  readonly top: readonly string[];
  readonly groups: readonly MenuGroup[];
  readonly noLink: readonly string[];
}
export interface OwnMenu extends MenuPlaces {
  readonly schemaVersion: 'v6';
}
export const ownMenuOf = (def: unknown): OwnMenu | undefined =>
  (def as { readonly ownMenu?: OwnMenu } | null | undefined)?.ownMenu;

/** Every entry that has a link. */
export const linkedEntries = ({
  top,
  groups,
}: Pick<MenuPlaces, 'top' | 'groups'>): readonly string[] => [
  ...top,
  ...groups.flatMap(({ entries }) => entries),
];

/** Whether the menu has an entry for a page (the compiled navigation's rule). */
export function isMenuEntry(surface: {
  readonly surfaceRole?: unknown;
  readonly archetype?: unknown;
}): boolean {
  const { workspace } = surface as {
    readonly workspace?: { readonly membership?: unknown };
  };
  return workspace
    ? workspace.membership !== 'contextual'
    : surface.surfaceRole === 'list' ||
        (surface.surfaceRole === undefined &&
          ['list', 'home', 'task'].includes(String(surface.archetype)));
}

export interface MenuEntry {
  readonly entry: string;
  readonly label: string;
  /** A page of the company's own; else a page of the application. */
  readonly ownPage: boolean;
  /** Used now and then: it stands with the settings. */
  readonly occasional: boolean;
  /** The type whose records it lists. */
  readonly entityId?: string;
}
/** Why an entry cannot lose its link. */
export type StaysFor = 'opens' | 'customize';
export interface ArrangedMenu extends MenuPlaces {
  readonly entries: ReadonlyMap<string, MenuEntry>;
  /** Entries nobody has placed yet: they came after the menu was arranged. */
  readonly fresh: ReadonlySet<string>;
  readonly stays: ReadonlyMap<string, StaysFor>;
  /** The lists whose records lead to Customize. One of them keeps its link. */
  readonly toCustomize: readonly string[];
  /** The page of the day's work: it heads the menu and is not arranged. */
  readonly head: string | null;
}

type Row = Readonly<Record<string, unknown>>;
type ListOf = Parameters<typeof hasSource>[0];
type Group = {
  groupId: string;
  label: string;
  icon?: string;
  entries: string[];
};
const text = (value: unknown) =>
  typeof value === 'string' ? value : undefined;
/** The compiled menu becomes one of groups above so many entries. */
const FLAT = 5;
export const settingsGroup = (def: unknown): string =>
  `${String(rows(def, 'modules')[0]?.moduleId).split(':')[0]!}:menu.settings`;

/** Which types have a record page that leads to Customize: the page and the
 * builder read the same record, as the page itself is paired with it. */
function customizedTypes(
  surfaces: readonly Row[],
  typeOf: ReadonlyMap<unknown, unknown>,
): ReadonlySet<unknown> {
  const builds = new Set(
    surfaces
      .filter(({ archetype }) => archetype === 'builder')
      .map(({ dataSource }) => target(dataSource)),
  );
  return new Set(
    surfaces
      .filter(
        (one) =>
          one.surfaceRole === 'record' && builds.has(target(one.dataSource)),
      )
      .map(({ dataSource }) => typeOf.get(target(dataSource))),
  );
}

export function arrangedMenu(
  def: unknown,
  unplaced: ReadonlySet<string> = unplacedThings(def),
): ArrangedMenu {
  // The order of the normalized design, also where it is still as authored.
  const surfaces = rows(def, 'surfaces')
    .filter((one) => active(one) && !unplaced.has(String(one.surfaceId)))
    .sort((a, b) => compareCodeUnits(String(a.surfaceId), String(b.surfaceId)));
  const modules = [...rows(def, 'modules')].sort(
    (a, b) =>
      Number(a.orderKey) - Number(b.orderKey) ||
      compareCodeUnits(String(a.moduleId), String(b.moduleId)),
  );
  const typeOf = new Map<unknown, unknown>(
    rows(def, 'queries').map((one) => [one.queryId, target(one.sourceEntity)]),
  );
  const listed = surfaces.filter(isMenuEntry);
  const workspaceOf = (one: Row) => (one.workspace ?? {}) as Row;
  const moduleOf = (one: Row) =>
    text(workspaceOf(one).navigationModuleId) ?? String(target(one.module));

  // Where the application opens, as the shell finds it.
  const inOrder = modules.flatMap(({ moduleId }) =>
    listed.filter((one) => moduleOf(one) === moduleId),
  );
  const lands =
    listed.length > FLAT
      ? (inOrder.find(({ launcher }) => launcher) ?? inOrder[0])
      : surfaces[0];
  const head = lands?.launcher ? String(lands.surfaceId) : null;

  const entries = new Map<string, MenuEntry>();
  for (const one of listed) {
    const entry = String(one.surfaceId);
    if (entry === head) continue;
    // A page of the day's work and a list over an engine's rows only borrow a
    // type to stand on.
    const entityId =
      one.launcher || hasSource(one.list as ListOf)
        ? undefined
        : text(typeOf.get(target(one.dataSource)));
    entries.set(entry, {
      entry,
      label:
        one.surfaceRole === 'list'
          ? withoutLastWord(String(one.label), /list$/iu)
          : String(one.label),
      ownPage: false,
      occasional: workspaceOf(one).membership === 'setup',
      ...(entityId && { entityId }),
    });
  }
  // By their names, as the menu of the design has them.
  const pages = ownPagesOf(def)
    .filter(({ side }) => !side)
    .sort(
      (a, b) =>
        compareCodeUnits(groupNameKey(a.title), groupNameKey(b.title)) ||
        compareCodeUnits(a.pageId, b.pageId),
    );
  for (const { pageId, title } of pages)
    entries.set(pageId, {
      entry: pageId,
      label: title,
      ownPage: true,
      occasional: false,
    });

  // Two of one name are told apart by where the design has them.
  const byName = Map.groupBy(entries.values(), ({ label }) =>
    groupNameKey(label),
  );
  for (const same of byName.values())
    if (same.length > 1)
      for (const one of same) {
        const list = listed.find(({ surfaceId }) => surfaceId === one.entry);
        const group = list
          ? modules.find(({ moduleId }) => moduleId === moduleOf(list))?.label
          : 'a page of your own';
        entries.set(one.entry, {
          ...one,
          label: `${one.label} (${String(group ?? one.entry)})`,
        });
      }

  const settings: Group = {
    groupId: settingsGroup(def),
    label: 'Settings',
    icon: 'settings',
    entries: [],
  };
  const groupOf = (moduleId: string): Group => {
    const found = modules.find((one) => one.moduleId === moduleId);
    const icon = text(found?.icon);
    return {
      groupId: moduleId,
      label: String(found?.label ?? 'More'),
      ...(icon && { icon }),
      entries: [],
    };
  };
  // Modules that also list the day's work send what is occasional to Settings.
  const daily = new Set(
    listed
      .filter(
        (one) =>
          String(one.surfaceId) !== head &&
          workspaceOf(one).membership !== 'setup',
      )
      .map(moduleOf),
  );

  const own = ownMenuOf(def);
  const there = (id: string) => entries.has(id);
  const top = (own?.top ?? []).filter(there);
  const noLink = (own?.noLink ?? []).filter(there);
  const groups: Group[] = (own?.groups ?? []).map((one) => ({
    ...one,
    entries: one.entries.filter(there),
  }));
  const named = new Set(
    own
      ? [...own.top, ...own.noLink, ...own.groups.flatMap((one) => one.entries)]
      : [],
  );
  /** Where the design puts it, at the end. */
  const put = (surfaceId: string, moduleId: string, occasional: boolean) => {
    let into =
      occasional && daily.has(moduleId)
        ? groups.find(({ groupId }) => groupId === settings.groupId)
        : undefined;
    if (!into && occasional && daily.has(moduleId) && !own) {
      into = settings;
      groups.push(into);
    }
    into ??= groups.find(({ groupId }) => groupId === moduleId);
    if (!into) {
      into = groupOf(moduleId);
      const last = own ? -1 : groups.indexOf(settings);
      if (last < 0) groups.push(into);
      else groups.splice(last, 0, into);
    }
    into.entries.push(surfaceId);
  };
  const fresh = new Set<string>();
  const place = (id: string) => {
    const page = pages.find(({ pageId }) => pageId === id);
    if (page) {
      // In a group that the menu does not have, it stands above the groups.
      const group = groups.find(({ groupId }) => groupId === page.menu?.module);
      (page.menu ? (group?.entries ?? top) : noLink).push(id);
      return;
    }
    const one = listed.find(({ surfaceId }) => surfaceId === id)!;
    put(id, moduleOf(one), entries.get(id)!.occasional);
  };
  // The modules' order, then the pages', as the menu is drawn without the key.
  for (const id of [
    ...inOrder.map(({ surfaceId }) => String(surfaceId)),
    ...pages.map(({ pageId }) => pageId),
  ])
    if (there(id) && !named.has(id)) {
      if (own) fresh.add(id);
      place(id);
    }

  // The ways nobody can take off the menu. A form refuses it; where a new
  // version of ours took the other way away, the one that is left is back.
  const customized = customizedTypes(surfaces, typeOf);
  const toCustomize = [...entries.values()]
    .filter(
      ({ entityId }) => entityId !== undefined && customized.has(entityId),
    )
    .map(({ entry }) => entry);
  const back = (id: string) => {
    noLink.splice(noLink.indexOf(id), 1);
    place(id);
  };
  const opens =
    lands && there(String(lands.surfaceId)) && String(lands.surfaceId);
  if (opens && noLink.includes(opens)) back(opens);
  if (toCustomize.length && toCustomize.every((id) => noLink.includes(id)))
    back(toCustomize[0]!);
  const stays = new Map<string, StaysFor>();
  const linked = toCustomize.filter((id) => !noLink.includes(id));
  if (linked.length === 1) stays.set(linked[0]!, 'customize');
  if (opens) stays.set(opens, 'opens');

  return {
    top,
    groups: groups.filter((one) => one.entries.length > 0),
    noLink,
    entries,
    fresh,
    stays,
    toCustomize,
    head,
  };
}

/** What a release carries of it: the menu as it is drawn. */
export const menuOfRelease = (def: unknown) => {
  const { top, groups, noLink } = arrangedMenu(def);
  return { top, groups, noLink };
};
