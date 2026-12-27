import { z } from 'zod';
import { MOST_PERIODS } from '../../../canonical-model/src/billing.js';
import {
  applyPreparedBills,
  preparedBillsHosts,
} from '../apply/declare-prepared-bills.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type whose price rules draft its charges on an invoice. */
export interface PreparedBillsOffer {
  readonly entityId: string;
  readonly label: string;
  /** Whether its drafts are prepared already. */
  readonly prepared: boolean;
}

/** The persisted member, and the drafter input (the model emits it as is). */
export const PreparedBillsPatch = z.strictObject({
  kind: z.literal('declarePreparedBills'),
  entity: draftId,
  prepare: z.enum(['whenDue', 'no']),
});

export const preparedBillsOffers = (
  definition: Readonly<Record<string, unknown>>,
): PreparedBillsOffer[] =>
  preparedBillsHosts(definition)
    .map(({ entityId, label, prepared }) => ({ entityId, label, prepared }))
    .sort((left, right) => left.label.localeCompare(right.label));

/** REPEAT-BILL-1 descriptor: one schema for the form and the drafter. */
export const preparedBillsKind = defineChangeKind({
  kind: 'declarePreparedBills',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_PREPARED_BILLS_INVALID',
    repairable: false,
    rules: [
      'Choose a listed record type: one you built, with a price rule that drafts its charges on an invoice. It is refused when no price rule drafts them, and when nothing would change.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'preparedBillsOffers', offers: preparedBillsOffers },
  apply: applyPreparedBills,
  drafter: {
    input: PreparedBillsPatch,
    guidance: `Use declarePreparedBills to have the invoices of a price rule prepared by themselves on the day they are due. They bill a fixed amount every month, every 28 days or every quarter, or time whose period has ended or whose price is reached. prepare whenDue adds it to a listed record type, puts the button "Prepare what is due" above the list of its invoices, and lets the owner add the ready-made list "Ready to check"; prepare no takes it off again. It drafts one invoice for each period; when more than ${String(MOST_PERIODS)} periods of one record are not billed yet it prepares none of them and says so. It never issues, sends or posts anything: a person checks each draft and issues it. It covers every price rule of the record type. It adds no permission and sets no price; say that an owner still has to give the daily run their own permission before anything is prepared.`,
    examples: [
      {
        kind: 'declarePreparedBills',
        entity: 'northstar.app:entity.custom_example',
        prepare: 'whenDue',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `When invoices of “${label}” are prepared`,
    fields: [
      {
        name: 'prepare',
        label: 'Its draft invoices',
        control: 'select',
        required: true,
        // Only what would change something is offered.
        options: (offer) =>
          (offer as PreparedBillsOffer).prepared
            ? [
                {
                  value: 'no',
                  label: 'Are made only when a person asks for them',
                },
              ]
            : [
                {
                  value: 'whenDue',
                  label: 'Are prepared on the day they are due',
                },
              ],
      },
    ],
    offerInput: (offer) => ({ entity: (offer as PreparedBillsOffer).entityId }),
    offerLabel: (offer) => (offer as PreparedBillsOffer).label,
    listed: true,
  },
});
