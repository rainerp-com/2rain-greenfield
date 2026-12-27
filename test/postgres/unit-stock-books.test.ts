// postgres-suite: postgres-284 (estimate 374 s)
/**
 * UNIT-STOCK-2: a booked unit that is stock, in a company WITH stock
 * accounting. A hand-over and a return move no value and post nothing, and
 * every later issue of the item costs what it would have cost without them.
 * Also here: what the person reviewed is what moves, the booking and the stock
 * share one instant, and a release that changes the link waits for the unit.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import {
  enrolBuilderBooks,
  withReceiptBooks,
} from '../helpers/builder-stock-books.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';
import { costedUnitStock, MOVE } from '../helpers/unit-stock-fixture.js';
import {
  unitStockWorld,
  type UnitStockWorld,
} from '../helpers/unit-stock-world.js';

const { release, swapped, take, back } = costedUnitStock(withReceiptBooks);
let world!: AgentWorld;
let admin!: pg.Pool;
let u!: UnitStockWorld;
let work!: ReturnType<typeof costedStockWork>;
let scope!: { t: string; e: string };
let finish!: () => void;
let running!: Promise<unknown>;

/** Setup and reads as the database owner, in the tenant's trusted scope. */
async function scoped<T>(run: (db: pg.PoolClient) => Promise<T>, keep = true) {
  const db = await admin.connect();
  try {
    await db.query('BEGIN');
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      [scope.t, scope.e],
    );
    const result = await run(db);
    await db.query(keep ? 'COMMIT' : 'ROLLBACK');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('unit-stock-books', async (worlds) => {
      world = await worlds.fresh('unit-books', release);
      admin = new pg.Pool({ connectionString: world.databaseUrl });
      try {
        u = await unitStockWorld(world, admin);
        scope = (
          await admin.query<{ t: string; e: string }>(
            'SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers',
          )
        ).rows[0]!;
        const supplier = (
          await admin.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
          )
        ).rows[0]!.id;
        work = costedStockWork({ world, admin, supplier, take, back });
        await scoped(async (db) => {
          await db.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [COMPANY],
          );
          await db.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
            [COMPANY],
          );
        });
        const books = await enrolBuilderBooks(
          admin,
          [scope.t, scope.e, COMPANY],
          false,
        );
        await books.enable(take.operation.operationId);
        await books.enable(back.operation.operationId);
        ready();
        await new Promise<void>((done) => (finish = done));
      } finally {
        await admin.end();
        await (world as AgentWorld & { close(): Promise<void> }).close();
      }
    }).catch(failed);
  });
});
after(async () => {
  finish?.();
  await running;
});

/** The company's stock value by its facts and by its ledger, in cents, the
 * number of ledger lines, and what the reconciliation finds wrong. */
const books = () =>
  scoped(async (db) => {
    const one = async (sql: string, values: unknown[] = []) =>
      (await db.query<{ n: string }>(sql, values)).rows[0]!.n;
    const reconciled = await db.query<{ first: string | null; diff: string }>(
      'SELECT first_movement::text AS first,difference::text AS diff FROM north_star_internal.stock_books_reconcile($1)',
      [COMPANY],
    );
    return {
      facts: await one(
        'SELECT coalesce(sum(minor_delta),0)::text AS n FROM platform.inventory_cost_components WHERE company_id=$1',
        [COMPANY],
      ),
      ledger: await one(
        `SELECT coalesce(sum(CASE side WHEN 'D' THEN amount ELSE -amount END),0)::text AS n
           FROM platform.ledger_lines WHERE company_id=$1 AND role_id='northstar.ledger:role.inventory_asset'`,
        [COMPANY],
      ),
      lines: await one(
        'SELECT count(*)::text AS n FROM platform.ledger_lines WHERE company_id=$1',
        [COMPANY],
      ),
      wrong: reconciled.rows.filter((r) => r.first !== null || r.diff !== '0'),
    };
  }, false);

