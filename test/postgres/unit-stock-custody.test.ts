// postgres-suite: postgres-131 (estimate 330 s)
/**
 * UNIT-STOCK-1 slice 1 (ruling K1): the confirmed Hand over of a bookable unit
 * that is also stock moves it from its location to its "out" location, and the
 * confirmed Return brings it back, each in the one transaction that changes the
 * booking. Fixture release: test/helpers/unit-stock-fixture.ts.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';

import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import {
  MOVE,
  MOVE_PERMISSION,
  RETURN,
  START,
  UNIT_LINKS,
  unitStockRelease,
} from '../helpers/unit-stock-fixture.js';
import {
  unitStockWorld,
  type UnitStockWorld,
} from '../helpers/unit-stock-world.js';

const ROUNDS = 20;

let world!: AgentWorld;
let admin!: pg.Pool;
let finish!: () => void;
let running!: Promise<unknown>;
let item!: string;
let storage!: UnitStockWorld['storage'];
let booked!: UnitStockWorld['booked'];
let confirmedVisit!: UnitStockWorld['confirmedVisit'];
let local!: UnitStockWorld['local'];
let location!: UnitStockWorld['location'];
let onHand!: UnitStockWorld['onHand'];
let review!: UnitStockWorld['review'];
let sides!: UnitStockWorld['sides'];
let stockedUnit!: UnitStockWorld['stockedUnit'];
let table!: UnitStockWorld['table'];
let transfers!: UnitStockWorld['transfers'];
let unitOf!: UnitStockWorld['unitOf'];
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('unit-stock-custody', async (worlds) => {
      const own = await worlds.fresh('unit-stock', unitStockRelease());
      world = own;
      admin = new pg.Pool({ connectionString: own.databaseUrl });
      try {
        ({
          booked,
          confirmedVisit,
          item,
          local,
          location,
          onHand,
          review,
          sides,
          stockedUnit,
          storage,
          table,
          transfers,
          unitOf,
        } = await unitStockWorld(own, admin));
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

/**
 * What a linked step, an import or a direct call does: the booking engine
 * alone, with a genuine approval.
 */
