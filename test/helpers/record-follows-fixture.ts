/**
 * RECORD-FOLLOWS-1 test fixture (test cases only, no business word in code):
 * three trades on one part.
 *   Hire:   an Order (Quote, Confirmed) with Lines; while the order is
 *           confirmed, a line with a date in "Stops on" has a Collection for
 *           that day; a Collection that is planned has a Check for that day.
 *   Repair: a Repair that is Agreed has a Final test for its "Promised" day,
 *           and the press goes on for a person who may not plan it.
 *   Making: a Unit that is in Painting has an Assembly. No date.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { rentalApplication } from './line-totals-fixture.js';

export type Json = Record<string, unknown>;
export const NS = 'northstar.app';
export const id = (kind: string, local: string) =>
  `${NS}:${kind}.custom_${local}`;
export const entity = (local: string) => id('entity', local);
/** The lines of an order, as Customize names them. */
export const LINE = 'order_lines';

export const type = (label: string, fields: readonly Json[]): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
export const date = (label: string): Json => ({ label, type: 'date' });
export const link = (from: string, label: string, target: string): Json => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(target),
  required: false,
});
export const life = (
  of: string,
  states: readonly Json[],
  transitions: readonly Json[],
): Json => ({
  kind: 'declareLifecycle',
  entity: entity(of),
  initial: states[0]!.label,
  states,
  transitions,
});
/** Planned, started, done; called off, and back. */
export const planned = (of: string): Json =>
  life(
    of,
    [
      { label: 'Planned' },
      { label: 'Under way' },
      { label: 'Finished', role: 'success' },
      { label: 'Not needed' },
    ],
    [
      { label: 'Start', from: 'Planned', to: 'Under way' },
      { label: 'Finish', from: 'Under way', to: 'Finished' },
      { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
      { label: 'Plan again', from: 'Not needed', to: 'Planned' },
    ],
  );
export const button = (
  label: string,
  source: string,
  target: string,
  day?: readonly [from: string, to: string],
  extra: Json = {},
  back = source,
  /** The first date has a time. */
  timed = false,
): Json => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity(source),
  target: {
    kind: 'create',
    entity: entity(target),
    backLink: id('relation', `${target}_${back}`),
    header: [
      {
        from: id('field', `${source}_name`),
        to: id('field', `${target}_name`),
      },
      ...(day && !timed
        ? [{ from: id('field', day[0]), to: id('field', day[1]) }]
        : []),
    ],
    ...(day && timed
      ? { moments: [{ from: id('field', day[0]), to: id('field', day[1]) }] }
      : {}),
    repeat: 'once',
    ...extra,
  },
});
export const generate = (source: string, target: string) =>
  id('operation', `${source}_${target}_generate`);
export const act = (of: string, action: string) =>
  id('operation', `${of}_action_${action}`);