test('received at two costs, handed over, issued, returned, issued again: the hand-over and the return change no value and no ledger line, and every issue costs the same as without them', async () => {
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  const cycle = async (handOver: boolean) => {
    const item = await work.newItem();
    await work.receive(item, from);
    const costs: string[] = [];
    // Around each half of the booking, the books stand still.
    const unmoved = async <T>(run: () => Promise<T>) => {
      const before = await books();
      const result = await run();
      assert.deepEqual(
        await books(),
        before,
        'a unit moving changed the books',
      );
      return result;
    };
    costs.push((await work.takeOut(item, from, '3')).cost);
    const v = handOver
      ? await u.confirmedVisit(await u.unitOf(from, out, item))
      : undefined;
    const sent = v && (await unmoved(() => v.handOver()));
    if (v) {
      assert.deepEqual(
        [await u.onHand(from, item), await u.onHand(out, item)],
        [16, 1],
      );
      assert.deepEqual(
        (
          await admin.query(
            `SELECT o.disposition,o.currency_code,o.entry_id FROM platform.stock_accounting_outcomes o
               JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
              WHERE g.reviewed#>>'{custody,bookingId}'=$1`,
            [v.bookingId],
          )
        ).rows,
        [
          {
            disposition: 'neutralTransfer',
            currency_code: null,
            entry_id: null,
          },
        ],
      );
    }
    // While it is out: an issue of the others, and one put back.
    const during = await work.takeOut(item, from, '5');
    costs.push(during.cost, await work.putBack(during));
    costs.push((await work.takeOut(item, from, '7')).cost);
    if (v && sent) await unmoved(() => v.giveBack(sent.revision));
    // Everything left, the unit's own one included: the value ends at zero.
    costs.push((await work.takeOut(item, from, '10')).cost);
    assert.equal(await u.onHand(from, item), 0);
    assert.equal(await u.onHand(out, item), 0);
    const left = await admin.query<{ n: string }>(
      `SELECT sum(c.minor_delta)::text AS n FROM platform.inventory_cost_components c
         JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1`,
      [item],
    );
    assert.equal(left.rows[0]!.n, '0');
    return costs;
  };
  const plain = await cycle(false);
  const [moved, end] = [await cycle(true), await books()];
  // Ten at 5 and ten at 15 are 10.00 each.
  assert.deepEqual(plain, [
    'issue -3 complete CAD -3000',
    'issue -5 complete CAD -5000',
    'return 5 complete CAD 5000',
    'issue -7 complete CAD -7000',
    'issue -10 complete CAD -10000',
  ]);
  assert.deepEqual(moved, plain);
  assert.equal(end.facts, '0');
  assert.equal(end.ledger, '0');
  assert.deepEqual(end.wrong, []);
});

test('a transfer in these books needs its own reviewed grant, in this company', async () => {
  // The database's own check before anything is written: a custody grant of
  // another company, of an operation that is no transfer, or none at all.
  const asked = (company: string, operation: string, custody: boolean) =>
    scoped(async (db) => {
      const [grant, principal] = [randomUUID(), randomUUID()];
      await db.query("SET LOCAL session_replication_role='replica'");
      await db.query(
        `INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,
             operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed)
         SELECT $1,tenant_id,environment_id,$2,$2,release_id,fence,$3,$4,'x',$1,1,repeat('a',64),'UI',$5
           FROM platform.active_release_pointers`,
        [
          grant,
          principal,
          operation,
          company,
          custody ? { custody: { phase: 'out' } } : { lines: [] },
        ],
      );
      await db.query("SELECT set_config('north_star.principal_id',$1,true)", [
        principal,
      ]);
      return db
        .query('SELECT north_star_internal.stock_check_document($1,$2)', [
          COMPANY,
          grant,
        ])
        .then(
          () => 'allowed',
          (error: Error) => error.message,
        );
    }, false);
  assert.equal(await asked(COMPANY, MOVE, true), 'allowed');
  for (const refused of [
    await asked(randomUUID(), MOVE, true),
    await asked(COMPANY, take.operation.operationId, true),
    await asked(COMPANY, MOVE, false),
  ])
    assert.equal(refused, 'stockAccounting.valuedRefused');
});

/** A unit in stock, in these books: received, never counted in. */
async function receivedUnit() {
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  const item = await work.newItem();
  await work.receive(item, from);
  const unit = await u.unitOf(from, out, item);
  return { from, out, item, unit, sides: () => sides(item, from, out) };
}
const sides = async (item: string, from: string, out: string) => [
  await u.onHand(from, item),
  await u.onHand(out, item),
];
const edit = async (unit: string, relation: string, to: string) => {
  const { revision } = await world.read('custom_equipment', unit);
  await admin.query(
    `UPDATE ${u.table('custom_equipment')} SET ${pg.escapeIdentifier(
      u.storage.relations.find(
        (r) => r.relationId === `${NS}:relation.custom_equipment_${relation}`,
      )!.relationColumn.physicalName,
    )}=$2, revision=revision+1 WHERE record_id=$1 AND revision=$3`,
    [unit, to, revision],
  );
};