const alone = async (
  v: Pick<Awaited<ReturnType<typeof confirmedVisit>>, 'visit' | 'bookingId'>,
  operationId: string,
  revision: number,
) => {
  const scope = (
    await admin.query<{ t: string; e: string; r: string; f: string }>(
      'SELECT tenant_id AS t,environment_id AS e,release_id AS r,fence::text AS f FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!;
  const principal = (
    await admin.query<{ p: string }>(
      'SELECT principal_id AS p FROM platform.booking_approval_grants LIMIT 1',
    )
  ).rows[0]!.p;
  const epoch = (
    await admin.query<{ v: string }>(
      'SELECT policy_version::text AS v FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)',
      [scope.t, scope.e],
    )
  ).rows[0]!.v;
  const [grant, key, request] = [randomUUID(), randomUUID(), randomUUID()];
  const visit = await world.read('custom_visit', v.visit);
  const input = {
    recordId: v.visit,
    expectedOwnerRevision: visit.revision,
    bookingId: v.bookingId,
    bookingRevision: revision,
    expectedRevision: revision,
    reason: null,
  };
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    for (const [name, value] of [
      ['tenant_id', scope.t],
      ['environment_id', scope.e],
      ['principal_id', principal],
      ['request_id', request],
    ])
      await client.query('SELECT set_config($1,$2,true)', [
        `north_star.${name}`,
        value,
      ]);
    await client.query(
      'SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [
        grant,
        scope.t,
        scope.e,
        principal,
        principal,
        scope.r,
        scope.f,
        operationId,
        key,
        input,
        'UI',
      ],
    );
    const { rows } = await client.query<{ a: { state?: string } }>(
      'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS a',
      [
        scope.r,
        scope.f,
        operationId,
        key,
        input,
        {
          executionPrincipal: { kind: 'HUMAN', principalId: principal },
          initiatingHumanId: principal,
          approvingHumanId: principal,
          approvalGrantId: grant,
          requestId: request,
          channel: 'UI',
          policyVersion: 'northstar.current-policy/' + epoch,
        },
      ],
    );
    assert.equal(
      rows[0]!.a.state,
      operationId === START ? 'inUse' : 'returned',
      JSON.stringify(rows[0]),
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

/** One change no person or service can make, to test a check; never kept. */
async function asOwner(run: (client: pg.PoolClient) => Promise<void>) {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    await run(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

test('a hand-over moves the unit to its out location; the return brings it back to where it left, whatever its fields say now', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  assert.deepEqual(await sides(s), [1, 0]);
  const out = await v.handOver();
  assert.equal(out.state, 'inUse');
  assert.deepEqual(await sides(s), [0, 1], 'the hand-over moved no stock');
  assert.deepEqual(await transfers(v.bookingId), [
    { phase: 'out', effect: 'transferOut', location: s.from },
    { phase: 'out', effect: 'transferIn', location: s.out },
  ]);
  // The unit's own locations are edited while it is out.
  const elsewhere = await location('Another yard');
  const named = storage.relations.find(
    (r) => r.relationId === UNIT_LINKS.location,
  )!.relationColumn.physicalName;
  const moved = await admin.query(
    `UPDATE ${table('custom_equipment')} SET ${pg.escapeIdentifier(named)}=$1,revision=revision+1 WHERE record_id=$2`,
    [elsewhere, s.unit],
  );
  assert.equal(moved.rowCount, 1);
  const back = await v.giveBack(out.revision);
  assert.equal(back.state, 'returned');
  assert.equal(
    await onHand(elsewhere),
    0,
    'the return landed at the location the unit names now',
  );
  assert.deepEqual(await sides(s), [1, 0], 'the return lands where it left');
});

test('the same request twice, at once and after the unit was edited, is one pair of movements and one answer', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  const key = randomUUID();
  const settled = await Promise.allSettled([v.handOver(key), v.handOver(key)]);
  const answers = settled.flatMap((r) =>
    r.status === 'fulfilled' ? [r.value] : [],
  );
  for (const r of settled) if (r.status === 'rejected') throw r.reason;
  await world.invoke('custom_equipment_update', {
    recordId: s.unit,
    expectedRevision: (await world.read('custom_equipment', s.unit)).revision,
    patch: { [`${NS}:field.custom_equipment_name`]: 'Renamed' },
  });
  answers.push(await v.handOver(key));
  for (const answer of answers) assert.deepEqual(answer, answers[0]);
  assert.equal(
    (await transfers(v.bookingId)).length,
    2,
    'a retried hand-over must keep one pair of movements',
  );
  assert.deepEqual(await sides(s), [0, 1]);
  // The return's retry, after the booking closed.
  const returnKey = randomUUID();
  const back = await v.giveBack(answers[0]!.revision, returnKey);
  assert.deepEqual(await v.giveBack(answers[0]!.revision, returnKey), back);
  assert.equal((await transfers(v.bookingId)).length, 4);
  assert.deepEqual(await sides(s), [1, 0]);
});

test('a unit already out is not handed over again, and a unit not out is not returned; both in words, neither moves stock', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  await assert.rejects(v.giveBack(v.revision), {
    message: 'booking.invalidState',
  });
  assert.deepEqual(await sides(s), [1, 0], 'a refused return moved stock');
  const out = await v.handOver();
  await assert.rejects(
    v.handOver(randomUUID(), out.revision),
    { message: 'booking.invalidStart' },
    'a second hand-over of a unit already out',
  );
  assert.deepEqual(await sides(s), [0, 1], 'a refused booking moved stock');
  assert.equal((await transfers(v.bookingId)).length, 2);
});

test('a unit that is not in stock where it should be stays booked and unspent; nothing is half done', async () => {
  const from = await location('Empty yard');
  const out = await location('Out');
  const unit = await unitOf(from, out);
  const v = await confirmedVisit(unit);
  const key = randomUUID();
  await assert.rejects(v.handOver(key), { code: 'INVENTORY_STOCK_NEGATIVE' });
  assert.deepEqual(
    await booked(v.bookingId),
    { state: 'confirmed', revision: v.revision },
    'a stock refusal left the unit handed over',
  );
  const spent = await admin.query<{ booking: number; stock: number }>(
    `SELECT (SELECT count(*)::int FROM platform.booking_approval_grants WHERE request_key=$1 AND consumed) AS booking,
            (SELECT count(*)::int FROM platform.inventory_document_grants WHERE reviewed#>>'{custody,requestKey}'=$1::text AND consumed_at IS NOT NULL) AS stock`,
    [key],
  );
  assert.deepEqual(spent.rows, [{ booking: 0, stock: 0 }]);
  // The stock arrives; the same person presses again.
  await openingStock(world, item, from, '1');
  assert.equal((await v.handOver()).state, 'inUse');
  assert.equal(await onHand(out), 1);
});

test("a stated hand-over time is the stock movement's own time", async () => {
  // Stock keeps milliseconds and a booking microseconds; a caller may state
  // either, or neither, or a wall time with its offset. Both halves then carry
  // the same instant.
  const wall = (at: string) =>
    new Date(Date.parse(at) + 330 * 60_000).toISOString();
  for (const [form, whole] of [
    [(at: string) => at],
    [(at: string) => at.replace('Z', '456Z')],
    [(at: string) => wall(at).replace('Z', '+05:30')],
    [(at: string) => wall(at).replace('Z', '456+05:30')],
    [(at: string) => at.replace('.000Z', 'Z'), true],
  ] as const) {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    // The last form has no fraction: its whole second must follow the booking.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    const now = new Date();
    if (whole) now.setUTCMilliseconds(0);
    const expected = now.toISOString();
    const stated = form(expected);
    await v.press('start', {
      bookingId: v.bookingId,
      bookingRevision: v.revision,
      effectiveAt: stated,
      reason: 'Written down a moment later',
    });
    const { rows } = await admin.query<{
      at: Date;
      booking: Date;
      same: boolean;
    }>(
      `SELECT DISTINCT m.effective_at AS at, h.effective_at AS booking, m.effective_at=h.effective_at AS same FROM platform.inventory_document_grants g
       JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
       JOIN platform.booking_history h ON h.booking_id=$1::text::uuid AND h.after_fact->>'state'='inUse'
      WHERE g.reviewed#>>'{custody,bookingId}'=$1::text`,
      [v.bookingId],
    );
    assert.deepEqual(
      rows.map((r) => [r.at.toISOString(), r.booking.toISOString(), r.same]),
      [[expected, expected, true]],
      stated,
    );
  }
});

test('a unit that went out before its role was linked to stock can still be returned, and moves none', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  const pairing = (state: 'DISABLE' | 'ENABLE') =>
    admin.query(
      `ALTER TABLE platform.booking_history ${state} TRIGGER booking_stock_paired`,
    );
  await pairing('DISABLE');
  try {
    await alone(v, START, v.revision);
  } finally {
    await pairing('ENABLE');
  }
  const out = await booked(v.bookingId);
  assert.equal(out.state, 'inUse');
  // The one case a review truly describes as moving no stock.
  assert.equal(await review(v.visit, 'return', v.bookingId), null);
  assert.equal((await v.giveBack(out.revision)).state, 'returned');
  assert.deepEqual(await sides(s), [1, 0]);
  assert.deepEqual(await transfers(v.bookingId), []);
});

test("a transfer in another company, of another unit or for another booking is not this booking's", async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  await v.handOver();
  const matches = async (forged: Record<string, string>) =>
    (
      await admin.query<{ ok: boolean }>(
        `SELECT north_star_internal.booking_stock_matches(
           jsonb_populate_record(g,$2::jsonb),h,'out') AS ok
           FROM platform.inventory_document_grants g JOIN platform.booking_history h
             ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}' AND h.after_fact->>'state'='inUse'
          WHERE g.consumed_at IS NOT NULL AND h.booking_id=$1`,
        [v.bookingId, forged],
      )
    ).rows[0]!.ok;
  assert.equal(await matches({}), true);
  for (const column of ['company_id', 'source_record_id', 'principal_id'])
    assert.equal(
      await matches({ [column]: randomUUID() }),
      false,
      `a transfer with another ${column} was taken for this booking's`,
    );
  // The unit's company and the booking record's company are each compared:
  // one of them alone moved to another company is enough to refuse.
  for (const [table, key] of [
    ['booking_resources', 'resource_key'],
    ['booking_owner_cursors', 'owner_key'],
  ] as const)
    await asOwner(async (client) => {
      const moved = await client.query(
        `UPDATE platform.${table} SET company_id=$1 WHERE ${key}=
           (SELECT ${key} FROM platform.booking_commitments WHERE booking_id=$2)`,
        [randomUUID(), v.bookingId],
      );
      assert.equal(moved.rowCount, 1);
      const { rows } = await client.query<{ ok: boolean }>(
        `SELECT north_star_internal.booking_stock_matches(g,h,'out') AS ok
           FROM platform.inventory_document_grants g JOIN platform.booking_history h
             ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}' AND h.after_fact->>'state'='inUse'
          WHERE g.consumed_at IS NOT NULL AND h.booking_id=$1`,
        [v.bookingId],
      );
      assert.deepEqual(
        rows,
        [{ ok: false }],
        `a transfer was taken while ${table} named another company`,
      );
    });
});

