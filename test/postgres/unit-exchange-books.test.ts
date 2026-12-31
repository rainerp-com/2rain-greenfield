// postgres-suite: postgres-562 (estimate 157 s)
/**
 * UNIT-EXCHANGE-1 in a company WITH stock accounting. The two units may be of
 * different items: each keeps its own value. Worked out by hand, both items
 * received as ten at 5.00 and ten at 15.00, so 10.00 each:
 *
 *   step                       item X   item Y   stock value
 *   received                   20       20       400.00
 *   hand over X, exchange for Y, return Y         400.00 throughout
 *   X taken from the shelf, 20                    200.00   (all 20 are there)
 *   Y taken while one is out, 19                   10.00
 *   Y taken after the return, 1                     0.00
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { exchangeWorld } from '../helpers/unit-exchange-world.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';

const w = exchangeWorld('unit-exchange-books', { books: true });

/** Stock value by its facts and by its ledger, in cents, and ledger lines. */
const books = async () =>
  (
    await w.admin.query<{ facts: string; ledger: string; lines: string }>(
      `SELECT (SELECT coalesce(sum(minor_delta),0)::text FROM platform.inventory_cost_components WHERE company_id=$1) AS facts,
              (SELECT coalesce(sum(CASE side WHEN 'D' THEN amount ELSE -amount END),0)::text FROM platform.ledger_lines
                WHERE company_id=$1 AND role_id='northstar.ledger:role.inventory_asset') AS ledger,
              (SELECT count(*)::text FROM platform.ledger_lines WHERE company_id=$1) AS lines`,
      [COMPANY],
    )
  ).rows[0]!;

test('an exchange between units of two items moves no value and writes no journal line; every later issue costs what it would have', async () => {
  const { u, admin, world, made } = w;
  const supplier = (
    await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
    )
  ).rows[0]!.id;
  const work = costedStockWork({ world, admin, supplier, ...made });
  const [yard, out] = [await u.location('Yard'), await u.location('Out')];
  const [x, y] = [await work.newItem(), await work.newItem()];
  for (const item of [x, y]) await work.receive(item, yard);
  const received = await books();
  assert.deepEqual([received.facts, received.ledger], ['40000', '40000']);
  const onHand = async () => [
    await u.onHand(yard, x),
    await u.onHand(out, x),
    await u.onHand(yard, y),
    await u.onHand(out, y),
  ];
  const v = await u.confirmedVisit(await u.unitOf(yard, out, x));
  const handed = await v.handOver();
  assert.deepEqual(await onHand(), [19, 1, 20, 0]);
  const exchanged = await w.exchange(
    v,
    await u.unitOf(yard, out, y),
    handed.revision,
  );
  assert.deepEqual(await onHand(), [20, 0, 19, 1]);
  assert.deepEqual(await books(), received, 'an exchange changed the books');
  const { rows } = await admin.query(
    `SELECT o.disposition,o.entry_id,count(*)::int AS n FROM platform.stock_accounting_outcomes o
       JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE g.reviewed#>>'{custody,bookingId}'=$1 GROUP BY 1,2`,
    [v.bookingId],
  );
  assert.deepEqual(rows, [
    { disposition: 'neutralTransfer', entry_id: null, n: 3 },
  ]);
  assert.equal(
    (await work.takeOut(x, yard, '20')).cost,
    'issue -20 complete CAD -20000',
  );
  assert.equal(
    (await work.takeOut(y, yard, '19')).cost,
    'issue -19 complete CAD -19000',
  );
  await v.giveBack(exchanged.revision);
  assert.equal(
    (await work.takeOut(y, yard, '1')).cost,
    'issue -1 complete CAD -1000',
  );
  assert.deepEqual(await onHand(), [0, 0, 0, 0]);
  const end = await books();
  assert.deepEqual([end.facts, end.ledger], ['0', '0']);
});
