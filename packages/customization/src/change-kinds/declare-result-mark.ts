import { z } from 'zod';
import {
  applyResultMark,
  resultMarkLists,
  type ResultMarkList,
} from '../apply/declare-result-mark.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A list of the company, with everything that can say which one it is. */
export type ResultMarkOffer = ResultMarkList;

/** The persisted member (and the drafter input: the model emits it as is). */
export const ResultMarkPatch = z.strictObject({
  kind: z.literal('declareResultMark'),
  /** The list that holds the shops, departments or places. */
  entity: draftId,
  /** What one of them is called. Left out where the list has a name already. */
  name: z.string().trim().min(1).max(40).optional(),
  /** Links of papers that post, of what goods are taken by, for or from, and
   * journals by their record type. */
  sources: z.array(draftId).max(32),
  /** ONE-SHOP-ROLE-1: the link of the list to the person each one is run by. */
  person: draftId.optional(),
});

export const resultMarkOffers = (
  definition: Readonly<Record<string, unknown>>,
): ResultMarkOffer[] =>
  [...resultMarkLists(definition)].sort((left, right) =>
    left.label.localeCompare(right.label),
  );

/** SHOP-RESULT-1A descriptor: one schema for the form and the drafter. */
export const resultMarkKind = defineChangeKind({
  kind: 'declareResultMark',
  upgrade: true,
  takenOff: { holds: ['money'] },
  refusal: {
    code: 'CUSTOMIZE_RESULT_MARK_INVALID',
    repairable: false,
    rules: [
      'Choose a listed record type that holds the shops, departments or places, and sources from its own list: links to it on an invoice, a bill or a credit note that posts, a journal posted by hand, or, for goods sold, used, counted or scrapped at cost, a link to it on the lines of a stock document, on the document, on the record the goods are for, or on the place they lie at. A new kind needs a name; there are at most three kinds for all companies of the app together, and no two with one name. A paper gives a kind by at most one link of its lines and one link of its own. sources may be empty only where the list has a name already and person changes. person is a listed link of the list to a person.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'resultMarkOffers', offers: resultMarkOffers },
  apply: applyResultMark,
  drafter: {
    input: ResultMarkPatch,
    guidance:
      'Use declareResultMark when an owner wants income and costs kept apart by shop, department, place or another list of their own. entity is the listed record type that holds them; name is what one is called, for example Shop, and is left out when the listed record type has a name already; sources are the listed links and journals that say which one an amount belongs to. The line decides first, then the paper itself; goods ask their line, their document, the record they are for and then their place. An amount without any stays without a mark. Only income and cost carry it. It shows no report, changes nothing that is booked already and adds no permission. A paper without a link to the list needs one first (addLink). person, from people, is a link of the list itself to the person who runs one: set it only when the owner wants somebody to read the result of their own one only; it gives nobody a right, a role with the choice ownResult does.',
    examples: [
      {
        kind: 'declareResultMark',
        entity: 'northstar.app:entity.custom_shop',
        name: 'Shop',
        sources: [
          'northstar.app:relation.custom_supplier_bill_shop',
          'northstar.app:entity.bookkeeping_draft',
        ],
      },
    ],
  },
  builder: {
    reviewLabel: (label) => (label ? `Result by “${label}”` : 'Result by...'),
    fields: [
      {
        name: 'name',
        label:
          'What one of them is called, for example Shop (leave empty if it has a name already)',
        control: 'text',
        maxLength: 40,
      },
      {
        name: 'sources',
        label:
          'What says which one an income or a cost belongs to. A line decides before its paper.',
        control: 'checkboxes',
        options: (offer) => (offer as ResultMarkOffer).sources,
      },
      {
        name: 'person',
        label:
          'Which link names the person each one belongs to (leave empty if nobody is to read the result of their own one only, or to keep what is chosen)',
        control: 'select',
        options: (offer) =>
          ((offer as ResultMarkOffer).people ?? []).map((link) => ({
            value: link.id,
            label:
              (offer as ResultMarkOffer).person === link.id
                ? `${link.label} (chosen now)`
                : link.label,
          })),
      },
    ],
    offerInput: (offer) => ({ entity: (offer as ResultMarkOffer).entityId }),
    offerLabel: (offer) => {
      const { label, name } = offer as ResultMarkOffer;
      return name ? `${label} (now the result by ${name})` : label;
    },
    listed: true,
  },
});
