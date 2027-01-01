// postgres-suite: postgres-904 (estimate 200 s)
/**
 * BILL-PRICE-1: who may issue a bill at another price, what such a bill refuses
 * and in which words, and that nothing else takes its difference apart. Whoever
 * lacks the right to add its cost to stock, or may not read what the goods
 * cost, reads exactly what a design without the choice says.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { UUID } from 'node:crypto';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { stockCosts } from '../helpers/stock-cost-world.js';
import {
  press,
  PEOPLE,
  review,
  roleOf,
  type Reviewed,
} from '../helpers/cost-home-world.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import { dayOf, T } from '../helpers/supplier-credit-world.js';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const AS_TODAY = 'openItemPost.stockLineExpense: northstar.ledger:role.expense';

test('BILL-PRICE-1: who may, and what is refused in words', async (t) => {
  await withBillPrice('bill-price-refused', async (w) => {
    const { operation: op, told } = w;
    const issue = op.issueBill;
    const same = async (run: () => Promise<unknown>) => {
      const before = await w.balances();
      await run();
      assert.deepEqual(await w.balances(), before, 'something was posted');
    };
    const refused = (bill: string, words: RegExp) =>
      same(() => assert.rejects(w.confirm(bill, issue), words));

    await t.test('a bill dated before its goods came', async () => {
      const lot = await w.lot(await w.item('EARLY'), '10', '12', ago(1));
      const day = dayOf(ago(3));
      await refused(
        await w.drafted(lot, '10', '13', { document_date: day }),
        new RegExp(
          `This bill is dated ${day}, and its goods came in on ${dayOf(ago(1))}\\. A difference in price can only follow goods that are here\\.`,
          'u',
        ),
      );
      // At the price they came in at that day is as good as before.
      await w.confirm(
        await w.drafted(lot, '10', '12', { document_date: day }),
        issue,
      );
      await w.agree('an early bill at the same price');
    });

    await t.test('goods that went back before the bill', async () => {
      const lot = await w.lot(await w.item('BACKFIRST'), '10', '12');
      const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
      await w.confirm(sent.id, op.sendBack);
      await refused(
        await w.drafted(lot, '6', '13'),
        /Some goods of an arrival on this bill went back to the supplier before it was billed/u,
      );
      await w.confirm(await w.drafted(lot, '6', '12'), issue);
      await w.agree('what stayed, at its own price');
    });

    await t.test('cheaper than a day since could bear', async () => {
      const item = await w.item('HOLE');
      const lot = await w.lot(item, '10', '12', ago(4));
      // All 10 leave two days ago and come back a day later: on the day between
      // there were none that could be worth 10.00 less.
      const { slip } = await w.takeAt(item, '10', ago(3));
      await w.backAt(slip, ago(1));
      const early = dayOf(ago(4));
      await refused(
        await w.drafted(lot, '10', '11', { document_date: early }),
        new RegExp(
          `This bill is cheaper than its goods came in at, and on ${early}, or on a day since`,
          'u',
        ),
      );
      await w.confirm(await w.drafted(lot, '10', '11'), issue);
      assert.deepEqual(await told(item), ['10', 'CAD 110.00', 'CAD 11']);
      await w.agree('dated today it can');
    });

    await t.test(
      'a take dated before a bill whose price it carries',
      async () => {
        const item = await w.item('BACKDATED');
        const lot = await w.lot(item, '10', '12', ago(4));
        await w.billed(lot, '10', '13');
        const { slip } = await w.slipAt(item, '2', ago(2));
        await same(() =>
          assert.rejects(
            w.confirm(slip, op.takeOut),
            new RegExp(
              `The price of [^.]+ counts from ${dayOf()}\\. Date this ${dayOf()} or later, or void that bill, post this, and enter the bill again\\.`,
              'u',
            ),
          ),
        );
      },
    );

    await t.test(
      '“Undo cost added to stock” cannot take it apart',
      async () => {
        const item = await w.item('NOTACOST');
        const lot = await w.lot(item, '10', '12');
        const { bill } = await w.billed(lot, '10', '13');
        const [fact] = (
          await w.pool.query<{ id: string }>(
            'SELECT addition_id AS id FROM platform.stock_cost_additions WHERE source_record_id=$1',
            [bill],
          )
        ).rows;
        const undo =
          'northstar.app:operation.custom_supplier_bills_stock_cost_undo';
        const principal = await w.runtime.entry.run(w.manager, (view) =>
          Promise.resolve(view.principalId),
        );
        const release = (
          await w.pool.query<{ id: string }>(
            'SELECT release_id AS id FROM platform.active_release_pointers',
          )
        ).rows[0]!.id;
        const read = (args: string | null) =>
          w.scoped<{ r: { additions: unknown[] } }>(
            "SELECT set_config('north_star.principal_id',$5,true),platform.stock_cost_review($1,$2,$3,$4::jsonb) AS r",
            [release, undo, bill, args, principal],
          );
        assert.deepEqual((await read(null))[0]!.r.additions, []);
        await assert.rejects(
          read(JSON.stringify({ addition: fact!.id })),
          /stockCost\.additionUnavailable/u,
        );
        // Not even a writer that asks nobody: the entry must be the bill's own.
        await assert.rejects(
          w.scoped(
            `INSERT INTO platform.stock_cost_additions SELECT (jsonb_populate_record(a,jsonb_build_object('addition_id',gen_random_uuid(),
              'undoes',a.addition_id,'amount_minor',-a.amount_minor,'invocation_id',gen_random_uuid(),'bill_line_id',gen_random_uuid()))).*
             FROM platform.stock_cost_additions a WHERE a.addition_id=$1`,
            [fact!.id],
          ),
          /stockCost\.additionUnavailable/u,
        );
        assert.deepEqual(await told(item), ['10', 'CAD 130.00', 'CAD 13']);
      },
    );

    await t.test(
      'a take dated before a cheaper bill was made void',
      async () => {
        const item = await w.item('CHEAPVOID');
        const early = dayOf(ago(4));
        const lot = await w.lot(item, '10', '12', ago(4));
        const bill = await w.drafted(lot, '10', '11', { document_date: early });
        await w.confirm(bill, issue);
        await w.voidIt(T.bill, bill);
        assert.deepEqual(await told(item), ['10', 'CAD 120.00', 'CAD 12']);
        // On that day the books held 110.00: 120.00 cannot leave them.
        const { slip } = await w.slipAt(item, '10', ago(2));
        await same(() =>
          assert.rejects(
            w.confirm(slip, op.takeOut),
            new RegExp(
              `was made void on ${dayOf()}, and the goods cost what they came in at only from that day\\. Date this ${dayOf()} or later\\.`,
              'u',
            ),
          ),
        );
        await w.world.invoke(`${T.sale}_lines_stock_slip_action_discard`, {
          recordId: slip,
          expectedRevision: await w.revision(
            `${T.sale}_lines_stock_slip`,
            slip,
          ),
        });
        const { job } = await w.takeAt(item, '10', new Date());
        assert.equal(await w.onRecord(job), 12000);
        assert.deepEqual(await told(item), ['0', '0.00', null]);
        await w.agree('taken after the void');
      },
    );

    await t.test('a job archived since it took the goods', async () => {
      const item = await w.item('GONEJOB');
      const lot = await w.lot(item, '10', '12');
      const job = await w.takeOut(item, '10');
      const archived = (at: string) =>
        w.pool.query(
          `UPDATE north_star_module.${physicalNameFor('table', `northstar.app:entity.${T.sale}`)}
              SET archived_at=${at} WHERE record_id=$1`,
          [job],
        );
      await archived('clock_timestamp()');
      const bill = await w.drafted(lot, '10', '13');
      await refused(
        bill,
        /Some of these goods were taken for a record that is archived, .*Restore the record, or ask for access to it, then issue the bill\./u,
      );
      await archived('NULL');
      await w.confirm(bill, issue);
      assert.equal(await w.onRecord(job), 13000);
    });

    await t.test(
      'freight on the same goods stays when the bill is void',
      async () => {
        const { rows } = await w.pool.query<{ role: string; id: UUID }>(
          "SELECT split_part(kind_role_id,'role.',2) AS role,account_id AS id FROM platform.ledger_accounts",
        );
        const of = (role: string) => rows.find((row) => row.role === role)!.id;
        const principal = await w.runtime.entry.run(w.manager, (view) =>
          Promise.resolve(view.principalId),
        );
        const c = await stockCosts(w, {
          accounts: {
            asset: of('inventory_asset'),
            clearing: of('accrued_liability'),
            cost: of('cost_of_sales'),
            owed: of('payable'),
            freight: await w.account('5900', 'expense'),
          },
          scoped: async (run) => {
            const db = await w.pool.connect();
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [w.scope.t, w.scope.e, principal],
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
          },
          account: () => assert.fail('this world has its own accounts'),
        });
        const item = await w.item('BOTH');
        const lot = await w.lot(item, '10', '12');
        const { bill } = await w.billed(lot, '10', '13');
        const movement = (
          await w.pool.query<{ id: string }>(
            'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
            [lot.receipt],
          )
        ).rows[0]!.id;
        const freight = await c.bill(2000);
        const added = await c.add(freight, {
          amount: '20',
          split: 'value',
          receipts: movement,
        });
        assert.deepEqual(await told(item), ['10', 'CAD 150.00', 'CAD 15']);
        await w.voidIt(T.bill, bill);
        assert.deepEqual(await told(item), ['10', 'CAD 140.00', 'CAD 14']);
        await c.undo(freight, added.id);
        assert.deepEqual(await told(item), ['10', 'CAD 120.00', 'CAD 12']);
        await w.agree('freight and price, each taken out by itself');
      },
    );

    await t.test('the check of the books names a wrong cent', async () => {
      const item = await w.item('CHECKED');
      const { bill } = await w.billed(
        await w.lot(item, '10', '12'),
        '10',
        '13',
      );
      const db = await w.pool.connect();
      try {
        // Only an operator who switches the guards off can do this.
        const checks = async (table: string, change: string) => {
          await db.query('BEGIN');
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [w.scope.t, w.scope.e],
          );
          await db.query(`ALTER TABLE platform.${table} DISABLE TRIGGER ALL`);
          await db.query(change, [bill]);
          const { rows } = await db.query<{ off: string; found: boolean }>(
            'SELECT difference::text AS off,first_movement IS NOT NULL AS found FROM north_star_internal.stock_books_reconcile($1)',
            [w.keys[2]],
          );
          await db.query('ROLLBACK');
          return rows;
        };
        assert.deepEqual(
          await checks(
            'stock_cost_shares',
            `UPDATE platform.stock_cost_shares s SET stocked_minor=999 FROM platform.stock_cost_additions a
              WHERE a.addition_id=s.addition_id AND a.source_record_id=$1`,
          ),
          [{ off: '-1', found: true }],
        );
        assert.deepEqual(
          await checks(
            'stock_cost_additions',
            'UPDATE platform.stock_cost_additions SET amount_minor=999 WHERE source_record_id=$1',
          ),
          [{ off: '0', found: true }],
        );
      } finally {
        db.release();
      }
    });

    await t.test(
      'a role without the right, or without the costs',
      async (own) => {
        const role = await roleOf(w as never, w.pool);
        const item = await w.item('ROLES');
        const lot = await w.lot(item, '10', '12');
        const bill = await w.drafted(lot, '10', '13');
        const plain = await w.drafted(
          await w.lot(await w.item('PLAIN'), '1', '12'),
          '1',
          '12',
        );
        let given: Reviewed | undefined;
        await own.test(
          'with both they are shown the cost and may',
          async () => {
            await role([]);
            given = await review(w as never, PEOPLE.BUYER, issue, bill);
            assert.match(given.review.summary, /received at CAD 12\.00 each/u);
          },
        );
        for (const [name, right] of [
          ['to add its cost to stock', 'custom_supplier_bills_stock_cost_add'],
          ['to read arrivals’ costs', 'goods_receipt_read'],
        ] as const)
          await own.test(`without the right ${name}: as today`, async () => {
            await role([right]);
            await same(async () => {
              await assert.rejects(
                review(w as never, PEOPLE.BUYER, issue, bill),
                (error: Error) => {
                  assert.equal(error.message, AS_TODAY);
                  assert.doesNotMatch(
                    JSON.stringify(error) + String(error),
                    /120|12\.00|10\.00/u,
                    'the refusal tells a cost',
                  );
                  return true;
                },
              );
              // Nor with a review they were given while they still held it.
              await assert.rejects(
                press(w as never, PEOPLE.BUYER, issue, given!),
                (error: Error) => !/12\.00|10\.00/u.test(error.message),
              );
            });
            // A part of an arrival is refused as today, too.
            await assert.rejects(
              review(
                w as never,
                PEOPLE.BUYER,
                issue,
                await w.drafted(lot, '6', '12'),
              ),
              { message: AS_TODAY },
            );
            // An ordinary bill they may issue as before, and are told no cost.
            assert.doesNotMatch(
              (await review(w as never, PEOPLE.BUYER, issue, plain)).review
                .summary,
              /received at/u,
            );
          });
        await own.test('given both again, they issue it', async () => {
          await role([]);
          const again = await review(w as never, PEOPLE.BUYER, issue, bill);
          const done = await press(w as never, PEOPLE.BUYER, issue, again);
          assert.equal(done.outcome, 'succeeded');
          assert.deepEqual(await told(item), ['10', 'CAD 130.00', 'CAD 13']);
        });
      },
    );
  });
});
