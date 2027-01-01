/**
 * SAY-BOOK: what the engine of clocked time states, in the check: clocks that
 * have everything, and one planted fault for each kind, told by its right name.
 * The types are made up. They are pressed in `config-clock.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import { LINKED_WORKER } from '../../packages/canonical-model/src/config-blocks-clock.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  bookingDesign,
  books,
  clocksOn,
  conditionless,
  errands,
  ratedShifts,
  shifts,
} from '../helpers/config-booking.js';
import { entity, operation, type } from '../helpers/config-made-up.js';

const company = (...setUp: readonly string[]): CheckInput => ({
  companies: [{ name: 'north', setUp }],
});
const ALL = company(CALENDAR.id, LINKED_WORKER.id, BUSINESS_ZONE.id);
const shift = bookingDesign(shifts());
const [IN, OUT, RIGHT] = [
  ...(['clock_in', 'clock_out', 'correct_time'] as const),
].map((does) => operation(`shift_${does}`)) as [string, string, string];
const told = (design: Row, subject: string, input = ALL) =>
  checkConfig(design, input)
    .findings.filter((one) => one.subject === subject)
    .map(({ answer, question, story }) => [answer, question, story] as const);
/** The button of an act without what it gives for this argument. */
const lacking = (operationId: string, argument: string, from = shift): Row => {
  const design = structuredClone(from);
  for (const { composition } of design.surfaces as Row[])
    for (const action of ((composition as Row | undefined)?.actions ??
      []) as Row[])
      for (const step of action.steps as Row[])
        if ((step.operation as Row).targetId === operationId)
          Object.assign(step, {
            bindings: (step.bindings as Row[]).filter(
              ({ path }) => (path as string[])[1] !== argument,
            ),
          });
  return design;
};

