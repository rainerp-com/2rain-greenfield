// postgres-suite: postgres-330 (estimate 133 s)
/**
 * MERGE-RECORDS-1, slice 1b on real PostgreSQL, in a company without stock
 * accounting: all stock of a duplicate part moves at its exact cost in one
 * posting with the archive, once, whoever presses and however often; and the
 * refusals that keep a wrong quantity or value from moving.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { Pool } from 'pg';

import type {
  MergePair,
  RecordMergeAnswer,
} from '../../packages/postgres-provider/src/record-merge.js';
import { COMPANY } from '../agent/agent-world.js';
import { readFrozenCostBook } from '../../packages/postgres-provider/src/frozen-cost-book.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';

type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];
const ITEM = 'northstar.app:entity.item';

let w: World;
let supplier: string;
let release = () => {};
let closed: Promise<void> = Promise.resolve();
before(
  async () => {
    await new Promise<void>((ready, failed) => {
      closed = withStockDocuments(
        'part',
        async (world) => {
          w = world;
          supplier = await w.master('party');
          await w.world.invoke('party_role_create', {
            recordId: randomUUID(),
            values: {
              [w.ns + 'field.party_role_kind']: w.ns + 'option.supplier',
              [w.ns + 'field.party_role_status']: w.ns + 'option.active',
            },
            relations: { [w.ns + 'relation.party_role_party']: supplier },
          });
          ready();
          await new Promise<void>((done) => {
            release = done;
          });
        },
        true,
      );
      closed.catch(failed);
    });
  },
  { timeout: 300_000 },
);
after(async () => {
  release();
  await closed;
});

const newItem = async (sku: string, unit = 'EA') => {
  const recordId = randomUUID();
  const made = await w.world.invoke('item_create', {
    recordId,
    values: {
      [w.ns + 'field.item_sku']: sku,
      [w.ns + 'field.item_name']: 'Part ' + sku,
      [w.ns + 'field.item_base_unit']: unit,
    },
    relations: {},
  });
  assert.equal(made.outcome, 'succeeded');
  return recordId;
};
/** Bought, received, billed and paid: 10 for each cost, in its own closed
 * order. `billed` false leaves the received goods without a bill. */
const receive = async (
  item: string,
  costs: readonly string[],
  billed = true,
) => {
  const seeded = await seedInventoryValuation(
    {
      item,
      location: w.location,
      customer: supplier,
      scope: COMPANY,
      invoke: w.world.invoke,
      create: (local, values, relations) =>
        w.world.create(
          local,
          local === 'purchase_order'
            ? { ...values, freight_amount: null, other_fee_amount: null }
            : local === 'purchase_order_line'
              ? { ...values, tax_rate_percent: '0' }
              : values,
          relations,
        ),
    } satisfies Parameters<typeof seedInventoryValuation>[0],
    { costs: [...costs] },
  );
  for (const { order } of seeded.receipts) {
    if (billed) await payBill(order.recordId);
    await closeOrder(order.recordId);
  }
  return seeded.receipts.map(({ order }) => order.recordId);
};
/** The supplier's bill for all that came, posted and paid. */
const payBill = async (order: string) => {
  const post = async (
    kind: string,
    values: Record<string, string | null>,
    relations: Record<string, string>,
  ) => {
    const draft = await w.world.create('vendor_' + kind, values, relations);
    const posted = await w.world.invoke('vendor_' + kind + '_post', {
      recordId: draft.recordId,
      expectedRevision: draft.revision,
    });
    assert.equal(posted.outcome, 'succeeded');
    return draft.recordId;
  };
  const at = new Date().toISOString();
  const bill = await post(
    'bill',
    {
      state: w.ns + 'option.vendor_bill_state_draft',
      bill_date: at,
      supplier_total: '990',
    },
    { order },
  );
  await post(
    'payment',
    {
      state: w.ns + 'option.vendor_payment_state_draft',
      payment_date: at,
      amount: '990',
      method: w.ns + 'option.vendor_payment_method_cheque',
    },
    { bill },
  );
};
const closeOrder = async (recordId: string) => {
  const { rows } = await w.pool.query<{ revision: string }>(
    `SELECT revision::text FROM ${w.table(w.ns + 'entity.purchase_order')} WHERE record_id=$1`,
    [recordId],
  );
  const done = await w.world.invoke('purchase_order_close', {
    recordId,
    expectedRevision: Number(rows[0]!.revision),
  });
  assert.equal(done.outcome, 'succeeded');
};

