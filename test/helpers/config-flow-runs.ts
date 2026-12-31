/**
 * SAY-FLOW: workflows of a made-up trade (stove keepers), for the statements of
 * `config-blocks-flow.ts`. No code names their types. Each is a body with the
 * example it is saved with; they are run in `config-flow-runs.proof.ts`.
 */
import { randomUUID } from 'node:crypto';

import type { Row } from './company-rule-fixture.js';
import {
  button,
  entity,
  field,
  id,
  link,
  operation,
  relation,
  stages,
  type,
} from './config-made-up.js';
import { companyOf, query, type FlowMade } from './workflow-flow-world.js';

const J = JSON.stringify;
/** The company of the examples; a run has its own. */
const COMPANY = '00000000-0000-4000-8000-000000000001';
export const TAKE_AWAY = operation('stove_action_take_away');
export const HEAT_OFF = operation('stove_action_heat_off');
export const COOL = operation('stove_action_cool');
export const NOTE = operation('ember_create');
const ASH = operation('ash_create');
const GET = query('stove_get');

/** A stove, what is noted of one, and ash that has to stand in a shed; `must`:
 * why a stove is cooled has to be said. */
export const stoves = (must = false): readonly unknown[] => [
  type('Stove', [
    { label: 'Why', type: 'text', required: must },
    { label: 'Due', type: 'date' },
    { label: 'Heat', type: 'number' },
  ]),
  stages('stove', ['Hot', 'Cold', 'Heat off'], ['Cold', 'Away', 'Take away']),
  {
    ...{ kind: 'extendLifecycle', entity: entity('stove'), states: [] },
    transitions: [
      { from: 'Hot', to: 'Cold', label: 'Cool', asks: [field('stove_why')] },
    ],
  },
  type('Ember', [{ label: 'Note', type: 'text', required: true }]),
  link('ember', 'Stove', 'stove'),
  button('stove', 'Note it', 'ember', 'stove', [
    ['name', 'name'],
    ['name', 'note'],
  ]),
  type('Shed'),
  type('Ash'),
  link('ash', 'Shed', 'shed', true),
];

export const created = {
  ...{ kind: 'recordCreated', triggerVersion: 'v1' },
  recordTypeId: entity('stove'),
};
export const comesTo = (stage: string) => ({
  ...{ kind: 'recordTransitioned', triggerVersion: 'v1' },
  recordTypeId: entity('stove'),
  toStateId: id(`state.custom_stove_${stage}`),
});
export const isDue = {
  ...{ kind: 'scheduledOnField', triggerVersion: 'v1' },
  ...{ recordTypeId: entity('stove'), fieldId: field('stove_due') },
  fieldContract: { logicalType: 'date', zoneSource: 'companyBusinessCalendar' },
  offset: { direction: 'at', amount: 0, unit: 'civilDays' },
};
/** Its heat is above a hundred. */
export const isHot = {
  ...{ kind: 'conditionOnRecord', triggerVersion: 'v1' },
  ...{ recordTypeId: entity('stove'), rearm: 'once' },
  condition: {
    ...{ kind: 'comparison', schemaVersion: 'v6', operator: 'greaterThan' },
    left: {
      ...{ kind: 'field', schemaVersion: 'v6', select: 'value' },
      fieldId: field('stove_heat'),
    },
    right: {
      ...{ kind: 'literal', schemaVersion: 'v6' },
      scalar: { kind: 'integer', value: '100' },
    },
  },
};
/** The event of an example that this start gives. */
const eventOf = (trigger: Row, recordId: string): Row => {
  const at = {
    ...{ eventId: randomUUID(), recordId, legalEntityId: COMPANY },
    recordTypeId: trigger.recordTypeId,
  };
  switch (trigger.kind) {
    case 'recordTransitioned':
      return {
        ...{ type: 'recordTransitioned', ...at, toStateId: trigger.toStateId },
        fromStateId: id('state.custom_stove_hot'),
      };
    case 'scheduledOnField':
      return {
        ...{ type: 'scheduledOnField', ...at, fieldId: trigger.fieldId },
        ...{ anchor: '2026-01-02', dueAt: '2026-01-02T07:00:00.000Z' },
      };
    case 'conditionOnRecord':
      return {
        ...{ type: 'conditionOnRecord', ...at },
        ...{ edgeGeneration: '0', revision: '1' },
      };
    default:
      return { type: 'recordCreated', ...at };
  }
};
type Effects = (recordId: string, eventId: string) => readonly Row[];
const made = (
  workflowId: string,
  trigger: Row,
  grants: Partial<FlowMade['grants']>,
  body: string,
  effects: Effects,
): FlowMade => {
  const recordId = randomUUID();
  const event = eventOf(trigger, recordId);
  return {
    ...{ workflowId, trigger, body },
    grants: { operations: [], queries: [], ...grants },
    fixtures: [{ event, effects: effects(recordId, String(event.eventId)) }],
  };
};
const done = (recordId: string) => ({
  outcome: 'succeeded',
  readBack: { recordId, revision: 1, values: {} },
});

