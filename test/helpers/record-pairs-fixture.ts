/**
 * RECORD-FOLLOWS-2 test fixture (test cases only, no business word in code):
 * one list of jobs, told apart by the choice "Direction".
 *   Hire:   an Order (Quote, Confirmed) has a Job Out for its first day and a
 *           Job Back for its last; an Exchange of the order has both of its
 *           own, on its one day.
 *   Repair: a Visit has a pick-up and a return, each at a day AND an hour.
 */
import {
  act,
  applyFollows,
  button,
  date,
  followsAuthored,
  id,
  life,
  LINE,
  link,
  type,
  type Json,
} from './record-follows-fixture.js';

export const choice = (field: string, option: string) =>
  id('option', `${field}_${option}`);
export const OUT = choice('job_direction', 'out');
export const BACK = choice('job_direction', 'back');

/** Out, then a second button beside it: Back, and what the first one writes. */
const pairOf = (
  source: string,
  target: string,
  first: readonly [label: string, from: string],
  second: readonly [label: string, from: string],
  to: string,
  [field, one, two]: readonly [field: string, one: string, two: string],
  timed = false,
  back = source,
): Json[] => [
  button(first[0], source, target, [first[1], to], {}, back, timed),
  button(
    second[0],
    source,
    target,
    [second[1], to],
    { mark: { field: id('field', field), option: two, first: one } },
    back,
    timed,
  ),
];
export const madeBy = (source: string, target: string, option?: string) =>
  id(
    'operation',
    `${source}_${target}${option ? `_as_custom_${target}_direction_${option}` : ''}_generate`,
  );
const follower = (
  source: string,
  target: string,
  option: string | undefined,
  from: string,
  to: string,
  extra: Json = {},
): Json => ({
  kind: 'declareFollower',
  entity: id('entity', source),
  madeBy: madeBy(source, target, option),
  dateFrom: id('field', from),
  dateTo: id('field', to),
  callOff: [act(target, 'call_off')],
  takeUp: act(target, 'plan_again'),
  ...extra,
});
const moment = (of: string, label: string): Json => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: id('entity', of) },
  fieldId: id('field', `${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
  label,
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const direction: Json = {
  label: 'Direction',
  type: 'choice',
  options: ['Out', 'Back'],
};
const job = (label: string, days: readonly Json[]): Json[] => {
  const local = label.toLowerCase();
  return [
    type(label, [direction, ...days, { label: 'Driver', type: 'text' }]),
    life(
      local,
      [
        { label: 'Planned' },
        { label: 'Under way' },
        { label: 'Done', role: 'success' },
        { label: 'Not needed' },
      ],
      [
        { label: 'Start', from: 'Planned', to: 'Under way' },
        { label: 'Finish', from: 'Under way', to: 'Done' },
        { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
        { label: 'Plan again', from: 'Not needed', to: 'Planned' },
      ],
    ),
  ];
};
export const pairTypes = (): Json[] => [
  type('Order', [date('Goes out'), date('Comes back')]),
  life(
    'order',
    [{ label: 'Quote' }, { label: 'Confirmed' }],
    [
      { label: 'Confirm', from: 'Quote', to: 'Confirmed' },
      { label: 'Back to quote', from: 'Confirmed', to: 'Quote' },
    ],
  ),
  type('Exchange', [date('Day')]),
  link('exchange', 'Order', 'order'),
  ...job('Job', [date('Day')]),
  link('job', 'Order', 'order'),
  // A thing on the order has days of its own.
  {
    kind: 'addLineTable',
    entity: id('entity', 'order'),
    label: 'Line',
    fields: [
      { label: 'Name', type: 'text', required: true },
      date('Goes out'),
      date('Comes back'),
    ],
  },
  // It is still changed after it is confirmed.
  {
    kind: 'extendLifecycle',
    entity: id('entity', 'order'),
    states: [],
    transitions: [],
    editableIn: ['Confirmed'],
  },
  link('job', 'Line', LINE),
  link('job', 'Exchange', 'exchange'),
  type('Visit', []),
  moment('visit', 'Picked up'),
  moment('visit', 'Brought back'),
  ...job('Trip', []),
  moment('trip', 'At'),
  link('trip', 'Visit', 'visit'),
];
const CONFIRMED = { stages: [id('state', 'order_confirmed')] };
export const firstRule = (): Json =>
  follower('order', 'job', undefined, 'order_goes_out', 'job_day', CONFIRMED);
export const secondRule = (): Json =>
  follower('order', 'job', 'back', 'order_comes_back', 'job_day', CONFIRMED);
export const orderButtons = (): Json[] =>
  pairOf(
    'order',
    'job',
    ['Plan delivery', 'order_goes_out'],
    ['Plan collection', 'order_comes_back'],
    'job_day',
    ['job_direction', OUT, BACK],
  );
export const pairChain = (): Json[] => [
  ...pairTypes(),
  ...orderButtons(),
  firstRule(),
  secondRule(),
  ...pairOf(
    'exchange',
    'job',
    ['Plan delivery', 'exchange_day'],
    ['Plan collection', 'exchange_day'],
    'job_day',
    ['job_direction', OUT, BACK],
  ),
  follower('exchange', 'job', undefined, 'exchange_day', 'job_day'),
  follower('exchange', 'job', 'back', 'exchange_day', 'job_day'),
  ...pairOf(
    LINE,
    'job',
    ['Plan delivery', `${LINE}_goes_out`],
    ['Plan collection', `${LINE}_comes_back`],
    'job_day',
    ['job_direction', OUT, BACK],
    false,
    'line',
  ),
  follower(LINE, 'job', undefined, `${LINE}_goes_out`, 'job_day'),
  follower(LINE, 'job', 'back', `${LINE}_comes_back`, 'job_day'),
  ...pairOf(
    'visit',
    'trip',
    ['Plan pick-up', 'visit_picked_up'],
    ['Plan return', 'visit_brought_back'],
    'trip_at',
    [
      'trip_direction',
      choice('trip_direction', 'out'),
      choice('trip_direction', 'back'),
    ],
    true,
  ),
  follower('visit', 'trip', undefined, 'visit_picked_up', 'trip_at'),
  follower('visit', 'trip', 'back', 'visit_brought_back', 'trip_at'),
];
export { applyFollows, followsAuthored };
