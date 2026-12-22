import { z } from 'zod';
import { compareCodeUnits } from '../../../canonical-model/src/diagnostics.js';
import {
  MENU_HIDING_SENTENCE,
  applyMenuVisibility,
  menuVisibilityOffers,
} from '../apply/menu-visibility.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** One list the menu names or a change hid, with the queues that open it. */
export interface MenuListChoice {
  readonly surfaceId: string;
  readonly label: string;
  /** The menu group it is listed in. */
  readonly group?: string;
  /** Queues that are not drawn while it is hidden, with their page. */
  readonly queues: readonly string[];
}

/** The whole menu, as one offer: a choice covers all of it at once. */
export interface MenuVisibilityOffer {
  readonly shown: readonly MenuListChoice[];
  readonly hidden: readonly MenuListChoice[];
}

/** The most lists one change may name. */
export const MENU_CHANGE_LISTS = 200;

/**
 * MENU-VISIBILITY-1. The persisted member, and the drafter input (the model
 * emits it as is): one change carries the whole choice, because a signed-in
 * review holds one change.
 */
export const MenuVisibilityPatch = z.strictObject({
  kind: z.literal('saveMenuVisibility'),
  hide: z.array(draftId).max(MENU_CHANGE_LISTS),
  show: z.array(draftId).max(MENU_CHANGE_LISTS),
});

const option = (entry: MenuListChoice) => ({
  value: entry.surfaceId,
  label:
    entry.label +
    (entry.group === undefined ? '' : ` (${entry.group})`) +
    (entry.queues.length ? `, with the queues ${entry.queues.join(', ')}` : ''),
});

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const menuVisibilityKind = defineChangeKind({
  kind: 'saveMenuVisibility',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_MENU_VISIBILITY_INVALID',
    repairable: true,
    rules: [
      'hide names lists that are in the menu now and show names lists that are hidden now; a list is named once, on one side, and at least one list is named. The page the application opens on cannot be hidden, and at least one list stays in the menu.',
    ],
  },
  targets: { key: 'menuVisibilityOffers', offers: menuVisibilityOffers },
  apply: (authored, patch, context) =>
    applyMenuVisibility(authored, patch, context.identityOnly),
  drafter: {
    input: MenuVisibilityPatch,
    guidance: `Take lists the company does not use out of the menu for everyone, or bring hidden ones back. hide and show are the listed menu list IDs, both always given ([] when empty); put every list of the request in one change. A queue on the opening page that opens a hidden list goes with it and returns with it. ${MENU_HIDING_SENTENCE} It never deletes, retires or renames a list, never reorders the menu, and is the same for every person and company; to keep people from reading records, change a staff role instead.`,
    // The recorded order is the form's, so a drafted choice reopens there.
    toMembers: ({ input }) => {
      const { kind, hide, show } = input as z.infer<typeof MenuVisibilityPatch>;
      return [
        {
          kind,
          hide: [...hide].sort(compareCodeUnits),
          show: [...show].sort(compareCodeUnits),
        },
      ];
    },
    examples: [
      {
        kind: 'saveMenuVisibility',
        hide: ['northstar.app:surface.custom_example_list'],
        show: [],
      },
    ],
  },
  builder: {
    reviewLabel: () => 'Menu',
    fields: [
      {
        name: 'hide',
        label: 'Hide from the menu',
        control: 'checkboxes',
        options: (offer) => (offer as MenuVisibilityOffer).shown.map(option),
      },
      {
        name: 'show',
        label: 'Show in the menu again',
        control: 'checkboxes',
        options: (offer) => (offer as MenuVisibilityOffer).hidden.map(option),
      },
    ],
    offerLabel: () => `The menu. ${MENU_HIDING_SENTENCE}`,
  },
});
