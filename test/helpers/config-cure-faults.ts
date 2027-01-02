/**
 * CURE-1: the faults of `config-faults.ts` that an owner can write as an
 * ordinary change, here as that change before anybody approved it. The made-up
 * company is not live yet, so what it says may be written better.
 */
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import {
  check,
  compare,
  entity,
  field,
  lines,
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
} from './config-made-up.js';

export interface OpenFault {
  readonly name: string;
  readonly expect: { readonly question: string; readonly subject: string };
  readonly people?: readonly Person[];
  /** Of these the last one is open; absent `live`: all of them, as one set. */
  readonly live?: true;
  readonly patches: () => readonly unknown[];
}
const madeUp = (name: string) =>
  MADE_UP.find((one) => one.name.startsWith(name))!.patches();
/** Trips have lines, so their boxes are shut once a trip is out. */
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
  lines('trip', 'Stops', [{ label: 'Stop', type: 'text', required: true }]),
  link('trip', 'Boat', 'boat'),
  stages(
    'trip',
    ['Planned', 'Out', 'Leave'],
    ['Out', 'Home', 'Come home'],
    ['Out', 'Dropped', 'Drop'],
  ),
  ...more,
];

export const OPEN_FAULTS: readonly OpenFault[] = [
  {
    name: 'a step over a link that may stay empty, in one set',
    expect: { question: 'marked', subject: 'trip_action_leave' },
    patches: () =>
      trip({
        kind: 'addLinkedStep',
        entity: entity('trip'),
        action: 'Leave',
        link: relation('trip_boat'),
        operation: operation('boat_action_cast_off'),
      }),
  },
  {
    name: 'the same step, added to what is live',
    live: true,
    expect: { question: 'marked', subject: 'trip_action_leave' },
    patches: () =>
      trip({
        kind: 'addLinkedStep',
        entity: entity('trip'),
        action: 'Leave',
        link: relation('trip_boat'),
        operation: operation('boat_action_cast_off'),
      }),
  },
  {
    name: 'a rule that wants a link which nobody can fill in later',
    live: true,
    expect: { question: 'marked', subject: 'trip_action_drop' },
    patches: () =>
      trip(
        waits('trip', 'Drop', {
          kind: 'whenThen',
          when: {
            kind: 'field',
            field: field('trip_reason'),
            is: 'filled',
          },
          then: { kind: 'link', link: relation('trip_boat'), is: 'filled' },
        }),
      ),
  },
  {
    name: 'a check before an action, and its box may stay empty',
    live: true,
    expect: { question: 'marked', subject: 'trip_action_drop' },
    patches: () =>
      trip(
        check(
          'trip',
          'has_crew',
          { ...V, kind: 'required', operand: own('trip_crew') },
          ['action_drop'],
        ),
      ),
  },
  {
    name: 'two checks that can never both pass',
    live: true,
    expect: { question: 'what', subject: 'barrel_create' },
    patches: () => [
      ...madeUp('two checks'),
      check(
        'barrel',
        'other',
        compare(own('barrel_litres'), 'greaterThan', whole(11)),
      ),
    ],
  },
  {
    name: 'two types that each have to be there first',
    expect: { question: 'order', subject: '_create' },
    patches: () => [
      ...madeUp('a must'),
      link('harbour', 'First lantern', 'lantern', true),
    ],
  },
  {
    name: 'a company of one person, and an approval by another',
    live: true,
    expect: { question: 'who', subject: 'oil_order_action_send' },
    people: [{ name: 'the owner', seat: 'owner', roles: [] }],
    patches: () => madeUp('a yes').slice(0, 4),
  },
];
