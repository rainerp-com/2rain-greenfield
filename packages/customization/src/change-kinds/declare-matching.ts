import { z } from 'zod';
import {
  ACCOUNT_NUMBER,
  amountMatchingIn,
  type AmountMatching,
  MATCHING_AMOUNT,
  MATCHING_DAYS_AFTER,
  MATCHING_DAYS_BEFORE,
  MATCHING_PAPER_DAYS_AFTER,
  MATCHING_PAPER_DAYS_BEFORE,
  MOST_MATCHING_DAYS,
  MOST_MATCHING_PAPER_DAYS,
} from '../../../canonical-model/src/amount-matching.js';
import { applyMatching } from '../apply/declare-matching.js';
import { defineChangeKind } from './descriptor.js';

/** What is said now, of every account or of one. */
export interface MatchingOffer {
  readonly account: string | null;
  readonly now: AmountMatching | null;
}

const PAPER_DAYS = /^(?:0|[1-9]\d{0,2})$/u;

/** The persisted member (and the drafter input: the model emits it as is). */
export const MatchingPatch = z.strictObject({
  kind: z.literal('declareMatching'),
  /** The number of the account that is matched; left out: every account. */
  account: z.string().regex(ACCOUNT_NUMBER).optional(),
  /** Left out: what was said is taken off. */
  days: z
    .string()
    .regex(/^(?:0|[1-9]\d?)$/u)
    .optional(),
  most: z.string().regex(MATCHING_AMOUNT).optional(),
  differenceAccount: z.string().regex(ACCOUNT_NUMBER).optional(),
  daysBefore: z
    .string()
    .regex(/^(?:0|[1-9]\d?)$/u)
    .optional(),
  /** Of a paper that no payment was made for yet. */
  paperDaysBefore: z.string().regex(PAPER_DAYS).optional(),
  paperDaysAfter: z.string().regex(PAPER_DAYS).optional(),
  /** Left out: a person is always asked. */
  byItself: z.enum(['exact', 'exactOrDifference']).optional(),
  upTo: z.string().regex(MATCHING_AMOUNT).optional(),
});

type Row = Record<string, unknown>;
export function matchingOffers(definition: Readonly<Row>): MatchingOffer[] {
  const all = amountMatchingIn(definition);
  return [
    { account: null, now: all.find((one) => one.account === null) ?? null },
    ...all.flatMap((now) =>
      now.account === null ? [] : [{ account: now.account, now }],
    ),
  ];
}

const said = (one: AmountMatching | undefined): string =>
  `an entry may be dated up to ${String(one?.after ?? MATCHING_DAYS_AFTER)} days after the bank, and ${
    one?.difference
      ? `a difference of up to ${one.difference.most} is booked with the match on account ${one.difference.account}`
      : 'no difference is booked'
  }`;
/** What of it says when a match is sure, and what becomes of a sure one. */
const sure = (one: AmountMatching | undefined): string =>
  `An entry fits surely up to ${String(one?.before ?? MATCHING_DAYS_BEFORE)} days before the bank, an open invoice or bill from ${String(one?.papers?.before ?? MATCHING_PAPER_DAYS_BEFORE)} days before to ${String(one?.papers?.after ?? MATCHING_PAPER_DAYS_AFTER)} days after, and ${
    one?.itself
      ? `what fits exactly${one.itself.difference ? ', or but for such a difference,' : ''} may be booked without asking a person${one.itself.upTo ? `, up to ${one.itself.upTo}` : ''}, once the owner has opened booking by itself`
      : 'a person is asked every time'
  }.`;
/** What the approver reads for each account whose rule is said, moved or gone. */
export function matchingSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const [was, now] = [amountMatchingIn(from), amountMatchingIn(to)];
  const of = (all: readonly AmountMatching[], account: string | null) =>
    all.find((one) => one.account === account) ??
    all.find((one) => one.account === null);
  return [...new Set([...was, ...now].map((one) => one.account))]
    .filter(
      (account) =>
        JSON.stringify(was.find((one) => one.account === account)) !==
        JSON.stringify(now.find((one) => one.account === account)),
    )
    .map(
      (account) =>
        `When a line of ${account === null ? 'an account that says nothing of its own' : `account ${account}`} is matched, ${said(of(now, account))}; before, ${said(of(was, account))}.${
          sure(of(now, account)) === sure(of(was, account))
            ? ''
            : ` ${sure(of(now, account))} Before: ${sure(of(was, account))}`
        } Whoever may match with the bank books that difference with the match, and undoing the match turns it back. What is matched already does not change.`,
    );
}