/** Notes something of the stove; `read`: what stands in its “Why”. */
export const notes = (
  workflowId: string,
  trigger: Row,
  read = false,
): FlowMade => {
  // Two that one stove starts make two records.
  const input = (recordId: string, eventId: string) => ({
    ...{ recordId: read ? recordId : eventId, legalEntityId: COMPANY },
    values: { [field('ember_name')]: 'A note', [field('ember_note')]: 'Hot' },
    relations: { [relation('ember_stove')]: recordId },
  });
  const get = (recordId: string) => ({
    ...{ recordId, [companyOf('stove_get')]: COMPANY },
  });
  const why = field('stove_why');
  return made(
    ...([workflowId, trigger] as const),
    { operations: [NOTE], ...(read ? { queries: [GET] } : {}) },
    `${read ? `const seen = sdk.query(${J(GET)}, { recordId: event.recordId, ${J(companyOf('stove_get'))}: event.legalEntityId });\n` : ''}sdk.operation(${J(NOTE)}, { recordId: event.${read ? 'recordId' : 'eventId'}, legalEntityId: event.legalEntityId, values: { ${J(field('ember_name'))}: 'A note', ${J(field('ember_note'))}: ${read ? `seen.records[0]!.values[${J(why)}] as string` : `'Hot'`} }, relations: { ${J(relation('ember_stove'))}: event.recordId } });`,
    (recordId, eventId) => [
      ...(read
        ? [
            {
              call: { kind: 'query', id: GET, input: get(recordId) },
              result: {
                outcome: 'exact',
                records: [{ recordId, revision: 1, values: { [why]: 'Hot' } }],
              },
            },
          ]
        : []),
      {
        call: { kind: 'operation', id: NOTE, input: input(recordId, eventId) },
        result: done(read ? recordId : eventId),
      },
    ],
  );
};
/** Makes ash, which needs a shed; none started it, unless it is “of a shed”. */
export const makesAsh = (ofShed = false): FlowMade => {
  const shed = ofShed ? 'recordId' : 'eventId';
  return made(
    ofShed ? 'ash-of-a-shed' : 'make-ash',
    ofShed ? { ...created, recordTypeId: entity('shed') } : created,
    { operations: [ASH] },
    `sdk.operation(${J(ASH)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${J(field('ash_name'))}: 'Ash' }, relations: { ${J(relation('ash_shed'))}: event.${shed} } });`,
    (recordId, eventId) => [
      {
        call: {
          ...{ kind: 'operation', id: ASH },
          input: {
            ...{ recordId: eventId, legalEntityId: COMPANY },
            values: { [field('ash_name')]: 'Ash' },
            relations: { [relation('ash_shed')]: ofShed ? recordId : eventId },
          },
        },
        result: done(eventId),
      },
    ],
  );
};
/** Puts an act before a person and waits for the answer; `why`: what it puts in
 * for the act, `read`: it reads the stove before. */
export const asksFor = (
  workflowId: string,
  act: string,
  { why, read = false }: { why?: string; read?: boolean } = {},
): FlowMade => {
  const says = 'It is too hot.';
  // `arguments` without quotes is “forbidden syntax” to the compiler of bodies.
  // The place of the call.
  const ticket = read ? 1 : 0;
  const more = why ? { arguments: { [field('stove_why')]: why } } : {};
  const get = { [companyOf('stove_get')]: COMPANY };
  return made(
    ...([workflowId, created] as const),
    { proposes: [act], ...(read ? { queries: [GET] } : {}) },
    `${read ? `sdk.query(${J(GET)}, { recordId: event.recordId, ${J(companyOf('stove_get'))}: event.legalEntityId });\n` : ''}const t = sdk.propose(${J(act)}, { recordId: event.recordId${why ? `, 'arguments': ${J(more.arguments)}` : ''} }, ${J(says)}); sdk.waitFor([{ ticket: t }]);`,
    (recordId) => [
      ...(read
        ? [
            {
              call: { kind: 'query', id: GET, input: { recordId, ...get } },
              result: {
                outcome: 'exact',
                records: [{ recordId, revision: 1, values: {} }],
              },
            },
          ]
        : []),
      {
        call: { kind: 'propose', act, input: { recordId, ...more }, says },
        result: ticket,
      },
      {
        call: { kind: 'waitFor', branches: [{ ticket }] },
        result: {
          branch: 0,
          tickets: [{ ticket, answer: 'done', recordId }],
        },
      },
    ],
  );
};
const PASSED = '2026-01-02';
export const waitsForADay = (): FlowMade =>
  made(
    ...(['wait-a-day', created, { proposes: [HEAT_OFF] }] as const),
    `sdk.waitFor([{ day: ${J(PASSED)} }]);`,
    () => [
      {
        call: { kind: 'waitFor', branches: [{ day: PASSED }] },
        result: { branch: 0, tickets: [] },
      },
    ],
  );
/** As it stands in a design. */
export const saved = ({ workflowId, trigger, grants }: FlowMade): Row => ({
  ...{ schemaVersion: 'v6', workflowId, trigger, grants },
  bodyDigest: '0'.repeat(64),
});
