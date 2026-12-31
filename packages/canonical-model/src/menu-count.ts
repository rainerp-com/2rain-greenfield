import { z } from 'zod';
import { compareCodeUnits } from './diagnostics.js';
import { firstPageChoices, firstPagePartKey } from './first-page.js';
import { ownPagesOf } from './own-page.js';
import { unplacedThings } from './placed-things.js';

/**
 * MENU-COUNT-1: beside an entry of the menu, how many rows a view holds. One
 * optional v6 key, `menuCounts`: which entry, and which list or saved view is
 * counted. It is no grant: the number is asked with the rights of whoever
 * looks, after the page is drawn, by the count a first page uses.
 */
export const MENU_COUNT_SURFACE_READER = 309;
/** All of a menu is asked at once, so it stays a number a menu can bear. */
export const MAX_MENU_COUNTS = 12;

export const menuCountSchemas = (id: z.ZodType<string>) => ({
  menuCounts: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        /** The page the entry leads to. */
        entry: id,
        /** The list whose rows are counted, or one saved view of it. */
        surface: id,
        view: id.optional(),
        /** Where nothing is there it says 0; else it says nothing. */
        zero: z.literal(true).optional(),
      }),
    )
    .min(1)
    .max(MAX_MENU_COUNTS)
    .refine(
      (all) => new Set(all.map((one) => one.entry)).size === all.length,
      'One number for each entry of the menu',
    )
    .optional(),
});
export interface MenuCount {
  readonly schemaVersion: 'v6';
  readonly entry: string;
  readonly surface: string;
  readonly view?: string;
  readonly zero?: true;
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};

/** Those of a design, or of a pinned surface payload; empty when undeclared. */
export const menuCountsOf = (def: unknown) =>
  rows(def, 'menuCounts') as unknown as readonly MenuCount[];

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

/** The entries of the menu, by the names the pages have: those of the
 * application, and the pages of the company's own that stand in it (PAGES-1).
 * A page of an engine's part that is not placed is none (BOOKS-PARTS-1). */
export const menuEntries = (def: unknown, unplaced = unplacedThings(def)) =>
  [
    ...rows(def, 'surfaces')
      .filter(
        (one) =>
          one.lifecycle !== 'retired' &&
          isMenuEntry(one) &&
          !unplaced.has(String(one.surfaceId)),
      )
      .map((one) => ({
        entry: String(one.surfaceId),
        label: String(one.label),
      })),
    ...ownPagesOf(def)
      .filter(({ menu }) => menu !== undefined)
      .map(({ pageId, title }) => ({ entry: pageId, label: title })),
  ].sort(
    (a, b) =>
      compareCodeUnits(a.label, b.label) || compareCodeUnits(a.entry, b.entry),
  );

/** The name an entry has or had, also when it is in the menu no more. */
export const menuEntryName = (def: unknown, entry: string): string =>
  ownPagesOf(def).find(({ pageId }) => pageId === entry)?.title ??
  String(
    rows(def, 'surfaces').find((one) => one.surfaceId === entry)?.label ??
      entry,
  );

/** How a form and the assistant name what is counted: as a first page does. */
export const menuCountKey = ({
  surface,
  view,
}: Pick<MenuCount, 'surface' | 'view'>): string =>
  firstPagePartKey({ kind: 'card', surface, ...(view && { view }) });

/** What can be counted: every list and view a first page can count, but none
 * of an engine's part that is not placed: the release does not have it. */
export const countChoices = (
  def: unknown,
  gone?: ReadonlySet<string>,
  unplaced = unplacedThings(def),
) =>
  firstPageChoices(def, gone).flatMap(({ part, label, value, permissionId }) =>
    part.kind === 'card' &&
    part.sumField === undefined &&
    !unplaced.has(part.surface)
      ? [
          {
            value,
            label: label.slice(label.indexOf(': ') + 2),
            surface: part.surface,
            ...(part.view && { view: part.view }),
            permissionId,
          },
        ]
      : [],
  );

/** The sources of the lists that are counted. */
export function menuCountSources(def: unknown): readonly string[] {
  const counted = new Set(menuCountsOf(def).map((one) => one.surface));
  return counted.size === 0
    ? []
    : rows(def, 'surfaces').flatMap(({ surfaceId, list }) => {
        const source = (list as Row | undefined)?.source as
          { readonly sourceId: string } | undefined;
        return source && counted.has(String(surfaceId))
          ? [source.sourceId]
          : [];
      });
}

/** What is wrong with a number of the design, in words. */
export function menuCountProblem(
  def: unknown,
  goneSources?: ReadonlySet<string>,
): { readonly rule: string; readonly subject: string } | null {
  const counts = menuCountsOf(def);
  if (counts.length === 0) return null;
  const unplaced = unplacedThings(def);
  const known = new Set(
    countChoices(def, goneSources, unplaced).map((one) => one.value),
  );
  const entries = new Set(menuEntries(def, unplaced).map((one) => one.entry));
  const names = new Map(
    rows(def, 'surfaces').map((s) => [s.surfaceId, String(s.label)]),
  );
  for (const one of counts) {
    const at = menuEntryName(def, one.entry);
    if (!entries.has(one.entry))
      return {
        subject: one.entry,
        // A page of the company's own that is taken off leaves no name behind.
        rule: `The menu shows a number beside ${at === one.entry ? 'a page of your own' : `“${at}”`}, which would no longer be in the menu. Take that number off first.`,
      };
    if (!known.has(menuCountKey(one)))
      return {
        subject: one.entry,
        rule: `The menu shows beside “${at}” how many are in ${names.get(one.surface) ? `“${names.get(one.surface)!}”` : 'a list'}, in a way that would no longer be there. Take that number off, or count something else, first.`,
      };
  }
  return null;
}