test("the hand-over's reviewed line is the unit's own item and locations, asked again by the database", async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  await v.handOver();
  const declared = async (change: Record<string, string>) =>
    (
      await admin.query<{ ok: boolean }>(
        `SELECT north_star_internal.inventory_custody_declared(jsonb_populate_record(g,jsonb_build_object('reviewed',
           jsonb_set(g.reviewed,'{lines,0}',g.reviewed#>'{lines,0}'||$2::jsonb)))) AS ok
           FROM platform.inventory_document_grants g WHERE g.consumed_at IS NOT NULL AND g.reviewed#>>'{custody,bookingId}'=$1`,
        [v.bookingId, change],
      )
    ).rows[0]!.ok;
  assert.equal(await declared({}), true);
  for (const field of ['itemId', 'fromLocationId', 'toLocationId'])
    assert.equal(
      await declared({ [field]: randomUUID() }),
      false,
      `a line with another ${field} was taken for the unit's own`,
    );
});

test('no other door commits half of it: a booking event without its transfer', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  await assert.rejects(
    alone(v, START, v.revision),
    { message: 'booking.stockTransferRequired' },
    'a hand-over that moved no stock was committed',
  );
  assert.equal((await booked(v.bookingId)).state, 'confirmed');
  const out = await v.handOver();
  await assert.rejects(
    alone(v, RETURN, out.revision),
    { message: 'booking.stockTransferRequired' },
    'a return that moved no stock was committed',
  );
  assert.deepEqual(await sides(s), [0, 1]);
});

