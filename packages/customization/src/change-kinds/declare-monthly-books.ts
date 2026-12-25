import { z } from 'zod';
import {
  hasMonthlyBook,
  MONTHLY_BOOK_PARTS,
  monthlyBookHosts,
  monthlyBooksOf,
  type MonthlyBookPart,
} from '../../../canonical-model/src/monthly-books.js';
import { applyMonthlyBooks } from '../apply/declare-monthly-books.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A part of the monthly books, and the record type it can stand beside. */
export interface MonthlyBooksOffer {
  readonly part: MonthlyBookPart;
  readonly entityId: string;
  readonly label: string;
  readonly shown: boolean;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const MonthlyBooksPatch = z.strictObject({
  kind: z.literal('declareMonthlyBooks'),
  part: z.enum(MONTHLY_BOOK_PARTS),
  entity: draftId,
  show: z.boolean(),
});

const PARTS: Readonly<
  Record<
    MonthlyBookPart,
    {
      readonly name: string;
      readonly on: (label: string) => string;
      readonly off: (label: string) => string;
    }
  >
> = {
  repeatingJournal: {
    name: 'Journals that repeat',
    on: (label) =>
      `“${label}” gets “Repeat this journal” and the page “Journals that repeat”. A person says from which month to which month a journal is written again. On its day it stands ready with every line; a person makes the draft and posts it like any other. Each month is made once. A month that is closed is named and not made. A change or a stop counts from a month on; what was made stays. Nothing is posted by itself. Whoever may make a “${label}” may do this; no permission is added.`,
    off: (label) =>
      `“${label}” no longer repeats. Drafts that were made stay, and so does what was set up: it stands again when the part is added again.`,
  },
  paymentRun: {
    name: 'Pay several bills',
    on: (label) =>
      `“${label}” gets “Pay several bills”: a person ticks open supplier bills, reads one payment for each supplier with its total and what the books take, and confirms once. Each payment is made, issued into the books and used on its bills; all of them, or none. A bill somebody paid meanwhile is left out and named, and the person reads the new totals before a new yes. No bank file is made and nothing is sent: the money itself is moved at the bank. It needs the rights to make, issue and apply a “${label}”, which some roles have already. No permission is added.`,
    off: (label) =>
      `“${label}” no longer pays several bills at once. Payments that were made stay.`,
  },
  cashFlow: {
    name: 'Cash flow statement',
    on: (label) =>
      `The page of “${label}” gets “Cash flow statement”: money that came in and went out in a period, by kind, from the entries of the company’s own cash, bank and undeposited accounts, with what they held before and after. A move between own accounts counts nowhere. What cannot be sorted stands under its own name. Whoever may read the income statement of a company may read it; no permission is added. It only shows.`,
    off: (label) =>
      `The page of “${label}” no longer has a cash flow statement. Nothing in the books changes.`,
  },
};

type Row = Record<string, unknown>;
export const monthlyBooksOffers = (
  definition: Readonly<Row>,
): MonthlyBooksOffer[] =>
  monthlyBookHosts(definition)
    .map(({ part, entityId, label }) => ({
      part,
      entityId,
      label: `${PARTS[part].name}: ${label}`,
      shown: hasMonthlyBook(definition, part, entityId),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));

/** What the approver reads for each part that comes or goes. */
export function monthlyBooksSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const label = (def: Readonly<Row>, id: string) =>
    String(
      ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
        ?.label ?? id,
    );
  return [
    ...monthlyBooksOf(to)
      .filter((one) => !hasMonthlyBook(from, one.part, one.entityId))
      .map((one) => PARTS[one.part].on(label(to, one.entityId))),
    ...monthlyBooksOf(from)
      .filter((one) => !hasMonthlyBook(to, one.part, one.entityId))
      .map((one) => PARTS[one.part].off(label(from, one.entityId))),
  ];
}

/** BOOKS-MONTH-1 descriptor: one schema for the form and the drafter. */
export const monthlyBooksKind = defineChangeKind({
  kind: 'declareMonthlyBooks',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_MONTHLY_BOOKS_INVALID',
    repairable: true,
    rules: [
      'declareMonthlyBooks names one listed pair of part and record type; show true adds the part, show false takes it off. It is refused when the pair is not listed and when nothing would change.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'monthlyBooksOffers', offers: monthlyBooksOffers },
  apply: applyMonthlyBooks,
  drafter: {
    input: MonthlyBooksPatch,
    guidance:
      'Use declareMonthlyBooks when an owner wants help with a normal month in the books. part repeatingJournal: a journal that is the same every month (rent, a fixed cost) stands ready again on its day until a month they choose, and a person posts it. part paymentRun: open supplier bills are ticked and paid with one review, one payment for each supplier; it makes no bank file. part cashFlow: a cash flow statement by kind of money in and out. Choose a listed pair of part and record type. show false takes the part off. Publishing adds no permissions, posts nothing and sends nothing.',
    examples: [
      {
        kind: 'declareMonthlyBooks',
        part: 'repeatingJournal',
        entity: 'northstar.app:entity.bookkeeping_draft',
        show: true,
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Monthly books: ${label}` : 'Monthly books',
    fields: [],
    offerInput: (offer) => ({
      part: (offer as MonthlyBooksOffer).part,
      entity: (offer as MonthlyBooksOffer).entityId,
      show: !(offer as MonthlyBooksOffer).shown,
    }),
    offerLabel: (offer) =>
      `${(offer as MonthlyBooksOffer).label} (${(offer as MonthlyBooksOffer).shown ? 'take it off' : 'add it'})`,
    listed: true,
  },
});
