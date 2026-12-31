import { z } from 'zod';
import {
  countChoices,
  MAX_MENU_COUNTS,
  menuCountKey,
  menuCountsOf,
  menuEntries,
} from '../../../canonical-model/src/menu-count.js';
import type { EngineCatalogue } from '../../../canonical-model/src/engine-sources.js';
import { unplacedThings } from '../../../canonical-model/src/placed-things.js';
import { applyMenuCount } from '../apply/declare-menu-count.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** One entry of the menu, what can be counted beside it, and what is now. */
export interface MenuCountOffer {
  readonly entry: string;
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly now: string;
  readonly zero: boolean;
}

/**
 * MENU-COUNT-1. The persisted member, and the drafter's input as it is. It
 * states the whole number of one entry; without `counts` it is taken off.
 */
export const MenuCountPatch = z.strictObject({
  kind: z.literal('declareMenuCount'),
  entry: draftId,
  counts: z.string().min(1).max(800).optional(),
  zero: z.literal('yes').optional(),
});

export function menuCountOffers(
  definition: Readonly<Record<string, unknown>>,
  _past: unknown,
  catalogue: Pick<EngineCatalogue, 'sources'>,
): MenuCountOffer[] {
  const unplaced = unplacedThings(definition, catalogue);
  const all = countChoices(definition, undefined, unplaced);
  if (all.length === 0) return [];
  const counts = menuCountsOf(definition);
  return menuEntries(definition, unplaced).map(({ entry, label }) => {
    const now = counts.find((one) => one.entry === entry);
    // What the entry itself leads to stands first.
    const own = all.filter((one) => one.surface === entry);
    return {
      entry,
      label,
      choices: [...own, ...all.filter((one) => one.surface !== entry)].map(
        ({ value, label: name }) => ({ value, label: name }),
      ),
      now: now ? menuCountKey(now) : '',
      zero: now?.zero === true,
    };
  });
}

export const menuCountKind = defineChangeKind({
  kind: 'declareMenuCount',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_MENU_COUNT_INVALID',
    repairable: true,
    rules: [
      `declareMenuCount names a listed entry of the menu and, in counts, one listed list or view; without counts it takes the number off. At most ${String(MAX_MENU_COUNTS)} entries have one. It is refused when it changes nothing. A list, a view or an entry that a number leans on cannot be taken away: take the number off first.`,
    ],
  },
  targets: { key: 'menuCountOffers', offers: menuCountOffers },
  apply: applyMenuCount,
  drafter: {
    input: MenuCountPatch,
    guidance:
      'Use declareMenuCount when the menu should say how many. For "show how many repairs wait for parts", entry is a listed entry; counts is a listed value: a whole list, or a saved view of it. If no view keeps just those rows, make it first with saveListView. zero: "yes" also shows 0; else nothing stands there when there are none. State it again to change it; leave counts out to take it off. Each person sees the number of what they may open themselves; publishing gives nobody a right.',
    examples: [
      {
        kind: 'declareMenuCount',
        entry: 'northstar.app:surface.custom_example_list',
        counts:
          'card northstar.app:surface.custom_example_list view=northstar.app:list_view.custom_example_list_open',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label
        ? `How many beside “${label}” in the menu`
        : 'Show how many in the menu',
    fields: [
      {
        name: 'counts',
        label: 'Show how many are in (choose nothing to show no number)',
        control: 'select',
        options: (offer) => (offer as MenuCountOffer).choices,
        now: (offer) => (offer as MenuCountOffer).now,
      },
      {
        name: 'zero',
        label: 'When there are none',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Show 0' }],
        now: (offer) => ((offer as MenuCountOffer).zero ? 'yes' : ''),
      },
    ],
    offerInput: (offer) => ({ entry: (offer as MenuCountOffer).entry }),
    offerLabel: (offer) => {
      const { label, now } = offer as MenuCountOffer;
      return `${label}${now ? ' (has a number now)' : ''}`;
    },
    listed: true,
  },
});
