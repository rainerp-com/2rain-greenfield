/**
 * HAS-NOW-1: what stops a record from finishing, decided from the release
 * alone: only what a person can still give back. And the page's own words.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hasWords,
  waitingWords,
  whoHasWords,
} from '../../packages/canonical-model/src/has-now-words.js';
import {
  finishes,
  mustGiveBack,
} from '../../packages/postgres-provider/src/record-finish.js';
import type { Has } from '../../packages/postgres-provider/src/who-has.js';
import type { RegisteredOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';

const [HIRE, UNIT, LINK] = ['x:entity.hire', 'x:entity.unit', 'x:relation.u'];
const move = (
  id: string,
  entity: string,
  from: string,
  to: string,
  more: object = {},
) => ({
  operationId: `x:operation.${id}`,
  label: id,
  lifecycle: 'active',
  effect: {
    kind: 'transitionStateEffect',
    entity: { targetId: entity },
    stateFieldId: `${entity}.state`,
    fromStateId: from,
    toStateId: to,
    ...more,
  },
});
const step = (operation: string, keeps?: true) => ({
  linkedSteps: [
    {
      stepId: 's',
      relationId: LINK,
      operationKind: 'move',
      operationId: `x:operation.${operation}`,
      targetEntityId: UNIT,
      ...(keeps ? { keeps } : {}),
    },
  ],
});
const role = (operation: string, more: object = {}) => ({
  operationId: `x:operation.role_${operation}`,
  lifecycle: 'active',
  effect: { kind: 'registeredCapabilityEffect' },
  booking: {
    ownerEntity: HIRE,
    resourceEntity: UNIT,
    slotId: 'loader',
    operation,
    resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out'] },
  },
  ...more,
});
const clockOut = {
  operationId: 'x:operation.clock_out',
  lifecycle: 'active',
  effect: { kind: 'registeredCapabilityEffect' },
  timeClock: { entityId: HIRE, blockId: 'block', operation: 'clockOut' },
};
const design = (...more: object[]) =>
  [
    move('Hand out', UNIT, 'in', 'out'),
    move('Take back', UNIT, 'out', 'in'),
    move('Start', HIRE, 'open', 'hire', step('Hand out')),
    move('Drop', HIRE, 'hire', 'dropped'),
    ...more,
  ] as unknown as RegisteredOperationDefinition[];
const END = move('End', HIRE, 'hire', 'closed', step('Take back'));
const has = (source: Has['source'], more: Partial<Has> = {}): Has => ({
  source,
  by: source === 'clock' ? 'block' : 'loader',
  holder: { entityId: HIRE, recordId: 'h' },
  held: { entityId: UNIT, recordId: 'u' },
  since: '2026-12-22T15:00:00Z',
  part: false,
  canEnd: true,
  ...(source === 'step' ? { relationId: LINK } : {}),
  ...more,
});
const ask = (
  catalog: readonly RegisteredOperationDefinition[],
  label: string,
  all: readonly Has[],
) => {
  const writer = catalog.find((one) => one.label === label)!;
  const { effect } = writer as unknown as ReturnType<typeof move>;
  const still = mustGiveBack(
    catalog,
    {
      entityId: effect.entity.targetId,
      stateFieldId: effect.stateFieldId,
      fromStateId: effect.fromStateId,
      toStateId: effect.toStateId,
      recordId: 'h',
    },
    writer,
    all,
  );
  return [
    still.bookings.length,
    still.clocks.length,
    still.steps.map((one) => one.action),
  ];
};

test('a move finishes a record where no action leads on, of whatever kind', () => {
  const edge = (toStateId: string) => ({
    entityId: HIRE,
    stateFieldId: `${HIRE}.state`,
    fromStateId: 'open',
    toStateId,
  });
  assert.equal(finishes(design(END), edge('hire')), false);
  assert.equal(finishes(design(END), edge('closed')), true);
  const reopened = design(END, move('Reopen', HIRE, 'closed', 'open'));
  assert.equal(finishes(reopened, edge('closed')), false);
  const retired = {
    ...move('Reopen', HIRE, 'closed', 'open'),
    lifecycle: 'retired',
  };
  assert.equal(finishes(design(END, retired), edge('closed')), true);
});

test('what a step took stops only a move beside one that gives it back', () => {
  const held = [has('step')];
  assert.deepEqual(ask(design(END, role('hold')), 'Drop', held), [
    0,
    0,
    ['End'],
  ]);
  // Its own step gives it back, or the owner said it keeps it.
  assert.deepEqual(ask(design(END, role('hold')), 'End', held), [0, 0, []]);
  // Nothing gives it back from here: the record is not locked in.
  assert.deepEqual(ask(design(role('hold')), 'Drop', held), [0, 0, []]);
  // The way back leads nowhere the record can end: neither is it then.
  const circle = [
    move('Pass', HIRE, 'hire', 'round', step('Take back')),
    move('Again', HIRE, 'round', 'round2'),
    move('And again', HIRE, 'round2', 'round'),
  ];
  assert.deepEqual(ask(design(role('hold'), ...circle), 'Drop', held), [
    0,
    0,
    [],
  ]);
  // Nobody is told to cancel a record in order to close it, nor sent to a
  // stage from which cancelling is the only end.
  const back = { ...step('Take back'), cancels: true };
  assert.deepEqual(
    ask(
      design(role('hold'), move('Call off', HIRE, 'hire', 'off', back)),
      'Drop',
      held,
    ),
    [0, 0, []],
    'a person who wants to close a record is told to cancel it',
  );
  const round = [
    move('Pass', HIRE, 'hire', 'round', step('Take back')),
    move('Call off', HIRE, 'round', 'off', { cancels: true }),
  ];
  assert.deepEqual(ask(design(role('hold'), ...round), 'Drop', held), [
    0,
    0,
    [],
  ]);
  // A cancelled record lets go of it; another record's hold is not asked.
  const cancel = move('Call off', HIRE, 'hire', 'off', { cancels: true });
  assert.deepEqual(ask(design(END, role('hold'), cancel), 'Call off', held), [
    0,
    0,
    [],
  ]);
  const line = [
    has('step', { holder: { entityId: 'x:entity.line', recordId: 'l' } }),
  ];
  assert.deepEqual(ask(design(END, role('hold')), 'Drop', line), [0, 0, []]);
});

test('a booking or a clock stops it only while it can be given back', () => {
  const all = [has('booking'), has('booking', { part: true }), has('clock')];
  assert.deepEqual(
    ask(design(role('hold'), role('return'), clockOut), 'Drop', all),
    [1, 1, []],
  );
  assert.deepEqual(
    ask(design(role('hold')), 'Drop', all),
    [0, 0, []],
    'a role without a Return, or a clock without a Clock out, locks it for good',
  );
  assert.deepEqual(
    ask(design(role('return', { lifecycle: 'retired' }), clockOut), 'Drop', [
      has('booking'),
      has('clock', { canEnd: false }),
    ]),
    [0, 0, []],
  );
});

test('an action whose own step gives the booked unit back is not refused for that unit', () => {
  const catalog = design(END, role('hold'), role('return'));
  const both = [has('booking'), has('step')];
  assert.deepEqual(
    ask(catalog, 'End', both),
    [0, 0, []],
    'the hire may not give back its unit by its own End',
  );
  // Beside it, an action that gives nothing back is refused for both.
  assert.deepEqual(ask(catalog, 'Drop', both), [1, 0, ['End']]);
  // Another unit it booked is still out.
  const other = has('booking', { held: { entityId: UNIT, recordId: 'u2' } });
  assert.deepEqual(ask(catalog, 'End', [other, has('step')]), [1, 0, []]);
  // A step the owner said keeps the unit gives nothing back.
  const keeps = design(
    move('Park', UNIT, 'out', 'out', {}),
    move('Stop', HIRE, 'hire', 'closed', step('Park', true)),
    role('hold'),
    role('return'),
  );
  assert.deepEqual(ask(keeps, 'Stop', both), [1, 0, []]);
});

test('the page names a holder only where it was given one', () => {
  const line = {
    other: { entityId: HIRE, recordId: 'h', name: 'Hire 7' },
    clock: false,
    since: '2026-12-22 08:00',
    until: '2026-12-25 17:00',
  };
  const said = ({ name, rest }: { name: string; rest: string }) => name + rest;
  assert.equal(
    said(whoHasWords(line)),
    'Hire 7 has it since 2026-12-22 08:00, until it is given back (agreed until 2026-12-25 17:00).',
  );
  assert.equal(
    said(whoHasWords({ ...line, other: null, since: null, until: null })),
    'A record that is not shown to you has it.',
  );
  assert.equal(
    said(hasWords({ ...line, clock: true, until: null })),
    'Hire 7 is clocked in since 2026-12-22 08:00.',
  );
  assert.equal(
    said(hasWords({ other: null, clock: true, since: null, until: null })),
    'A person who is not shown to you is clocked in.',
  );
  assert.equal(waitingWords(0), null);
  assert.equal(waitingWords(1), 'One other record has booked it and waits.');
  assert.equal(waitingWords(3), '3 other records have booked it and wait.');
});