const merges = () => w.runtime.recordMerges;
const preview = (pair: MergePair) =>
  w.runtime.entry.run(w.manager, (view) => merges().preview(view, pair));
type Preview = Extract<RecordMergeAnswer, { kind: 'preview' }>;
const ready = async (pair: MergePair) => {
  const answer = await preview(pair);
  assert.ok(
    answer.kind === 'preview' && answer.confirmation,
    JSON.stringify(answer),
  );
  return answer;
};
const confirm = (pair: MergePair, seen: Preview, requestKey = randomUUID()) =>
  w.runtime.entry.run(w.manager, (view) =>
    merges().confirm(view, { ...pair, ...seen.confirmation!, requestKey }),
  );
const pairOf = (duplicateId: string, keepId: string): MergePair => ({
  entityId: ITEM,
  duplicateId,
  keepId,
});
const column = (entity: string, field: string) =>
  '"' +
  w.f.storage.entities
    .find((e) => e.entityId === w.ns + 'entity.' + entity)!
    .columns.find((c) => c.canonicalFieldId === w.ns + 'field.' + field)!
    .physicalName +
  '"';
const onHand = async (item: string) => {
  const { rows } = await w.pool.query<{ quantity: string }>(
    `SELECT trim_scale(coalesce(sum(${column('inventory_movement', 'inventory_movement_quantity_delta')}),0))::text AS quantity
       FROM ${w.table(w.ns + 'entity.inventory_movement')}
      WHERE ${column('inventory_movement', 'inventory_movement_item_id')}::text=$1`,
    [item],
  );
  return rows[0]!.quantity;
};
const facts = async (item: string) =>
  (
    await w.pool.query<{ effect: string; quantity: string; minor: string }>(
      `SELECT m.effect,trim_scale(m.quantity_delta)::text AS quantity,k.minor_delta::text AS minor
         FROM platform.inventory_movement_facts m
         JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.item_id=$1 ORDER BY m.recorded_at,m.effect DESC`,
      [item],
    )
  ).rows.map((r) => [r.effect, r.quantity, r.minor]);
const archived = async (item: string) =>
  (
    await w.pool.query<{ archived: boolean }>(
      `SELECT archived_at IS NOT NULL AS archived FROM ${w.table(ITEM)} WHERE record_id=$1`,
      [item],
    )
  ).rows[0]!.archived;

test('all stock moves at its exact cost, and the archive with it', async () => {
  const [old, kept] = [await newItem('MS-1-OLD'), await newItem('MS-1')];
  await receive(old, ['1.3335']);
  await receive(kept, ['8']);
  const pair = pairOf(old, kept);
  const seen = await ready(pair);
  assert.deepEqual(seen.stock, {
    quantity: '10',
    unitId: 'EA',
    locations: 1,
    values: ['CAD 13.34'],
    uncosted: '0',
  });
  const key = randomUUID();
  const done = await confirm(pair, seen, key);
  assert.ok(done.kind === 'merged' && done.stockMoved, JSON.stringify(done));
  assert.deepEqual(
    [await onHand(old), await onHand(kept), await archived(old)],
    ['0', '20', true],
  );
  assert.deepEqual(await facts(old), [['mergeOut', '-10', '-1334']]);
  assert.deepEqual(await facts(kept), [['mergeIn', '10', '1334']]);

  // The same press again and a new one move nothing more.
  assert.equal((await confirm(pair, seen, key)).kind, 'merged');
  assert.equal((await confirm(pair, seen)).kind, 'merged');
  assert.equal(await onHand(kept), '20');

  // Its stock is gone, so the duplicate cannot be restored.
  const { rows } = await w.pool.query<{ revision: string }>(
    `SELECT revision::text FROM ${w.table(ITEM)} WHERE record_id=$1`,
    [old],
  );
  await assert.rejects(
    w.world.invoke('item_restore', {
      recordId: old,
      expectedRevision: Number(rows[0]!.revision),
    }),
    /its stock moved to the record that stayed/u,
  );
});