test('A clock on a record without stages is followed, and time that is put right', () => {
  const { types, ways } = checkConfig(conditionless(shift), ALL);
  for (const one of [IN, OUT, RIGHT]) assert.deepEqual(told(shift, one), []);
  assert.equal(types.get(entity('shift')), 'holds');
  assert.ok(
    ways.get(entity('shift'))!.some((way) =>
      way
        .map(({ act }) => act.actId)
        .join()
        .includes(`${IN},${OUT}`),
    ),
  );
});
test('Clock in: what nobody said of the company is “not known”, what is missing a fault', () => {
  const words = told(shift, IN, {}).map(([answer, , story]) => {
    assert.equal(answer, 'notKnown');
    return story;
  });
  assert.match(words.join('\n'), /business calendar/u);
  assert.match(words.join('\n'), /on the page “Staff”/u);
  for (const [missing, has] of [
    [/business calendar/u, LINKED_WORKER.id],
    [/linked to a worker/u, CALENDAR.id],
  ] as const) {
    const [only, ...more] = told(shift, IN, company(has));
    assert.deepEqual(
      [only?.[0], only?.[1], more.length],
      ['doesNotHold', 'where', 0],
    );
    assert.match(only![2], missing);
  }
});
test('A planted fault: a button leaves out what its act needs', () => {
  for (const [id, argument] of [
    [OUT, 'entryId'],
    [OUT, 'entryRevision'],
    ...['act', 'workerRecordId', 'startedAt', 'endedAt', 'reason'].map(
      (one) => [RIGHT, one] as const,
    ),
  ] as const) {
    const [only, ...more] = told(lacking(id, argument), id);
    assert.deepEqual(
      [only?.[0], only?.[1], more.length],
      ['doesNotHold', 'where', 0],
      argument,
    );
  }
});
test('A planted fault: nobody may put time right, or see whose it is', () => {
  for (const design of [
    bookingDesign(shifts().slice(0, 3)),
    bookingDesign(shifts(false)),
  ])
    assert.deepEqual(told(design, RIGHT)[0]?.slice(0, 2), [
      'doesNotHold',
      'who',
    ]);
});
test('A clock on lines goes only while a record of theirs can stand where it may start', () => {
  const lines = operation('errand_lines_clock_in');
  assert.deepEqual(told(bookingDesign(errands()), lines), []);
  // Its one stage is one that nothing leads to.
  const design = structuredClone(bookingDesign(errands()));
  for (const op of design.operations as Row[])
    if (op.operationId === lines)
      Object.assign(op.timeClock as Row, {
        stages: [
          {
            entityId: entity('errand'),
            stateFieldId:
              'northstar.app:derived_state_field.machine.custom_errand',
            stateIds: ['northstar.app:state.custom_errand_gone'],
          },
        ],
      });
  assert.equal(told(design, lines)[0]?.[0], 'doesNotHold');
});
test('Whether a clock runs is “not known” beside stages, and beside a booking', () => {
  const [only, ...more] = told(
    bookingDesign(errands()),
    operation('errand_clock_out'),
  );
  assert.deepEqual([only?.[0], more.length], ['notKnown', 0]);
  assert.match(
    only?.[2] ?? '',
    /cannot yet follow a Errand that has stages and a clock\. Try it once yourself\./u,
  );
  const both = bookingDesign([
    ...[type('Lamp'), type('Watch'), books('watch', 'lamp'), clocksOn('watch')],
  ]);
  const { types, findings } = checkConfig(conditionless(both), ALL);
  assert.equal(types.get(entity('watch')), 'notKnown');
  // Once for the type, and not by its clock as well.
  assert.deepEqual(
    findings
      .filter(({ subject }) => subject.includes('custom_watch'))
      .map(({ story }) => story),
    [
      '“Confirm Lamp”: this check cannot yet follow a Watch that has a booking and a clock. Try it once yourself.',
    ],
  );
});
test('A clock that asks something, or a day that starts with a job, is “not known” by its name', () => {
  for (const [key, value] of [
    ['asks', { breaks: { name: 'Break', pressed: true } }],
    ['named', {}],
    ['startsWithJob', {}],
    ['jobAtEnd', 'ends'],
  ] as const) {
    const design = structuredClone(shift);
    for (const op of design.operations as Row[])
      if (op.operationId === IN)
        Object.assign(op.timeClock as Row, { [key]: value });
    const { findings, types } = checkConfig(conditionless(design), ALL);
    assert.equal(types.get(entity('shift')), 'notKnown', key);
    assert.ok(
      findings.some(({ subject }) =>
        subject.startsWith(`operations.timeClock.${key}`),
      ),
      key,
    );
  }
});

test('What an hour costs: nothing is found where all is there, and each fault by its name', () => {
  const id = operation('shift_set_rate');
  const design = bookingDesign(ratedShifts());
  assert.deepEqual(told(design, id), []);
  // The owner's seat has both rights; somebody who may not see rates sets none.
  const payer: CheckInput = {
    ...ALL,
    people: [{ name: 'Ada', roles: [{ roleKey: 'payer', companies: 'all' }] }],
  };
  assert.deepEqual(told(design, id, payer), []);
  assert.deepEqual(
    told(bookingDesign(ratedShifts(false)), id, payer)[0]?.slice(0, 2),
    ['doesNotHold', 'who'],
  );
  for (const one of ['workerRecordId', 'effectiveFrom', 'rate', 'currency']) {
    const [only, ...more] = told(lacking(id, one, design), id);
    assert.deepEqual(
      [only?.[0], only?.[1], more.length],
      ['doesNotHold', 'where', 0],
      one,
    );
  }
  // A rate for a sort of work is not stated.
  const work = structuredClone(design);
  for (const op of work.operations as Row[])
    if (op.operationId === id)
      Object.assign(op.timeClock as Row, {
        by: [{ fieldId: 'x', kind: 'text' }],
      });
  assert.ok(
    checkConfig(work, ALL).findings.some(
      ({ subject }) => subject === 'operations.timeClock.by',
    ),
  );
});
