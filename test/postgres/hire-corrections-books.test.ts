// postgres-suite: postgres-372 (estimate 320 s)
/**
 * HIRE-CORRECT-1 where a company keeps its stock in the books: a hand-over put
 * right or taken back moves the unit between its two places and no value.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { corrector } from '../helpers/hire-correct-world.js';
import { exchangeWorld } from '../helpers/unit-exchange-world.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';

const kept = exchangeWorld('hire-corrections-books', {
  books: true,
  corrections: true,
});
const moment = (value: string, seconds: number) =>
  new Date(Date.parse(value) + seconds * 1000).toISOString();
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('where stock is kept in the books, a correction moves the unit and no value: no journal line, and the next issue costs what it did', async () => {
  const { u, admin, world, made } = kept;
  const { rows } = await admin.query<{ id: string }>(
    `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
  );
  const work = costedStockWork({
    world,
    admin,
    supplier: rows[0]!.id,
    ...made,
  });
  const [yard, out] = [await u.location('Yard'), await u.location('Out')];
  const item = await work.newItem();
  await work.receive(item, yard);
  const books = async () =>
    (
      await admin.query(
        `SELECT (SELECT coalesce(sum(minor_delta),0)::text FROM platform.inventory_cost_components WHERE company_id=$1) AS facts,
                (SELECT count(*)::text FROM platform.ledger_lines WHERE company_id=$1) AS lines`,
        [COMPANY],
      )
    ).rows[0] as { facts: string; lines: string };
  const received = await books();
  const at = async () => [
    await u.onHand(yard, item),
    await u.onHand(out, item),
  ];
  const { last, correct } = corrector(world, 'custom_visit', 'rental');
  const v = await u.confirmedVisit(await u.unitOf(yard, out, item));
  await wait(3000);
  const handed = await v.handOver();
  assert.deepEqual(await at(), [19, 1]);
  await correct(v.visit, {
    start: moment((await last(v.visit)).handedOver, -1),
  });
  assert.deepEqual(await at(), [19, 1]);
  await correct(v.visit, { takeBack: true });
  assert.deepEqual(await at(), [20, 0]);
  assert.deepEqual(await books(), received, 'a correction changed the books');
  const { rows: outcomes } = await admin.query(
    `SELECT DISTINCT o.disposition,o.entry_id FROM platform.stock_accounting_outcomes o
       JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE g.reviewed#>>'{custody,bookingId}'=$1`,
    [handed.bookingId],
  );
  assert.deepEqual(outcomes, [
    { disposition: 'neutralTransfer', entry_id: null },
  ]);
  assert.equal(
    (await work.takeOut(item, yard, '19')).cost,
    'issue -19 complete CAD -19000',
  );
});
