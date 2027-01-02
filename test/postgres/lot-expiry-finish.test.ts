// postgres-suite: postgres-662 (estimate 120 s)
/**
 * LOT-EXPIRY-1 on PostgreSQL: a finished product that is followed by lot is
 * asked for its day on the page that puts it into stock, at the same cost and
 * with the same entry as without one. A day that cannot be kept posts nothing.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  submitSurfaceRuntimeIntent,
  type SurfaceRuntimeSubmission,
} from '../../apps/web/src/surface-runtime.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { FINISHED, finishWorld, IDS } from '../helpers/finish-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { words } from '../helpers/tracked-stock-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const hiddenOf = (html: string): Record<string, string> =>
  Object.fromEntries(
    [...html.matchAll(/<input type="hidden"[^>]*>/gu)].map(([input]) => {
      const read = (name: string) =>
        new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
      return [read('name'), read('value').replaceAll('&quot;', '"')];
    }),
  );

test('LOT-EXPIRY-1 finish', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'lot-expiry-finish',
    async ({ connection, pool }) => {
      const w = await finishWorld('lot-expiry-finish', connection, pool);
      try {
        const [tenantId, environmentId] = w.scope as [string, string];
        const scope = { tenantId, environmentId };
        const owner = await managerIsOwner(
          { app: { runtime: w.runtime } } as never,
          pool,
          scope,
        );
        await switchStockTracking(pool, scope, owner, COMPANY);
        const pigment = await w.item('PIGMENT');
        const paint = await w.item('PAINT', {
          tracking: `${ns}option.item_tracking_batch`,
        });
        await w.shelf([[pigment, '20', '10']]);
        const { dailyStock, queryGateway, operationGateway } = w.runtime;
        const { operationMediation } = w.runtime;
        const send = (recordId: string, fields: SurfaceRuntimeSubmission) =>
          w.runtime.entry.run(MANAGER, (view) =>
            submitSurfaceRuntimeIntent(
              view,
              `/?${new URLSearchParams({
                surface: `${ns}surface.${FINISHED}_detail`,
                record: recordId,
                [`${ns}parameter.${FINISHED}_get_legal_entity_scope`]: COMPANY,
              }).toString()}`,
              fields,
              {
                queryGateway,
                operationGateway,
                operationMediation,
                dailyStock: dailyStock as never,
              },
            ),
          );
        const open = async (name: string, lot: string) => {
          const job = await w.making(name, paint, '2', [[pigment, '2']]);
          await w.take(job.recordId);
          const id = await w.finished(job.recordId, paint, '2', {
            serial: lot,
          });
          const { revision } = await w.world.read(FINISHED, id);
          const page = await send(id, {
            operationId: IDS.finish,
            recordId: id,
            expectedRevision: String(revision),
            idempotencyKey: randomUUID(),
          });
          return { id, html: page.html };
        };
        const dates = async () =>
          (
            await pool.query<{ lot: string; day: string }>(
              'SELECT lot,expires_on::text AS day FROM platform.stock_lot_dates ORDER BY change_no',
            )
          ).rows.map(({ lot, day }) => [lot, day]);

        await t.test('not added: the page asks nothing more', async () => {
          const { id, html } = await open('Batch 1', 'B-1');
          assert.match(html, /name="confirmationGrant"/u, words(html));
          assert.doesNotMatch(html, /lotDay~/u);
          await send(id, hiddenOf(html));
          assert.deepEqual(await w.held(paint), ['2', '20.00']);
        });
        await openDailyStock(pool, scope, ['lotExpiry']);
        assert.equal(
          await w.runtime.entry.run(MANAGER, (view) =>
            dailyStock.setPart(view, {
              company: COMPANY,
              part: 'lotExpiry',
              itemId: paint,
              on: true,
            }),
          ),
          null,
        );

        await t.test(
          'the day is asked beside the yes, and kept with the goods',
          async () => {
            const { id, html } = await open('Batch 2', 'b-2');
            const box = `lotDay~${paint}~B-2`;
            assert.ok(html.includes(`name="${box}"`), words(html));
            const wrong = await send(id, {
              ...hiddenOf(html),
              [box]: '2048-13-01',
            });
            assert.match(
              words(wrong.html),
              /“2048-13-01” is not a day lot B-2 can be good to/u,
            );
            assert.deepEqual(await w.held(paint), ['2', '20.00']);
            assert.deepEqual(await dates(), []);
            // The same page again, with its yes.
            await send(id, { ...hiddenOf(wrong.html), [box]: '2048-01-31' });
            assert.deepEqual(await w.held(paint), ['4', '40.00']);
            assert.deepEqual(await dates(), [['B-2', '2048-01-31']]);
            assert.deepEqual(await w.reconciled(), [
              { difference: '0', first: null },
            ]);
          },
        );

        await t.test(
          'a lot that got another day while the page was open is not put into stock',
          async () => {
            const { id, html } = await open('Batch 3', 'B-3');
            const set = (lot: string, expires: string) =>
              w.runtime.entry.run(MANAGER, (view) =>
                dailyStock.setDate(view, {
                  company: COMPANY,
                  itemId: paint,
                  lot,
                  expires,
                }),
              );
            assert.equal(await set('B-3', '2048-05-31'), null);
            const page = await send(id, {
              ...hiddenOf(html),
              [`lotDay~${paint}~B-3`]: '2048-06-30',
            });
            assert.match(
              words(page.html),
              /Lot B-3 is good to 2048-05-31 already/u,
            );
            assert.deepEqual(await w.held(paint), ['4', '40.00']);
            // The page now says the day it has and asks for none.
            assert.match(
              page.html,
              /data-arriving-lot="B-3">[^<]*is good to 2048-05-31 already/u,
            );
            await send(id, hiddenOf(page.html));
            assert.deepEqual(await w.held(paint), ['6', '60.00']);
          },
        );
      } finally {
        await w.runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
