// postgres-suite: postgres-182 (estimate 200 s)
/**
 * DELIVER-UNIT-1: completing a delivery also hands over the unit its booking
 * has, and that unit is stock: the job, the hire and the stock move in one
 * commit, or none of them. The same for the pickup that brings it back.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';

import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { deliveredUnitRelease } from '../helpers/delivered-unit-fixture.js';
import {
  jobsWorld,
  refusedBy,
  type JobsWorld,
} from '../helpers/delivered-unit-world.js';
import { MOVE_PERMISSION, UNIT_LINKS } from '../helpers/unit-stock-fixture.js';
import { statusValue } from '../helpers/booking-rule-fixture.js';
import {
  unitStockWorld,
  type UnitStockWorld,
} from '../helpers/unit-stock-world.js';

const ROUNDS = 10;
let world!: AgentWorld;
let admin!: pg.Pool;
let u!: UnitStockWorld;
let j!: JobsWorld;
let finish!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('delivered-unit', async (worlds) => {
      const own = await worlds.fresh('delivered-unit', deliveredUnitRelease());
      world = own;
      admin = new pg.Pool({ connectionString: own.databaseUrl });
      try {
        u = await unitStockWorld(own, admin);
        j = jobsWorld(own, admin);
        ready();
        await new Promise<void>((done) => (finish = done));
      } finally {
        await admin.end();
        await own.close();
      }
    }).catch(failed);
  });
});
after(async () => {
  finish?.();
  await running;
});

/** A unit in stock, booked and confirmed for now, and the job to deliver it. */
async function ready() {
  const s = await u.stockedUnit();
  const v = await u.confirmedVisit(s.unit);
  return { s, v, delivery: await j.job('delivery', v.visit) };
}
/** Nothing of a refused press stays. */
async function refusedWhole(
  run: () => Promise<unknown>,
  expected: Parameters<typeof assert.rejects>[1],
  why: string,
) {
  const before = await j.written();
  await assert.rejects(run(), expected as never, why);
  assert.deepEqual(await j.written(), before, `${why}: something stayed`);
}

test('one confirmation completes the delivery, puts the hire out and moves exactly one unit; the pickup brings it back', async () => {
  const { s, v, delivery } = await ready();
  const prepared = await delivery.review();
  const [line] = prepared.review.lines;
  assert.equal(line!.outcome, 'handOver');
  assert.equal(line!.resourceRecordId, s.unit);
  assert.deepEqual(
    [
      line!.stock!.quantity,
      line!.stock!.item.recordId,
      line!.stock!.from.recordId,
      line!.stock!.to.recordId,
    ],
    ['1', u.item, s.from, s.out],
  );
  assert.deepEqual(await u.sides(s), [1, 0], 'a review moved stock');
  const before = await delivery.revision();
  const result = await delivery.confirm(prepared);
  assert.equal(result.outcome, 'succeeded');
  assert.equal(await delivery.revision(), before + 1);
  assert.equal((await u.booked(v.bookingId)).state, 'inUse');
  assert.deepEqual(await u.sides(s), [0, 1], 'the unit did not leave stock');
  assert.deepEqual(await u.transfers(v.bookingId), [
    { phase: 'out', effect: 'transferOut', location: s.from },
    { phase: 'out', effect: 'transferIn', location: s.out },
  ]);
  assert.deepEqual(await j.runs(v.visit), [
    { outcome: 'handedOver', a_record: delivery.recordId },
  ]);
  // The stock's instant is the hire's own, to the millisecond stock keeps.
  const { rows } = await admin.query<{ instant: boolean }>(
    `SELECT bool_and(m.effective_at=date_trunc('milliseconds',h.effective_at)) AS instant
       FROM platform.booking_history h
       JOIN platform.inventory_document_grants g ON g.reviewed#>>'{custody,bookingId}'=h.booking_id::text
       JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE h.booking_id=$1 AND h.after_fact->>'state'='inUse'`,
    [v.bookingId],
  );
  assert.deepEqual(rows, [{ instant: true }]);

  const pickup = await j.job('pickup', v.visit);
  const back = await pickup.review();
  assert.equal(back.review.lines[0]!.outcome, 'return');
  assert.deepEqual(
    [
      back.review.lines[0]!.stock!.from.recordId,
      back.review.lines[0]!.stock!.to.recordId,
    ],
    [s.out, s.from],
  );
  assert.equal((await pickup.confirm(back)).outcome, 'succeeded');
  assert.equal((await u.booked(v.bookingId)).state, 'returned');
  assert.deepEqual(await u.sides(s), [1, 0], 'the unit did not come back');
  assert.equal((await u.transfers(v.bookingId)).length, 4);
});

