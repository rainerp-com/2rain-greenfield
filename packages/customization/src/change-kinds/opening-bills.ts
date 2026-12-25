import { z } from 'zod';
import {
  applyOpeningBills,
  openingBillsOffers,
  type OpeningBillsOffer,
} from '../apply/opening-bills.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** MOVE-IN-1 descriptor. The persisted member is OO-2a's
 * (`DeclareOpenItemCarryInSchema`); its field for the old total has no form. */
export const openingBillsKind = defineChangeKind({
  kind: 'declareOpenItemCarryIn',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_OPEN_BILLS_INVALID',
    repairable: false,
    rules: [
      'declareOpenItemCarryIn names a listed record type you built that is an invoice or bill (declareOpenItem, side debit) with a posting rule (declareOpenItemPosting), once. Everything else that must be filled in on it refuses the change.',
    ],
  },
  targets: { key: 'openingBillsOffers', offers: openingBillsOffers },
  apply: (authored, patch, context) =>
    applyOpeningBills(authored, patch, (into, entity, field) =>
      context.addField(
        into,
        { kind: 'addField', entity, field },
        context.previous,
      ),
    ),
  drafter: {
    input: z.strictObject({
      kind: z.literal('declareOpenItemCarryIn'),
      entity: draftId,
      dueDateField: draftId.optional(),
    }),
    // Said in every new change; one that says nothing is an older, recorded one.
    toMembers: ({ req }) => [
      { ...req, dueDateField: req.dueDateField ?? 'new' },
    ],
    guidance:
      'Use declareOpenItemCarryIn when a business that already runs moves over and has invoices customers still owe, or bills it still owes, from the old system. Its list then has "Open bills at the start day": a person types or pastes number, date, due date and the amount left, and confirms. entity is a listed record type. dueDateField is one of its listed dates when one says when it is due; leave it out for a new date field “Due date”. It adds no permission, posts nothing by itself, and works out no tax inside an old bill.',
    examples: [
      {
        kind: 'declareOpenItemCarryIn',
        entity: 'northstar.app:entity.custom_example',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `Open bills at the start day of “${label}”`,
    fields: [
      {
        name: 'dueDateField',
        label:
          'The date it is due (empty: the one it has, or a new field “Due date”)',
        control: 'select',
        options: (offer) => (offer as OpeningBillsOffer).dates,
      },
    ],
    offerInput: (offer) => ({ entity: (offer as OpeningBillsOffer).entityId }),
    offerLabel: (offer) =>
      `${(offer as OpeningBillsOffer).label}: bring in what was open when the books start`,
    listed: true,
  },
});
