// postgres-suite: postgres-858 (estimate 200 s)
/**
 * BUY-ENOUGH-1 on PostgreSQL: a minimum is judged by what will really be there.
 * An order in another unit reads on the Buying worklist as if it were the item's
 * own, so the worklist sees no need. Worked out by hand: a minimum of 50, 5 there
 * and 200 pieces on order, ten to one: 25 will be there and 25 are missing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { MADE_PLAN_SOURCE } from '../../packages/canonical-model/src/buying-needs-source.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { enoughInUnits } from '../helpers/enough.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { PLANNING_DAYS } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { changed, ORDER } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readyList } from '../helpers/source-lists.js';

test(
  'BUY-ENOUGH-1: an item at its minimum never disappears without a word',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'buy-enough-units',
      async ({ connection, pool }) => {
        const authored = enoughInUnits();
        // The lists of units are checked with the release's own rights.
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const scope = await ensureScope(pool, 'buy-enough-units', 'production');
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parseCompiledApplication(
              rentalApplication(
                authored as never,
                customPermissionBindings(authored),
              ),
            ).application.normalizedDefinitionBytes,
            true,
          ),
        );
        const w = await partForRecordService(
          authored,
          undefined,
          'buy-enough-units',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const p = buyingPages(w, pool);
          const plan = buyingPages(w, pool, 'plan');
          const m = madeSteps(w);
          const s = enoughSteps(w, pool, m);
          const unit = (code: string) =>
            w.made('custom_unit', { code, name: code, places: '0' });
          const each = await unit('EA');
          const piece = await unit('PC');
          await unit('CRUMB');
          await w.world.create(
            'custom_unit_conversion',
            { name: 'Ten pieces', stock_units: '1', entered_units: '10' },
            { from_unit: piece, to_unit: each },
          );
          const least = { reorder_point: '50', lead_time_days: '7' };
          const onOrder = async (item: string, name: string, unit: string) => {
            const { recordId } = await w.world.create(
              ORDER,
              { name, currency: 'CAD' },
              { supplier: w.supplier, location: w.main },
            );
            await w.world.create(
              `${ORDER}_lines`,
              {
                line_number: '1',
                description: 'Entry',
                requested: '200',
                unit,
                unit_rate: '1',
                amount: '200',
              },
              { parent: recordId, product: item },
            );
            await w.move(ORDER, recordId, 'open');
          };
          // One kept spare, one that is used, one of which nothing is said.
          const spare = await w.item('SPARE', least);
          await s.set(spare, { always_there: '5' });
          await m.stock(spare, '5');
          const used = await w.item('USED', least);
          await s.used(used, '95', '90');
          const plain = await w.item('PLAIN', least);
          await m.stock(plain, '5');
          const crumbs = await w.item('LOAF', least);
          await s.set(crumbs, { always_there: '5' });
          await m.stock(crumbs, '5');
          for (const [item, name, code] of [
            [spare, 'Spare pieces', 'PC'],
            [used, 'Used pieces', 'PC'],
            [plain, 'Plain pieces', 'PC'],
            [crumbs, 'Crumbs', 'CRUMB'],
          ] as const)
            await onOrder(item, name, code);

          const missing = async (sku: string, item: string) => {
            const page = await p.open();
            assert.equal(page.status, 200, page.text.slice(-600));
            assert.ok(page.html.includes(`${sku} · `), `${sku} disappeared`);
            const row = p.row(page, sku);
            assert.deepEqual(
              [row['To order'], row['Will be there'], row.Minimum],
              ['25 EA', '25 EA', '50 EA'],
            );
            assert.match(row.Remarks!, /200 PC \(20 EA\) on /u);
            assert.equal(p.box(page, item), true);
          };
          /** Nobody said how many crumbs are one: named, and not proposed. */
          const named = async () => {
            const page = await p.open();
            const row = p.row(page, 'LOAF');
            assert.equal(row['To order'], '—');
            assert.match(
              row.Remarks!,
              /200 CRUMB on Crumbs cannot be counted/u,
            );
            assert.equal(p.box(page, crumbs), false);
          };

          await t.test('without a plan for made parts', async () => {
            // The Buying worklist itself sees no need of any of them.
            assert.doesNotMatch((await p.worklist()).text, /SPARE|USED|PLAIN/u);
            await missing('SPARE', spare);
            await missing('USED', used);
            await named();
            // Nothing is said of this one, so nobody looked: it is named.
            assert.match(
              p.row(await p.open(), 'PLAIN').Remarks!,
              /Not looked at here, though it may have to be ordered: 200 PC on Plain pieces/u,
            );
          });

          await t.test('with one, and both lists say one number', async () => {
            const list = readyList(MADE_PLAN_SOURCE)(
              changed(authored, PLANNING_DAYS),
            ) as { readonly kind: string; readonly patches?: unknown[] };
            // One change that puts both live.
            await w.publish({
              kind: 'changeSet',
              patches: [PLANNING_DAYS, ...(list.patches ?? [list])],
            });
            for (const [sku, item] of [
              ['SPARE', spare],
              ['USED', used],
              ['PLAIN', plain],
            ] as const) {
              await missing(sku, item);
              assert.equal(
                plan.row(await plan.open(), sku).Missing,
                '25 EA',
                sku,
              );
            }
            await named();
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
