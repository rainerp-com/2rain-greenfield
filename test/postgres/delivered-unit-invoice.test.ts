// postgres-suite: postgres-550 (estimate 246 s)
/**
 * DELIVER-UNIT-1 beside money: a company that keeps its stock in the books. One
 * press hands a unit over, takes the parts at their cost and issues the
 * invoice. The unit's transfer writes no journal entry and no value; the parts
 * and the invoice write exactly what they write without it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import { finishedWithUnitRelease } from '../helpers/finished-with-unit-fixture.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';
import { stepPostingWorld } from '../helpers/step-posting-world.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

test('a unit, its parts at cost and the invoice in one press', async (t) => {
  const s = await stepPostingWorld(
    'delivered-unit-invoice',
    finishedWithUnitRelease() as never,
  );
  await s.books();
  await s.costedStock();
  const { admin, world, review, confirm } = s;
  const u = await unitStockWorld(world, admin);
  // That world's booking clock stands still in 2031; the hire here is of now.
  await admin.query(
    'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$',
  );
  const supplier = (
    await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${s.table(`${NS}:entity.party`)} LIMIT 1`,
    )
  ).rows[0]!.id;
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  await seedInventoryValuation(
    {
      item: u.item,
      location: from,
      customer: supplier,
      scope: s.company,
      invoke: world.invoke,
      create: (local, values, relations) =>
        world.create(local, values, relations),
    },
    { costs: ['10', '10'] },
  );
  /** An order of one part billed at 20.00, on a visit with a booked unit. */
  const order = async (label: string) => {
    const v = await u.confirmedVisit(await u.unitOf(from, out));
    const id = await s.create(
      'work_order',
      { name: label, currency: 'CAD', po_number: 'PO-1' },
      { client: s.client, take_from: s.van, visit: v.visit },
    );
    await s.create(
      'work_order_lines',
      {
        line_number: '1',
        part: `${label} 1`,
        qty: '1',
        amount: '20',
        done_on: '2026-01-05',
        kind: `${NS}:option.custom_work_order_lines_kind_parts`,
      },
      { parent: id, item: s.item },
    );
    return { id, v };
  };
  const journal = async () =>
    (
      await admin.query<{ n: number; reason: string; lines: string[] }>(
        `SELECT x.entry_number::int AS n, x.reason_code AS reason,
                array_agg(a.account_code || ' ' || l.side || ' ' || l.amount ORDER BY a.account_code, l.side) AS lines
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON a.account_id=l.account_id
          GROUP BY x.entry_number, x.reason_code ORDER BY x.entry_number`,
      )
    ).rows;
  const places = async () => [await u.onHand(from), await u.onHand(out)];
  const finish = (id: string) => review('work_order', 'finish', id);

  await t.test('two entries, and none for the unit', async () => {
    const { id, v } = await order('M1');
    const [before, held] = [await journal(), await places()];
    const prepared = await finish(id);
    assert.ok(prepared.grant, JSON.stringify(prepared.review));
    assert.deepEqual(await journal(), before, 'the review posted');
    assert.deepEqual(await places(), held, 'the review moved the unit');
    const done = await confirm('work_order', 'finish', prepared);
    assert.equal(done.outcome, 'done', done.why);
    const added = (await journal()).slice(before.length);
    assert.deepEqual(
      added.map(({ reason, lines }) => [reason, lines]),
      [
        ['stock.shipment', ['1200 C 1000', '5000 D 1000']],
        ['openItem.issue', ['1100 D 2100', '2100 C 100', '4000 C 2000']],
      ],
    );
    assert.deepEqual(await places(), [held[0]! - 1, held[1]! + 1]);
    assert.equal((await u.booked(v.bookingId)).state, 'inUse');
    assert.deepEqual(
      (
        await admin.query(
          `SELECT o.disposition,o.entry_id FROM platform.stock_accounting_outcomes o
             JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
            WHERE g.reviewed#>>'{custody,bookingId}'=$1`,
          [v.bookingId],
        )
      ).rows,
      [{ disposition: 'neutralTransfer', entry_id: null }],
    );
  });

  await t.test(
    'a unit that left meanwhile keeps the parts and the invoice back',
    async () => {
      const { id, v } = await order('M2');
      const prepared = await finish(id);
      assert.ok(prepared.grant, JSON.stringify(prepared.review));
      await v.handOver();
      const before = await journal();
      const refused = await confirm('work_order', 'finish', prepared);
      assert.notEqual(refused.outcome, 'done');
      assert.deepEqual(await journal(), before, 'something was posted');
      assert.deepEqual((await s.left('M2', id)).invoices, []);
      assert.equal(await s.stateOf('work_order', id), 'open');
    },
  );
});
