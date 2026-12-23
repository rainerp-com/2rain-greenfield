// postgres-suite: postgres-298 (estimate 200 s)
/**
 * BATCH-262, GREEN-TAG-1 with SERVICE-DUE-1: a step would open a job for a
 * unit whose last job is still open. No second job is made, and the open one
 * has the unit from the moment the check lets it go: a unit in repair is never
 * without the record that says so. Where another record has the unit too, it
 * stays with that one, and the page says so before the yes.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { NS } from '../agent/agent-world.js';
import { holds } from '../helpers/booking-edges-exchange.js';
import { edgesRelease } from '../helpers/booking-edges-world.js';
import { composeSecondStop } from '../helpers/returned-unit-setup.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const entity = (type: string) => `${NS}:entity.${type}`;
/** A unit is looked at once a year; closing a job on it is that look. */
const YEARLY = [
  ...(
    [
      [TYPES.unit, 'Last looked at'],
      [TYPES.job, 'Looked at on'],
    ] as const
  ).map(([type, label]) => ({
    kind: 'addField',
    entity: entity(type),
    field: { label, type: 'date', required: false },
  })),
  {
    kind: 'declareDue',
    entity: entity(TYPES.unit),
    followUp: `${NS}:relation.${TYPES.job}_fleet_unit`,
    label: 'Yearly look',
    every: '365',
    unit: 'day',
    soonDays: '30',
    doneStates: [`${NS}:state.${TYPES.job}_closed`],
    doneDay: `${NS}:field.${TYPES.job}_looked_at_on`,
    startDay: `${NS}:field.${TYPES.unit}_last_looked_at`,
  },
] as unknown as CustomizationPatch[];

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () =>
  (opened ??= returnedUnitWorld(
    'open-already-takes-over',
    edgesRelease(YEARLY, undefined, undefined, composeSecondStop()),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});

/** A returned unit in its check, and a job on it that was open before. */
async function openBefore(code: string) {
  const w = await shared();
  const make = await w.setting(code);
  const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
  const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
  const name = `Rental ${code}`;
  const { rental, booking } = await w.rentOut(make, unit, name);
  const job = (await make.job(`Job ${code}`, unit)).recordId;
  const { opened: check } = await w.press(rental, 'return', booking);
  assert.ok(check);
  return {
    w,
    make,
    unit,
    job,
    check,
    has: async () =>
      (await holds(w, unit)).filter((row) => !row.until).map((r) => r.holder),
    jobs: async () =>
      (await w.world.list(`${NS}:query.${TYPES.job}_list`)).length,
    byHand: () =>
      w.move(TYPES.unit, unit, 'back_in_service').then(
        () => null,
        (error: unknown) => (error as Error).message,
      ),
  };
}

test('a job that is open already has the unit from the moment the check lets it go, and no second one is made', async () => {
  const one = await openBefore('A1');
  const { w, unit, job, check } = one;
  assert.deepEqual(await one.has(), [check]);
  const before = await one.jobs();
  assert.deepEqual(await w.warnings(w.CHECK, check, 'hand_to_the_workshop'), [
    'It opens no other Jobs record: Jobs Job A1 is open already.',
    'That Jobs record then has Fleet units Loader A1, and this record no longer has it.',
  ]);
  const result = await w.move(w.CHECK, check, 'hand_to_the_workshop');
  assert.equal(result.opened?.recordId, job, 'the step names the open job');
  assert.equal(await one.jobs(), before, 'a second job was made');
  assert.deepEqual(
    await one.has(),
    [job],
    'a unit in repair is held by nobody',
  );
  const [was, is] = (await holds(w, unit)).slice(-2);
  assert.equal(was!.until, is!.from, 'the unit was nobody’s for a moment');
  assert.match((await one.byHand()) ?? 'freed', /Jobs Job A1 still holds it/u);
  // Its own work ends it, as with a job the step had opened.
  await w.move(TYPES.job, job, 'open');
  await w.move(TYPES.job, job, 'give_up');
  assert.deepEqual(await one.has(), []);
  assert.equal(await one.byHand(), null);
});

test('where another record has the unit too, the open job does not take it, and the page says who has it', async () => {
  const one = await openBefore('A2');
  const { w, unit, check } = one;
  const second = (
    await w.world.create(
      w.CHECK,
      { name: 'Second check A2', currency: 'CAD' },
      { fleet_unit: unit },
    )
  ).recordId;
  await w.confirm(
    w.CHECK,
    'start_check',
    await w.review(w.CHECK, second, 'start_check'),
  );
  assert.deepEqual((await one.has()).sort(), [check, second].sort());
  const [, said] = await w.warnings(w.CHECK, check, 'hand_to_the_workshop');
  assert.match(
    said ?? '',
    /^This record no longer has Fleet units Loader A2, and the Jobs record that is open already does not take it\..*Second check A2/u,
  );
  await w.move(w.CHECK, check, 'hand_to_the_workshop');
  assert.deepEqual(
    await one.has(),
    [second],
    'the open job took a unit another record has',
  );
});
