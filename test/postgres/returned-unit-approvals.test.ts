// postgres-suite: postgres-241 (estimate 342 s)
/**
 * GREEN-TAG-1 (review round 2) on the configured company, without a browser,
 * where the owner asks for approvals: extra work approved at 100 is never set
 * to 1,000 afterwards, also not while the job is open for editing in a later
 * stage; and a Return whose first move waits for an approval says so, and
 * goes through once somebody gave it.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { edgesRelease } from '../helpers/booking-edges-world.js';
import {
  composeApprovals,
  EXTRA_WORK,
} from '../helpers/returned-unit-setup.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';
import type { ThreeInOne } from '../helpers/three-in-one-setup.js';

/** The design with both, as its owner would first draft it; refused, he takes
 * the editing in a later stage away. */
const SENTENCE =
  'so Jobs cannot have both editing while it is “Unit in repair” and the approval of “Agree” on its Extra work: take one of the two away.';
let refused = false;
function design(): ThreeInOne {
  try {
    return composeApprovals(true);
  } catch (error) {
    if (!(error as Error).message.includes(SENTENCE)) throw error;
    refused = true;
    return composeApprovals(false);
  }
}
let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () =>
  (opened ??= returnedUnitWorld(
    'returned-unit-approvals',
    edgesRelease([], undefined, undefined, design()),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const answerOf = (run: Promise<unknown>) =>
  run.then(
    () => 'accepted',
    (error: unknown) => (error as Error).message,
  );

test('extra work approved at 100 while the unit is in repair is not set to 1,000 afterwards', async () => {
  const w = await shared();
  const { world, TYPES } = w;
  const make = await w.setting('X1');
  const { recordId: unit } = await make.unit('Loader X1');
  const { recordId: job } = await make.job('Job X1', unit);
  const line = await world.create(
    EXTRA_WORK,
    { line_number: '1', work: 'Weld the frame', agreed_charge: '100' },
    { parent: job },
  );
  await w.move(TYPES.job, job, 'open');
  await w.approved(TYPES.unit, unit, 'send_to_repair');
  await w.confirm(
    TYPES.job,
    'take_unit_in',
    await w.review(TYPES.job, job, 'take_unit_in'),
  );
  assert.equal(await w.state(TYPES.job, job), 'unit_in_repair');
  await w.approved(EXTRA_WORK, line.recordId, 'agree');
  await w.move(EXTRA_WORK, line.recordId, 'agree');
  assert.equal(await w.state(EXTRA_WORK, line.recordId), 'agreed');
  const charge = 'northstar.app:field.' + EXTRA_WORK + '_agreed_charge';
  const read = async () => world.read(EXTRA_WORK, line.recordId);
  const edited = await answerOf(
    world.invoke(`${EXTRA_WORK}_update`, {
      recordId: line.recordId,
      expectedRevision: (await read()).revision,
      patch: { [charge]: '1000' },
    }),
  );
  assert.equal(
    Number((await read()).values[charge]),
    100,
    'extra work approved at 100 was set to 1,000 and the approval stands',
  );
  assert.notEqual(edited, 'accepted');
  assert.ok(refused, 'the owner could have both');
});

test('a return whose first move waits for an approval says so, and is recorded once it is given', async () => {
  const w = await shared();
  const { TYPES, CHECK } = w;
  const make = await w.setting('X2');
  const kind = await w.kind('Kind X2', [['Brakes hold', true]]);
  const { recordId: unit } = await make.unit('Loader X2', { kind });
  const { rental, booking } = await w.rentOut(make, unit, 'Rental X2');
  const start =
    'Return Fleet unit was not recorded, because it also opens a Unit checks record and that was refused.';
  const back = () => w.press(rental, 'return', booking);
  assert.equal(
    await answerOf(back()),
    `${start} The record it links to needs an approval for “Send to repair” first, and none covers it as it is now. Ask for that approval on that record, then do this again. Nothing was changed.`,
  );
  // A right that is missing as well is what the person needs first.
  assert.equal(
    await w.without(`${TYPES.unit}_action_send_to_repair`, () =>
      answerOf(back()),
    ),
    `${start} You need permission for “Send to repair” on the record it links to. Nothing was changed.`,
  );
  assert.equal(await w.state(TYPES.unit, unit), 'available');
  assert.equal((await w.named(CHECK, 'Rental X2')).length, 0);
  await w.approved(TYPES.unit, unit, 'send_to_repair');
  const { opened: check } = await back();
  assert.equal(await w.state(CHECK, check!), 'being_checked');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
});
