// postgres-suite: postgres-487 (estimate 230 s)
/**
 * MADE-PLAN-1 on PostgreSQL, through the pages: what open orders still need,
 * through the parts lists, and the drafts a person ticks. Every figure is
 * worked out by hand: missing = needed for made parts + promised - on hand -
 * on the way - on drafts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buyingPages, type Page } from '../helpers/buying-orders-pages.js';
import { PLANNING_DAYS, withoutPlan } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { companyDay, JOB } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'MADE-PLAN-1: what open orders need becomes drafts to make and to buy, once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'made-plan',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withoutPlan(),
          PLANNING_DAYS,
          'made-plan',
          connection,
          pool,
        );
        try {
          const p = buyingPages(w, pool, 'plan');
          const m = madeSteps(w);
          const figures = (page: Page, sku: string) => {
            const row = p.row(page, sku);
            return [
              row['Needed for made parts'],
              row['On hand'],
              row.Promised,
              row['On the way'],
              row['On drafts'],
              row.Missing,
              row['Order or start by'],
            ];
          };
          assert.match(
            (await p.list()).html,
            /order=plan">Plan for made parts</u,
          );
          const frame = await w.item('FRAME', { lead_time_days: '5' });
          const part = await w.item('PART', {
            preferred_supplier_id: w.supplier,
            lead_time_days: '10',
          });
          const usual = await m.partsList('Frame parts', frame, [[part, '3']], {
            usual_one: true,
          });
          await m.stock(part, '5', '2');
          await w.order('Order 2', [{ item: part, quantity: '2', rate: '2' }]);
          const nothing = await p.open();
          assert.equal(nothing.status, 200, nothing.text.slice(-900));
          assert.match(nothing.text, /Nothing is missing for the open orders/u);

          await m.sale('Sale 1', [[frame, '4']], companyDay(30));
          const page = await p.open();
          assert.deepEqual(figures(page, 'FRAME'), [
            '0 EA',
            '0 EA',
            '4 EA',
            '0 EA',
            '0 EA',
            '4 EA',
            companyDay(25),
          ]);
          assert.deepEqual(figures(page, 'PART'), [
            '12 EA',
            '5 EA',
            '0 EA',
            '2 EA',
            '0 EA',
            '5 EA',
            companyDay(15),
          ]);

          await t.test('a draft sale needs nothing yet', async () => {
            await m.sale('Sale 0', [[frame, '9']], companyDay(3), true);
            assert.deepEqual(
              figures(await p.open(), 'PART'),
              figures(page, 'PART'),
            );
          });

          const review = await p.review(page, { [frame]: null, [part]: null });
          assert.equal(review.status, 200, review.text.slice(-900));
          assert.equal(review.fields[`work_${frame}_quantity`], '4');
          assert.equal(review.fields[`work_${frame}_due`], companyDay(30));
          assert.equal(review.fields[`line_${part}_quantity`], '5');
          assert.match(review.text, /Sample PART 12 EA/u);
          assert.match(
            review.text,
            /Confirm makes 2 drafts, all of them or none of “Jobs” and “Orders”/u,
          );
          const before = await p.count();
          assert.deepEqual(await m.jobs(pool), []);
          const second = await p.review(page, { [frame]: null, [part]: null });
          // Another form that only makes: no order of it says what was made.
          const third = await p.review(page, { [frame]: null });
          const place = { [`work_${frame}_place`]: w.main };
          // The business has several places: nobody guesses one.
          const nowhere = await p.confirm(review);
          assert.equal(nowhere.status, 422);
          assert.match(nowhere.text, /Sample FRAME: choose the place/u);
          assert.equal(await p.count(), before);
          const made = await p.confirm(review, place);
          assert.equal(made.status, 200, made.text.slice(-900));
          assert.match(made.text, /Drafts made/u);
          const [job, ...others] = await m.jobs(pool);
          assert.deepEqual(others, []);
          const jobId = String(job?.id);
          assert.deepEqual(job, {
            id: jobId,
            name: job?.name,
            makes: frame,
            many: '4',
            due: companyDay(30),
            list: usual,
            parts: [[part, '12']],
          });
          const [draft] = (await p.stored(part)).filter(
            (l) => l.state === 'draft',
          );
          assert.equal(draft?.quantity, '5');
          assert.equal(draft?.supplier, w.supplier);

          await t.test('pressed twice makes nothing twice', async () => {
            const count = await p.count();
            assert.notEqual(count, before);
            const again = await p.confirm(review, place);
            assert.match(again.text, /Made before/u);
            const other = await p.confirm(second, place);
            assert.equal(other.status, 422, other.text.slice(-600));
            assert.match(other.text, /Nothing was made/u);
            const only = await p.confirm(third, place);
            assert.equal(
              (await m.jobs(pool)).length,
              1,
              'a second form made the same frames again',
            );
            assert.equal(only.status, 422);
            assert.equal(await p.count(), count);
            assert.equal((await m.jobs(pool)).length, 1);
            // What it would make now is nothing.
            assert.equal(other.fields[`work_${frame}_quantity`], '0');
            assert.equal(other.fields[`line_${part}_quantity`], '0');
          });

          const after = await p.open();
          assert.match(after.text, /Nothing is missing for the open orders/u);
          assert.deepEqual(figures(after, 'PART').slice(0, 6), [
            '12 EA',
            '5 EA',
            '0 EA',
            '2 EA',
            '5 EA',
            '0 EA',
          ]);
          assert.equal(
            p.row(after, 'FRAME')['On the way']!.split(' EA')[0],
            '4',
          );

          await t.test('opened, its parts are promised once', async () => {
            await w.move(JOB, jobId, 'open');
            const opened = await p.open();
            assert.deepEqual(figures(opened, 'PART').slice(0, 6), [
              '0 EA',
              '5 EA',
              '12 EA',
              '2 EA',
              '5 EA',
              '0 EA',
            ]);
          });

          await t.test('a draft called off is missing again', async () => {
            await w.move(JOB, jobId, 'cancel');
            const missing = await p.open();
            assert.deepEqual(figures(missing, 'FRAME').slice(3, 6), [
              '0 EA',
              '0 EA',
              '4 EA',
            ]);
            // The order for five parts still stands.
            assert.equal(figures(missing, 'PART')[5], '0 EA');
          });

          await t.test('two people at one moment: one makes it', async () => {
            const now = await p.open();
            const forms = [
              await p.review(now, { [frame]: null }),
              await p.review(now, { [frame]: null }),
            ];
            const jobs = (await m.jobs(pool)).length;
            // The key of the item is held until both presses wait for it, so
            // both have read the page's figures before either has made any.
            const held = await pool.connect();
            await held.query('BEGIN');
            await held.query(
              "SELECT pg_advisory_xact_lock(hashtextextended('northstar.buying-order:' || $1, 0))",
              [JSON.stringify([...w.scope, frame])],
            );
            const pressed = forms.map((form) => p.confirm(form, place));
            let waiting = 0;
            for (let turn = 0; turn < 600 && waiting < 2; turn += 1) {
              const { rows } = await pool.query<{ n: number }>(
                "SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted",
              );
              waiting = rows[0]!.n;
              if (waiting < 2) await new Promise((r) => setTimeout(r, 50));
            }
            await held.query('COMMIT');
            held.release();
            const said = await Promise.all(pressed);
            assert.equal(waiting, 2, 'both presses did not meet');
            assert.equal(
              (await m.jobs(pool)).length,
              jobs + 1,
              'two people made the same frames twice',
            );
            assert.deepEqual(said.map((one) => one.status).sort(), [200, 422]);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
