import { z } from 'zod';
import {
  applyJournalTax,
  journalsWithoutTax,
} from '../apply/declare-journal-tax.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A journal posted by hand whose lines do not name a tax yet. */
export interface JournalTaxOffer {
  readonly entityId: string;
  readonly label: string;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const JournalTaxPatch = z.strictObject({
  kind: z.literal('declareJournalTax'),
  entity: draftId,
});

export const journalTaxOffers = (
  definition: Readonly<Record<string, unknown>>,
): JournalTaxOffer[] => [...journalsWithoutTax(definition)];

/** SALES-TAX-T7A descriptor: one schema for the form and the drafter. */
export const journalTaxKind = defineChangeKind({
  kind: 'declareJournalTax',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_JOURNAL_TAX_INVALID',
    repairable: false,
    rules: [
      'Choose a listed journal: one a person posts by hand whose lines do not name their tax yet. It is refused when they do.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'journalTaxOffers', offers: journalTaxOffers },
  apply: applyJournalTax,
  drafter: {
    input: JournalTaxPatch,
    guidance:
      'Use declareJournalTax when somebody who keeps the books wants to post a journal by hand on the account of a sales tax, for example a payment to the tax office or tax claimed back without a bill. The lines of the listed journal get two fields: Tax, the name of the tax, and Tax is, claimed back or payment. A line on an account that is chosen for a tax must fill in both; every other line leaves them empty. It posts nothing, enters no rate or account and adds no permission.',
    examples: [
      {
        kind: 'declareJournalTax',
        entity: 'northstar.app:entity.bookkeeping_draft',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Tax on journal lines: “${label}”` : 'Tax on journal lines',
    fields: [],
    offerInput: (offer) => ({ entity: (offer as JournalTaxOffer).entityId }),
    offerLabel: (offer) => (offer as JournalTaxOffer).label,
    listed: true,
  },
});