test('two people who merge the same part at once move its stock once', async () => {
  const [old, kept] = [await newItem('MS-2-OLD'), await newItem('MS-2')];
  await receive(old, ['3']);
  const pair = pairOf(old, kept);
  const seen = [await ready(pair), await ready(pair)];
  const answers = await Promise.all(
    seen.map((one) => confirm(pair, one).catch((error: unknown) => error)),
  );
  assert.ok(
    answers.some((a) => (a as RecordMergeAnswer).kind === 'merged'),
    JSON.stringify(answers),
  );
  assert.deepEqual([await onHand(old), await onHand(kept)], ['0', '10']);
  assert.deepEqual(await facts(kept), [['mergeIn', '10', '3000']]);
});

test('stock that arrives after the preview must be looked at again', async () => {
  const [old, kept] = [await newItem('MS-3-OLD'), await newItem('MS-3')];
  await receive(old, ['3']);
  const pair = pairOf(old, kept);
  const seen = await ready(pair);
  await receive(old, ['4']);
  assert.deepEqual(await confirm(pair, seen), {
    kind: 'refused',
    reason: 'changed',
  });
  assert.deepEqual([await onHand(old), await onHand(kept)], ['20', '0']);
});

test('no stock moves when the archive does not happen', async () => {
  const [old, kept] = [await newItem('MS-4-OLD'), await newItem('MS-4')];
  await receive(old, ['3']);
  const pair = pairOf(old, kept);
  const seen = await ready(pair);
  const gateway = w.runtime.operationGateway as unknown as {
    invoke: (...args: never[]) => Promise<unknown>;
  };
  // The archive is skipped behind the posting's back: the database itself
  // refuses to commit half a merge.
  gateway.invoke = () => Promise.resolve({ outcome: 'succeeded' });
  try {
    const answer = await confirm(pair, seen).catch((error: unknown) => error);
    assert.notEqual((answer as RecordMergeAnswer).kind, 'merged');
  } finally {
    delete (gateway as { invoke?: unknown }).invoke;
  }
  assert.deepEqual(
    [await onHand(old), await onHand(kept), await archived(old)],
    ['10', '0', false],
  );
  assert.equal((await confirm(pair, await ready(pair))).kind, 'merged');
});

test('goods received and not billed yet keep the part where it is', async () => {
  const [old, kept] = [await newItem('MS-4B-OLD'), await newItem('MS-4B')];
  const [order] = await receive(old, ['3'], false);
  const pair = pairOf(old, kept);
  const seen = await preview(pair);
  assert.ok(seen.kind === 'preview', JSON.stringify(seen));
  assert.deepEqual(
    seen.blockers.map((g) => [g.entityId, g.shown.map((s) => s.recordId)]),
    [[w.ns + 'entity.purchase_order', [order]]],
    'a closed order whose goods were never billed was taken for finished',
  );
  await payBill(order!);
  assert.equal((await confirm(pair, await ready(pair))).kind, 'merged');
});