test('the confirmation is for one item, from one place to another: a change after the review is refused, and nothing moves', async () => {
  const s = await receivedUnit();
  const v = await u.confirmedVisit(s.unit);
  const args = { bookingId: v.bookingId, bookingRevision: v.revision };
  const shown = (await u.review(v.visit, 'start', v.bookingId))!;
  assert.deepEqual(
    [
      shown.quantity,
      shown.item.recordId,
      shown.from.recordId,
      shown.to.recordId,
    ],
    ['1', s.item, s.from, s.out],
  );
  await assert.rejects(v.press('start', args, { unreviewed: true }), {
    message: 'booking.stockReviewRequired',
  });
  const elsewhere = await u.location('Elsewhere');
  await edit(s.unit, 'out_at', elsewhere);
  await assert.rejects(v.press('start', { ...args, ...shown.arguments }), {
    message: 'booking.stockReviewChanged',
  });
  // Reviewed again, the change arrives between the last read and the locks:
  // the unit's row is held with the edit until the hand-over waits for it.
  const again = (await u.review(v.visit, 'start', v.bookingId))!;
  const editor = await admin.connect();
  try {
    await editor.query('BEGIN');
    await editor.query(
      `UPDATE ${u.table('custom_equipment')} SET ${pg.escapeIdentifier(
        u.storage.relations.find(
          (r) => r.relationId === `${NS}:relation.custom_equipment_out_at`,
        )!.relationColumn.physicalName,
      )}=$2, revision=revision+1 WHERE record_id=$1`,
      [s.unit, s.out],
    );
    const pressed = v.press('start', { ...args, ...again.arguments }).then(
      () => 'moved',
      (error: Error) => error.message,
    );
    for (let i = 0; ; i++) {
      const { rows } = await admin.query<{ waits: boolean }>(
        `SELECT EXISTS (SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()) AS waits`,
      );
      if (rows[0]!.waits) break;
      assert.ok(i < 400, 'the hand-over never waited for the unit');
      await new Promise((done) => setTimeout(done, 25));
    }
    await editor.query('COMMIT');
    assert.equal(await pressed, 'booking.stockReviewChanged');
  } finally {
    editor.release();
  }
  assert.deepEqual(await s.sides(), [20, 0]);
  assert.equal(await u.onHand(elsewhere, s.item), 0);
  assert.deepEqual(await u.booked(v.bookingId), {
    state: 'confirmed',
    revision: v.revision,
  });
  // An edit that changes none of the three is no reason to stop.
  const last = (await u.review(v.visit, 'start', v.bookingId))!;
  await edit(s.unit, 'out_at', s.out);
  const out = await v.press('start', { ...args, ...last.arguments });
  assert.deepEqual(await s.sides(), [19, 1]);
  // The return shows the opposite of what left, whatever the unit says now.
  await edit(s.unit, 'available_at', elsewhere);
  const home = (await u.review(v.visit, 'return', v.bookingId))!;
  assert.deepEqual(
    [home.item.recordId, home.from.recordId, home.to.recordId],
    [s.item, s.out, s.from],
  );
  await v.giveBack(out.revision);
  assert.deepEqual(await s.sides(), [20, 0]);
});

