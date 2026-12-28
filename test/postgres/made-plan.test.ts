// postgres-suite: postgres-550 (estimate 230 s)
/**
 * MADE-PLAN-1 on PostgreSQL, through the pages: what open orders still need,
 * through the parts lists, and the drafts a person ticks. Every figure is
 * worked out by hand: missing = needed for made parts + promised - on hand -
 * on the way - on drafts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  withBuyingList,
  buyingPages,
  type Page,
} from '../helpers/buying-orders-pages.js';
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
          ...withBuyingList(withoutPlan(), PLANNING_DAYS, 'plan'),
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
          // Nothing has a box: nothing is missing for the open orders.
          assert.doesNotMatch(nothing.html, /name="tick_/u);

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

          assert.equal(p.row(page, 'FRAME').How, 'Make');
          assert.equal(p.row(page, 'PART').How, 'Buy');
          const asked = await p.ask(page, [frame, part]);
          assert.equal(asked.status, 200, asked.text.slice(-900));
          assert.equal(asked.fields[`quantity_${frame}`], '4');
          // What is made has no supplier.
          assert.equal(asked.fields[`supplier_${frame}`], undefined);
          assert.equal(asked.fields[`supplier_${part}`], w.supplier);
          assert.equal(asked.fields[`quantity_${part}`], '5');
          const before = await p.count();
          assert.deepEqual(await m.jobs(pool), []);
          // The business has several places: nobody guesses one.
          const nowhere = await p.read(asked);
          assert.equal(nowhere.status, 422);
          assert.match(
            nowhere.text,
            /Sample FRAME: choose the place where it is made/u,
          );
          assert.equal(await p.count(), before);
          const place = { madeAt: w.main };
          const review = await p.read(asked, place);
          assert.equal(review.status, 200, review.text.slice(-900));
          assert.match(review.text, /Sample PART 12 EA/u);
          assert.match(
            review.text,
            new RegExp(
              `Make 4 EA: a draft “Sample FRAME ${companyDay()}”, needed by ${companyDay(30)}`,
              'u',
            ),
          );
          assert.match(review.text, /All of it is done, or none/u);
          const second = await p.read(await p.ask(page, [frame, part]), place);
          // Another form that only makes: no order of it says what was made.
          const third = await p.read(await p.ask(page, [frame]), place);
          const made = await p.confirm(review);
          assert.equal(made.status, 200, made.text.slice(-900));
          assert.match(made.text, /Done: 2 rows/u);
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
            const again = await p.confirm(review);
            assert.match(again.text, /Done before/u);
            const other = await p.confirm(second);
            assert.equal(other.status, 422, other.text.slice(-600));
            assert.match(other.text, /Nothing was done/u);
            const only = await p.confirm(third);
            assert.equal(
              (await m.jobs(pool)).length,
              1,
              'a second form made the same frames again',
            );
            assert.equal(only.status, 422);
            assert.equal(await p.count(), count);
            assert.equal((await m.jobs(pool)).length, 1);
            // What it would make now is nothing, so there is no yes to give.
            assert.equal(other.sent.tickKey, undefined);
          });

          const after = await p.open();
          assert.doesNotMatch(after.html, /name="tick_/u);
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
              await p.read(await p.ask(now, [frame]), place),
              await p.read(await p.ask(now, [frame]), place),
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
            const pressed = forms.map((form) => p.confirm(form));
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