test('a transfer whose booking event is missing cannot commit, though its receipt, audit and movements are all genuine', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  await v.handOver();
  // The same grant is spent again under its own genuine receipt; the only
  // difference between the two runs is the booking event.
  const spend = (event: 'kept' | 'dropped') =>
    asOwner(async (client) => {
      const { rows } = await client.query<{ g: Record<string, unknown> }>(
        `DELETE FROM platform.inventory_document_grants g WHERE g.consumed_at IS NOT NULL
           AND g.reviewed#>>'{custody,bookingId}'=$1 RETURNING to_jsonb(g) AS g`,
        [v.bookingId],
      );
      assert.equal(rows.length, 1);
      if (event === 'dropped')
        assert.equal(
          (
            await client.query(
              "DELETE FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='inUse'",
              [v.bookingId],
            )
          ).rowCount,
          1,
        );
      await client.query("SET LOCAL session_replication_role='origin'");
      const grant = rows[0]!.g;
      await client.query(
        `INSERT INTO platform.inventory_document_grants
         SELECT (jsonb_populate_record(NULL::platform.inventory_document_grants,$1::jsonb||
           '{"invocation_id":null,"transaction_id":null,"consumed_at":null}')).*`,
        [grant],
      );
      await client.query(
        'UPDATE platform.inventory_document_grants SET consumed_at=$2,invocation_id=$3,transaction_id=$4 WHERE grant_id=$1',
        [
          grant.grant_id,
          grant.consumed_at,
          grant.invocation_id,
          grant.transaction_id,
        ],
      );
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    });
  await spend('kept');
  await assert.rejects(
    spend('dropped'),
    { message: 'inventory.documentIncomplete' },
    'a transfer without its booking event was accepted',
  );
});

