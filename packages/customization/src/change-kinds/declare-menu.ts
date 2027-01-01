import { z } from 'zod';
import {
  NAVIGATION_ICON_NAMES,
  type NavigationIcon,
} from '@north-star/canonical-model';
import {
  engineCatalogue,
  type EngineCatalogue,
} from '../../../canonical-model/src/engine-sources.js';
import {
  arrangedMenu,
  MAX_GROUP_NAME,
  MAX_MENU_GROUPS,
  ownMenuOf,
  type MenuPlaces,
  type StaysFor,
} from '../../../canonical-model/src/own-menu.js';
import { unplacedThings } from '../../../canonical-model/src/placed-things.js';
import { applyMenu, menuAsks } from '../apply/declare-menu.js';
import { suggestedMenu } from '../menu-suggestion.js';
import {
  defineChangeKind,
  type PlacesNow,
  type PlacesOffer,
} from './descriptor.js';
import { draftId } from './draft-ids.js';

/** The menu a company has now, and the one worked out for it. */
export interface MenuOffer {
  readonly entries: readonly {
    readonly entry: string;
    readonly label: string;
    /** It came after the menu was arranged, and nobody placed it yet. */
    readonly fresh?: true;
    readonly stays?: StaysFor;
  }[];
  readonly now: MenuPlaces;
  /** A group the menu does not have yet has no ID: it is a new one. */
  readonly suggested: PlacesNow;
  /** The company arranged it; else it is as it comes. */
  readonly arranged: boolean;
  /** What heads the menu, above everything. */
  readonly head?: string;
}

const entries = z.array(draftId).max(500);
/**
 * ARRANGE-MENU-1. The persisted member, and the drafter's input as it is: the
 * whole menu, each time. What it does not name stands where the design puts it.
 */
export const MenuPatch = z.strictObject({
  kind: z.literal('declareMenu'),
  /** Above the groups. */
  top: entries.optional(),
  groups: z
    .array(
      z.strictObject({
        /** A listed group; left out, a new one. */
        group: draftId.optional(),
        name: z.string().trim().min(1).max(MAX_GROUP_NAME),
        icon: z
          .enum(
            NAVIGATION_ICON_NAMES as unknown as [
              NavigationIcon,
              ...NavigationIcon[],
            ],
          )
          .optional(),
        entries,
      }),
    )
    .max(MAX_MENU_GROUPS)
    .optional(),
  noLink: entries.optional(),
  /** Back to the menu of the design. */
  asItComes: z.literal(true).optional(),
});

export function menuOffers(
  definition: Readonly<Record<string, unknown>>,
  _past?: unknown,
  catalogue: EngineCatalogue = engineCatalogue(definition),
): MenuOffer[] {
  // Read once: no list of the design depends on how its menu is arranged.
  const unplaced = unplacedThings(definition, catalogue);
  const {
    entries: known,
    fresh,
    stays,
    head,
    ...now
  } = arrangedMenu(definition, unplaced);
  if (known.size === 0) return [];
  const stand = new Set(now.groups.map(({ groupId }) => groupId));
  const suggested = suggestedMenu(definition, unplaced);
  const headed = head
    ? ((definition.surfaces ?? []) as readonly Record<string, unknown>[]).find(
        ({ surfaceId }) => surfaceId === head,
      )?.label
    : undefined;
  return [
    {
      entries: [...known.values()].map(({ entry, label }) => ({
        entry,
        label,
        ...(fresh.has(entry) && { fresh: true as const }),
        ...(stays.has(entry) && { stays: stays.get(entry)! }),
      })),
      now: { top: now.top, groups: now.groups, noLink: now.noLink },
      suggested: {
        ...suggested,
        groups: suggested.groups.map(({ groupId, ...group }) => ({
          ...(stand.has(groupId) && { groupId }),
          ...group,
        })),
      },
      arranged: ownMenuOf(definition) !== undefined,
      ...(headed !== undefined && { head: String(headed) }),
    },
  ];
}

const STAYS: Readonly<Record<StaysFor, string>> = {
  opens: 'keeps its link: the application opens on it',
  customize: 'keeps its link: it is how you open Customize',
};
const places = (offer: unknown): PlacesOffer => {
  const one = offer as MenuOffer;
  return {
    things: one.entries.map(({ entry, label, fresh, stays }) => ({
      value: entry,
      label,
      ...(fresh && { note: 'new here: nobody has placed it yet' }),
      ...(stays && { stays: STAYS[stays] }),
    })),
    now: one.now,
    suggested: one.suggested,
    ...(one.head !== undefined && { head: one.head }),
    icons: NAVIGATION_ICON_NAMES,
    mostGroups: MAX_MENU_GROUPS,
    longestName: MAX_GROUP_NAME,
    canGoBack: one.arranged,
  };
};

export const menuKind = defineChangeKind({
  kind: 'declareMenu',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  // It names no record type, and what it names may go without stopping it.
  replayBlockingId: { expected: (patch) => patch },
  refusal: {
    code: 'CUSTOMIZE_MENU_INVALID',
    repairable: true,
    rules: [
      `declareMenu states the whole menu: top holds what stands above the groups, groups the groups in order with their entries in order, noLink what has no link. Each listed entry stands in one place; one that is left out goes back to where the design puts it. A listed group is named by its ID in group; without it the group is new. At most ${String(MAX_MENU_GROUPS)} groups, each with a name of its own; a group without entries is not kept. The page the application opens on, the page a role begins with, and the last list that leads to Customize keep their links. asItComes alone goes back to the menu of the design. It is refused when nothing changes.`,
    ],
  },
  targets: { key: 'menuOffers', offers: menuOffers },
  apply: applyMenu,
  askedOnce: menuAsks,
  drafter: {
    input: MenuPatch,
    guidance:
      'Use declareMenu for the menu itself. It says which lists and pages have a link at the left, in which group and order, and what the groups are called. "Put orders and invoices under Sales", "rename Stock to Warehouse", "take order lines off the menu". Take now of the listed offer, change what they asked for, and state all of it, so that everything else stays. When they ask you to suggest a menu, start from suggested. icon is one of its listed names. Taking a link away is no right: whoever may open a list still finds and opens it, and it cannot be used to keep people out; for that change a role. The menu is the same for everybody; each person sees of it what they may open. For the place of one new page of their own, declareFirstPage has menu.',
    examples: [
      {
        kind: 'declareMenu',
        top: [],
        groups: [
          {
            name: 'Workshop',
            icon: 'wrench',
            entries: ['northstar.app:surface.custom_example_list'],
          },
        ],
        noLink: ['northstar.app:surface.custom_example_lines_list'],
      },
      { kind: 'declareMenu', asItComes: true },
    ],
  },
  builder: {
    reviewLabel: () => 'Arrange the menu',
    fields: [{ name: 'menu', label: 'The menu', control: 'places', places }],
    offerLabel: () => 'The whole application',
    offerNote: () =>
      'What has no link is only out of the menu. Whoever may open it still finds it in the search, by its address and from the records it belongs to, and reports, imports, the assistant and permissions work as before. A shortcut to it beside the start page goes with it. The menu is the same for everybody; each person sees of it what they may open.',
    listed: true,
  },
});
