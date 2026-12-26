// postgres-suite: postgres-594 (estimate 260 s)
/**
 * SELL-HOME-1 in a repair shop: a unit goes to repair only while nothing has
 * it. The Task page, the list of approvals and the assistant say who has it
 * before the yes, as the page of the action does.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { recordApprovalWarnings } from '../../apps/web/src/surface-runtime.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  edgesRelease,
  edgesWorld,
  op,
  pageOf,
} from '../helpers/booking-edges-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';
import { utcDay } from '../helpers/one-day.js';

/** Wider than the warning this company has on the action, and in its place. */
const RULE = {
  kind: 'guardMove',
  entity: `${NS}:entity.${TYPES.unit}`,
  action: 'Send to repair',
  requires: { kind: 'notBooked', nobodyHas: true },
} as unknown as CustomizationPatch;
let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld('sell-home-doors', edgesRelease([RULE])));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const at = (days: number) => `${utcDay(days)}T09:00`;

test('a Task and the list of approvals say the refusal before the yes', async () => {
  const w = await shared();
  const make = await w.setting('D1');
  const unit = (await make.unit('Loader D1')).recordId;
  const review = async () => {
    const page = pageOf(w.world, TYPES.unit, unit);
    await page.post('repair_task');
    return page.post('repair_task', { taskStage: 'prepare' });
  };
  const asked = () =>
    w.world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => [
        ...(await recordApprovalWarnings(
          view,
          [
            {
              approvalId: 'one',
              kind: 'move',
              status: 'PENDING',
              recordId: unit,
              recordType: `${NS}:entity.${TYPES.unit}`,
              companyId: COMPANY,
              operationId: op(`${TYPES.unit}_action_send_to_repair`),
              requestedBy: 'x',
              input: null,
              decidedBy: null,
              decisionReason: null,
            },
          ],
          w.world.runtime.operationGateway,
        )),
      ],
    );
  assert.match(await review(), /data-task-prepared/u);
  assert.deepEqual(await asked(), []);
  const rental = await w.agreedRental(make, 'Rental D1', at(5), at(7));
  await w.book(rental, unit, at(5), at(7));
  const why = `Loader D1 is not free: Rental orders Rental D1, confirmed, ${at(5).replace('T', ' ')} to ${at(7).replace('T', ' ')}. Return it, or finish or cancel that first.`;
  const page = await review();
  assert.ok(page.includes(why), page);
  assert.match(page, /data-task-review-refusal/u);
  assert.doesNotMatch(page, /data-task-prepared/u);
  assert.deepEqual(await asked(), [
    ['one', `Send to repair is not possible now. ${why} Nothing was changed.`],
  ]);
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('a repair takes a free unit by its own step, and is not refused for having it', async () => {
  const w = await shared();
  const make = await w.setting('D2');
  const unit = (await make.unit('Loader D2')).recordId;
  const job = (await make.job('Job D2', unit)).recordId;
  await w.move(TYPES.job, job, 'open');
  const reviewed = await w.review(TYPES.job, job, 'take_unit_in');
  await w.confirm(TYPES.job, 'take_unit_in', reviewed);
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
});

test('a unit booked from now, with no hour typed, is refused with its times', async () => {
  const w = await shared();
  const make = await w.setting('D3');
  const unit = (await make.unit('Loader D3')).recordId;
  const until = at(2);
  const rental = await w.agreedRental(
    make,
    'Rental D3',
    new Date(Date.now() - 60_000).toISOString().slice(0, 16),
    until,
  );
  await w.world.invoke(`${TYPES.rental}_unit_hold`, {
    recordId: rental,
    expectedRevision: (await w.world.read(TYPES.rental, rental)).revision,
    arguments: {
      resourceId: unit,
      quantity: '1',
      interval: { kind: 'now', end: until },
    },
  });
  // The state writer asks it in the role records are written in.
  await assert.rejects(
    w.move(TYPES.unit, unit, 'send_to_repair'),
    /Loader D3 is not free: Rental orders Rental D3, held, \d{4}-\d\d-\d\d \d\d:\d\d to \d{4}-\d\d-\d\d 09:00\./u,
  );
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});
