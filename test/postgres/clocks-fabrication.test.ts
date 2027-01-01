// postgres-suite: postgres-761 (estimate 120 s)
/**
 * CLOCKS-1 on PostgreSQL, a fabrication shop with other record types: steps
 * linked to a work, shifts across midnight and both nights the clocks change,
 * End the shift ends the step's clock too, and planned hours beside real ones.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, NS } from '../agent/agent-world.js';
import {
  fabricationAuthored,
  repairAuthored,
  releaseOf,
  SHIFT,
  start,
  STEP,
  STEP_PRICE,
  STEP_WORK,
  TASK_AMOUNT,
  TASK_PRICES,
  tasksWithAmount,
  WORK,
  WORK_HOURS,
  WORK_LEFT,
  WORK_STEP_PRICE,
} from '../helpers/clocks-fixture.js';
import {
  at,
  clocksWorld,
  field,
  type ClocksWorld,
} from '../helpers/clocks-world.js';
import { applied, patch } from '../helpers/line-host-fixture.js';
import { outcome } from '../helpers/time-clock-world.js';

/** FORMULAS-1: twice the hours from 2020 on: a figure that asks TODAY. */
const COUNTED = `${NS}:field.${WORK}_counted_hours`;
const counted = patch({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: `${NS}:entity.${WORK}`,
  value: {
    kind: 'derivedTotal',
    label: 'Counted hours',
    scale: 2,
    expression: {
      kind: 'conditional',
      when: {
        kind: 'compare',
        operator: 'lessThan',
        left: { kind: 'dateLiteral', value: '2020-01-01' },
        right: { kind: 'call', name: 'today', args: [] },
      },
      then: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'value', label: 'Hours on steps' },
        right: { kind: 'decimalLiteral', value: '2' },
      },
      else: { kind: 'value', label: 'Hours on steps' },
      emptyIs: 'no',
    },
  },
});
const withCounted = () => {
  const plain = fabricationAuthored();
  return { ...applied(plain, [counted]), package: plain.package };
};

let shared: Promise<ClocksWorld> | undefined;
const world = () =>
  (shared ??= clocksWorld('clocks-fabrication', releaseOf(withCounted())));
