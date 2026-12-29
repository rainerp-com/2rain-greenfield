// postgres-suite: postgres-861 (estimate 200 s)
/**
 * DEMAND-1 on PostgreSQL: 2,000 things by 52 weeks out of 200,000 rows of a past
 * the company keeps itself: both lists come whole, and the lists of what must be
 * ordered take no longer for the numbers that are kept. The times and the memory
 * are printed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  timeAfter,
  timeOf,
} from '../../packages/canonical-model/src/expected-need.js';
import { COMPANY } from '../agent/agent-world.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import {
  EXPECTED,
  expectedAlone,
  FIRING_THING,
  firing,
  FIRINGS,
  OUTLOOK,
  OUTLOOK_THING,
  outlook,
} from '../helpers/expected.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import {
  companyDay,
  entity,
  field,
  ns,
  ORDER,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { pageText } from '../helpers/visible-text.js';

const THINGS = 2_000;
const WEEKS = 100;

test(
  'DEMAND-1: 2,000 things by 52 weeks from 200,000 rows',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'expected-need-many',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          expectedAlone({ ...EXPECTED, ahead: '52' }),
          undefined,
          'expected-need-many',
          connection,
          pool,
        );
        try {
          const s = enoughSteps(w, pool, madeSteps(w));
          const p = buyingPages(w, pool);
          const week = (n: number) =>
            timeAfter(timeOf(companyDay(0), 'week'), 'week', n);
          const clay = await w.item('CLAY', { lead_time_days: '7' });
          await w.world.create(
            FIRINGS,
            { name: 'One', fired: week(-1), so_many: '3' },
            { what: clay },
          );
          const items = w.table(entity('item'));
          const past = w.table(entity(FIRINGS));
          const id = `overlay(overlay(md5('item ' || n) placing '4' from 13) placing 'a' from 17)::uuid`;
          await s.again(
            items.name,
            `record_id = '${clay}'`,
            `(SELECT n, ${id} AS id FROM generate_series(1, ${String(THINGS - 1)}) n) more`,
            `jsonb_build_object('record_id', more.id, '${items.column(field('item_sku'))}', 'P' || lpad(more.n::text, 5, '0'))`,
          );
          const rows = await s.again(
            past.name,
            `${past.link(FIRING_THING)} = '${clay}'`,
            `(SELECT n, back, CASE WHEN n = 0 THEN '${clay}'::uuid ELSE ${id} END AS id
                FROM generate_series(0, ${String(THINGS - 1)}) n, generate_series(2, ${String(WEEKS)}) back) more`,
            `jsonb_build_object('record_id', gen_random_uuid(), '${past.link(FIRING_THING)}', more.id,
               '${past.column(firing('fired'))}', '${week(0)}'::date - 7 * more.back,
               '${past.column(firing('so_many'))}', 3 + (more.back + more.n) % 5)`,
          );
          assert.equal(rows, THINGS * (WEEKS - 1));
          await pool.query('ANALYZE');
          const open = async (
            surface: string,
            over: string,
            expected: RegExp,
          ) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${ns}surface.${surface}`);
            url.searchParams.set(
              `${ns}parameter.${over}_list_legal_entity_scope`,
              COMPANY,
            );
            let most = process.memoryUsage().rss;
            const before = most;
            const watch = setInterval(() => {
              most = Math.max(most, process.memoryUsage().rss);
            }, 20);
            const start = performance.now();
            const response = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const text = pageText(await response.text());
            const took = (performance.now() - start) / 1000;
            clearInterval(watch);
            t.diagnostic(
              `${surface}: ${took.toFixed(1)} s, ${String(Math.round((most - before) / 1_048_576))} MB more`,
            );
            assert.equal(response.status, 200, text.slice(-600));
            assert.match(text, expected, text.slice(0, 900));
            return took;
          };
          let before = 0;
          await t.test('what is likely, both lists whole', async () => {
            await open(
              'custom_what_is_likely_to_come_list',
              OUTLOOK,
              /[12],?\d{3} matching records/u,
            );
            await open(
              'custom_what_is_likely_by_week_list',
              OUTLOOK,
              /10\d,?\d{3} matching records/u,
            );
            before = await open('custom_what_to_order_list', ORDER, /./u);
          });
          await t.test('with 2,000 kept numbers', async () => {
            await w.world.create(
              OUTLOOK,
              { name: 'Kept', from: week(0), up_to: week(40), maybe: '5' },
              { what: clay },
            );
            const numbers = w.table(entity(OUTLOOK));
            await s.again(
              numbers.name,
              `${numbers.column(outlook('maybe'))} = 5`,
              `(SELECT n, ${id} AS id FROM generate_series(1, ${String(THINGS - 1)}) n) more`,
              `jsonb_build_object('record_id', gen_random_uuid(), '${numbers.link(OUTLOOK_THING)}', more.id)`,
            );
            const after = await open(
              'custom_what_to_order_list',
              ORDER,
              /2,?000 matching records/u,
            );
            // This week and the next: 10.
            assert.equal(p.row(await p.open(), 'CLAY')['To order'], '10 EA');
            assert.ok(
              after < before + 5,
              `${String(after)} s instead of ${String(before)} s`,
            );
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