test('the same press twice, at once and again later, moves one unit once', async () => {
  const { s, v, delivery } = await ready();
  const prepared = await delivery.review();
  const key = randomUUID();
  const both = await Promise.allSettled([
    delivery.confirm(prepared, key),
    delivery.confirm(prepared, key),
  ]);
  for (const one of both) if (one.status === 'rejected') throw one.reason;
  await delivery.confirm(prepared, key);
  assert.equal(
    (await u.transfers(v.bookingId)).length,
    2,
    'a repeated press moved the unit again',
  );
  assert.deepEqual(await u.sides(s), [0, 1]);
  assert.equal((await j.runs(v.visit)).length, 1);
});

test('two people at once, on two jobs for one booking: one hands it over, the other is told, and nothing deadlocks', async () => {
  const start = await j.deadlocks();
  for (let round = 0; round < ROUNDS; round += 1) {
    const { s, v, delivery } = await ready();
    const second = await j.job('delivery', v.visit);
    const [a, b] = [await delivery.review(), await second.review()];
    const settled = await Promise.allSettled([
      delivery.confirm(a),
      second.confirm(b),
    ]);
    assert.equal(
      settled.filter(({ status }) => status === 'fulfilled').length,
      1,
      'exactly one press hands the unit over',
    );
    const refused = settled.find((one) => one.status === 'rejected')!;
    const { reason } = (refused.reason as { details?: { reason?: string } })
      .details ?? { reason: String(refused.reason) };
    assert.ok(['stale', 'tryAgain'].includes(reason!), reason);
    assert.deepEqual(await u.sides(s), [0, 1]);
  }
  assert.equal(await j.deadlocks(), start, 'a 40P01 was hidden');
});

test("the job against the booking's own Hand over button: whoever is first moves the unit, the other is refused, and nothing deadlocks", async () => {
  const start = await j.deadlocks();
  const won = new Set<string>();
  const later = (ms: number) => new Promise((done) => setTimeout(done, ms));
  for (let round = 0; round < ROUNDS; round += 1) {
    const { s, v, delivery } = await ready();
    const prepared = await delivery.review();
    // Each is first once by a wide margin; the other rounds are a real race.
    const settled = await Promise.allSettled([
      later(round === 0 ? 1_500 : 0).then(() => delivery.confirm(prepared)),
      later(round === 1 ? 1_500 : 0).then(() => v.handOver()),
    ]);
    const first = settled.flatMap(({ status }, i) =>
      status === 'fulfilled' ? [i === 0 ? 'job' : 'button'] : [],
    );
    assert.equal(first.length, 1, JSON.stringify(settled));
    won.add(first[0]!);
    assert.deepEqual(await u.sides(s), [0, 1]);
    assert.equal((await u.transfers(v.bookingId)).length, 2);
  }
  assert.deepEqual([...won].sort(), ['button', 'job']);
  assert.equal(await j.deadlocks(), start, 'a 40P01 was hidden');
});

test('one unit goes out while another of the same item comes back between the same places: no deadlock, and both arrive', async () => {
  const start = await j.deadlocks();
  for (let round = 0; round < ROUNDS; round += 1) {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    await openingStock(world, u.item, from, '2');
    const away = await u.confirmedVisit(await u.unitOf(from, out));
    await away.handOver();
    const next = await u.confirmedVisit(await u.unitOf(from, out));
    const [pickup, delivery] = [
      await j.job('pickup', away.visit),
      await j.job('delivery', next.visit),
    ];
    const [back, sent] = [await pickup.review(), await delivery.review()];
    await Promise.all([pickup.confirm(back), delivery.confirm(sent)]);
    assert.deepEqual([await u.onHand(from), await u.onHand(out)], [1, 1]);
  }
  assert.equal(await j.deadlocks(), start, 'a 40P01 was hidden');
});

