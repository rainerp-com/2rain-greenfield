// postgres-suite: postgres-891 (estimate 240 s)
/**
 * TAX-IN-COST-1: whoever may issue a bill may issue it with tax that is not
 * claimed back; where that tax went is told only to who may read what the goods
 * cost, in the database's own answer and not only on the page. And no bill that
 * passes without such a tax waits because of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import { PEOPLE, press, review, roleOf } from '../helpers/cost-home-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { dayOf, T } from '../helpers/supplier-credit-world.js';
import { withTaxInCost } from '../helpers/tax-in-cost-world.js';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

interface Plan {
  readonly postingDigest: string;
  readonly taxInCost?: string;
  readonly priceDifference?: unknown;
  readonly legs: readonly Record<string, unknown>[];
}

test('TAX-IN-COST-1: who may, who is told, and what does not stop a bill', async (t) => {
  await withTaxInCost('tax-in-cost-rights', async (w) => {
    const { operation: op, changed, told, taxed } = w;
    const buyer = await w.runtime.entry.run(PEOPLE.BUYER, (view) =>
      Promise.resolve(view.principalId),
    );
    /** The database's own answers for the review, as this person. */
    const raw = async (bill: string) =>
      (
        await w.scoped<{ review: Plan; preview: Plan }>(
          `SELECT set_config('north_star.principal_id',$4,true),
                  platform.open_item_issue_posting_review(p.release_id,$1,$2,$3) AS review,
                  platform.open_item_post_preview(p.release_id,$1,$2,$3) AS preview
             FROM platform.active_release_pointers p`,
          [op.issueBill, bill, COMPANY, buyer],
        )
      )[0]!;

    await t.test('without the right to costs, or to the job', async (own) => {
      const role = await roleOf(w as never, w.pool);
      const bought = async (name: string) => {
        const item = await w.item(name);
        const lot = await w.lot(item, '10', '12');
        const job = await w.takeOut(item, '4');
        const bill = await taxed(lot, '10', '12', '120', 'A-AND-B');
        return { item, lot, job, bill };
      };
      const entry = {
        accrued_liability: 12000,
        cost_of_sales: 336,
        inventory_asset: 504,
        payable: -13440,
        tax_recoverable: 600,
      };
      await own.test('both rights: every line and its record', async () => {
        await role([]);
        const { bill, job } = await bought('TOLD');
        const seen = await review(w as never, PEOPLE.BUYER, op.issueBill, bill);
        assert.match(seen.review.summary, /CAD 3\.36 goes to cost of sales/u);
        assert.ok(JSON.stringify((await raw(bill)).preview).includes(job));
      });
      for (const [name, right] of [
        ['to read arrivals’ costs', 'custom_goods_receipts_read'],
        ['to read what stock costs', 'inventory_movement_read'],
      ] as const)
        await own.test(`not ${name}: one total, and it is issued`, async () => {
          await role([right]);
          const { bill, job, item } = await bought(
            `HIDDEN-${right.slice(0, 5)}`,
          );
          const seen = await review(
            w as never,
            PEOPLE.BUYER,
            op.issueBill,
            bill,
          );
          assert.match(
            seen.review.summary,
            /CAD 8\.40 of tax is not claimed back and is part of what the goods cost\./u,
          );
          const page = JSON.stringify(seen.review);
          for (const secret of ['5.04', '3.36', job])
            assert.ok(!page.includes(secret), `the page tells ${secret}`);
          // BOOKS-WORDS-1: who may not read the journal reads no accounts; the
          // database still answers with the one total of the goods.
          assert.deepEqual([seen.review.columns, seen.review.rows], [[], []]);
          const answers = await raw(bill);
          assert.match(JSON.stringify(answers.review), /"amount": ?"840"/u);
          for (const answer of [answers.review, answers.preview]) {
            assert.equal(answer.priceDifference, undefined);
            for (const secret of ['"504"', '"336"', job])
              assert.ok(
                !JSON.stringify(answer).includes(secret),
                `the database tells ${secret}`,
              );
          }
          assert.deepEqual(
            await changed(() =>
              press(w as never, PEOPLE.BUYER, op.issueBill, seen),
            ),
            entry,
          );
          assert.equal(await w.onRecord(job), 4800 + 336);
          assert.deepEqual(await told(item), ['6', 'CAD 77.04', 'CAD 12.84']);
        });
      await own.test('not the job: the amount, never which', async () => {
        await role(['custom_sales_orders_read']);
        const { bill, job } = await bought('CLOSEDJOB');
        const seen = await review(w as never, PEOPLE.BUYER, op.issueBill, bill);
        assert.match(
          seen.review.summary,
          /CAD 3\.36 on a record you cannot open/u,
        );
        assert.ok(!JSON.stringify(seen.review).includes(job));
        assert.ok(!JSON.stringify(await raw(bill)).includes(job));
        assert.deepEqual(
          await changed(() =>
            press(w as never, PEOPLE.BUYER, op.issueBill, seen),
          ),
          entry,
        );
        assert.equal(await w.onRecord(job), 4800 + 336);
      });
      await own.test('another price still asks for both rights', async () => {
        for (const right of [
          'custom_supplier_bills_stock_cost_add',
          'custom_goods_receipts_read',
        ]) {
          await role([right]);
          const lot = await w.lot(
            await w.item(`P${right.slice(-9)}`),
            '10',
            '12',
          );
          for (const [quantity, price, amount] of [
            ['10', '13', '130'],
            ['6', '12', '72'],
          ] as const)
            await assert.rejects(
              review(
                w as never,
                PEOPLE.BUYER,
                op.issueBill,
                await taxed(lot, quantity, price, amount, 'A-AND-B'),
              ),
              {
                message:
                  'openItemPost.stockLineExpense: northstar.ledger:role.expense',
              },
            );
        }
        // And another price on goods of a job they may not open.
        await role(['custom_sales_orders_read']);
        const { lot } = await bought('PRICEDJOB');
        const before = await w.balances();
        await assert.rejects(
          review(
            w as never,
            PEOPLE.BUYER,
            op.issueBill,
            await taxed(lot, '10', '13', '130', 'A-AND-B'),
          ),
          /taken for a record that is archived, that you may not read/u,
        );
        assert.deepEqual(await w.balances(), before);
      });
    });

    await t.test('goods that went back before the bill', async () => {
      const item = await w.item('BACKFIRST');
      const lot = await w.lot(item, '10', '12');
      await w.back(lot, '2');
      const bill = await taxed(lot, '8', '12', '96', 'A-AND-B');
      assert.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
        accrued_liability: 9600,
        inventory_asset: 672,
        payable: -10752,
        tax_recoverable: 480,
      });
      assert.deepEqual(await told(item), ['8', 'CAD 102.72', 'CAD 12.84']);
      assert.equal(await w.agree('8 billed after 2 went back'), '0');
    });

    await t.test('3 taken, then 2 back: 2.02 on the job', async () => {
      const item = await w.item('TAKENFIRST');
      const lot = await w.lot(item, '10', '12');
      const job = await w.takeOut(item, '3');
      await w.back(lot, '2');
      const bill = await taxed(lot, '8', '12', '96', 'A-AND-B');
      assert.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
        accrued_liability: 9600,
        cost_of_sales: 202,
        inventory_asset: 470,
        payable: -10752,
        tax_recoverable: 480,
      });
      assert.equal(await w.onRecord(job), 3600 + 202);
      await w.agree('taken before the return');
    });

    await t.test('a bill dated the month before its goods', async () => {
      const item = await w.item('EARLYTAX');
      const lot = await w.lot(item, '10', '12', ago(1));
      const day = dayOf(ago(35));
      const bill = await w.draftBill(
        lot,
        [{ quantity: '10', price: '12', amount: '120', code: 'A-AND-B' }],
        { document_date: day },
      );
      await w.confirm(bill, op.issueBill);
      const { rows } = await w.pool.query<{ day: string }>(
        'SELECT accounting_date::text AS day FROM platform.ledger_entries WHERE record_id=$1',
        [bill],
      );
      assert.deepEqual(rows, [{ day }], 'the paper lost its own day');
      assert.deepEqual(await told(item), ['10', 'CAD 128.40', 'CAD 12.84']);
      assert.equal(await w.agree('an early bill'), '0');
      // Another price still wants its goods to be here on that day.
      const other = await w.lot(await w.item('EARLYPRICE'), '10', '12', ago(1));
      await assert.rejects(
        w.review(
          await w.draftBill(
            other,
            [{ quantity: '10', price: '13', amount: '130', code: 'A-AND-B' }],
            { document_date: day },
          ),
          op.issueBill,
        ),
        /and its goods came in on/u,
      );
      await w.voidIt(T.bill, bill);
      await w.agree('its void');
    });

    await t.test('a job archived since keeps its share', async () => {
      const item = await w.item('ARCHIVED');
      const lot = await w.lot(item, '10', '12');
      const job = await w.takeOut(item, '4');
      const archived = (at: string) =>
        w.pool.query(
          `UPDATE north_star_module.${physicalNameFor('table', `northstar.app:entity.${T.sale}`)}
              SET archived_at=${at} WHERE record_id=$1`,
          [job],
        );
      await archived('clock_timestamp()');
      await w.confirm(
        await taxed(lot, '10', '12', '120', 'A-AND-B'),
        op.issueBill,
      );
      await archived('NULL');
      assert.equal(await w.onRecord(job), 4800 + 336);
      await w.agree('on an archived job');
    });

    await t.test('a closed month', async () => {
      const lot = await w.lot(await w.item('CLOSED'), '10', '12', ago(1));
      const bill = await w.draftBill(
        lot,
        [{ quantity: '10', price: '12', amount: '120', code: 'A-AND-B' }],
        { document_date: dayOf(ago(70)) },
      );
      const close = (day: string | null) =>
        setClosedThroughAsOwner(
          w.pool,
          'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
          [COMPANY, day],
        );
      await close(dayOf(ago(60)));
      const before = await w.balances();
      await assert.rejects(w.confirm(bill, op.issueBill), /closed/iu);
      assert.deepEqual(await w.balances(), before);
      await close(null);
      await w.confirm(bill, op.issueBill);
      await w.agree('after the month was opened');
    });
  });
});
