// postgres-suite: postgres-717 (estimate 180 s)
/**
 * BUILT-IN-OUT-1-TESTS: four claims about goods that a company's OWN arrival
 * brought in at a cost, on the application as it ships: goods held for a record
 * are not scrapped or counted away; freight that comes after a loss; two people
 * on one freight bill, and a take or a void beside it; two people moving the
 * last piece. The cents are this file's own arithmetic, and after every step
 * the books are balanced and stock and books agree.
 */
import assert from 'node:assert/strict';
import type { UUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { shippedApplication } from '../helpers/design-in-use.js';
import { finishChange, makingJobs } from '../helpers/finish-designs.js';
import {
  goodsMarksDesign,
  goodsMarksWorld,
} from '../helpers/goods-marks-world.js';
import { OUTSIDE, withBills } from '../helpers/part-for-record-bills.js';
import {
  changed,
  entity,
  JOB,
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { stockCosts } from '../helpers/stock-cost-world.js';
import { transfers } from '../helpers/transfer-books.js';

/** The company's own jobs hold their parts from the moment they are opened. */
function holdingDesign(): Json {
  const jobs = makingJobs(
    changed(withBills(withOrderingFor(true, shippedApplication())), {
      kind: 'declareStockCosts',
      entity: entity(OUTSIDE),
    }),
  );
  const making = changed(jobs, finishChange(jobs));
  const partsBack = draftRecordAdditions(making, entity(JOB), {
    partReturns: true,
  });
  assert.ok(partsBack, 'returns in parts are not offered');
  return goodsMarksDesign(false, changed(making, partsBack));
}

test(
  'goods of an own arrival: held, lost, dearer later, and wanted by two',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'own-arrival-goods',
      async ({ connection, pool }) => {
        const w = await goodsMarksWorld(
          'own-arrival-goods',
          connection,
          pool,
          holdingDesign(),
        );
        try {
          const counts = await w.counts();
          await openStockDifferences(pool, true, 'stockTransfers');
          const { rows: named } = await pool.query<{ code: string; id: UUID }>(
            "SELECT split_part(kind_role_id,'role.',2) AS code,account_id AS id FROM platform.ledger_accounts",
          );
          const of = (role: string) =>
            named.find(({ code }) => code === role)!.id;
          const costs = await stockCosts(
            { pool, scope: { t: w.scope[0]!, e: w.scope[1]! } },
            {
              accounts: {
                asset: of('inventory_asset'),
                clearing: of('accrued_liability'),
                cost: of('cost_of_sales'),
                owed: of('payable'),
                freight: of('expense'),
              },
              scoped: w.scoped,
              account: () => assert.fail('this world has its own accounts'),
            },
          );
          /** Every account in cents, after the checks that hold for all steps. */
          const booked = async () => {
            // Debits are credits, and stock is what the stock account holds.
            const { stock, sales, clearing, freight, owed } =
              await costs.balances();
            const { differences } = await counts.balances();
            assert.deepEqual(await w.reconciled(), [
              { difference: '0', first: null },
            ]);
            assert.equal(
              stock + sales + clearing + freight + owed + differences,
              0,
              'an account this test does not name was booked',
            );
            return { stock, sales, clearing, freight, owed, differences };
          };
          /** What a step booked, in cents, accounts without change left out. */
          const books = async (
            step: () => Promise<unknown>,
            expected: Partial<Awaited<ReturnType<typeof booked>>>,
          ) => {
            const before = await booked();
            await step();
            const after = await booked();
            assert.deepEqual(
              Object.fromEntries(
                Object.entries(after)
                  .map(([k, now]) => [k, now - before[k as keyof typeof after]])
                  .filter(([, cents]) => cents !== 0),
              ),
              expected,
            );
          };
          /** New goods of an own arrival: the item and its received line. */
          const arrived = async (sku: string, count: string, cost: string) => {
            const item = await w.item(sku);
            const arrival = await w.shelfAt(w.main, [[item, count, cost]]);
            const { rows } = await pool.query<{ id: string }>(
              'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
              [arrival],
            );
            assert.equal(rows.length, 1);
            return { item, line: rows[0]!.id };
          };
          const all = (receipts: string, amount = '12') =>
            ({ amount, split: 'value', receipts }) as const;
          const plain = (item: string) => w.held(item);
          /** `first` stays open until all others are seen waiting. */
          const beside = async (
            first: (db: PoolClient) => Promise<unknown>,
            ...others: (() => Promise<unknown>)[]
          ) => {
            let waiting: Promise<PromiseSettledResult<unknown>[]> | undefined;
            await w.scoped(async (db) => {
              await first(db);
              waiting = Promise.allSettled(others.map((other) => other()));
              const { rows } = await db.query<{ pid: number }>(
                'SELECT pg_backend_pid() AS pid',
              );
              for (let tries = 0; ; tries += 1) {
                // The database is this test's own: whoever waits is one of them,
                // and the second of two may wait behind the first.
                const { rows: seen } = await pool.query<{
                  waiting: number;
                  here: number;
                }>(
                  `SELECT count(*)::int AS waiting,count(*) FILTER (WHERE $1=ANY(p.pids))::int AS here
                     FROM pg_stat_activity a CROSS JOIN LATERAL (SELECT pg_blocking_pids(a.pid) AS pids) p WHERE cardinality(p.pids)>0`,
                  [rows[0]!.pid],
                );
                if (seen[0]!.here > 0 && seen[0]!.waiting === others.length)
                  break;
                assert.ok(tries < 400, 'the others did not wait');
                await new Promise((done) => setTimeout(done, 25));
              }
            });
            return (await waiting)!;
          };
          const refused = (
            result: PromiseSettledResult<unknown> | undefined,
            reason: RegExp,
          ) => {
            assert.equal(result?.status, 'rejected', 'both acts went through');
            assert.match(String(result.reason), reason);
          };

          await t.test(
            'goods held for a job are not scrapped and not counted away',
            async () => {
              // 5 at 2.67 are 13.35, and a job holds 4 of them.
              const { item } = await arrived('SEAL', '5', '2.67');
              const job = await w.jobFor('Pump house', null, [[item, '4']]);
              assert.deepEqual(
                (await w.holds()).map(({ record, quantity }) => [
                  record,
                  quantity,
                ]),
                [[job, '4']],
              );
              await books(async () => {
                for (const step of [
                  await counts.adjustment([{ item, quantity: '-2' }]),
                  await counts.reviewed([{ item, physical: '3' }]),
                ])
                  await assert.rejects(
                    counts.confirm(step, null),
                    (error: unknown) => {
                      const { details } = error as {
                        details?: { sentence?: string };
                      };
                      assert.match(
                        String(details?.sentence),
                        /^Line 1, Sample SEAL: fewer would be left than are held for .*Pump house/u,
                        'goods held for a job were let go',
                      );
                      return true;
                    },
                  );
              }, {});
              assert.deepEqual(await plain(item), ['5', '13.35']);
              // The one that is free may go, and the job still gets its four.
              await books(
                async () =>
                  counts.post(
                    await counts.adjustment([{ item, quantity: '-1' }]),
                  ),
                { stock: -267, differences: 267 },
              );
              await books(async () => w.confirmTake(await w.takeSlip(job)), {
                stock: -1068,
                sales: 1068,
              });
              assert.deepEqual(await plain(item), ['0', '0.00']);
              assert.deepEqual(await w.holds(), []);
            },
          );

          await t.test(
            'freight after a scrap: the lost part of it is a cost, the rest stays',
            async () => {
              // 3 of 10 at 8.00 are missing here and one of them lies there.
              const { item, line } = await arrived('BOLT', '10', '8');
              const yard = await w.place('YARD');
              await books(
                async () =>
                  counts.post(
                    await counts.adjustment([
                      { item, quantity: '-3' },
                      { item, quantity: '1', location: yard },
                    ]),
                  ),
                { stock: -1600, differences: 1600 },
              );
              const bill = await costs.bill(1000);
              let added = '';
              // 8 of 10 are here: 8.00 of the 10.00 beside them, 2.00 is gone.
              await books(
                async () => {
                  added = (await costs.add(bill, all(line, '10'))).id;
                },
                { stock: 800, sales: 200, freight: -1000 },
              );
              assert.deepEqual(await plain(item), ['8', '72.00']);
              // One more goes, with its part of the freight: no undo after it.
              await books(
                async () =>
                  counts.post(
                    await counts.adjustment([{ item, quantity: '-1' }]),
                  ),
                { stock: -900, differences: 900 },
              );
              await books(
                () =>
                  assert.rejects(
                    costs.undo(bill, added),
                    /stockCost\.stockLeftSince/u,
                  ),
                {},
              );
            },
          );

          await t.test(
            'freight after a count: a loss carries its part, one put right carries none',
            async () => {
              const lost = await arrived('NUT', '4', '10');
              const count = await counts.reviewed([
                { item: lost.item, physical: '3' },
              ]);
              await books(() => counts.post(count), {
                stock: -1000,
                differences: 1000,
              });
              const bill = await costs.bill(400);
              await books(() => costs.add(bill, all(lost.line, '4')), {
                stock: 300,
                sales: 100,
                freight: -400,
              });
              assert.deepEqual(await plain(lost.item), ['3', '33.00']);

              const found = await arrived('RING', '4', '10');
              const wrong = await counts.reviewed([
                { item: found.item, physical: '3' },
              ]);
              await books(async () => {
                await counts.post(wrong);
                await counts.post(await counts.reversal(wrong.recordId));
              }, {});
              const later = await costs.bill(400);
              await books(() => costs.add(later, all(found.line, '4')), {
                stock: 400,
                freight: -400,
              });
              assert.deepEqual(await plain(found.item), ['4', '44.00']);
            },
          );

          await t.test(
            'two people add the same freight bill: it goes in once',
            async () => {
              const { item, line } = await arrived('PIPE', '10', '8');
              const bill = await costs.bill(1200);
              const { digest } = await costs.plan(bill, all(line));
              const add = (db: PoolClient) =>
                costs.write(db, bill, all(line), digest);
              await books(
                async () => {
                  const [second] = await beside(add, () => w.scoped(add));
                  refused(second, /stockCost\.moreThanLeft: 0/u);
                },
                { stock: 1200, freight: -1200 },
              );
              assert.deepEqual(await plain(item), ['10', '92.00']);
            },
          );

          await t.test(
            'a take beside the freight is asked again, and carries its part',
            async () => {
              const { item, line } = await arrived('VALVE', '10', '8');
              const slip = await w.takeSlip(
                await w.jobFor('Boiler', null, [[item, '4']]),
              );
              const bill = await costs.bill(1200);
              const { digest } = await costs.plan(bill, all(line));
              await books(
                async () => {
                  const [take] = await beside(
                    (db) => costs.write(db, bill, all(line), digest),
                    () => w.tryTake(slip),
                  );
                  refused(take, /INVENTORY_DOCUMENT_REVIEW_CHANGED|review/iu);
                },
                { stock: 1200, freight: -1200 },
              );
              // 4 of 10 at 92.00 is 36.80.
              await books(() => w.confirmTake(slip), {
                stock: -3680,
                sales: 3680,
              });
              assert.deepEqual(await plain(item), ['6', '55.20']);
            },
          );

          await t.test(
            'a void beside the freight: whoever is second is refused',
            async () => {
              const { item, line } = await arrived('CLAMP', '10', '8');
              const [first, second] = [
                await costs.bill(1200),
                await costs.bill(1200),
              ];
              const { digest } = await costs.plan(first, all(line));
              await books(
                async () => {
                  const [away] = await beside(
                    (db) => costs.write(db, first, all(line), digest),
                    () => costs.voidBill(first),
                  );
                  refused(away, /stockCost\.sourceInUse/u);
                },
                { stock: 1200, freight: -1200 },
              );
              const later = await costs.plan(second, all(line));
              await books(
                async () => {
                  const [add] = await beside(
                    (db) => costs.voidBill(second, db),
                    () =>
                      w.scoped((db) =>
                        costs.write(db, second, all(line), later.digest),
                      ),
                  );
                  refused(add, /stockCost\.nothingCharged/u);
                },
                { freight: -1200, owed: 1200 },
              );
              assert.deepEqual(await plain(item), ['10', '92.00']);
            },
          );

          await t.test(
            'the last piece, moved by two people: once',
            async () => {
              const { item, line } = await arrived('MOTOR', '1', '10');
              const yard = await w.place('YARD-2');
              const draft = transfers({ world: w.world, ns: 'northstar.app:' });
              const steps = [
                await draft([{ item, from: w.main, to: yard }]),
                await draft([{ item, from: w.main, to: yard }]),
              ];
              const bill = await costs.bill(200);
              const { digest } = await costs.plan(bill, all(line, '2'));
              // Both wait for the freight, so neither is through before the other.
              await books(
                async () => {
                  const pressed = await beside(
                    (db) => costs.write(db, bill, all(line, '2'), digest),
                    ...steps.map((step) => () => counts.confirm(step, null)),
                  );
                  assert.deepEqual(
                    pressed.map(({ status }) => status).sort(),
                    ['fulfilled', 'rejected'],
                    'the last piece moved twice, or not at all',
                  );
                  refused(
                    pressed.find(({ status }) => status === 'rejected'),
                    /INVENTORY_STOCK_NEGATIVE/u,
                  );
                },
                { stock: 200, freight: -200 },
              );
              const { rows } = await pool.query<{ place: string; n: number }>(
                `SELECT location_id::text AS place,sum(quantity_delta)::int AS n FROM platform.inventory_movement_facts
                WHERE company_id=$1 AND item_id=$2 GROUP BY 1 HAVING sum(quantity_delta)<>0`,
                [COMPANY, item],
              );
              assert.deepEqual(rows, [{ place: yard, n: 1 }]);
              assert.deepEqual(await plain(item), ['1', '12.00']);
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
