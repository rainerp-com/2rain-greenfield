// postgres-suite: postgres-183 (estimate 190 s)
/**
 * UNIT-STOCK-1 fix round 1: a unit handed over in a company that is NOT in
 * stock accounting leaves every costed stock document of that company as it
 * was. Also here, because they need this release: the item's place in the
 * booking engine's lock order, and a stock link removed while a unit is out.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  worldOver,
  type AgentWorld,
} from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';
import { costedUnitStock, VISIT_LINES } from '../helpers/unit-stock-fixture.js';
import {
  unitStockWorld,
  type Booking,
  type UnitStockWorld,
} from '../helpers/unit-stock-world.js';

const ROUNDS = 20;
const { release, after: unlinked, take, back } = costedUnitStock();
const field = (name: string) => `${NS}:field.${name}`;

let world!: AgentWorld;
let admin!: pg.Pool;
let u!: UnitStockWorld;
let supplier = '';
let finish!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('unit-stock-costs', async (worlds) => {
      world = await worlds.fresh('unit-costs', release);
      admin = new pg.Pool({ connectionString: world.databaseUrl });
      try {
        u = await unitStockWorld(world, admin);
        const party = await admin.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
        );
        supplier = party.rows[0]!.id;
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

const newItem = async () => {
  const recordId = randomUUID();
  await world.invoke('item_create', {
    recordId,
    values: {
      [field('item_sku')]: `U-${recordId.slice(0, 8)}`,
      [field('item_name')]: 'Costed part',
      [field('item_description')]: null,
      [field('item_base_unit')]: 'EA',
      [field('item_price_cad')]: '25',
    },
    relations: {},
  });
  return recordId;
};
/** Ten at 5 and ten at 15: 10.00 each (no bill, so no landed charges). */
const receive = (item: string, at: string) =>
  seedInventoryValuation({
    item,
    location: at,
    customer: supplier,
    scope: COMPANY,
    invoke: world.invoke,
    create: (local, values, relations) =>
      world.create(local, values, relations),
  });

/** Review one stock document, as its Task page does; the answer confirms it. */
async function reviewed(operationId: string, record: string) {
  const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const { review, grant } = await world.runtime.entry.run(manager, (view) =>
    world.runtime.operationGateway.prepareIssueConfirmation(
      view,
      operationId,
      record,
      COMPANY,
    ),
  );
  return async () => {
    const posted = await world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          confirmationGrant: grant,
          idempotencyKey: randomUUID(),
        },
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(posted.outcome, 'succeeded');
  };
}
async function post(operationId: string, record: string) {
  await (
    await reviewed(operationId, record)
  )();
  const { rows } = await admin.query<{ cost: string }>(
    `SELECT concat_ws(' ',m.effect,trim_scale(m.quantity_delta),m.disposition,c.currency,c.minor_delta) AS cost
       FROM platform.inventory_movement_facts m
       LEFT JOIN platform.inventory_cost_components c USING (tenant_id,environment_id,company_id,movement_id)
      WHERE m.source_record_id=$1`,
    [record],
  );
  assert.equal(rows.length, 1);
  return rows[0]!.cost;
}
const header = (name: string, effective: string) => ({
  [field(`${name}_kind`)]: `${NS}:option.${name}_kind_manual`,
  [field(`${name}_currency`)]: 'CAD',
  [field(`${name}_date`)]: new Date().toISOString().slice(0, 10),
  [effective]: new Date().toISOString(),
});
async function takeOut(item: string, at: string, quantity: string) {
  const [recordId, line] = [randomUUID(), randomUUID()];
  const { roles, lines } = take.block;
  await world.invoke(`${take.name}_create`, {
    recordId,
    legalEntityId: COMPANY,
    relations: {},
    values: header(take.name, roles.effectiveAt),
  });
  await world.invoke(`${take.name}_line_create`, {
    recordId: line,
    legalEntityId: COMPANY,
    values: {
      [field(`${take.name}_line_number`)]: '1',
      [field(`${take.name}_line_side`)]:
        `${NS}:option.${take.name}_line_side_debit`,
      [roles.quantity]: quantity,
      [roles.unit]: 'EA',
    },
    relations: {
      [lines.relation]: recordId,
      [roles.item]: item,
      [roles.location]: at,
      [roles.costObject]: recordId,
    },
  });
  await world.invoke(`${take.name}_ready`, { recordId, expectedRevision: 1 });
  return {
    recordId,
    cost: await post(take.operation.operationId, recordId),
  };
}
async function putBack(taken: { recordId: string }) {
  const recordId = randomUUID();
  await world.invoke(`${back.name}_create`, {
    recordId,
    legalEntityId: COMPANY,
    relations: { [back.block.roles.originalIssue]: taken.recordId },
    values: header(back.name, back.block.roles.effectiveAt),
  });
  await world.invoke(`${back.name}_ready`, { recordId, expectedRevision: 1 });
  return post(back.operation.operationId, recordId);
}

