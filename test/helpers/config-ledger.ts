/**
 * SAY-LEDGER: records of a made-up trade (lamps that are lent out) that book by
 * a posting rule of their own. No code names their types; every part is a change
 * of Customize. They are pressed with `config-ledger-world.ts`.
 */
import assert from 'node:assert/strict';

import { namedAccount } from '../../packages/canonical-model/src/config-blocks-ledger.js';
import {
  BOOKS_BEGUN,
  BOOKS_SETTING,
} from '../../packages/canonical-model/src/config-blocks-papers.js';
import {
  CALENDAR,
  type Company,
} from '../../packages/canonical-model/src/config-contract.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  id,
  lines,
  link,
  relation,
  stages,
  type,
} from './config-made-up.js';
import { kindOfAccount } from './config-papers.js';

/** A company whose books have begun, with an account named for these kinds. */
export const bookkeeping = (
  kinds: readonly string[],
  more: Company = { name: 'north' },
): Company => ({
  ...more,
  settings: { [BOOKS_SETTING]: BOOKS_BEGUN, ...more.settings },
  setUp: [
    CALENDAR.id,
    ...kinds.map((one) => namedAccount(kindOfAccount(one))),
    ...(more.setUp ?? []),
  ],
});

const HEAD: readonly Row[] = [
  { label: 'Currency', type: 'currency', required: true },
  { label: 'Day', type: 'date', required: true },
];
const amount = (label: string, required = false): Row => ({
  ...{ label, type: 'money', required },
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const step = (local: string) => id(`transition.custom_${local}`);
type Leg = readonly [
  side: 'debit' | 'credit',
  kind: string,
  amount: Row,
  scope?: 'line' | 'job' | 'line job',
];
export const rule = (
  owner: string,
  [post, reverse]: readonly [post: string, reverse?: string],
  legs: readonly Leg[],
  more: Row = {},
): Row => ({
  ...{ kind: 'addPostingRule', schemaVersion: 'v6', entity: entity(owner) },
  // What the platform saves when a new rule is drafted now.
  switchedOn: true,
  postStep: step(`${owner}_${post}`),
  ...(reverse ? { reverseStep: step(`${owner}_${reverse}`) } : {}),
  dateField: field(`${owner}_day`),
  currencyField: field(`${owner}_currency`),
  legs: legs.map(([side, kind, amount, at = 'header'], n) => ({
    ...{ legId: `leg_${String(n + 1)}`, side, amount },
    scope: at.startsWith('line') ? 'line' : 'header',
    roleId: kindOfAccount(kind),
    ...(at.endsWith('job')
      ? {
          dimensionRelationId: relation(
            `${owner}${at.startsWith('line') ? '_lines' : ''}_job`,
          ),
        }
      : {}),
  })),
  ...more,
});
const own = (local: string): Row => ({ kind: 'field', fieldId: field(local) });

/** What somebody left as a pledge, and does not get back. */
export const pledges = (
  more: readonly (readonly [string, string, string])[] = [],
): readonly unknown[] => [
  type('Lamp pledge', [
    ...HEAD,
    amount('Kept'),
    { label: 'Words', type: 'text' },
  ]),
  stages(
    'lamp_pledge',
    ['Held', 'Kept', 'Keep it'],
    ['Kept', 'Held', 'Give it back'],
    ['Held', 'Returned', 'Return it'],
    ...more,
  ),
  rule(
    'lamp_pledge',
    ['keep_it', 'give_it_back'],
    [
      ['debit', 'other_current_liability', own('lamp_pledge_kept')],
      ['credit', 'other_income', own('lamp_pledge_kept')],
    ],
  ),
];
/** The same pledges, whose rule ended. */
export const ended = (): readonly unknown[] => [
  ...pledges(),
  {
    ...{ kind: 'endPostingRule', schemaVersion: 'v6' },
    entity: entity('lamp_pledge'),
  },
];
/** Costs with a line for each: to a cost each, their sum out of one account. */
export const costs = (): readonly unknown[] => [
  type('Lamp costs', HEAD),
  stages('lamp_costs', ['Open', 'Booked', 'Book'], ['Booked', 'Open', 'Undo']),
  lines('lamp_costs', 'Lines', [
    amount('Amount'),
    { label: 'Words', type: 'text' },
  ]),
  rule(
    'lamp_costs',
    ['book', 'undo'],
    [
      ['debit', 'expense', own('lamp_costs_lines_amount'), 'line'],
      [
        'credit',
        'prepaid_expense',
        { kind: 'lineSum', fieldId: field('lamp_costs_lines_amount') },
      ],
    ],
    { lineRelation: relation('lamp_costs_lines_parent') },
  ),
];
/** A whole, a part of it, and what that leaves; it is never taken back. */
export const splits = (): readonly unknown[] => [
  type('Lamp split', [
    ...HEAD,
    amount('Whole', true),
    { label: 'Part', type: 'exactDecimal', precision: 18, scale: 4 },
  ]),
  stages('lamp_split', ['Open', 'Split', 'Split it']),
  rule(
    'lamp_split',
    ['split_it'],
    [
      ['debit', 'prepaid_expense', own('lamp_split_whole')],
      ['credit', 'revenue', own('lamp_split_part')],
      ['credit', 'other_income', { kind: 'balance' }],
    ],
  ),
];
/** Wages for a job: the record names one, and each of its lines another. */
export const wages = (): readonly unknown[] => [
  type('Lamp job'),
  { kind: 'declareJournalCostObject', entityId: entity('lamp_job') },
  type('Lamp wages', [...HEAD, amount('Whole')]),
  link('lamp_wages', 'Job', 'lamp_job'),
  stages('lamp_wages', ['Open', 'Booked', 'Book'], ['Booked', 'Open', 'Undo']),
  lines('lamp_wages', 'Lines', [
    amount('Amount'),
    { label: 'Words', type: 'text' },
  ]),
  link('lamp_wages_lines', 'Job', 'lamp_job'),
  rule(
    'lamp_wages',
    ['book', 'undo'],
    [
      ['debit', 'expense', own('lamp_wages_whole'), 'job'],
      ['credit', 'prepaid_expense', own('lamp_wages_whole')],
      ['debit', 'expense', own('lamp_wages_lines_amount'), 'line job'],
      [
        'credit',
        'prepaid_expense',
        { kind: 'lineSum', fieldId: field('lamp_wages_lines_amount') },
      ],
    ],
    { lineRelation: relation('lamp_wages_lines_parent') },
  ),
];
/** One amount from one kind of account to another, and back again. */
export const moves = (
  local: string,
  label: string,
  debit: string,
  credit: string,
): readonly unknown[] => [
  type(label, [...HEAD, amount('Amount')]),
  stages(local, ['Open', 'Booked', 'Book'], ['Booked', 'Open', 'Undo']),
  rule(
    local,
    ['book', 'undo'],
    [
      ['debit', debit, own(`${local}_amount`)],
      ['credit', credit, own(`${local}_amount`)],
    ],
  ),
];
/** Money in the till, money in the bank, a thing to keep, and a cost to come. */
export const guarded = (): readonly unknown[] => [
  ...moves('lamp_till', 'Lamp till', 'undeposited_funds', 'revenue'),
  ...moves('lamp_card', 'Lamp card', 'cash', 'revenue'),
  ...moves('lamp_press', 'Lamp press', 'fixed_asset', 'cash'),
  ...moves('lamp_owed', 'Lamp owed', 'expense', 'accrued_liability'),
];
export const ledgerDesign = (...parts: readonly (readonly unknown[])[]): Row =>
  designOf(parts.flat());
/** The application with the part that lets a journal repeat each month. */
export const repeating = (): Row => {
  const made = applyCustomizationPatches(hireBase(), [
    CustomizationPatchSchema.parse({
      ...{ kind: 'declareMonthlyBooks', part: 'repeatingJournal', show: true },
      entity: id('entity.bookkeeping_draft'),
    }),
  ]);
  assert.equal(made.status, 'applied', JSON.stringify(made).slice(0, 400));
  return (made as unknown as { authored: Row }).authored;
};