test('handing over needs the stock permission as well as the hand-over permission', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  const revoked = await admin.query<{ role_id: string }>(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
      WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id`,
    [MOVE_PERMISSION],
  );
  assert.ok(revoked.rowCount, `no role held ${MOVE_PERMISSION}`);
  await assert.rejects(
    v.handOver(),
    { message: 'booking.stockNotPermitted' },
    'a person without the stock permission moved stock',
  );
  assert.deepEqual(await sides(s), [1, 0]);
  assert.equal((await booked(v.bookingId)).state, 'confirmed');
  await admin.query(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2)`,
    [MOVE_PERMISSION, revoked.rows.map((r) => r.role_id)],
  );
  assert.equal((await v.handOver()).state, 'inUse');
  // The stock operation is never a button of its own.
  await assert.rejects(
    world.invoke(MOVE.split(':operation.')[1]!, {
      recordId: s.unit,
      expectedRevision: 1,
      arguments: { company: COMPANY, lineSetDigest: '0'.repeat(64) },
    }),
  );
  assert.deepEqual(await sides(s), [0, 1]);
});

test('a booking lock that never frees is "try again" with nothing changed', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  const holder = await admin.connect();
  try {
    await holder.query('BEGIN');
    await holder.query(
      'SELECT 1 FROM platform.booking_resources WHERE record_id=$1 FOR UPDATE',
      [s.unit],
    );
    await assert.rejects(v.handOver(), { message: 'booking.tryAgain' });
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
  assert.deepEqual(await sides(s), [1, 0]);
  assert.deepEqual(await booked(v.bookingId), {
    state: 'confirmed',
    revision: v.revision,
  });
  assert.equal((await v.handOver()).state, 'inUse');
});

test('a booking whose endpoints changed under the locks is "try again" with nothing changed', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  // The engine raises exactly this when its lock set moved during discovery.
  await admin.query(`CREATE FUNCTION public.unit_stock_moved() RETURNS trigger LANGUAGE plpgsql AS
    $$BEGIN RAISE EXCEPTION 'booking.endpointChanged' USING ERRCODE='40001'; END$$`);
  await admin.query(
    'CREATE TRIGGER unit_stock_moved BEFORE INSERT ON platform.booking_history FOR EACH ROW EXECUTE FUNCTION public.unit_stock_moved()',
  );
  try {
    await assert.rejects(v.handOver(), { message: 'booking.tryAgain' });
  } finally {
    await admin.query('DROP FUNCTION public.unit_stock_moved() CASCADE');
  }
  assert.deepEqual(await sides(s), [1, 0]);
  assert.equal((await booked(v.bookingId)).state, 'confirmed');
  assert.equal((await v.handOver()).state, 'inUse');
});