/** The same costed work on two items; the unit's own item is the first. */
async function costedWork(handOver: boolean) {
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  const [own, other] = [await newItem(), await newItem()];
  for (const item of [own, other]) await receive(item, from);
  const costs: string[] = [];
  const cycle = async (quantity: string) => {
    for (const item of [own, other]) {
      const taken = await takeOut(item, from, quantity);
      costs.push(taken.cost, await putBack(taken));
    }
  };
  const before = [];
  for (const item of [own, other]) {
    const taken = await takeOut(item, from, '2');
    costs.push(taken.cost);
    before.push(taken);
  }
  const v = handOver
    ? await u.confirmedVisit(await u.unitOf(from, out, own))
    : undefined;
  const sent = await v?.handOver();
  await cycle('3');
  // Taken before the unit left, put back while it is out.
  for (const taken of before) costs.push(await putBack(taken));
  if (v && sent) {
    assert.equal(await u.onHand(out, own), 1);
    await v.giveBack(sent.revision);
  }
  await cycle('4');
  assert.deepEqual(
    [await u.onHand(from, own), await u.onHand(from, other)],
    [20, 20],
  );
  return costs;
}

const scoped = async (client: pg.PoolClient) => {
  const { rows } = await client.query<{ r: string }>(
    `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true),
       set_config('north_star.principal_id',(SELECT principal_id::text FROM platform.booking_approval_grants LIMIT 1),true),
       release_id::text AS r FROM platform.active_release_pointers LIMIT 1`,
  );
  return rows[0]!.r;
};

test('costed takes and put-backs cost the same with a unit out, and after it came back, as with no hand-over at all', async () => {
  // First: no transfer exists anywhere in the company yet.
  const plain = await costedWork(false);
  assert.deepEqual(plain.slice(0, 4), [
    'issue -2 complete CAD -2000',
    'issue -2 complete CAD -2000',
    'issue -3 complete CAD -3000',
    'return 3 complete CAD 3000',
  ]);
  const { rows } = await admin.query(
    'SELECT FROM platform.stock_accounting_companies',
  );
  assert.equal(rows.length, 0, 'this company must not be in stock accounting');
  assert.deepEqual(await costedWork(true), plain);
});