test('goods that come back under a merged part go on to the one that stayed, at what they cost', async () => {
  const [old, kept] = [await newItem('MS-4C-OLD'), await newItem('MS-4C')];
  await receive(old, ['1.335']);
  const issue = await w.draft('3', undefined, false, old);
  assert.equal((await w.post(await w.review(issue.id))).outcome, 'succeeded');
  const putBack = w.f.fullReturn!.operation.operationId;
  // One of the three comes back before the merge: a third of the 4.01 that
  // left is 1.34 to the cent.
  const early = await w.review(
    await w.createReturn(issue.id, undefined, [
      { line: issue.line, quantity: '1' },
    ]),
    putBack,
  );
  await w.post(early, randomUUID(), early.grant, putBack);
  const pair = pairOf(old, kept);
  const seen = await ready(pair);
  assert.deepEqual(
    seen.laterReturns,
    { land: true, refused: true, sendBack: false, inBooks: false },
    'the preview says nothing true of later returns',
  );
  assert.equal((await confirm(pair, seen)).kind, 'merged');
  // 13.35 came, 4.01 left, 1.34 of it is back: 10.68 for the eight left.
  assert.deepEqual(await facts(old), [
    ['issue', '-3', '-401'],
    ['return', '1', '134'],
    ['mergeOut', '-8', '-1068'],
  ]);
  assert.deepEqual(await facts(kept), [['mergeIn', '8', '1068']]);
  const reviewed = await w.review(
    await w.createReturn(issue.id, undefined, [
      { line: issue.line, quantity: '2' },
    ]),
    putBack,
  );
  await w.post(reviewed, randomUUID(), reviewed.grant, putBack);
  // The last part of the 4.01 is the rest of it: 2.67.
  assert.deepEqual(
    [await onHand(old), await onHand(kept)],
    ['0', '10'],
    'two pieces came back to a part nobody can use, merge or restore',
  );
  assert.deepEqual((await facts(old)).slice(3), [
    ['return', '2', '267'],
    ['mergeOut', '-2', '-267'],
  ]);
  assert.deepEqual(await facts(kept), [
    ['mergeIn', '8', '1068'],
    ['mergeIn', '2', '267'],
  ]);
});