async function work({ w }: ClocksWorld, name: string, planned?: string) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${WORK}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: {
      [field(WORK, 'name')]: name,
      ...(planned && { [field(WORK, 'planned_hours')]: planned }),
    },
    relations: {},
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}
const step = async (c: ClocksWorld, on: string, name: string) => {
  const recordId = randomUUID();
  const made = await c.w.world.invoke(`${STEP}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: { [field(STEP, 'name')]: name },
    relations: { [STEP_WORK]: on },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
};

test('planned against real counts the running clock on the page: 4.00 planned, 2.75 worked, 1.25 left; ended stays 2.25', async () => {
  const c = await world();
  const { w } = c;
  const frame = await work(c, 'Frame', '4');
  const cut = await step(c, frame, 'Cut');
  const day = '2031-06-03';
  await w.clock(at(day, '08:00'));
  await w.clockIn(w.ana, STEP, cut);
  await w.clock(at(day, '10:15'));
  await c.stop(w.ana, false);
  await w.clock(at(day, '10:30'));
  await w.clockIn(w.ana, STEP, cut);
  await w.clock(at(day, '11:00'));
  const { shown, ended, record } = await c.read('manager', WORK, frame);
  assert.deepEqual([shown[WORK_HOURS], shown[WORK_LEFT]], ['2.75', '1.25']);
  assert.deepEqual(
    [ended[WORK_HOURS], ended[WORK_LEFT]],
    ['2.25', '1.75'],
    'what is billed, paid or booked counts a running clock',
  );
  assert.equal(record.runningTime![WORK_HOURS]!.clocks, 1);
  assert.deepEqual(
    [shown[COUNTED], ended[COUNTED]],
    ['5.5', '4.5'],
    'the figure with the running time takes the branch of another day',
  );
  // The shift ends the step's clock with it, at one moment.
  assert.ok(!('refused' in (await c.stop(w.ana, true))));
  assert.deepEqual(
    (await c.entryRows(w.ana)).map(({ is_day, to }) => [is_day, to]),
    [
      [true, `${day} 11:00`],
      [false, `${day} 10:15`],
      [false, `${day} 11:00`],
    ],
  );
});

test('across midnight a shift stays one, also on both nights the clocks change', async () => {
  const c = await world();
  const { w } = c;
  const gate = await work(c, 'Gate');
  const weld = await step(c, gate, 'Weld');
  for (const [day, next, before, after, hours] of [
    // 2031-11-02 has one hour twice, 2032-03-14 one hour less.
    ['2031-11-01', '2031-11-02', '-06:00', '-07:00', 9],
    ['2032-03-13', '2032-03-14', '-07:00', '-06:00', 7],
    ['2032-05-04', '2032-05-05', '-06:00', '-06:00', 8],
  ] as const) {
    await w.clock(at(day, '22:00', before));
    await w.clockIn(w.ben, STEP, weld);
    await w.clock(at(next, '00:30', before));
    await c.stop(w.ben, false);
    // After midnight the same shift runs on: no second one starts.
    await w.clockIn(w.ben, STEP, weld);
    await w.clock(at(next, '06:00', after));
    await c.stop(w.ben, true);
    assert.deepEqual(await c.days(w.ben, day), [
      [`${day} 22:00`, `${next} 06:00`],
    ]);
    const { rows } = await w.admin.query<{ day: number; jobs: number }>(
      `SELECT sum(extract(epoch FROM ended_at-started_at)) FILTER (WHERE is_day)::integer AS day,
              sum(extract(epoch FROM ended_at-started_at)) FILTER (WHERE NOT is_day)::integer AS jobs
         FROM platform.time_entry_heads WHERE tenant_id=$1 AND principal_id=$2 AND started_at>=$3`,
      [w.tenant, w.ben.principal, at(day, '22:00', before)],
    );
    assert.deepEqual(rows[0], { day: hours * 3600, jobs: hours * 3600 });
  }
  // The next evening is a new work day, and a new shift.
  await w.clock(at('2032-05-05', '22:00'));
  await w.clockIn(w.ben, STEP, weld);
  assert.equal((await c.days(w.ben, '2032-05-05')).length, 1);
  await w.clock(at('2032-05-05', '23:00'));
  await c.stop(w.ben, true);
});

test('named work has no price until somebody gives it one, and stays in its company', async () => {
  const c = await world();
  const { w } = c;
  const stairs = await work(c, 'Stairs');
  await w.clock(at('2032-06-01', '08:00'));
  const done = await c.name(w.ana, STEP, stairs, 'Grind the edges');
  const made = done.opened!.recordId;
  const { ended } = await c.read('manager', STEP, made);
  assert.equal(ended[field(STEP, 'name')], 'Grind the edges');
  assert.equal(ended[field(STEP, 'price')] ?? null, null);
  await w.clock(at('2032-06-01', '09:00'));
  await c.stop(w.ana, true);
  // A clock sent with a time of its own, or with another person's clock, is refused.
  await w.clockIn(w.ben, STEP, made);
  const theirs = (await c.entryRows(w.ben)).find(
    (one) => one.state === 'open' && !one.is_day,
  )!;
  const shift = await w.record(SHIFT, 'By hand');
  assert.equal(
    await outcome(
      w.invoke(w.ana.actor, `${SHIFT}_clock_in`, {
        recordId: shift,
        arguments: { withJob: theirs.entry_id },
      }),
    ),
    'timeClock.inputRefused',
    'a day took the moment of somebody else’s clock',
  );
  await w.clock(at('2032-06-01', '09:30'));
  await c.stop(w.ben, true);
});

test('the compiler takes a price that is worked out, and refuses it beside named work, whichever comes first', () => {
  const plain = fabricationAuthored(false);
  const compiled = (chain: Parameters<typeof applied>[1]) => {
    const authored = applied(plain, chain);
    authored.package = plain.package;
    return releaseOf(authored);
  };
  const lines = applied(repairAuthored(), [...TASK_PRICES, TASK_AMOUNT]);
  lines.package = plain.package;
  const refused =
    /fills itself in, so a .* would be charged with nobody pricing it/u;
  // Each of the designs without the choice is one the compiler takes.
  assert.ok(compiled([WORK_STEP_PRICE, STEP_PRICE]));
  assert.throws(
    () => compiled([WORK_STEP_PRICE, start(STEP, 'name'), STEP_PRICE]),
    refused,
  );
  assert.throws(() => releaseOf(lines), refused);
  assert.ok(releaseOf(tasksWithAmount()));
});

test('an application without the choice compiles without a trace of it', () => {
  const plain = JSON.stringify(fabricationAuthored(false));
  for (const word of ['startsWithJob', 'jobAtEnd', '"named"'])
    assert.ok(!plain.includes(word), word);
  void NS;
});
