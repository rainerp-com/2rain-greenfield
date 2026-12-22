// postgres-suite: postgres-209 (estimate 170 s)
/**
 * BOOKING-EDGES-1 (N8, N3, C2) on the configured company: a move refused or
 * warned because of the state of a linked record or a waiting booking, the
 * hours a booking takes from the order's own dates, and the sentence for a
 * code that is used already.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { validationRefusalForOperation } from '../../apps/web/src/validation-refusal.js';
import { NS } from '../agent/agent-world.js';
import { edgesWorld, op } from '../helpers/booking-edges-world.js';

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () => (opened ??= edgesWorld('booking-edges-moves'));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
const DAY = 86_400_000;
const at = (days: number) =>
  `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}T09:00`;

test('a job whose unit is in repair does not close; one without a unit does', async () => {
  const w = await shared();
  const { job: jobs, unit: units } = w.TYPES;
  const make = await w.setting('M1');
  const unit = (await make.unit('Loader M1')).recordId;
  const job = (await make.job('Job M1', unit)).recordId;
  await w.move(jobs, job, 'open');
  await w.move(units, unit, 'send_to_repair');
  const refused = await refusal(w.move(jobs, job, 'close'));
  assert.equal(
    await w.state(jobs, job),
    'open',
    'the job closed while its unit is in repair',
  );
  assert.equal(
    refused?.code,
    'MODULE_TRANSITION_GUARD_REFUSED',
    String(refused),
  );
  assert.equal(
    refused.message,
    'Close is not possible now. Fleet units Loader M1 is In repair, not Available. Nothing was changed.',
  );
  await w.move(units, unit, 'back_in_service');
  await w.move(jobs, job, 'close');
  assert.equal(await w.state(jobs, job), 'closed');
  const plain = (await make.job('Job M1 plain')).recordId;
  await w.move(jobs, plain, 'open');
  await w.move(jobs, plain, 'close');
  assert.equal(await w.state(jobs, plain), 'closed');
});

test('sending a booked unit to repair says who waits, on the unit and through the job, and goes ahead', async () => {
  const w = await shared();
  const make = await w.setting('M2');
  const unit = (await make.unit('Loader M2')).recordId;
  const job = (await make.job('Job M2', unit)).recordId;
  await w.move(w.TYPES.job, job, 'open');
  const warnings = (type: string, id: string, action: string) =>
    w.warnings(type, id, action);
  assert.deepEqual(await warnings(w.TYPES.unit, unit, 'send_to_repair'), []);
  const [starts, ends] = [at(5), at(7)];
  const rental = await w.agreedRental(make, 'Rental M2', starts, ends);
  await w.book(rental, unit, starts, ends);
  const waits = `Loader M2 is booked: Rental orders Rental M2, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}.`;
  assert.deepEqual(await warnings(w.TYPES.unit, unit, 'send_to_repair'), [
    waits,
  ]);
  // The job's own press moves the unit too, so it says the same.
  assert.deepEqual(await warnings(w.TYPES.job, job, 'take_unit_in'), [waits]);
  await w.move(w.TYPES.unit, unit, 'send_to_repair');
  assert.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
});

test('who booked it is named only to a person who may read that record', async () => {
  const w = await shared();
  const make = await w.setting('M4');
  const unit = (await make.unit('Loader M4')).recordId;
  const [starts, ends] = [at(5), at(7)];
  const rental = await w.agreedRental(make, 'Rental M4', starts, ends);
  await w.book(rental, unit, starts, ends);
  const taken = () =>
    w.takenOf(
      unit,
      new Date(Date.now() + 4 * DAY).toISOString(),
      new Date(Date.now() + 8 * DAY).toISOString(),
    );
  assert.equal((await taken())[0]?.by?.recordId, rental);
  await w.without(`${w.TYPES.rental}_read`, async () => {
    assert.deepEqual(
      await w.warnings(w.TYPES.unit, unit, 'send_to_repair'),
      ['Loader M4 is booked. You cannot see which record booked it.'],
      'another customer’s record was named in the warning',
    );
    const [booking] = await taken();
    assert.equal(
      booking?.by,
      null,
      'another customer’s record was named in the list',
    );
  });
});

test('a code used already is named by its field', async () => {
  const w = await shared();
  await w.item('SKU-M3');
  const error = await refusal(w.item('SKU-M3'));
  assert.equal(error?.code, 'MODULE_UNIQUE_VIOLATION', String(error));
  assert.equal(
    error.message,
    '"SKU" already has this value on another record, which may be archived. Enter a different one.',
  );
  const shown = await w.world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      Promise.resolve(
        validationRefusalForOperation(view, op('item_create'), error),
      ),
  );
  assert.deepEqual(shown?.fieldAnchors, [`${NS}:field.item_sku`]);
});
