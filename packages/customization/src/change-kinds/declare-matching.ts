import { z } from 'zod';
import {
  ACCOUNT_NUMBER,
  amountMatchingIn,
  type AmountMatching,
  MATCHING_AMOUNT,
  MATCHING_DAYS_AFTER,
  MOST_MATCHING_DAYS,
} from '../../../canonical-model/src/amount-matching.js';
import { applyMatching } from '../apply/declare-matching.js';
import { defineChangeKind } from './descriptor.js';

/** What is said now, of every account or of one. */
export interface MatchingOffer {
  readonly account: string | null;
  readonly now: AmountMatching | null;
}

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
        `When a line of ${account === null ? 'an account that says nothing of its own' : `account ${account}`} is matched, ${said(of(now, account))}; before, ${said(of(was, account))}. Whoever may match with the bank books that difference with the match, and undoing the match turns it back. What is matched already does not change.`,
    );
}

/** BANK-MATCH-1 descriptor: one schema for the form and the drafter. */
export const matchingKind = defineChangeKind({
  kind: 'declareMatching',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_MATCHING_INVALID',
    repairable: true,
    rules: [
      `declareMatching says for every account, or with account for the one of that number, days, a whole number from 0 to ${String(MOST_MATCHING_DAYS)} as text, and, both or neither, most (an amount above 0) and differenceAccount (an account number). Without days what was said is taken off. It is refused when it changes nothing.`,
    ],
  },
  // It names no record type: a replay refused is one the destination has already.
  replayBlockingId: { expected: (patch) => patch },
  targets: { key: 'matchingOffers', offers: matchingOffers },
  apply: applyMatching,
  drafter: {
    input: MatchingPatch,
    guidance:
      'What a match of a bank line may miss. days: how many days later than the bank an entry may be dated. most and differenceAccount: the largest difference that is booked together with the match, and the number of the income or cost account it goes to. Examples: "bank fees up to 2.50 may be taken off a payment, book them on 6100", "our card company keeps back up to 40, that goes to 6150; only for account 1050". Never guess an account number: ask for it. Without a difference the parts of a match must add up to the cent. It gives nobody a right and books nothing by itself.',
    examples: [
      {
        kind: 'declareMatching',
        days: '5',
        most: '2.50',
        differenceAccount: '6100',
      },
      { kind: 'declareMatching', account: '1050', days: '3' },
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
