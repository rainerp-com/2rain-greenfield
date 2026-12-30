// postgres-suite: postgres-810 (estimate 200 s)
/**
 * BUY-ENOUGH-1 on PostgreSQL, for a company with 10,000 items of which 5,000
 * were used in the days that count: the list of what to order and the plan for
 * made parts stay whole, sorted and paged, and shut themselves for nobody.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { withEnough } from '../helpers/enough.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import {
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

const ITEMS = 10_000;
const USED = 5_000;

test(
  'BUY-ENOUGH-1: 10,000 items, 5,000 of them used: both lists are whole',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'buy-enough-many',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withEnough(),
          undefined,
          'buy-enough-many',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const m = madeSteps(w);
          const s = enoughSteps(w, pool, m);
          const p = buyingPages(w, pool);
          const clay = await w.item('CLAY', {
            lead_time_days: '7',
            preferred_supplier_id: w.supplier,
          });
          await s.set(clay, { sold_by: '10' });
          await s.used(clay, '98', '90');
          // Each further item is that one again, with its own movements and its
          // own shelf; every second one never moved.
          const items = w.table(entity('item'));
          const balances = w.table(entity('posted_stock_balance'));
          const at = field('posted_stock_balance_item_id');
          const own = (n: number) =>
            `(SELECT n, overlay(overlay(md5('item ' || n) placing '4' from 13) placing 'a' from 17)::uuid AS id FROM generate_series(1, ${String(n - 1)}) n) more`;
          await s.again(
            items.name,
            `record_id = '${clay}'`,
            own(ITEMS),
            `jsonb_build_object('record_id', more.id, '${items.column(field('item_sku'))}', 'P' || lpad(more.n::text, 5, '0'))`,
          );
          const moved = await s.again(
            s.movements.name,
            `${s.moved('item_id')}::text = '${clay}'`,
            own(USED),
            `jsonb_build_object('record_id', gen_random_uuid(), '${s.moved('item_id')}', more.id,
               '${s.moved('source_id')}', gen_random_uuid(), '${s.moved('source_line')}', gen_random_uuid())`,
          );
          assert.equal(moved, (USED - 1) * 2);
          await s.again(
            balances.name,
            `${balances.column(at)}::text = '${clay}'`,
            own(USED),
            `jsonb_build_object('record_id', gen_random_uuid(), '${balances.column(at)}', more.id)`,
          );
          await pool.query('ANALYZE');
          const open = async (surface: string, page: number) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${ns}surface.${surface}`);
            url.searchParams.set(
              `${ns}parameter.${ORDER}_list_legal_entity_scope`,
              COMPANY,
            );
            url.searchParams.set('page', String(page));
            const start = performance.now();
            const response = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const html = await response.text();
            t.diagnostic(
              `${surface}: ${((performance.now() - start) / 1000).toFixed(1)} s`,
            );
            const text = pageText(html);
            assert.equal(response.status, 200, text.slice(-600));
            // Each of the 5,000 lacks 21 - 8 = 13; the others lack nothing.
            assert.match(text, /5,?000 matching records/u);
            assert.match(text, new RegExp(`Page ${String(page)} of 100`, 'u'));
            assert.doesNotMatch(text, /[Aa]rchive items/u);
            const skus = [
              ...new Set(
                [...html.matchAll(/(P\d{5}|CLAY) · Sample/gu)].map(
                  ([, sku]) => sku!,
                ),
              ),
            ];
            return {
              skus,
              row: (sku: string) =>
                p.row({ html } as Parameters<typeof p.row>[0], sku),
            };
          };
          const named = (from: number, to: number) =>
            Array.from(
              { length: to - from + 1 },
              (_, at) => `P${String(from + at).padStart(5, '0')}`,
            );
          await t.test('what to order: the first page, by name', async () => {
            const { skus, row } = await open('custom_what_to_order_list', 1);
            assert.deepEqual(skus, ['CLAY', ...named(1, 49)]);
            assert.equal(row('P00001')['To order'], '20 EA');
          });
          await t.test('the plan for made parts: its last page', async () => {
            const { skus, row } = await open(
              'custom_plan_for_made_parts_list',
              100,
            );
            assert.deepEqual(skus, named(4950, USED - 1));
            assert.equal(row('P04999').Missing, '13 EA');
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