test('with no stated time the booking and its stock carry one instant', async () => {
  const s = await receivedUnit();
  const v = await u.confirmedVisit(s.unit);
  await v.giveBack((await v.handOver()).revision);
  const { rows } = await admin.query<{ phase: string; same: boolean }>(
    `SELECT g.reviewed#>>'{custody,phase}' AS phase,
            bool_and(m.effective_at=date_trunc('milliseconds',h.effective_at) AND m.recorded_at=m.effective_at) AS same
       FROM platform.inventory_document_grants g JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
       JOIN platform.booking_history h ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}'
        AND h.after_fact->>'state'=CASE g.reviewed#>>'{custody,phase}' WHEN 'out' THEN 'inUse' ELSE 'returned' END
      WHERE g.reviewed#>>'{custody,bookingId}'=$1 GROUP BY 1 ORDER BY 1`,
    [v.bookingId],
  );
  assert.deepEqual(rows, [
    { phase: 'back', same: true },
    { phase: 'out', same: true },
  ]);
  // The database's own comparison, asked of the same two rows with the
  // booking's instant as it is, and one second off.
  const matches = (seconds: number) =>
    scoped(
      async (db) =>
        (
          await db.query<{ same: boolean }>(
            `SELECT north_star_internal.booking_stock_matches(g,
                jsonb_populate_record(h,jsonb_build_object('effective_at',h.effective_at+make_interval(secs=>$2))),'out') AS same
               FROM platform.inventory_document_grants g JOIN platform.booking_history h
                 ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}' AND h.after_fact->>'state'='inUse'
              WHERE g.reviewed#>>'{custody,bookingId}'=$1 AND g.reviewed#>>'{custody,phase}'='out'`,
            [v.bookingId, seconds],
          )
        ).rows.map((row) => row.same),
      false,
    );
  assert.deepEqual(await matches(0), [true]);
  assert.deepEqual(
    await matches(1),
    [false],
    'another instant was taken for the booking’s',
  );
});

test('a review of a booking that is no longer live is refused, and never says that it moves no stock', async () => {
  const s = await receivedUnit();
  const v = await u.confirmedVisit(s.unit);
  await v.press('cancel', {
    bookingId: v.bookingId,
    bookingRevision: v.revision,
    reason: null,
  });
  for (const verb of ['start', 'return'] as const)
    await assert.rejects(u.review(v.visit, verb, v.bookingId), {
      message: 'booking.endpointUnavailable',
    });
});

test('a hand-over dated before the books start is refused, as a location transfer is', async () => {
  const s = await receivedUnit();
  const v = await u.confirmedVisit(s.unit);
  // Set behind the company's back: its own setter refuses this once it has stock.
  const start = (day: string) =>
    scoped(async (db) => {
      await db.query("SET LOCAL session_replication_role='replica'");
      await db.query(
        'UPDATE platform.ledger_companies SET books_start=$2 WHERE company_id=$1',
        [COMPANY, day],
      );
    });
  await start('2999-01-01');
  try {
    await assert.rejects(v.handOver(), {
      message:
        "INVENTORY_STOCK_ACCOUNTING_REFUSED: Choose a time on or after the day this company's books start.",
    });
    // BOOKING-TIMES-1: a time the person stated is refused as that time.
    await assert.rejects(
      v.press('start', {
        bookingId: v.bookingId,
        bookingRevision: v.revision,
        effectiveAt: new Date().toISOString(),
        reason: 'Written down later',
      }),
      { message: 'booking.beforeBooksStart' },
    );
  } finally {
    await start('2020-01-01');
  }
  assert.deepEqual(await s.sides(), [20, 0]);
  const out = await v.handOver();
  assert.deepEqual(await s.sides(), [19, 1]);
  await v.giveBack(out.revision);
});

// Last: it moves this database to the next release.
test('a release that changes where a linked unit sits waits until the unit is back', async () => {
  const s = await receivedUnit();
  const v = await u.confirmedVisit(s.unit);
  const out = await v.handOver();
  const compiledApplication = swapped();
  const publish = async () => {
    const next = await openComposedApplicationRuntime({
      compiledApplication,
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
    });
    const upgrade = next.customizationUpgrade;
    await next.close();
    const { rows } = await admin.query<{ r: string }>(
      'SELECT release_id::text AS r FROM platform.active_release_pointers',
    );
    return { live: rows[0]!.r, upgrade };
  };
  const live = (
    await admin.query<{ r: string }>(
      'SELECT release_id::text AS r FROM platform.active_release_pointers',
    )
  ).rows[0]!.r;
  const held = await publish();
  assert.equal(held.live, live, 'the places changed with a unit out');
  // The start-up that kept the old release says why, and the way out.
  assert.deepEqual(
    held.upgrade && 'code' in held.upgrade
      ? [held.upgrade.code, held.upgrade.message]
      : held.upgrade,
    [
      'CUSTOMIZE_STOCK_UNITS_OUT',
      '1 record is handed over now, and this change removes or changes the stock it moves when returned, so it could not come back into stock. Press Return on its booking, then start the application again. The verified release is still live.',
    ],
  );
  await v.giveBack(out.revision);
  assert.deepEqual(await s.sides(), [20, 0]);
  assert.notEqual((await publish()).live, live);
});