test('a fault after the stock was posted takes the stock, the hire and the job back with it', async () => {
  const { s, v, delivery } = await ready();
  const prepared = await delivery.review();
  // FIXTURE: the last write of the step fails; nobody can cause this.
  await admin.query(
    `CREATE FUNCTION public.delivered_unit_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'planted fault'; END $$`,
  );
  await admin.query(
    'CREATE TRIGGER delivered_unit_fault BEFORE INSERT ON platform.linked_step_runs FOR EACH ROW EXECUTE FUNCTION public.delivered_unit_fault()',
  );
  try {
    await refusedWhole(
      () => delivery.confirm(prepared),
      (error: unknown) => error instanceof Error,
      'a fault after the posting',
    );
  } finally {
    await admin.query(
      'DROP TRIGGER delivered_unit_fault ON platform.linked_step_runs',
    );
    await admin.query('DROP FUNCTION public.delivered_unit_fault()');
  }
  assert.deepEqual(await u.sides(s), [1, 0]);
  assert.equal((await u.booked(v.bookingId)).state, 'confirmed');
  // The same confirmation, pressed again, is carried out once.
  await delivery.confirm(prepared);
  assert.deepEqual(await u.sides(s), [0, 1]);
});

test('a unit that went down after it was booked is refused before the yes, and at the press', async () => {
  const { s, v, delivery } = await ready();
  const prepared = await delivery.review();
  const mark = async (status: string) =>
    world.invoke('custom_equipment_update', {
      recordId: s.unit,
      expectedRevision: (await world.read('custom_equipment', s.unit)).revision,
      patch: {
        [`${NS}:field.custom_equipment_status`]: statusValue(status),
      },
    });
  await mark('down');
  const told = await delivery.review();
  assert.equal(
    told.grant,
    undefined,
    'a yes was offered for a unit that is down',
  );
  assert.equal(told.review.lines[0]!.outcome, 'wrongState');
  assert.equal(told.review.lines[0]!.kept!.value, statusValue('down'));
  await refusedWhole(
    () => delivery.confirm(prepared),
    refusedBy('wrongState', 'booking.resourceBlocked'),
    'a unit that is down',
  );
  assert.equal((await u.booked(v.bookingId)).state, 'confirmed');
  await mark('ready');
  await delivery.press();
  assert.deepEqual(await u.sides(s), [0, 1]);
});

test('a list that also takes the parts of the visit: the review moves nothing, and one yes moves the unit and the parts', async () => {
  const { s, v } = await ready();
  await openingStock(world, u.item, s.from, '5');
  await world.create(
    'custom_visit_lines',
    { line_number: '1', description: 'Straps', qty: '3' },
    { parent: v.visit, item: u.item, take_from: s.from },
  );
  const dispatch = await j.job('dispatch', v.visit);
  const before = await j.written();
  const prepared = await dispatch.review();
  assert.ok(prepared.grant, JSON.stringify(prepared.review));
  assert.deepEqual(await j.written(), before, 'the rehearsal stayed');
  assert.deepEqual(await u.sides(s), [6, 0]);
  const key = randomUUID();
  await dispatch.confirm(prepared, key);
  await dispatch.confirm(prepared, key);
  assert.deepEqual(await u.sides(s), [2, 1], 'three parts and one unit left');
  assert.equal((await u.booked(v.bookingId)).state, 'inUse');
  // The same list with parts that are not there moves neither.
  const other = await ready();
  await world.create(
    'custom_visit_lines',
    { line_number: '1', description: 'Straps', qty: '3' },
    { parent: other.v.visit, item: u.item, take_from: other.s.from },
  );
  const short = await j.job('dispatch', other.v.visit);
  const told = await short.review();
  assert.equal(
    told.grant,
    undefined,
    'a yes was offered for parts that are short',
  );
  assert.deepEqual(await u.sides(other.s), [1, 0]);
  assert.equal((await u.booked(other.v.bookingId)).state, 'confirmed');
});

test('a unit already out or already back is recorded as that, and no stock moves', async () => {
  const { s, v, delivery } = await ready();
  const out = await v.handOver();
  const late = await delivery.review();
  assert.equal(late.review.lines[0]!.outcome, 'alreadyOut');
  assert.equal(late.review.lines[0]!.stock, undefined);
  await delivery.confirm(late);
  assert.deepEqual(await u.sides(s), [0, 1], 'an already-out unit moved');
  await v.giveBack(out.revision);
  const pickup = await j.job('pickup', v.visit);
  await pickup.confirm(await pickup.review());
  assert.deepEqual(await u.sides(s), [1, 0], 'an already-back unit moved');
  assert.equal((await u.transfers(v.bookingId)).length, 4);
});