test('a transfer with neither a legacy grant nor a custody grant still withholds the company cost history', async () => {
  await (await u.confirmedVisit((await u.stockedUnit()).unit)).handOver();
  const client = await admin.connect();
  const history = async (releaseId: string) =>
    (
      await client.query<{ known: boolean }>(
        'SELECT north_star_internal.inventory_book_history($1,$2,$3) IS NOT NULL AS known',
        [take.operation.operationId, COMPANY, releaseId],
      )
    ).rows[0]!.known;
  try {
    await client.query('BEGIN');
    const releaseId = await scoped(client);
    assert.equal(await history(releaseId), true);
    await client.query("SET LOCAL session_replication_role='replica'");
    for (const change of [
      `reviewed=reviewed-'custody'`,
      `source_revision=source_revision+1`,
      `source_record_id=gen_random_uuid()`,
    ]) {
      await client.query('SAVEPOINT genuine');
      const changed = await client.query(
        `UPDATE platform.inventory_document_grants SET ${change} WHERE grant_id=(SELECT grant_id
           FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL AND reviewed ? 'custody' LIMIT 1)`,
      );
      assert.equal(changed.rowCount, 1);
      assert.equal(
        await history(releaseId),
        false,
        `an unproven transfer was read as neutral (${change})`,
      );
      await client.query('ROLLBACK TO SAVEPOINT genuine');
    }
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

const waitsOnItem = async (holder: number, statement: string) => {
  const deadline = performance.now() + 10_000;
  for (;;) {
    const { rows } = await admin.query<{ query: string }>(
      'SELECT query FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',
      [holder],
    );
    if (rows[0]) return assert.match(rows[0].query, new RegExp(statement, 'u'));
    assert.ok(performance.now() < deadline, 'nothing waited for the item');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

test("a hand-over takes its item's row in the booking engine's own order, before a record that sorts after it", async () => {
  const s = await u.stockedUnit();
  const v = await u.confirmedVisit(s.unit);
  const holder = await admin.connect();
  try {
    await holder.query('BEGIN');
    const pid = (
      await holder.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    ).rows[0]!.pid;
    await holder.query(
      `SELECT FROM ${u.table('item')} WHERE record_id=$1 FOR UPDATE`,
      [u.item],
    );
    // The booking step itself waits for the item, not the posting after it.
    const out = v.handOver();
    out.catch(() => undefined);
    await waitsOnItem(pid, 'platform\\.booking_apply');
    // An authored owner may sort after the item. While the item is held, its
    // row must still be free: whoever holds the item may want it next.
    const order = await world.create('sales_order', {
      customer_party_id: supplier,
      order_date: new Date().toISOString(),
      requested_date: null,
      currency: 'CAD',
      notes: null,
      payment_terms: `${NS}:option.sales_order_payment_terms_net_30`,
      freight_amount: '0',
      other_fee_amount: '0',
      ship_to_name: 'Dock',
      ship_to_street: '1 Way',
      ship_to_city: 'Calgary',
      ship_to_region: 'AB',
      ship_to_postal_code: 'T2P 0A1',
      ship_to_country: 'Canada',
    });
    const other = await admin.connect();
    try {
      await other.query('BEGIN');
      await other.query("SET LOCAL lock_timeout='500ms'");
      await assert.rejects(
        other.query(
          'SELECT north_star_internal.booking_lock_endpoint_plans(tenant_id,environment_id,$1,$2) FROM platform.active_release_pointers',
          [
            u.storage,
            JSON.stringify([
              {
                binding: {
                  ownerEntity: `${NS}:entity.sales_order`,
                  resourceEntity: `${NS}:entity.sales_order`,
                },
                member: { recordId: order.recordId },
                target: order.recordId,
                stockItem: { entity: `${NS}:entity.item`, id: u.item },
              },
            ]),
          ],
        ),
        { code: '55P03' },
        'the record was locked without waiting for the item',
      );
    } finally {
      await other.query('ROLLBACK');
      other.release();
    }
    await holder.query('ROLLBACK');
    assert.equal((await out).state, 'inUse');
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
});

test(`hand-over against a Hold on the unit's own item by the same record, ${String(ROUNDS)} rounds: no deadlock`, async () => {
  const start = await deadlocks();
  for (let round = 0; round < ROUNDS; round += 1) {
    const s = await u.stockedUnit();
    const v = await u.confirmedVisit(s.unit);
    const revision = (await world.read('custom_visit', v.visit)).revision;
    const settled = await Promise.allSettled([
      v.handOver(),
      world.invoke('custom_visit_spare_hold', {
        recordId: v.visit,
        expectedRevision: revision,
        arguments: {
          resourceId: u.item,
          quantity: '1',
          interval: {
            kind: 'time',
            start: u.local(30 + 10 * round),
            end: u.local(36 + 10 * round),
          },
        },
      }),
    ]);
    for (const one of settled)
      assert.equal(
        one.status,
        'fulfilled',
        String((one as { reason?: unknown }).reason),
      );
    assert.deepEqual(await u.sides(s), [0, 1]);
  }
  assert.equal(await deadlocks(), start, 'a 40P01 was hidden by a retry');
});

const deadlocks = async () =>
  (
    await admin.query<{ n: string }>(
      'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
    )
  ).rows[0]!.n;

/** Until `n` sessions of this database wait for a lock. */
const queued = async (n: number) => {
  const deadline = performance.now() + 10_000;
  for (;;) {
    const { rows } = await admin.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
    );
    if (rows[0]!.n >= n) return;
    assert.ok(performance.now() < deadline, `${String(n)} never waited`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

/**
 * One visit that holds stock of the unit's own item at another place, its
 * "Take from stock" slip (or the slip's put-back) reviewed and ready to
 * confirm, and its booked unit ready to hand over.
 */
async function visitWithSlip(kind: 'take' | 'put back') {
  const s = await u.stockedUnit();
  const shelf = await u.location('Shelf');
  await openingStock(world, u.item, shelf, '5');
  const v = await u.confirmedVisit(s.unit);
  await world.invoke(`${VISIT_LINES}_create`, {
    recordId: randomUUID(),
    legalEntityId: COMPANY,
    values: {
      [field(`${VISIT_LINES}_line_number`)]: '1',
      [field(`${VISIT_LINES}_qty`)]: '3',
    },
    relations: {
      [`${NS}:relation.${VISIT_LINES}_parent`]: v.visit,
      [`${NS}:relation.${VISIT_LINES}_item`]: u.item,
      [`${NS}:relation.${VISIT_LINES}_take_from`]: shelf,
    },
  });
  await world.invoke('custom_visit_action_begin', {
    recordId: v.visit,
    expectedRevision: (await world.read('custom_visit', v.visit)).revision,
  });
  const draft = async (verb: string, recordId: string) =>
    (await world.invoke(`${VISIT_LINES}_stock_draft_${verb}`, { recordId }))
      .readBack!.recordId;
  const issue = `${NS}:operation.${VISIT_LINES}_stock_slip_take`;
  const slip = await draft('take', v.visit);
  if (kind === 'take')
    return { s, shelf, v, left: 2, confirm: await reviewed(issue, slip) };
  await (
    await reviewed(issue, slip)
  )();
  assert.equal(await u.onHand(shelf), 2);
  return {
    s,
    shelf,
    v,
    left: 5,
    confirm: await reviewed(
      `${NS}:operation.${VISIT_LINES}_stock_return_put_back`,
      await draft('put_back', slip),
    ),
  };
}

// The item is held until both sides wait, so each round is one exact order:
// whoever asked first gets the item first.
for (const kind of ['take', 'put back'] as const)
  for (const first of ['slip', 'hand-over'] as const)
    test(`hand-over against confirming a "${kind}" slip of the same record and item elsewhere, ${first} first: both finish, no deadlock`, async () => {
      const { s, shelf, v, left, confirm } = await visitWithSlip(kind);
      const start = await deadlocks();
      const holder = await admin.connect();
      const running: Promise<unknown>[] = [];
      try {
        await holder.query('BEGIN');
        await holder.query(
          `SELECT FROM ${u.table('item')} WHERE record_id=$1 FOR UPDATE`,
          [u.item],
        );
        const sides = [confirm, () => v.handOver()];
        if (first === 'hand-over') sides.reverse();
        for (const [index, side] of sides.entries()) {
          const one = side();
          one.catch(() => undefined);
          running.push(one);
          await queued(index + 1);
        }
      } finally {
        await holder.query('ROLLBACK');
        holder.release();
      }
      const settled = await Promise.allSettled(running);
      assert.equal(await deadlocks(), start, 'the two undid each other: 40P01');
      assert.deepEqual(
        settled.map((one) =>
          one.status === 'fulfilled' ? 'done' : String(one.reason),
        ),
        ['done', 'done'],
      );
      assert.deepEqual(await u.sides(s), [0, 1]);
      assert.equal(await u.onHand(shelf), left);
    });

test('a hand-over time that is no time is refused on a stock-linked role exactly as on an unlinked one, with booking and stock unchanged', async () => {
  const s = await u.stockedUnit();
  const v = await u.confirmedVisit(s.unit);
  // The same record's other tracked role, which moves no stock.
  const other = async (
    verb: string,
    args: Record<string, ImmutableJsonValue>,
  ) =>
    (
      await world.invoke(`custom_visit_spare_${verb}`, {
        recordId: v.visit,
        expectedRevision: (await world.read('custom_visit', v.visit)).revision,
        arguments: args,
      })
    ).capabilityResult as unknown as Booking;
  const held = await other('hold', {
    resourceId: u.item,
    quantity: '1',
    interval: { kind: 'now', end: u.local(6) },
  });
  const spare = await other('confirm', {
    bookingId: held.bookingId,
    bookingRevision: held.revision,
  });
  const refusal = async (started: Promise<unknown>) =>
    started.then(
      () => 'accepted',
      (error: { code?: unknown; message?: unknown }) =>
        `${String(error.code)} ${String(error.message)}`,
    );
  // After both bookings began, so a reading of it would be accepted.
  const at = new Date().toISOString();
  for (const effectiveAt of [
    at.replace('Z', ''),
    at.slice(0, 16),
    at.slice(0, 10),
    '2026-02-30T10:00:00Z',
    '',
    'now',
    // PostgreSQL reads these as times; the booking engine's pattern does not.
    'infinity',
    'epoch',
    Date.parse(at),
    true,
  ]) {
    const press = { effectiveAt, reason: 'Written down later' };
    const linked = await refusal(
      v.press('start', {
        ...press,
        bookingId: v.bookingId,
        bookingRevision: v.revision,
      }),
    );
    const plain = await refusal(
      other('start', {
        ...press,
        bookingId: spare.bookingId,
        bookingRevision: spare.revision,
      }),
    );
    const stated = JSON.stringify(effectiveAt);
    assert.notEqual(linked, 'accepted', `${stated} was read as a time`);
    assert.equal(linked, plain, stated);
    if (effectiveAt !== '2026-02-30T10:00:00Z')
      assert.match(linked, /booking\.invalidEffectiveTime$/u, stated);
    assert.deepEqual(await u.booked(v.bookingId), {
      state: 'confirmed',
      revision: v.revision,
    });
    assert.deepEqual(await u.sides(s), [1, 0]);
  }
  await v.handOver();
  assert.deepEqual(await u.sides(s), [0, 1]);
});

// Last: it moves this database to the next release.
test('a unit that left as stock says so when a later release no longer links its role, and stays out', async () => {
  const s = await u.stockedUnit();
  const v = await u.confirmedVisit(s.unit);
  const out = await v.handOver();
  const compiledApplication = unlinked();
  const open = () =>
    openComposedApplicationRuntime({
      compiledApplication,
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
    });
  // UNIT-STOCK-2: such a release is not activated while the unit is out; the
  // release that links the role stays live, so the unit can still come back.
  const live = async () =>
    (
      await admin.query<{ r: string }>(
        'SELECT release_id::text AS r FROM platform.active_release_pointers',
      )
    ).rows[0]!.r;
  const before = await live();
  await (await open()).close();
  assert.equal(await live(), before, 'the link was removed with a unit out');
  // One that was activated before that check existed (0222) is still possible.
  await admin.query(
    'ALTER TABLE platform.active_release_pointers DISABLE TRIGGER booking_stock_activation',
  );
  const next = await open();
  assert.notEqual(await live(), before);
  try {
    const later = worldOver(
      next,
      world.databaseName,
      world.databaseUrl,
      world.tenantSlug,
    );
    await assert.rejects(
      later.invoke('custom_visit_rental_return', {
        recordId: v.visit,
        expectedRevision: (await later.read('custom_visit', v.visit)).revision,
        arguments: {
          bookingId: v.bookingId,
          bookingRevision: out.revision,
          reason: null,
        },
      }),
      { message: 'booking.stockLinkRemoved' },
    );
  } finally {
    await next.close();
  }
  assert.equal((await u.booked(v.bookingId)).state, 'inUse');
  assert.deepEqual(await u.sides(s), [0, 1]);
});
