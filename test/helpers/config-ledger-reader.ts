/** SAY-LEDGER-CURE: the four designs of the reader, a small workshop, all by
 * changes an owner sends in Customize. Two are right, two have something wrong:
 * W1, whose “Give it” can never book, and W2, whose Desk may not read repairs. */
import {
  check,
  compare,
  designOf,
  entity,
  field,
  fixed,
  lines,
  link,
  own,
  relation,
  role,
  stages,
  type,
} from './config-made-up.js';
import { rule } from './config-ledger.js';
import type { Row } from './company-rule-fixture.js';

const HEAD: readonly Row[] = [
  { label: 'Currency', type: 'currency', required: true },
  { label: 'Day', type: 'date', required: true },
];
const money = (label: string): Row => ({
  ...{ label, type: 'money' },
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const value = (local: string): Row => ({
  kind: 'field',
  fieldId: field(local),
});
const nothing = fixed({
  ...{ kind: 'decimal', value: '0', precision: 18, scale: 2 },
  ...{ currency: null, unit: null },
});

/** Money put down for a repair: it lies in the till and is owed back. */
const deposits = (): readonly unknown[] => [
  type('Bench deposit', [...HEAD, money('Amount')]),
  stages(
    'bench_deposit',
    ['Asked', 'Paid in', 'Take it in'],
    ['Paid in', 'Asked', 'Undo it'],
  ),
  rule(
    'bench_deposit',
    ['take_it_in', 'undo_it'],
    [
      ['debit', 'undeposited_funds', value('bench_deposit_amount')],
      ['credit', 'other_current_liability', value('bench_deposit_amount')],
    ],
  ),
];
/** Money given back is typed with a minus here, and a check holds people to it. */
const refunds = (): readonly unknown[] => [
  type('Bench refund', [...HEAD, money('Amount')]),
  check(
    'bench_refund',
    'money_back_has_a_minus',
    compare(own('bench_refund_amount'), 'lessThan', nothing),
  ),
  stages(
    'bench_refund',
    ['Asked', 'Given', 'Give it'],
    ['Given', 'Asked', 'Undo it'],
  ),
  rule(
    'bench_refund',
    ['give_it', 'undo_it'],
    [
      ['debit', 'other_current_liability', value('bench_refund_amount')],
      ['credit', 'cash', value('bench_refund_amount')],
    ],
  ),
];
/** What was spent, a line for each thing, out of what was paid ahead. */
const spent = (): readonly unknown[] => [
  type('Bench spent', HEAD),
  stages(
    'bench_spent',
    ['Open', 'Booked', 'Book it'],
    ['Booked', 'Open', 'Undo it'],
  ),
  lines('bench_spent', 'Lines', [
    money('Amount'),
    { label: 'Words', type: 'text' },
  ]),
  rule(
    'bench_spent',
    ['book_it', 'undo_it'],
    [
      ['debit', 'expense', value('bench_spent_lines_amount'), 'line'],
      [
        'credit',
        'prepaid_expense',
        { kind: 'lineSum', fieldId: field('bench_spent_lines_amount') },
      ],
    ],
    { lineRelation: relation('bench_spent_lines_parent') },
  ),
];
/** Hours booked for a repair, by somebody at the desk. */
const hours = (reads: boolean): readonly unknown[] => [
  type('Bench repair'),
  { kind: 'declareJournalCostObject', entityId: entity('bench_repair') },
  type('Bench hours', [...HEAD, money('Amount')]),
  link('bench_hours', 'Job', 'bench_repair'),
  stages(
    'bench_hours',
    ['Open', 'Booked', 'Book it'],
    ['Booked', 'Open', 'Undo it'],
  ),
  rule(
    'bench_hours',
    ['book_it', 'undo_it'],
    [
      ['debit', 'expense', value('bench_hours_amount'), 'job'],
      ['credit', 'prepaid_expense', value('bench_hours_amount')],
    ],
  ),
  role('desk', 'Desk', [
    ...['bench_hours_read', 'bench_hours_create', 'bench_hours_update'],
    ...['bench_hours_action_book_it', 'bench_hours_action_undo_it'],
    ...(reads ? ['bench_repair_read'] : []),
  ]),
];

export const DESIGNS: Readonly<Record<string, () => Row>> = {
  R1: () => designOf(deposits()),
  R2: () => designOf([...spent(), ...hours(true)]),
  W1: () => designOf([...deposits(), ...refunds()]),
  W2: () => designOf(hours(false)),
};
/** The kinds of account that each asks for by name. */
export const KINDS: Readonly<Record<string, readonly string[]>> = {
  R1: ['undeposited_funds', 'other_current_liability'],
  R2: ['expense', 'prepaid_expense'],
  W1: ['undeposited_funds', 'other_current_liability', 'cash'],
  W2: ['expense', 'prepaid_expense'],
};
