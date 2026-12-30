// postgres-suite: postgres-282 (estimate 374 s)
/**
 * HIRE-CORRECT-1, slice 2, at the edges: an exchanged unit, books that are
 * closed, a door that forgets the stock, another company, and stock that is no
 * longer there. Each unit has its own shelf (S) and its own out place (O).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { bookedStockRead } from '../../packages/postgres-provider/src/booked-stock-read.js';
import { COMPANY, NS, seededId } from '../agent/agent-world.js';
import { NAMES, openingStock, salesOrder } from '../agent/arrange.js';
import { bookingEngineAlone } from '../helpers/booking-engine-alone.js';
import { corrector } from '../helpers/hire-correct-world.js';
import { exchangeWorld } from '../helpers/unit-exchange-world.js';

const w = exchangeWorld('hire-corrections-edges', { corrections: true });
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
  // It was in stock a second before it went out, on a fast machine too.
  await wait(1200);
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

test('the available count beside an order’s promise follows every step: what a correction leaves is what the same state is without one', async () => {
  const name = randomUUID().slice(0, 6);
  const [from, out] = [
    await w.u.location(`Yard ${name}`),
    await w.u.location(`Out ${name}`),
  ];
  const unit = await w.u.unitOf(from, out);
  await openingStock(w.world, w.u.item, from, '3');
  const sale = await salesOrder(w.world, seededId(NAMES.lethbridge), [
    { item: w.u.item, quantity: '1', price: '25.00' },
  ]);
  const { recordId: promise } = await w.world.create(
    'reservation',
    {
      item_id: w.u.item,
      location_id: from,
      number: `RSV-${name}`,
      quantity: '1',
      reason: 'Arranged',
      state: `${NS}:option.reservation_state_draft`,
      unit_id: 'EA',
    },
    { order_line: sale.lines[0]! },
  );
  await w.world.invoke('reservation_reserve', {
    recordId: promise,
    expectedRevision: (await w.world.read('reservation', promise)).revision,
  });
  /** On hand, booked, promised and available, on the shelf and out, for each
   * place where a booking holds something. */
  const counts = async () => {
    const stock = await w.world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        bookedStockRead(w.world.runtime.queryGateway)(view, COMPANY, w.u.item),
    );
    assert.ok(stock?.status === 'ready', JSON.stringify(stock));
    return [`Yard ${name}`, `Out ${name}`].map((place) => {
      const row = stock.rows.find((r) => r.place.includes(place));
      return row
        ? [row.onHand, row.booked, row.reserved, row.free].join(' ')
        : 'none';
    });
  };
  const { last, correct } = pressing();
  const v = await w.u.confirmedVisit(unit);
  const held = await counts();
  assert.equal(held[0], '3 1 1 1');
  const first = await v.handOver();
  const away = await counts();
  // Nothing on that shelf is booked now, so the page has no row for it.
  assert.deepEqual(away, ['none', '1 1 0 0']);
  await correct(v.visit, { takeBack: true });
  assert.deepEqual(await counts(), held, 'taken back, it is not on its shelf');
  await wait(1200);
  const { revision } = await w.u.booked(first.bookingId);
  const again = await v.handOver(randomUUID(), revision);
  assert.deepEqual(await counts(), away);
  await wait(1200);
  await v.giveBack(again.revision);
  const home = await counts();
  assert.deepEqual(home, ['none', 'none']);
  await correct(v.visit, { takeBack: true });
  assert.deepEqual(await counts(), away, 'its return was taken back');
  await v.giveBack((await last(v.visit)).revision);
  assert.deepEqual(await counts(), home);
});

test('out before its role moved stock, taken back, and handed over now: that hand-over needs its stock like any other', async () => {
  const a = await w.u.stockedUnit();
  const { correct } = pressing();
  const v = await w.u.confirmedVisit(a.unit);
  const { bookingId } = await v.handOver();
  // As a unit that left before the link: its transfer is not known.
  const client = await w.admin.connect();
  try {
    await client.query('SET session_replication_role = replica');
    await client.query(
      "DELETE FROM platform.inventory_document_grants WHERE reviewed#>>'{custody,bookingId}'=$1",
      [bookingId],
    );
    await client.query('RESET session_replication_role');
    await correct(v.visit, { takeBack: true });
    const { state, revision } = await w.u.booked(bookingId);
    assert.equal(state, 'confirmed');
    await bookingEngineAlone(
      w,
      client,
      v,
      `${NS}:operation.custom_visit_rental_start`,
      { bookingRevision: revision, expectedRevision: revision },
    );
    await assert.rejects(client.query('COMMIT'), {
      message: 'booking.stockTransferRequired',
    });
    assert.equal((await w.u.booked(bookingId)).revision, revision);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('the booking of another company’s record is not put right: refused, and nothing moves', async () => {
  const a = await w.u.stockedUnit();
  const { last, correct } = pressing();
  const v = await w.u.confirmedVisit(a.unit);
  await v.handOver();
  const before = await last(v.visit);
  const belongsTo = async (company: string) => {
    const client = await w.admin.connect();
    try {
      await client.query('SET session_replication_role = replica');
      await client.query(
        `UPDATE ${w.u.table('custom_visit')} SET legal_entity_id=$2 WHERE record_id=$1`,
        [v.visit, company],
      );
      await client.query('RESET session_replication_role');
    } finally {
      client.release();
    }
  };
  const { revision } = await w.world.read('custom_visit', v.visit);
  await belongsTo(randomUUID());
  try {
    assert.notEqual(
      await refused(
        w.world.invoke('custom_visit_rental_correct', {
          recordId: v.visit,
          expectedRevision: revision,
          arguments: {
            bookingId: before.bookingId,
            bookingRevision: before.revision,
            evidenceId: before.evidenceId,
            evidenceRevision: before.evidenceRevision,
            reason: 'Another company',
            takeBack: true,
          },
        }),
      ),
      'done',
    );
  } finally {
    await belongsTo(COMPANY);
  }
  assert.equal((await last(v.visit)).revision, before.revision);
  assert.deepEqual(await w.u.sides(a), [0, 1]);
  await correct(v.visit, { takeBack: true });
  assert.deepEqual(await w.u.sides(a), [1, 0]);
});