export function followTypes(): Json[] {
  return [
    type('Order', []),
    life(
      'order',
      [{ label: 'Quote' }, { label: 'Confirmed' }],
      [
        { label: 'Confirm', from: 'Quote', to: 'Confirmed' },
        { label: 'Back to quote', from: 'Confirmed', to: 'Quote' },
      ],
    ),
    // Lines of the order, as they stand in its own form.
    {
      kind: 'addLineTable',
      entity: entity('order'),
      label: 'Line',
      fields: [
        { label: 'Name', type: 'text', required: true },
        date('Stops on'),
        { label: 'Note', type: 'text' },
      ],
    },
    // A hire is extended after it is confirmed.
    {
      kind: 'extendLifecycle',
      entity: entity('order'),
      states: [],
      transitions: [],
      editableIn: ['Confirmed'],
    },
    type('Collection', [date('Day')]),
    link('collection', 'Line', LINE),
    // A collection may be scheduled and still follow.
    life(
      'collection',
      [
        { label: 'Planned' },
        { label: 'Scheduled' },
        { label: 'Under way' },
        { label: 'Not needed' },
      ],
      [
        { label: 'Schedule', from: 'Planned', to: 'Scheduled' },
        { label: 'Start', from: 'Scheduled', to: 'Under way' },
        { label: 'Leave', from: 'Planned', to: 'Under way' },
        { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
        { label: 'Drop', from: 'Scheduled', to: 'Not needed', cancels: true },
        { label: 'Plan again', from: 'Not needed', to: 'Planned' },
      ],
    ),
    type('Check', [date('On')]),
    link('check', 'Collection', 'collection'),
    planned('check'),
    type('Repair', [date('Promised')]),
    life(
      'repair',
      [{ label: 'Estimate' }, { label: 'Agreed' }],
      [
        { label: 'Agree', from: 'Estimate', to: 'Agreed' },
        { label: 'Reopen', from: 'Agreed', to: 'Estimate' },
      ],
    ),
    type('Test', [date('Day')]),
    link('test', 'Repair', 'repair'),
    planned('test'),
    type('Unit', []),
    life(
      'unit',
      [{ label: 'Cutting' }, { label: 'Painting' }],
      [
        { label: 'Paint', from: 'Cutting', to: 'Painting' },
        { label: 'Cut again', from: 'Painting', to: 'Cutting' },
      ],
    ),
    type('Assembly', []),
    link('assembly', 'Unit', 'unit'),
    planned('assembly'),
  ];
}
export const followButtons = (): Json[] => [
  button(
    'Plan collection',
    LINE,
    'collection',
    [`${LINE}_stops_on`, 'collection_day'],
    {},
    'line',
  ),
  button('Plan check', 'collection', 'check', ['collection_day', 'check_on']),
  button('Plan test', 'repair', 'test', ['repair_promised', 'test_day']),
  button('Plan assembly', 'unit', 'assembly'),
];
export const lineFollower = (extra: Json = {}): Json => ({
  kind: 'declareFollower',
  entity: entity(LINE),
  madeBy: generate(LINE, 'collection'),
  dateFrom: id('field', `${LINE}_stops_on`),
  dateTo: id('field', 'collection_day'),
  above: id('relation', `${LINE}_parent`),
  aboveStages: [id('state', 'order_confirmed')],
  follows: ['planned', 'scheduled'].map((stage) =>
    id('state', `collection_${stage}`),
  ),
  callOff: [act('collection', 'call_off'), act('collection', 'drop')],
  takeUp: act('collection', 'plan_again'),
  ...extra,
});
export const checkFollower = (): Json => ({
  kind: 'declareFollower',
  entity: entity('collection'),
  madeBy: generate('collection', 'check'),
  dateFrom: id('field', 'collection_day'),
  dateTo: id('field', 'check_on'),
  stages: ['planned', 'scheduled', 'under_way'].map((stage) =>
    id('state', `collection_${stage}`),
  ),
  callOff: [act('check', 'call_off')],
  takeUp: act('check', 'plan_again'),
});
export const testFollower = (extra: Json = {}): Json => ({
  kind: 'declareFollower',
  entity: entity('repair'),
  madeBy: generate('repair', 'test'),
  dateFrom: id('field', 'repair_promised'),
  dateTo: id('field', 'test_day'),
  stages: [id('state', 'repair_agreed')],
  callOff: [act('test', 'call_off')],
  withoutRight: 'goOn',
  ...extra,
});
/** No action that takes it up again: a new one is made instead. */
export const assemblyFollower = (extra: Json = {}): Json => ({
  kind: 'declareFollower',
  entity: entity('unit'),
  madeBy: generate('unit', 'assembly'),
  stages: [id('state', 'unit_painting')],
  callOff: [act('assembly', 'call_off')],
  ...extra,
});
export const followChain = (): Json[] => [
  ...followTypes(),
  ...followButtons(),
  lineFollower(),
  checkFollower(),
  testFollower(),
  assemblyFollower(),
];

const base = () =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;
export function applyFollows(chain: readonly Json[], from: Json = base()) {
  return applyCustomizationPatches(
    from,
    chain.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      if (parsed.status !== 'parsed') throw new Error(JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
}
export function followsAuthored(chain: readonly Json[] = followChain()): Json {
  const applied = applyFollows(chain);
  if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
  return applied.authored as Json;
}
/** The compiled application an owner's changes give, ready to install. */
export function followsRelease(
  chain: readonly Json[] = followChain(),
  place?: (authored: Record<string, unknown>) => void,
) {
  const authored = followsAuthored(chain);
  place?.(authored);
  authored.package = base().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}
