// postgres-suite: postgres-396 (estimate 310 s)
/**
 * MAKE-STOCK-1 beside LEDGER-ENTRIES-2: a unit the company made goes out and is
 * billed in one press (lost and billed), and one later press takes both entries
 * back. The unit was made from one part of 9,400.00. A late cost of 10.00 is
 * put on it before it went, or while it is gone. The item is never without units
 * and with a value, the books and the value page agree, and what was finished
 * can be undone afterwards, to the cent.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { NS } from '../agent/agent-world.js';
import {
  brokenMoments,
  inventoryValueReader,
} from '../helpers/inventory-value-reader.js';
import {
  MADE_IDS,
  madeUnits,
  MAKER_BILL,
} from '../helpers/made-unit-design.js';
import { mirrorUndoWorld } from '../helpers/mirror-undo-world.js';
import { operatorEnablesStockBooksRoute } from '../helpers/stock-operator-fixture.js';
import { SLIP, TAKE_SLIP } from '../helpers/step-posting-fixture.js';

const ana = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('a made unit, lost and billed, taken back in one press', async (t) => {
  const s = await mirrorUndoWorld('mirror-undo-made', false, madeUnits);
  const { admin, company, world } = s;
  const runtime = world.runtime;
  const person = await runtime.entry.run(ana, (view) =>
    Promise.resolve([
      view.tenantId,
      view.environmentId,
      view.principalId,
      view.release.releaseId,
    ]),
  );
  const release = person[3]!;
  const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
    const db = await admin.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        person.slice(0, 3),
      );
      const result = await run(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  for (const [code, role] of [
    ['6000', 'expense'],
    ['2000', 'payable'],
  ] as const)
    if (
      !(await s.count(
        'SELECT count(*) AS n FROM platform.ledger_accounts WHERE kind_role_id=$1 AND active',
        [`northstar.ledger:role.${role}`],
      ))
    )
      await s.addAccount(code, role);
  for (const operation of [MADE_IDS.finish, MADE_IDS.undoFinish])
    await scoped((db) =>
      operatorEnablesStockBooksRoute(db, company, operation),
    );
  const zone = (
    await admin.query<{ zone: string }>(
      'SELECT time_zone AS zone FROM platform.inventory_tenant_calendars WHERE tenant_id=$1',
      [s.tenant],
    )
  ).rows[0]!.zone;
  /** This moment, to the millisecond, by the company's own clock. */
  const now = () => {
    const at = new Date();
    return {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: `${at
        .toLocaleString('sv-SE', { timeZone: zone })
        .replace(' ', 'T')}.${String(at.getMilliseconds()).padStart(3, '0')}`,
    };
  };
  const confirmed = async (operation: string, id: string) =>
    assert.equal(await (await s.reviewed(operation, id))(), 'done');
  const party = (
    await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${s.table(`${NS}:entity.party`)} WHERE archived_at IS NULL LIMIT 1`,
    )
  ).rows[0]!.id;
  const bill = async (amount: string) => {
    const id = await s.create(
      MAKER_BILL.slice('custom_'.length),
      { name: 'Outside', currency: 'CAD', document_date: await s.today() },
      { supplier: party },
    );
    await s.create(
      `${MAKER_BILL.slice('custom_'.length)}_lines`,
      { line_number: '1', item: 'Work', amount },
      { parent: id },
    );
    await confirmed(`${NS}:operation.${MAKER_BILL}_action_issue`, id);
    return id;
  };
  /** "Add cost to stock", 10.00 of an issued bill, on what was finished. */
  const later = async (finish: string) => {
    const source = await bill('10');
    const plan = await scoped(async (db) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
        [finish],
      );
      const of = [
        release,
        company,
        `${NS}:entity.${MAKER_BILL}`,
        source,
        JSON.stringify({
          amount: '10',
          split: 'quantity',
          receipts: rows[0]!.id,
        }),
      ];
      const { plan: made } = (
        await db.query<{ plan: { digest: string; stocked: string } }>(
          'SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan',
          of,
        )
      ).rows[0]!;
      await db.query(
        'SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)',
        [
          release,
          'test:operation.add',
          ...of.slice(1),
          made.digest,
          randomUUID(),
        ],
      );
      return made;
    });
    return { source, stocked: plan.stocked };
  };
  const offAgain = (source: string) =>
    scoped(async (db) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT addition_id AS id FROM platform.stock_cost_additions WHERE source_record_id=$1 AND undoes IS NULL',
        [source],
      );
      const of = [company, `${NS}:entity.${MAKER_BILL}`, source, rows[0]!.id];
      const { plan } = (
        await db.query<{ plan: { digest: string } }>(
          'SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan',
          of,
        )
      ).rows[0]!;
      await db.query(
        'SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8)',
        [release, 'test:operation.undo', ...of, plan.digest, randomUUID()],
      );
    });
  /** One unit of a new item, made from one part of 9,400.00. */
  const make = async (sku: string) => {
    const item = await s.master('item', {
      [`${NS}:field.item_sku`]: sku,
      [`${NS}:field.item_name`]: `Made ${sku}`,
      [`${NS}:field.item_base_unit`]: 'EA',
    });
    const order = await s.create(
      'work_order',
      { name: `Make ${sku}`, currency: 'CAD', po_number: 'PO', how_many: '1' },
      { client: s.client, take_from: s.van, makes: item },
    );
    await s.create(
      'work_order_lines',
      {
        line_number: '1',
        part: 'Part',
        qty: '1',
        amount: '1',
        done_on: '2026-01-05',
      },
      { parent: order, item: s.unit },
    );
    await world.invoke('custom_work_order_lines_stock_draft_take', {
      recordId: order,
    });
    const { rows } = await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${s.table(SLIP)} WHERE ${s.relation(`${NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1`,
      [order],
    );
    await confirmed(TAKE_SLIP, rows[0]!.id);
    const finish = await s.create(
      'finished_goods',
      { name: `Made ${sku}`, finished_at: now() },
      { made_on: order },
    );
    await s.create(
      'finished_goods_lines',
      { line_number: '1', quantity: '1', unit: 'EA' },
      { parent: finish, item, stock_location: s.van },
    );
    await s.press('finished_goods', 'action_mark_ready', finish);
    await confirmed(MADE_IDS.finish, finish);
    return { item, finish };
  };
  const unmake = async (finish: string) => {
    const id = await s.create(
      'finish_undone',
      { name: 'Undo', taken_out_at: now() },
      { finish },
    );
    const { rows } = await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${s.table(MADE_IDS.line)} WHERE ${s.relation(`${NS}:relation.custom_finished_goods_lines_parent`)}=$1`,
      [finish],
    );
    await s.create(
      'finish_undone_lines',
      { line_number: '1', quantity: '1', unit: 'EA' },
      { parent: id, finished_line: rows[0]!.id },
    );
    await s.press('finish_undone', 'action_mark_ready', id);
    return s.reviewed(MADE_IDS.undoFinish, id).then(
      (go) => go(),
      (error: unknown) => String(error),
    );
  };
  /** Units, cents by the item's facts, the page, and the books beside them. */
  const stands = async (item: string) => {
    assert.deepEqual(await brokenMoments(admin, item), []);
    const { rows } = await scoped((db) =>
      db.query<{ units: string; minor: string; apart: string | null }>(
        `SELECT trim_scale(units)::text AS units, minor::text AS minor,
                (SELECT max(abs(difference))::text FROM north_star_internal.stock_books_reconcile($1)) AS apart
           FROM north_star_internal.stock_cost_pool($1,$2)`,
        [company, item],
      ),
    );
    assert.equal(rows[0]!.apart, '0', 'the books and the stock differ');
    return [rows[0]!.units, rows[0]!.minor];
  };
  const page = async (item: string) =>
    JSON.stringify(
      await inventoryValueReader({
        runtime,
        pool: admin,
        ns: `${NS}:`,
        item,
      }).shown(),
    );
  const back = async (label: string, order: string, item: string) => {
    const undo = await s.prepare(label, order);
    assert.equal(
      await s.undoBoth(undo, {
        locks: (client, scope, one) => s.lock(client, scope, one, [item]),
      }),
      'done',
    );
  };

  await t.test('without a late cost', async () => {
    const { item, finish } = await make('M-1');
    assert.deepEqual(await stands(item), ['1', '940000']);
    const order = await s.sell('Lost 1', item);
    assert.deepEqual(await stands(item), ['0', '0']);
    await back('Lost 1', order, item);
    assert.deepEqual(await stands(item), ['1', '940000']);
    assert.match(await page(item), /9,?400\.00/u);
    assert.equal(await unmake(finish), 'done');
    assert.deepEqual(await stands(item), ['0', '0']);
  });

  await t.test('a late cost before it went', async () => {
    const { item, finish } = await make('M-2');
    const cost = await later(finish);
    assert.equal(cost.stocked, '1000');
    assert.deepEqual(await stands(item), ['1', '941000']);
    const order = await s.sell('Lost 2', item);
    assert.deepEqual(await stands(item), ['0', '0']);
    await back('Lost 2', order, item);
    assert.deepEqual(await stands(item), ['1', '941000']);
    assert.match(await page(item), /9,?410\.00/u);
    assert.match(await unmake(finish), /added to these goods after/u);
    await offAgain(cost.source);
    assert.equal(await unmake(finish), 'done');
    assert.deepEqual(await stands(item), ['0', '0']);
  });

  await t.test('a late cost while it was gone', async () => {
    const { item, finish } = await make('M-3');
    const order = await s.sell('Lost 3', item);
    const cost = await later(finish);
    assert.equal(cost.stocked, '0', 'a cost stands on no goods');
    assert.deepEqual(await stands(item), ['0', '0']);
    await back('Lost 3', order, item);
    assert.deepEqual(await stands(item), ['1', '940000']);
    assert.match(await page(item), /9,?400\.00/u);
  });
});