test('a unit kept elsewhere, or with other stock than the person read, is refused whole', async () => {
  const { s, v, delivery } = await ready();
  const prepared = await delivery.review();
  const elsewhere = await u.location('Another yard');
  await openingStock(world, u.item, elsewhere, '1');
  // The unit's page has no picker for its places in this fixture.
  const column = u.storage.relations.find(
    (r) => r.relationId === UNIT_LINKS.location,
  )!.relationColumn.physicalName;
  await admin.query(
    `UPDATE ${u.table('custom_equipment')} SET ${pg.escapeIdentifier(column)}=$1,revision=revision+1 WHERE record_id=$2`,
    [elsewhere, s.unit],
  );
  await refusedWhole(
    () => delivery.confirm(prepared),
    refusedBy('stale', 'booking.stockReviewChanged'),
    'the unit moved to another place since the review',
  );
  assert.equal((await u.booked(v.bookingId)).state, 'confirmed');
  // Read again, it names the other place, and only that one moves.
  await delivery.press();
  assert.equal(await u.onHand(elsewhere), 0);
  assert.deepEqual(await u.sides(s), [1, 1]);
});

test('a unit that is not in stock where it should be: nothing of the job, the hire or the stock stays', async () => {
  const from = await u.location('Empty yard');
  const unit = await u.unitOf(from, await u.location('Out'));
  const v = await u.confirmedVisit(unit);
  const delivery = await j.job('delivery', v.visit);
  const before = await delivery.revision();
  const prepared = await delivery.review();
  await refusedWhole(
    () => delivery.confirm(prepared),
    (error: unknown) => {
      refusedBy('rule')(error);
      assert.match(
        (error as { details: { message: string } }).details.message,
        /not in stock at the place it should leave from/u,
      );
      return true;
    },
    'a unit that is not there',
  );
  assert.equal(await delivery.revision(), before, 'the job was completed');
  assert.equal((await u.booked(v.bookingId)).state, 'confirmed');
});

test('a unit still out on another booking is refused by the booking engine, and no stock moves', async () => {
  const { s, v, delivery } = await ready();
  await delivery.press();
  // The next hire of the same unit is confirmed for later and its time comes.
  const pickup = await j.job('pickup', v.visit);
  await pickup.press();
  const next = await u.confirmedVisit(s.unit);
  const job = await j.job('delivery', next.visit);
  const prepared = await job.review();
  await next.handOver();
  await refusedWhole(
    () => job.confirm(prepared),
    refusedBy('stale'),
    'a unit handed over meanwhile',
  );
  assert.deepEqual(await u.sides(s), [0, 1]);
});

test('without the right to move that stock there is no yes, and one taken away after the review is refused whole', async () => {
  const { v, delivery } = await ready();
  const prepared = await delivery.review();
  const revoked = await admin.query(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
      WHERE permission_id=$1 AND revoked_at IS NULL`,
    [MOVE_PERMISSION],
  );
  assert.ok(revoked.rowCount, 'nothing to revoke');
  try {
    const told = await delivery.review();
    assert.equal(told.grant, undefined, 'a yes was offered without the right');
    assert.equal(told.review.lines[0]!.outcome, 'permission');
    assert.equal(told.review.lines[0]!.engineCode, 'booking.stockNotPermitted');
    await refusedWhole(
      () => delivery.confirm(prepared),
      refusedBy('permission', 'booking.stockNotPermitted'),
      'no right to move stock',
    );
    assert.equal((await u.booked(v.bookingId)).state, 'confirmed');
  } finally {
    await admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1`,
      [MOVE_PERMISSION],
    );
  }
});

test('a review that says nothing of the stock is not taken for one that does', async () => {
  const { delivery } = await ready();
  const prepared = await delivery.review();
  const [step] = prepared.input!.linkedSteps as Record<string, unknown>[];
  assert.ok(step!.stock);
  const { stock: _stock, ...silent } = step!;
  void _stock;
  await refusedWhole(
    () =>
      delivery.confirm({
        ...prepared,
        input: { ...prepared.input!, linkedSteps: [silent] as never },
      }),
    (error: unknown) => error instanceof Error,
    'an altered confirmation',
  );
});

test('the company of the job is the only one whose stock moves', async () => {
  const { v, delivery } = await ready();
  await delivery.press();
  const { rows } = await admin.query<{ company: string }>(
    `SELECT DISTINCT m.company_id::text AS company FROM platform.inventory_movement_facts m
       JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE g.reviewed#>>'{custody,bookingId}'=$1`,
    [v.bookingId],
  );
  assert.deepEqual(rows, [{ company: COMPANY }]);
});
