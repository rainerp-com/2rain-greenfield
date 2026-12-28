import { z } from 'zod';
import {
  MAX_FIRST_PAGE_PARTS,
  firstPageChoices,
  firstPagePartKey,
  firstPagesOf,
} from '../../../canonical-model/src/first-page.js';
import { applyFirstPage } from '../apply/declare-first-page.js';
import { defineChangeKind } from './descriptor.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** One role of the company, what its page can show, and what it shows now. */
export interface FirstPageOffer {
  readonly roleKey: string;
  readonly roleLabel: string;
  readonly parts: readonly Choice[];
  readonly now: readonly string[];
}

/**
 * FIRST-PAGE-1. The persisted member, and the drafter's input as it is. It
 * states the whole page of one role, in order; no parts takes the page off.
 */
export const FirstPagePatch = z.strictObject({
  kind: z.literal('declareFirstPage'),
  roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
  parts: z.array(z.string().min(1).max(800)).max(MAX_FIRST_PAGE_PARTS),
});

export function firstPageOffers(
  definition: Readonly<Record<string, unknown>>,
): FirstPageOffer[] {
  const roles = (definition.staffRoles ?? []) as readonly {
    readonly roleKey: string;
    readonly label: string;
    readonly applicationPermissions: 'all' | readonly string[];
  }[];
  if (roles.length === 0) return [];
  const choices = firstPageChoices(definition);
  const pages = firstPagesOf(definition);
  return roles
    .map(({ roleKey, label, applicationPermissions: may }) => {
      const now = (
        pages.find((page) => page.roleKey === roleKey)?.parts ?? []
      ).map(firstPagePartKey);
      return {
        roleKey,
        roleLabel: label,
        // A part the role has no right to would never be on its page. SMART-LIST-1:
        // Late is a list like any other now; the older part stays where it is.
        parts: choices
          .filter(
            ({ permissionId, part, value }) =>
              (part.kind !== 'late' || now.includes(value)) &&
              (may === 'all' ||
                permissionId === null ||
                may.includes(permissionId)),
          )
          .map(({ value, label: name }) => ({ value, label: name })),
        now,
      };
    })
    .filter(({ parts, now }) => parts.length > 0 || now.length > 0)
    .sort((a, b) => a.roleLabel.localeCompare(b.roleLabel));
}

export const firstPageKind = defineChangeKind({
  kind: 'declareFirstPage',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_FIRST_PAGE_INVALID',
    repairable: true,
    rules: [
      'declareFirstPage names a listed role and listed parts, each once, at most twelve, in the order they stand on the page. It states the whole page; no parts takes it off. It is refused when it changes nothing. A list, a saved view, a report, a form or what gives the rows of a list that a page still shows cannot be taken away: take it off the page first.',
    ],
  },
  targets: { key: 'firstPageOffers', offers: firstPageOffers },
  apply: applyFirstPage,
  drafter: {
    input: FirstPagePatch,
    guidance:
      'Use declareFirstPage for what a role meets first. The owner says it, for example ("the workshop starts with its open jobs and what is late", "the office sees unpaid bills first"). roleKey is a listed role. parts are listed values of that role, in the order the owner wants: a number of records or a sum (card), the first rows of a list (list), a report, or a button that makes a record (create). What is late is a list of its own like any other (saveListView over a source): make it first, then show it here. State every part that should be on the page, also those there now; an empty list takes the page off and the role opens Today. A person with two such roles changes between both pages. Each part is shown only as far as the person’s own rights go; publishing gives nobody a right and changes no record.',
    examples: [
      {
        kind: 'declareFirstPage',
        roleKey: 'office',
        parts: [
          'card northstar.app:surface.custom_late_list',
          'list northstar.app:surface.custom_example_list',
          'create northstar.app:surface.custom_example_form',
        ],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `First page of “${label}”` : 'The first page of a role',
    fields: [
      {
        name: 'parts',
        label: 'On the page, in this order',
        control: 'ordered',
        places: MAX_FIRST_PAGE_PARTS,
        options: (offer) => (offer as FirstPageOffer).parts,
        chosen: (offer) => (offer as FirstPageOffer).now,
      },
    ],
    offerInput: (offer) => ({ roleKey: (offer as FirstPageOffer).roleKey }),
    offerLabel: (offer) => {
      const { roleLabel, now } = offer as FirstPageOffer;
      return `${roleLabel}${now.length ? ' (has a page now)' : ''}`;
    },
    listed: true,
  },
});
