// postgres-suite: postgres-250 (estimate 120 s)
/**
 * UNIT-EXCHANGE-1: a booked unit that is stock is exchanged for another one
 * inside its booking. Both units move in stock with the booking event, or
 * nothing does. The figures below are worked out by hand: each unit has its own
 * shelf (S) and its own out place (O), with one of the same item on each shelf.
 *
 *   step                      SA OA SB OB
 *   in stock                   1  0  1  0
 *   hand over A                0  1  1  0
 *   exchange A for B           1  0  0  1
 *   return B                   1  0  1  0
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { exchangeWorld } from '../helpers/unit-exchange-world.js';

const w = exchangeWorld('unit-exchange');
type Stocked = Awaited<ReturnType<typeof w.u.stockedUnit>>;

const four = async (a: Stocked, b: Stocked) => [
  ...(await w.u.sides(a)),
  ...(await w.u.sides(b)),
];
/** Every stretch of use of a booking, by unit; the newest word on each. */
const uses = async (booking: string) =>
  (
    await w.admin.query<{ unit: string; from: Date; until: Date | null }>(
      `SELECT d.record_id::text AS unit,u.effective_start AS "from",u.effective_end AS until
         FROM (SELECT DISTINCT ON (evidence_id) * FROM platform.booking_use_revisions
                WHERE booking_id=$1 AND evidence_kind='use' ORDER BY evidence_id,revision DESC) u
         JOIN platform.booking_resources d USING (resource_key)
        WHERE NOT u.voided ORDER BY u.effective_start,u.effective_end NULLS LAST`,
      [booking],
    )
  ).rows;
const out = async (a: Stocked) => {
  const v = await w.u.confirmedVisit(a.unit);
  return { v, handed: await v.handOver() };
};

test('an exchange brings the first unit back and takes the other out at one moment, in one booking; the return brings the other back', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  assert.deepEqual(await four(a, b), [1, 0, 1, 0]);
  const { v, handed } = await out(a);
  assert.deepEqual(await four(a, b), [0, 1, 1, 0]);
  const shown = await w.review(v, b.unit);
  assert.deepEqual(
    [
      shown!.from.recordId,
      shown!.to.recordId,
      shown!.goesOut!.from.recordId,
      shown!.goesOut!.to.recordId,
    ],
    [a.out, a.from, b.from, b.out],
  );
  assert.deepEqual(await four(a, b), [0, 1, 1, 0], 'the review moved stock');
  const exchanged = await w.exchange(v, b.unit, handed.revision);
  assert.deepEqual(
    [exchanged.bookingId, exchanged.state, exchanged.revision],
    [v.bookingId, 'inUse', handed.revision + 1],
  );
  assert.deepEqual(await four(a, b), [1, 0, 0, 1]);
  const during = await uses(v.bookingId);
  assert.deepEqual(
    during.map((u) => u.unit),
    [a.unit, b.unit],
  );
  assert.deepEqual(
    during[0]!.until,
    during[1]!.from,
    'no hour is lost or twice',
  );
  assert.equal(during[1]!.until, null);
  const back = await v.giveBack(exchanged.revision);
  assert.equal(back.state, 'returned');
  assert.deepEqual(await four(a, b), [1, 0, 1, 0]);
  assert.equal((await w.u.transfers(v.bookingId)).length, 8);
});

test('exchanged twice, back to the first unit, every way out has its own way back', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const { v, handed } = await out(a);
  const first = await w.exchange(v, b.unit, handed.revision);
  const second = await w.exchange(v, a.unit, first.revision);
  assert.deepEqual(await four(a, b), [0, 1, 1, 0]);
  assert.deepEqual(
    (await uses(v.bookingId)).map((u) => u.unit),
    [a.unit, b.unit, a.unit],
  );
  await v.giveBack(second.revision);
  assert.deepEqual(await four(a, b), [1, 0, 1, 0]);
});

test('the same exchange pressed twice, at once and again later, moves stock once and gives one answer', async () => {
  const [a, b, c] = [
    await w.u.stockedUnit(),
    await w.u.stockedUnit(),
    await w.u.stockedUnit(),
  ];
  const { v, handed } = await out(a);
  const key = randomUUID();
  const reviewed = (await w.review(v, b.unit))!.arguments;
  const press = () => w.exchange(v, b.unit, handed.revision, { key, reviewed });
  const [one, two] = await Promise.all([press(), press()]);
  assert.deepEqual(two, one);
  assert.deepEqual(await press(), one);
  assert.deepEqual(await four(a, b), [1, 0, 0, 1]);
  assert.equal((await w.u.transfers(v.bookingId)).length, 6);
  // Also after the booking went on: the first answer, and nothing moves.
  const next = await w.exchange(v, c.unit, one.revision);
  assert.deepEqual(await press(), one);
  assert.deepEqual(await four(b, c), [1, 0, 0, 1]);
  await v.giveBack(next.revision);
  assert.deepEqual(await press(), one);
  assert.deepEqual(await four(b, c), [1, 0, 1, 0]);
});

test('before the hand-over the booking takes the other unit and no stock moves; the hand-over then moves the other', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const v = await w.u.confirmedVisit(a.unit);
  assert.equal(await w.review(v, b.unit), null);
  const exchanged = await w.exchange(v, b.unit, v.revision);
  assert.equal(exchanged.state, 'confirmed');
  assert.deepEqual(await four(a, b), [1, 0, 1, 0]);
  assert.equal((await w.u.transfers(v.bookingId)).length, 0);
  const handed = await v.handOver(randomUUID(), exchanged.revision);
  assert.deepEqual(await four(a, b), [1, 0, 0, 1]);
  await v.giveBack(handed.revision);
  assert.deepEqual(await four(a, b), [1, 0, 1, 0]);
  // The first one is free again for the same hours.
  await w.u.confirmedVisit(a.unit);
});