test('COUNT-ORDER-2: what a merge carries on is no adjustment by hand, and holds no count', async () => {
  const [old, kept] = [await newItem('MS-4D-OLD'), await newItem('MS-4D')];
  await receive(old, ['1']);
  const issue = await w.draft('3', undefined, false, old);
  assert.equal((await w.post(await w.review(issue.id))).outcome, 'succeeded');
  const pair = pairOf(old, kept);
  assert.equal((await confirm(pair, await ready(pair))).kind, 'merged');
  // Seven are left; eight are counted.
  const count = randomUUID();
  await w.world.create(
    'stock_count',
    {
      kind: w.ns + 'option.stock_count_kind_initial',
      state: w.ns + 'option.stock_count_state_draft',
      location_id: w.location,
      counted_at: new Date().toISOString(),
      reason_code: 'PHYSICAL_COUNT',
      reason_narrative: 'Cycle count',
      count_type: w.ns + 'option.stock_count_count_type_opening',
      counting_mode: w.ns + 'option.stock_count_counting_mode_open',
    },
    {},
    count,
  );
  await w.world.create(
    'stock_count_line',
    {
      line_number: '1',
      item_id: kept,
      unit_id: 'EA',
      physical_quantity: '8',
      expected_quantity: '0',
      counted_quantity: '0',
      variance_quantity: '0',
    },
    { session: count },
  );
  const press = async (action: string, expectedRevision: number) => {
    const done = await w.world.invoke('stock_count_' + action, {
      recordId: count,
      expectedRevision,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done.readBack!.revision;
  };
  const revision = await press('review', await press('start', 1));
  // Two that were taken before come back under the old name, and go on.
  const putBack = w.f.fullReturn!.operation.operationId;
  const back = await w.review(
    await w.createReturn(issue.id, undefined, [
      { line: issue.line, quantity: '2' },
    ]),
    putBack,
  );
  await w.post(back, randomUUID(), back.grant, putBack);
  assert.equal(await onHand(kept), '9');
  await press('post', revision);
  assert.equal(await onHand(kept), '10');
});

const guardsOf = async (pair: MergePair) => {
  const answer = await preview(pair);
  assert.ok(answer.kind === 'preview', JSON.stringify(answer));
  assert.equal(answer.confirmation, null);
  return answer;
};

test('parts kept in different units are never merged', async () => {
  const pair = pairOf(await newItem('MS-5-OLD', 'BOX'), await newItem('MS-5'));
  assert.deepEqual((await guardsOf(pair)).guards, ['stockUnit']);
});

test('an unfinished count of either part refuses the merge by name', async () => {
  const [old, kept] = [await newItem('MS-6-OLD'), await newItem('MS-6')];
  await receive(old, ['3']);
  const at = new Date().toISOString();
  for (const [index, item] of [old, kept].entries()) {
    const count = randomUUID();
    await w.world.create(
      'stock_count',
      {
        kind: w.ns + 'option.stock_count_kind_initial',
        state: w.ns + 'option.stock_count_state_draft',
        location_id: w.location,
        counted_at: at,
        reason_code: 'PHYSICAL_COUNT',
        reason_narrative: 'Cycle count',
        count_type: w.ns + 'option.stock_count_count_type_cycle',
        counting_mode: w.ns + 'option.stock_count_counting_mode_open',
      },
      {},
      count,
    );
    await w.world.create(
      'stock_count_line',
      {
        line_number: '1',
        item_id: item,
        unit_id: 'EA',
        physical_quantity: '10',
        expected_quantity: '0',
        counted_quantity: '0',
        variance_quantity: '0',
      },
      { session: count },
    );
    const answer = await guardsOf(pairOf(old, kept));
    assert.ok(
      answer.blockers.some(
        (g) => g.entityId === w.ns + 'entity.stock_count' && g.count > index,
      ),
      JSON.stringify(answer.blockers),
    );
  }
});

test('stock without the right to post it stays where it is', async () => {
  const [old, kept] = [await newItem('MS-7-OLD'), await newItem('MS-7')];
  await receive(old, ['3']);
  const pair = pairOf(old, kept);
  const seen = await ready(pair);
  const grant = (sql: string) =>
    w.pool.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${sql}
        WHERE permission_id=$1`,
      [w.ns + 'permission.inventory_transaction_post'],
    );
  await grant('transaction_timestamp()');
  try {
    assert.deepEqual((await guardsOf(pair)).guards, ['stockRight']);
    const answer = await confirm(pair, seen);
    assert.ok(answer.kind === 'preview' && answer.confirmation === null);
  } finally {
    await grant('NULL');
  }
  assert.deepEqual([await onHand(old), await onHand(kept)], ['10', '0']);
});

/** Counted in at a location, with no cost. */
const adjustIn = async (item: string, location: string, quantity: string) => {
  const stock = randomUUID();
  const at = new Date().toISOString();
  await w.world.create(
    'inventory_transaction',
    {
      actor_id: 'fixture',
      effective_at: at,
      recorded_at: at,
      reason_code: 'SETUP',
      reason_narrative: 'Opening balance',
      source_id: stock,
      source_type: 'inventoryTransaction',
      state: w.ns + 'option.inventory_transaction_state_draft',
      type: w.ns + 'option.inventory_transaction_type_adjustment',
    },
    {},
    stock,
  );
  await w.world.create(
    'inventory_transaction_line',
    {
      item_id: item,
      to_location_id: location,
      line_number: '1',
      quantity,
      unit_id: 'EA',
    },
    { transaction: stock },
  );
  const done = await w.world.invoke('inventory_transaction_post', {
    recordId: stock,
    expectedRevision: 1,
  });
  assert.equal(done.outcome, 'succeeded');
};

test('every location keeps its quantity, and stock without a cost arrives without one', async () => {
  const [old, kept] = [await newItem('MS-8-OLD'), await newItem('MS-8')];
  const second = randomUUID();
  const made = await w.world.invoke('location_create', {
    recordId: second,
    values: {
      [w.ns + 'field.location_code']: 'MS-LOC',
      [w.ns + 'field.location_name']: 'Second shelf',
      [w.ns + 'field.location_type']: w.ns + 'option.location_type_storage',
      [w.ns + 'field.location_status']: w.ns + 'option.location_status_usable',
    },
    relations: {},
  });
  assert.equal(made.outcome, 'succeeded');
  await receive(old, ['3']);
  await adjustIn(old, second, '4');
  const pair = pairOf(old, kept);
  const seen = await ready(pair);
  assert.deepEqual(seen.stock, {
    quantity: '14',
    unitId: 'EA',
    locations: 2,
    values: ['CAD 30.00'],
    uncosted: '4',
  });
  assert.equal((await confirm(pair, seen)).kind, 'merged');
  const { rows } = await w.pool.query<{
    location: string;
    quantity: string;
    uncosted: string;
    minor: string;
  }>(
    `SELECT m.location_id::text AS location,trim_scale(m.quantity_delta)::text AS quantity,k.minor_delta::text AS minor,
            round((m.unvalued_quantity_delta->>'n')::numeric/(m.unvalued_quantity_delta->>'d')::numeric,6)::text AS uncosted
       FROM platform.inventory_movement_facts m
       JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE m.item_id=$1 AND m.effect='mergeIn' ORDER BY m.quantity_delta`,
    [kept],
  );
  assert.deepEqual(
    rows.map((r) => [r.location, r.quantity, r.minor, r.uncosted]),
    [
      [second, '4', '857', '1.142857'],
      [w.location, '10', '2143', '2.857143'],
    ],
  );
});

test('what a merge moved is valued only for a person who may read every cost behind it', async () => {
  const [old, kept] = [await newItem('MS-9-OLD'), await newItem('MS-9')];
  await receive(old, ['3']);
  await receive(w.item, ['3']);
  const issue = await w.draft('1');
  assert.equal((await w.post(await w.review(issue.id))).outcome, 'succeeded');
  const back = await w.createReturn(issue.id);
  const putBack = w.f.fullReturn!.operation.operationId;
  const reviewed = await w.review(back, putBack);
  await w.post(reviewed, randomUUID(), reviewed.grant, putBack);
  const pair = pairOf(old, kept);
  assert.equal((await confirm(pair, await ready(pair))).kind, 'merged');
  const { rows } = await w.pool.query<{ id: string }>(
    "SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE item_id=$1 AND effect='mergeIn'",
    [kept],
  );
  const moved = rows[0]!.id;
  const address = new URL(w.databaseUrl);
  const login = new Pool({
    database: address.pathname.slice(1),
    host: address.hostname,
    port: Number(address.port),
    user: 'north_star_runtime',
  });
  const costOf = () =>
    w.runtime.entry.run(w.manager, async (view) => {
      const book = await readFrozenCostBook(login, view, COMPANY, [
        {
          id: moved,
          item: kept,
          unit: 'EA',
          quantity: '10',
          effectiveAt: '',
          recordedAt: '',
          sourceType: 'documentStock',
          sourceId: '',
          sourceLine: '',
          role: 'adjustment',
          reversal: null,
        },
      ]);
      return (
        book && {
          stored: book.stored.has(moved),
          hidden: book.withheldItems?.has(kept),
        }
      );
    });
  assert.deepEqual(await costOf(), { stored: true, hidden: false });
  // Put back is one of the actions its cost may come from.
  const read = `${w.ns}permission.${w.f.fullReturn!.name}_read`;
  const set = (sql: string) =>
    w.pool.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${sql} WHERE permission_id=$1 RETURNING 1`,
      [read],
    );
  assert.ok((await set('transaction_timestamp()')).rowCount);
  try {
    assert.deepEqual(await costOf(), { stored: false, hidden: true });
  } finally {
    await set('NULL');
    await login.end();
  }
});

test('an owner-built document that is still a draft does not merge away', async () => {
  // A finished one is merged by the same block in merge-owed.test.ts.
  const entityId = w.f.block.header.entity;
  const [old, kept] = [await w.createHeader(), await w.createHeader()];
  const pair = { entityId, duplicateId: old, keepId: kept };
  const { blockers } = await guardsOf(pair);
  assert.deepEqual(
    blockers.map((g) => [g.entityId, g.count]),
    [[entityId, 1]],
  );
});
