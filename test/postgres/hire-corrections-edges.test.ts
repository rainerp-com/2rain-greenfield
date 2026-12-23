// postgres-suite: postgres-306 (estimate 200 s)
/**
 * HIRE-CORRECT-1, slice 2, at the edges: an exchanged unit, books that are
 * closed, a door that forgets the stock, another company, and stock that is no
 * longer there. Each unit has its own shelf (S) and its own out place (O).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import { COMPANY, NS } from '../agent/agent-world.js';
import { bookingEngineAlone } from '../helpers/booking-engine-alone.js';
import { corrector } from '../helpers/hire-correct-world.js';
import { exchangeWorld } from '../helpers/unit-exchange-world.js';

// Its company also keeps its stock in the books.
const w = exchangeWorld('hire-corrections-edges', {
  books: true,
  corrections: true,
});
type Stocked = Awaited<ReturnType<typeof w.u.stockedUnit>>;
const pressing = () => corrector(w.world, 'custom_visit', 'rental');
const refused = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: unknown) => String((error as Error).message),
  );
const both = async (a: Stocked, b: Stocked) => [
  ...(await w.u.sides(a)),
  ...(await w.u.sides(b)),
];
const moment = (value: string, seconds: number) =>
  new Date(Date.parse(value) + seconds * 1000).toISOString();
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('after an exchange only the other unit’s return can be put right; the exchange itself is refused, and stock stays whole', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const { last, correct } = pressing();
  const v = await w.u.confirmedVisit(a.unit);
  const out = await v.handOver();
  await wait(1200);
  const other = await w.exchange(v, b.unit, out.revision);
  assert.deepEqual(await both(a, b), [1, 0, 0, 1]);
  const now = await last(v.visit);
  for (const what of [
    { takeBack: true },
    { start: moment(now.handedOver, -1) },
  ] as const)
    assert.match(
      await refused(correct(v.visit, what)),
      /booking\.correctionNotLast/u,
    );
  await wait(1200);
  await v.giveBack(other.revision);
  assert.deepEqual(await both(a, b), [1, 0, 1, 0]);
  await correct(v.visit, { takeBack: true });
  assert.deepEqual(await both(a, b), [1, 0, 0, 1]);
  const again = await last(v.visit);
  assert.deepEqual([again.state, again.resourceId], ['inUse', b.unit]);
  await v.giveBack(again.revision);
  assert.deepEqual(await both(a, b), [1, 0, 1, 0]);
});

test('in a period whose books are closed nothing is put right: neither the booking nor stock moves', async () => {
  const a = await w.u.stockedUnit();
  const { last, correct } = pressing();
  const v = await w.u.confirmedVisit(a.unit);
  await v.handOver();
  const now = await last(v.visit);
  const lock = w.u.storage.entities.find((e) =>
    e.entityId.endsWith(':entity.inventory_period_lock'),
  )!;
  const close = (at: string | null) =>
    w.admin.query(
      `UPDATE ${w.u.table('inventory_period_lock')} SET ${pg.escapeIdentifier(lock.periodLock!.closedThroughColumn)}=$1 WHERE legal_entity_id=$2`,
      [at, COMPANY],
    );
  assert.equal((await close(moment(now.handedOver, 1))).rowCount, 1);
  try {
    for (const what of [
      { takeBack: true },
      { start: moment(now.handedOver, -1) },
    ] as const)
      assert.match(
        await refused(correct(v.visit, what)),
        /booking\.correctionPeriodClosed/u,
      );
  } finally {
    await close(null);
  }
  assert.deepEqual(
    [(await last(v.visit)).revision, await w.u.sides(a)],
    [now.revision, [0, 1]],
  );
  await correct(v.visit, { takeBack: true });
  assert.deepEqual(await w.u.sides(a), [1, 0]);
});

test('no other door puts a booking right without its stock: each correction alone is refused at commit, whole', async () => {
  const a = await w.u.stockedUnit();
  const { last } = pressing();
  const v = await w.u.confirmedVisit(a.unit);
  const out = await v.handOver();
  await wait(1200);
  const alone = async (what: Record<string, unknown>) => {
    const now = await last(v.visit);
    const client = await w.admin.connect();
    try {
      await bookingEngineAlone(
        w,
        client,
        v,
        `${NS}:operation.custom_visit_rental_correct`,
        {
          bookingRevision: now.revision,
          expectedRevision: now.revision,
          evidenceId: now.evidenceId,
          evidenceRevision: now.evidenceRevision,
          reason: 'Alone',
          ...what,
        },
      );
      await assert.rejects(
        client.query('COMMIT'),
        { message: 'booking.stockTransferRequired' },
        `${Object.keys(what).join()} without its stock was committed`,
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    assert.equal((await last(v.visit)).revision, now.revision);
  };
  const { handedOver } = await last(v.visit);
  await alone({ takeBack: true });
  await alone({ start: moment(handedOver, -1) });
  await v.giveBack(out.revision);
  const { returned } = await last(v.visit);
  await alone({ takeBack: true });
  await alone({ end: moment(returned!, -1) });
  assert.deepEqual(await w.u.sides(a), [1, 0]);
});

test('without the right to correct it is refused, and nobody reaches the booking of another record', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const { last, correct } = pressing();
  const v = await w.u.confirmedVisit(a.unit);
  await v.handOver();
  const other = await w.u.confirmedVisit(b.unit);
  await other.handOver();
  const held = `${NS}:permission.custom_visit_booking_steward`;
  const taken = await w.admin.query(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
    [held],
  );
  assert.ok(taken.rowCount, `nobody held ${held}`);
  try {
    assert.notEqual(
      await refused(correct(v.visit, { takeBack: true })),
      'done',
    );
  } finally {
    await w.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
      [held],
    );
  }
  const [mine, theirs] = [await last(v.visit), await last(other.visit)];
  assert.notEqual(
    await refused(
      w.world.invoke('custom_visit_rental_correct', {
        recordId: v.visit,
        expectedRevision: (await w.world.read('custom_visit', v.visit))
          .revision,
        arguments: {
          bookingId: theirs.bookingId,
          bookingRevision: theirs.revision,
          evidenceId: theirs.evidenceId,
          evidenceRevision: theirs.evidenceRevision,
          reason: 'Not mine',
          takeBack: true,
        },
      }),
    ),
    'done',
  );
  assert.deepEqual(
    [(await last(v.visit)).revision, (await last(other.visit)).revision],
    [mine.revision, theirs.revision],
  );
  assert.deepEqual(await both(a, b), [0, 1, 0, 1]);
});
