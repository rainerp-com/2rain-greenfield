/**
 * CONFIG-2: the faults of `config-faults.ts` that an owner can write as an
 * ordinary change, here as that change before anybody approved it. The made-up
 * company is not live yet, so what it says may be written better.
 */
import type {
  Change,
  Trial,
} from '../../packages/customization/src/config-cure.js';
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import { hireBase } from './company-rule-fixture.js';
import {
  button,
  check,
  code,
  compare,
  entity,
  field,
  link,
  MADE_UP,
  operation,
  own,
  relation,
  stages,
  type,
  V,
  waits,
  whole,
  wickPrice,
} from './config-made-up.js';

export interface OpenFault {
  readonly name: string;
  readonly expect: { readonly question: string; readonly subject: string };
  readonly people?: readonly Person[];
  readonly pending: () => readonly unknown[];
}
const madeUp = (name: string) =>
  MADE_UP.find((one) => one.name.startsWith(name))!.patches();
const trip = (...more: readonly unknown[]) => [
  type('Boat'),
  stages(
    'boat',
    ['Moored', 'At sea', 'Cast off'],
    ['At sea', 'Moored', 'Moor'],
  ),
  type('Trip', [
    { label: 'Reason', type: 'text' },
    { label: 'Crew', type: 'number' },
  ]),
  link('trip', 'Boat', 'boat'),
  stages(
    'trip',
    ['Planned', 'Out', 'Leave'],
    ['Planned', 'Dropped', 'Drop'],
    ['Planned', 'Waiting', 'Wait'],
  ),
  ...more,
];

export const OPEN_FAULTS: readonly OpenFault[] = [
  {
    name: 'a step over a link that may stay empty',
    expect: { question: 'marked', subject: 'trip_action_leave' },
    pending: () =>
      trip({
        kind: 'addLinkedStep',
        entity: entity('trip'),
        action: 'Leave',
        link: relation('trip_boat'),
        operation: operation('boat_action_cast_off'),
      }),
  },
  {
    name: 'an action that needs a reason no box speaks of',
    expect: { question: 'marked', subject: 'trip_action_drop' },
    pending: () =>
      trip(
        waits('trip', 'Drop', {
          kind: 'textGiven',
          field: field('trip_reason'),
        }),
      ),
  },
  {
    name: 'a check before an action, and its box may stay empty',
    expect: { question: 'marked', subject: 'trip_action_wait' },
    pending: () =>
      trip(
        check(
          'trip',
          'has_crew',
          { ...V, kind: 'required', operand: own('trip_crew') },
          ['action_wait'],
        ),
      ),
  },
  {
    name: 'a button needs what its form does not ask for',
    expect: { question: 'marked', subject: 'sighting_report_generate' },
    pending: () => [
      type('Sighting', [{ label: 'Seen on', type: 'date' }]),
      type('Report', [{ label: 'About', type: 'date', required: true }]),
      link('report', 'Sighting', 'sighting'),
      button('sighting', 'Write a report', 'report', 'sighting', [
        ['name', 'name'],
        ['seen_on', 'about'],
      ]),
    ],
  },
  {
    name: 'own code reads a field that may stay empty',
    expect: { question: 'marked', subject: 'wick_create' },
    pending: () => [
      type('Wick', [
        { label: 'Hours', type: 'number' },
        { label: 'Length', type: 'number' },
      ]),
      code(wickPrice()),
    ],
  },
  {
    name: 'two checks that can never both pass',
    expect: { question: 'what', subject: 'barrel_create' },
    pending: () => [
      ...madeUp('two checks'),
      check(
        'barrel',
        'other',
        compare(own('barrel_litres'), 'greaterThan', whole(11)),
      ),
    ],
  },
  {
    name: 'one check that never passes',
    expect: { question: 'what', subject: 'barrel_create' },
    pending: () => [
      ...madeUp('two checks'),
      check('barrel', 'never', {
        ...V,
        kind: 'all',
        terms: [
          compare(own('barrel_litres'), 'greaterThan', whole(50)),
          compare(own('barrel_litres'), 'lessThan', whole(51)),
        ],
      }),
    ],
  },
  {
    name: 'two types that each have to be there first',
    expect: { question: 'order', subject: '_create' },
    pending: () => [
      ...madeUp('a must'),
      link('harbour', 'First lantern', 'lantern', true),
    ],
  },
  {
    name: 'a company of one person, and an approval by another',
    expect: { question: 'who', subject: 'oil_order_action_send' },
    people: [{ name: 'the owner', owner: true, roleKeys: [] }],
    pending: () => madeUp('a yes'),
  },
];
export const openTrial = (one: OpenFault): Trial => ({
  live: hireBase(),
  pending: one.pending() as readonly Change[],
  ...(one.people ? { people: one.people } : {}),
});