test('a company whose stock is in its books takes the hand-over and the return, each with one neutral decision and no journal line', async () => {
  const s = await stockedUnit();
  const v = await confirmedVisit(s.unit);
  const journals = async () =>
    (
      await admin.query(
        `SELECT 1 FROM platform.ledger_entries WHERE source_type_id='northstar.stock:transaction'`,
      )
    ).rowCount;
  // Only the enrolment row is under test, so of the ledger behind it there is
  // only the day its books start, which a company cannot enrol without
  // (unit-stock-books.test.ts proves the money, with a whole one).
  const enrolment = async (sql: string) => {
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      await client.query(sql, [COMPANY]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  await enrolment(
    `INSERT INTO platform.stock_accounting_companies(tenant_id,environment_id,company_id,asset_account,clearing_account,release_id)
     SELECT tenant_id,environment_id,$1,gen_random_uuid(),gen_random_uuid(),release_id FROM platform.active_release_pointers`,
  );
  try {
    await enrolment(
      `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start)
       SELECT tenant_id,environment_id,$1,'2020-01-01' FROM platform.active_release_pointers`,
    );
    const out = await v.handOver();
    assert.deepEqual(await sides(s), [0, 1]);
    assert.equal((await v.giveBack(out.revision)).state, 'returned');
    const { rows } = await admin.query<{ phase: string; decided: string }>(
      `SELECT g.reviewed#>>'{custody,phase}' AS phase,o.disposition AS decided
         FROM platform.inventory_document_grants g JOIN platform.stock_accounting_outcomes o
           USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE g.reviewed#>>'{custody,bookingId}'=$1 ORDER BY 1`,
      [v.bookingId],
    );
    assert.deepEqual(rows, [
      { phase: 'back', decided: 'neutralTransfer' },
      { phase: 'out', decided: 'neutralTransfer' },
    ]);
    assert.equal(await journals(), 0);
  } finally {
    for (const table of ['outcomes', 'obligations'])
      await enrolment(
        `DELETE FROM platform.stock_accounting_${table} WHERE company_id=$1`,
      );
    await enrolment(
      'DELETE FROM platform.stock_accounting_companies WHERE company_id=$1',
    );
    await enrolment(
      'DELETE FROM platform.ledger_companies WHERE company_id=$1',
    );
  }
  assert.deepEqual(await sides(s), [1, 0]);
});

const deadlocks = async () =>
  Number(
    (
      await admin.query<{ n: string }>(
        'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
      )
    ).rows[0]!.n,
  );

test(`hand-over against a Hold on the same unit, ${String(ROUNDS)} rounds: both finish, no deadlock`, async () => {
  const start = await deadlocks();
  for (let round = 0; round < ROUNDS; round += 1) {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    const next = await world.create('custom_visit', { name: 'Next' });
    const [out, hold] = await Promise.allSettled([
      v.handOver(),
      world.invoke('custom_visit_rental_hold', {
        recordId: next.recordId,
        expectedRevision: next.revision,
        arguments: {
          resourceId: s.unit,
          quantity: '1',
          interval: { kind: 'time', start: local(30), end: local(36) },
        },
      }),
    ]);
    assert.equal(
      out.status,
      'fulfilled',
      String((out as { reason?: unknown }).reason),
    );
    assert.equal(
      hold.status,
      'fulfilled',
      String((hold as { reason?: unknown }).reason),
    );
    assert.deepEqual(await sides(s), [0, 1]);
  }
  assert.equal(await deadlocks(), start, 'a 40P01 was hidden by a retry');
});

test(`hand-over against a stock count of the same item and location, ${String(ROUNDS)} rounds: stock stays whole, no deadlock`, async (t) => {
  const start = await deadlocks();
  let counted = 0;
  for (let round = 0; round < ROUNDS; round += 1) {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    const count = await world.create('stock_count', {
      kind: `${NS}:option.stock_count_kind_initial`,
      state: `${NS}:option.stock_count_state_draft`,
      location_id: s.from,
      counted_at: new Date().toISOString(),
      reason_code: 'PHYSICAL_COUNT',
      reason_narrative: 'Raced by a hand-over',
      count_type: `${NS}:option.stock_count_count_type_cycle`,
      counting_mode: `${NS}:option.stock_count_counting_mode_open`,
    });
    const step = async (action: string) =>
      world.invoke(`stock_count_${action}`, {
        recordId: count.recordId,
        expectedRevision: (await world.read('stock_count', count.recordId))
          .revision,
      });
    await step('start');
    const line = (
      await world.list(`${NS}:query.stock_count_line_list`, {
        parentScope: {
          recordId: count.recordId,
          relationId: `${NS}:relation.stock_count_line_session`,
        },
      })
    )[0]!;
    // The person finds two on the shelf: the count adds one.
    await world.invoke('stock_count_line_update', {
      recordId: line.recordId,
      expectedRevision: line.revision,
      patch: { [`${NS}:field.stock_count_line_physical_quantity`]: '2' },
    });
    await step('review');
    const [out, posted] = await Promise.allSettled([
      v.handOver(),
      step('post'),
    ]);
    assert.equal(
      out.status,
      'fulfilled',
      String((out as { reason?: unknown }).reason),
    );
    // A count that lost the race refuses as stale; it never posts over it.
    if (posted.status === 'fulfilled') counted += 1;
    else
      assert.match(
        String((posted.reason as { code?: string }).code),
        /^INVENTORY_/u,
        String(posted.reason),
      );
    assert.deepEqual(await sides(s), [
      posted.status === 'fulfilled' ? 1 : 0,
      1,
    ]);
  }
  assert.equal(await deadlocks(), start, 'a 40P01 was hidden by a retry');
  t.diagnostic(`${String(counted)} of ${String(ROUNDS)} counts posted first`);
});

test('the operator reconciliation finds nothing wrong with units that went out and came back', async () => {
  const { rows } = await admin.query<{ t: string; e: string; p: string }>(
    'SELECT tenant_id AS t,environment_id AS e,principal_id AS p FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL LIMIT 1',
  );
  const { t, e, p } = rows[0]!;
  const url = new URL(world.databaseUrl);
  url.username = 'north_star_runtime';
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', 'tsx', 'scripts/reconcile-inventory.ts', t, e, p, COMPANY],
    {
      env: { ...process.env, DATABASE_URL: url.href },
      maxBuffer: 64 * 1024 * 1024,
    },
  ).catch((error: { stdout?: string; stderr?: string }) => {
    if (!error.stdout) throw error;
    return { stdout: error.stdout };
  });
  const report = JSON.parse(stdout.trim().split('\n').at(-1)!) as {
    arms: {
      armId: string;
      outcome: string;
      consistentSubjectIds: string[];
      findings: { code: string; severity: string }[];
    }[];
  };
  const wrong = report.arms.flatMap((arm) =>
    arm.findings.filter((finding) => finding.severity === 'discrepant'),
  );
  assert.deepEqual(wrong, [], JSON.stringify(wrong).slice(0, 2_000));
  // The reconciler's subject is the stock transaction's line.
  const parent = storage.relations.find(
    (r) =>
      r.relationId === `${NS}:relation.inventory_transaction_line_transaction`,
  )!.relationColumn.physicalName;
  const posted = await admin.query<{ id: string }>(
    `SELECT l.record_id::text AS id FROM ${table('inventory_transaction_line')} l
       JOIN platform.inventory_document_grants g ON g.transaction_id=l.${pg.escapeIdentifier(parent)}
      WHERE g.consumed_at IS NOT NULL AND g.reviewed ? 'custody'`,
  );
  const documents = report.arms.find((arm) => arm.armId === 'sourceDocuments');
  assert.equal(documents?.outcome, 'consistent');
  assert.ok(posted.rows.length > 0);
  for (const { id } of posted.rows)
    assert.ok(documents.consistentSubjectIds.includes(id), id);
});