test('a unit that is not in stock at its place is not handed out, also when the first one comes back to that very place', async () => {
  const a = await w.u.stockedUnit();
  // The other unit names the same two places, and nothing of it is there.
  const other = await w.u.unitOf(a.from, a.out);
  const { v, handed } = await out(a);
  await assert.rejects(w.exchange(v, other, handed.revision), {
    code: 'INVENTORY_STOCK_NEGATIVE',
  });
  assert.deepEqual(await w.u.sides(a), [0, 1]);
  assert.deepEqual(await w.u.booked(v.bookingId), {
    state: 'inUse',
    revision: handed.revision,
  });
  assert.equal((await w.u.transfers(v.bookingId)).length, 2);
});

test('a unit somebody else booked for part of the time left is refused; nothing moves', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const { v, handed } = await out(a);
  const theirs = await w.u.confirmedVisit(b.unit);
  await assert.rejects(w.exchange(v, b.unit, handed.revision), {
    message: 'booking.noLongerAvailable',
  });
  assert.deepEqual(await four(a, b), [0, 1, 1, 0]);
  await theirs.press('cancel', {
    bookingId: theirs.bookingId,
    bookingRevision: theirs.revision,
    reason: null,
  });
  await w.exchange(v, b.unit, handed.revision);
  assert.deepEqual(await four(a, b), [1, 0, 0, 1]);
});

test('two rentals reach for the same unit at once: one gets it whole, the other keeps what it had', async () => {
  for (let round = 0; round < 5; round++) {
    const [a, b, c] = [
      await w.u.stockedUnit(),
      await w.u.stockedUnit(),
      await w.u.stockedUnit(),
    ];
    const [one, two] = [await out(a), await out(b)];
    const settled = await Promise.allSettled([
      w.exchange(one.v, c.unit, one.handed.revision),
      w.exchange(two.v, c.unit, two.handed.revision),
    ]);
    const won = settled.findIndex((r) => r.status === 'fulfilled');
    assert.equal(
      settled.filter((r) => r.status === 'fulfilled').length,
      1,
      JSON.stringify(
        settled.map((r) => (r as { reason?: Error }).reason?.message),
      ),
    );
    const refusal = (settled[1 - won] as PromiseRejectedResult).reason as Error;
    assert.match(
      refusal.message,
      /^booking\.(?:noLongerAvailable|capacityTaken|tryAgain)$/u,
    );
    const [winner, loser] = won === 0 ? [a, b] : [b, a];
    assert.deepEqual(await w.u.sides(winner), [1, 0]);
    assert.deepEqual(await w.u.sides(loser), [0, 1]);
    assert.deepEqual(await w.u.sides(c), [0, 1]);
  }
});

test('two people exchange the unit of one booking at once: one exchange stands', async () => {
  const [a, b, c] = [
    await w.u.stockedUnit(),
    await w.u.stockedUnit(),
    await w.u.stockedUnit(),
  ];
  const { v, handed } = await out(a);
  const settled = await Promise.allSettled([
    w.exchange(v, b.unit, handed.revision),
    w.exchange(v, c.unit, handed.revision),
  ]);
  assert.equal(settled.filter((r) => r.status === 'fulfilled').length, 1);
  const out1 = (await w.u.sides(b))[1]! + (await w.u.sides(c))[1]!;
  assert.deepEqual([...(await w.u.sides(a)), out1], [1, 0, 1]);
});

test('what was reviewed is what moves: an unreviewed or changed one is refused, and the first unit goes back to where it left from', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const { v, handed } = await out(a);
  await assert.rejects(
    w.exchange(v, b.unit, handed.revision, { reviewed: null }),
    { message: 'booking.stockReviewRequired' },
  );
  const reviewed = (await w.review(v, b.unit))!.arguments;
  await assert.rejects(
    w.exchange(v, b.unit, handed.revision, {
      reviewed: { ...reviewed, stockOutFrom: a.from },
    }),
    { message: 'booking.stockReviewChanged' },
  );
  assert.deepEqual(await four(a, b), [0, 1, 1, 0]);
  // Itself is no exchange.
  await assert.rejects(w.exchange(v, a.unit, handed.revision), {
    message: 'booking.invalidSwap',
  });
});

test('the right is its own: somebody with every permission but this one is refused, and nothing changes', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const { v, handed } = await out(a);
  await assert.rejects(
    w.exchange(v, b.unit, handed.revision, { actor: 'buyer' }),
    { code: 'SEMANTIC_OPERATION_POLICY_DENIED' },
  );
  assert.deepEqual(await four(a, b), [0, 1, 1, 0]);
});

test('only the unit that is out now is held at its out place; the one given back is free to take', async () => {
  const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
  const { v, handed } = await out(a);
  await w.exchange(v, b.unit, handed.revision);
  const { rows } = await w.admin.query<{ place: string; out: boolean }>(
    `SELECT h.location_id::text AS place,h.is_out AS out
       FROM platform.active_release_pointers p CROSS JOIN LATERAL
         north_star_internal.booking_stock_held(p.tenant_id,p.environment_id,p.release_id,
           (SELECT company_id FROM platform.booking_resources WHERE record_id=$1),NULL,NULL) h
      WHERE h.record_id=ANY($2)`,
    [a.unit, [a.unit, b.unit]],
  );
  assert.deepEqual(rows, [{ place: b.out, out: true }]);
});