/** BANK-MATCH-1 descriptor: one schema for the form and the drafter. */
export const matchingKind = defineChangeKind({
  kind: 'declareMatching',
  upgrade: true,
  takenOff: { holds: ['check', 'money'] },
  refusal: {
    code: 'CUSTOMIZE_MATCHING_INVALID',
    repairable: true,
    rules: [
      `declareMatching says for every account, or with account for the one of that number, days, a whole number from 0 to ${String(MOST_MATCHING_DAYS)} as text, and, both or neither, most (an amount above 0) and differenceAccount (an account number). daysBefore says the same for days before the bank, paperDaysBefore and paperDaysAfter (0 to ${String(MOST_MATCHING_PAPER_DAYS)}) for open papers. byItself is exact or exactOrDifference (this one needs most), and upTo, an amount above 0, needs byItself. Without days, and then nothing else, what was said is taken off. It is refused when it changes nothing.`,
    ],
  },
  // It names no record type: a replay refused is one the destination has already.
  replayBlockingId: { expected: (patch) => patch },
  targets: { key: 'matchingOffers', offers: matchingOffers },
  apply: applyMatching,
  drafter: {
    input: MatchingPatch,
    guidance:
      'Matching bank lines. What a match may miss, days: how many days later than the bank an entry may be dated. most and differenceAccount: the largest difference that is booked together with the match, and the number of the income or cost account it goes to. Examples: "bank fees up to 2.50 may be taken off a payment, book them on 6100", "our card company keeps back up to 40, that goes to 6150; only for account 1050". Never guess an account number: ask for it. Without a difference the parts of a match must add up to the cent. daysBefore, paperDaysBefore, paperDaysAfter: how far back, and ahead, an entry or an open invoice or bill may lie to fit surely. byItself: only when the person asks that sure matches are booked without them; exact is to the cent, exactOrDifference also with the difference; upTo is the largest amount for it. Never set byItself unless they said so. It gives nobody a right, and nothing books by itself until the owner opened that.',
    examples: [
      {
        kind: 'declareMatching',
        days: '5',
        most: '2.50',
        differenceAccount: '6100',
      },
      { kind: 'declareMatching', account: '1050', days: '3' },
      {
        kind: 'declareMatching',
        days: '5',
        paperDaysBefore: '120',
        byItself: 'exact',
        upTo: '1000',
      },
    ],
  },
  builder: {
    reviewLabel: () => 'Matching with the bank',
    fields: [
      {
        name: 'days',
        label:
          'How many days later than the bank an entry may be dated (empty: nothing of its own)',
        control: 'text',
        maxLength: 2,
        now: (offer) => String((offer as MatchingOffer).now?.after ?? ''),
      },
      {
        name: 'most',
        label:
          'The largest difference that is booked with a match (empty: none)',
        control: 'text',
        maxLength: 13,
        now: (offer) => (offer as MatchingOffer).now?.difference?.most ?? '',
      },
      {
        name: 'differenceAccount',
        label: 'The number of the account that difference goes to',
        control: 'text',
        maxLength: 20,
        now: (offer) => (offer as MatchingOffer).now?.difference?.account ?? '',
      },
      {
        name: 'daysBefore',
        label: `How many days before the bank an entry may be dated to fit surely (empty: ${String(MATCHING_DAYS_BEFORE)})`,
        control: 'text',
        maxLength: 2,
        now: (offer) => String((offer as MatchingOffer).now?.before ?? ''),
      },
      {
        name: 'paperDaysBefore',
        label: `The same for an invoice or bill that is still open (empty: ${String(MATCHING_PAPER_DAYS_BEFORE)})`,
        control: 'text',
        maxLength: 3,
        now: (offer) =>
          String((offer as MatchingOffer).now?.papers?.before ?? ''),
      },
      {
        name: 'paperDaysAfter',
        label: `How many days after the bank such an open one may be dated (empty: ${String(MATCHING_PAPER_DAYS_AFTER)})`,
        control: 'text',
        maxLength: 3,
        now: (offer) =>
          String((offer as MatchingOffer).now?.papers?.after ?? ''),
      },
      {
        name: 'byItself',
        label:
          'What may be booked without asking a person (nothing starts it before the owner opened it)',
        control: 'select',
        options: () => [
          { value: 'exact', label: 'What fits exactly, to the cent' },
          {
            value: 'exactOrDifference',
            label: 'Also what fits but for the difference above',
          },
        ],
        now: (offer) => {
          const itself = (offer as MatchingOffer).now?.itself;
          return itself
            ? itself.difference
              ? 'exactOrDifference'
              : 'exact'
            : '';
        },
      },
      {
        name: 'upTo',
        label: 'The largest amount for that (empty: no limit)',
        control: 'text',
        maxLength: 13,
        now: (offer) => (offer as MatchingOffer).now?.itself?.upTo ?? '',
      },
    ],
    offerInput: (offer) => {
      const { account } = offer as MatchingOffer;
      return account === null ? {} : { account };
    },
    offerLabel: (offer) => {
      const { account } = offer as MatchingOffer;
      return account === null ? 'Every account' : `Account ${account}`;
    },
    listed: true,
  },
});
