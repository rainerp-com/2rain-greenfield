// postgres-suite: postgres-909 (estimate 100 s)
/**
 * TAX-BOXES-1 on PostgreSQL: a form a company put together itself, filed by a
 * button on a record type of its own. Tax A 10 % (claimed in full), tax B 4 %
 * (not claimed), both of one tax office; every figure is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { firstOf, today } from '../helpers/monthly-books-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { taxBoxesWorld } from '../helpers/tax-boxes-world.js';

const Q1 = ['2026-01-01', '2026-03-31'] as const;
const Q2 = ['2026-04-01', '2026-06-30'] as const;

test('TAX-BOXES-1: boxes and filing', { timeout: 900_000 }, async (t) => {
  const slug = 'tax-boxes';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await taxBoxesWorld(pool, databaseUrl, slug);
      try {
        const shop = await w.company('Harbour Tax');
        await w.owedAccount(shop.id);
        const asked = (days: readonly [string, string], more = {}) => ({
          company: shop.id,
          form: String(w.added.report!.reportId).replace(
            ':report.custom_',
            ':query.custom_report_',
          ),
          box: 'owed',
          office: 'place-1',
          from: days[0],
          through: days[1],
          account: '2300',
          day: '',
          ...more,
        });
        const at = { company: shop.id };
        const first = await w.issue(
          'fee_note',
          '2026-01-15',
          [{ amount: '100' }, { amount: '50', code: 'NONE' }],
          at,
        );
        await w.issue('fee_note', '2026-02-10', [{ amount: '200' }], at);
        await w.issue('supplier_bill', '2026-02-20', [{ amount: '80' }], at);

        await t.test(
          'the boxes are the accounts to the cent, and each opens its entries',
          async () => {
            const form = await w.get(
              w.reportUrl(shop.id, { from: Q1[0], through: Q1[1] }),
            );
            assert.equal(form.status, 200, form.text.slice(0, 600));
            const boxes = await w.boxes(shop.id, ...Q1);
            // 300.00 with each tax, 50.00 without; two taxes are two rows.
            assert.equal(boxes['Sales with this tax'], '600.00');
            assert.equal(boxes['Sales without this tax'], '100.00');
            assert.equal(boxes['Tax on sales'], '42.00');
            assert.equal(boxes['Tax claimed back'], '8.00');
            assert.equal(boxes['Tax not claimed back'], '3.20');
            assert.equal(boxes['Owed; with a minus, to get back'], '34.00');
            const books = await w.books(shop.id);
            assert.equal(books['2100'], '-3000');
            assert.equal(books['2110'], '-1200');
            assert.equal(books['1300'], '800');
            const rows = await w.behind(shop.id, ...Q1, 'owed');
            assert.equal(rows.status, 200, rows.text.slice(0, 600));
            assert.match(rows.text, /Together/u);
            assert.match(rows.html, /34\.00/u);
            assert.match(rows.text, /BOTH/u);
            assert.match(rows.text, /Harbour Works/u);
          },
        );
        await t.test('a void and a credit are minus rows', async () => {
          await w.voided('fee_note', first);
          // Through today, for the void is of the day it is made.
          const all = await w.boxes(shop.id, '2026-01-01', today());
          assert.equal(all['Tax on sales'], '28.00');
          assert.equal(all['Sales without this tax'], '0.00');
          const books = await w.books(shop.id);
          assert.equal(books['2100'], '-2000');
          // The void is of its own day, so the quarter stands as it was.
          const quarter = await w.boxes(shop.id, ...Q1);
          assert.equal(quarter['Tax on sales'], '42.00');
        });
        let filed: Awaited<ReturnType<ReturnType<typeof w.filing>['review']>>;
        await t.test(
          'filed by a button on a type of the company’s own: kept, booked once',
          async () => {
            const open = await w.filing().open();
            assert.equal(open.status, 200, open.text.slice(0, 600));
            assert.match(open.html, /Place 1/u);
            filed = await w.filing().review(asked(Q1));
            assert.equal(filed.status, 200, filed.text.slice(0, 900));
            const cells = w.cellsOf(filed.html);
            assert.ok(
              cells.some(
                ([name, amount]) =>
                  name === 'Owed; with a minus, to get back' &&
                  amount === '34.00',
              ),
              filed.text,
            );
            assert.deepEqual(await w.returns(shop.id), []);
            const key = randomUUID();
            const both = await Promise.all([
              w.filing().yes(filed, key),
              w.filing().yes(filed, key),
            ]);
            assert.ok(
              both.some(({ text }) => /is filed and kept/u.test(text)),
              both.map(({ text }) => text.slice(0, 700)).join('\n'),
            );
            assert.deepEqual(await w.returns(shop.id), [
              '2026-01-01 2026-03-31 3400 filed 0',
            ]);
            const books = await w.books(shop.id);
            assert.equal(books['2300'], '-3400');
            assert.equal(books['1300'], undefined);
            assert.deepEqual(
              await w.boxes(shop.id, ...Q1),
              Object.fromEntries(
                w
                  .cellsOf(filed.html)
                  .filter(([name]) => name && name !== 'Box')
                  .filter((row) => row.length === 2)
                  .slice(0, 12)
                  .map(([name, amount]) => [name!, amount!]),
              ),
              'the live form of the filed quarter is not what was filed',
            );
          },
        );
        await t.test(
          'a bill that comes late stands in the next return, by name',
          async () => {
            await w.issue(
              'supplier_bill',
              '2026-03-20',
              [{ amount: '10' }],
              at,
            );
            // A sale without any tax that comes late is late as well.
            await w.issue(
              'fee_note',
              '2026-03-21',
              [{ amount: '7', code: 'NONE' }],
              at,
            );
            await w.issue('fee_note', '2026-05-05', [{ amount: '300' }], at);
            const before = await w.boxes(shop.id, ...Q1);
            assert.equal(before['Tax claimed back'], '8.00');
            assert.equal(before['Sales without this tax'], '100.00');
            const next = await w.boxes(shop.id, ...Q2);
            assert.equal(next['Tax claimed back'], '1.00');
            assert.equal(next['Sales without this tax'], '14.00');
            assert.equal(next['Owed; with a minus, to get back'], '41.00');
            const rows = await w.behind(shop.id, ...Q2, 'claimed');
            assert.match(rows.text, /2026-01-01 to 2026-03-31/u);
            const review = await w.filing().review(asked(Q2));
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(review.text, /Late, of days that were filed: 2/u);
            assert.match(review.text, /2026-03-20/u);
            // The filing of the first quarter is no tax of this one.
            const done = await w.filing().yes(review);
            assert.match(done.text, /is filed and kept/u);
            assert.deepEqual((await w.returns(shop.id)).slice(1), [
              '2026-04-01 2026-06-30 4100 filed 2',
            ]);
            assert.equal((await w.books(shop.id))['2300'], '-7500');
          },
        );
        await t.test(
          'taken back by the one who may file, the last one first, and filed again',
          async () => {
            const list = await w.get(w.base + w.listUrl(shop.id));
            assert.equal(list.status, 200, list.text.slice(0, 600));
            assert.match(list.text, /Tax form/u);
            assert.match(list.text, /41\.00/u);
            const second = await w.lastReturn(shop.id);
            const {
              rows: [older],
            } = await pool.query<{ id: string }>(
              "SELECT return_id AS id FROM platform.tax_returns WHERE company_id = $1 AND since = '2026-01-01'",
              [shop.id],
            );
            const held = await w
              .undoing(shop.id, older!.id)
              .review('2026-07-02');
            assert.match(held.text, /later return/u);
            const review = await w
              .undoing(shop.id, second)
              .review('2026-07-02');
            assert.equal(review.status, 200, review.text.slice(0, 700));
            const done = await w.undoing(shop.id, second).yes(review);
            assert.match(done.text, /is taken back/u, done.text.slice(0, 600));
            assert.equal((await w.books(shop.id))['2300'], '-3400');
            const again = await w.boxes(shop.id, ...Q2);
            assert.equal(again['Owed; with a minus, to get back'], '41.00');
            const filedAgain = await w.filing().review(asked(Q2));
            await w.filing().yes(filedAgain);
            assert.deepEqual((await w.returns(shop.id)).slice(1), [
              '2026-04-01 2026-06-30 4100 undone 2',
              '2026-04-01 2026-06-30 4100 filed 2',
            ]);
            assert.equal((await w.books(shop.id))['2300'], '-7500');
          },
        );
        await t.test(
          'refused in words: days that are filed, a gap, a wrong box, a day to come',
          async () => {
            for (const [days, more, said] of [
              [Q2, {}, /starts on 2026-07-01/u],
              [['2026-08-01', '2026-09-30'], {}, /starts on 2026-07-01/u],
              [['2026-07-01', firstOf(3)], {}, /last day is over/u],
              [
                ['2026-07-01', '2026-09-30'],
                { box: 'sold_with', account: '2100' },
                /account in use/u,
              ],
            ] as const) {
              const answer = await w.filing().review(asked(days, more));
              assert.match(answer.text, said);
            }
            await w.issue('fee_note', '2026-07-05', [{ amount: '30' }], at);
            const wrong = await w
              .filing()
              .review(asked(['2026-07-01', '2026-09-30'], { box: 'tax_sold' }));
            assert.equal(wrong.status, 200, wrong.text.slice(0, 500));
            const box = await w
              .filing()
              .review(
                asked(['2026-07-01', '2026-09-30'], { box: 'sold_with' }),
              );
            assert.match(
              box.text,
              /says 60\.00 CAD, and the tax accounts of this office say 4\.20/u,
            );
            assert.equal((await w.returns(shop.id)).length, 3);
          },
        );
        await t.test(
          'something posted since the review: nothing is filed',
          async () => {
            const days = ['2026-07-01', '2026-09-30'] as const;
            const review = await w.filing().review(asked(days));
            await w.issue(
              'fee_note',
              '2026-08-05',
              [{ amount: '9', code: 'NONE' }],
              at,
            );
            const answer = await w.filing().yes(review);
            assert.match(answer.text, /changed/iu);
            assert.equal((await w.returns(shop.id)).length, 3);
          },
        );
        await t.test(
          'without a right to this company nothing is told',
          async () => {
            const other = await w.secondPerson();
            await other.holds(null, other.everything);
            const form = await w.filing('buyer').review(asked(Q2));
            assert.doesNotMatch(form.text, /41\.00/u);
            const rows = await w.behind(shop.id, ...Q1, 'owed', 'buyer');
            assert.doesNotMatch(rows.text, /34\.00/u);
            // The database asks the right itself, whatever page or report asks it.
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [...w.scope, randomUUID()],
              );
              await assert.rejects(
                client.query(
                  `SELECT * FROM platform.active_release_pointers p, north_star_internal.tax_source_rows($1,p.release_id,p.fence,
                       'northstar.current-policy/'||platform.lock_current_policy_epoch(p.tenant_id,p.environment_id),$4,$5) r
                    WHERE (p.tenant_id,p.environment_id)=($2,$3)`,
                  [shop.id, ...w.scope, ...Q1],
                ),
                /ledger\.unavailable/u,
                'the tax of a company is told without the right',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
      } finally {
        await w.app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
