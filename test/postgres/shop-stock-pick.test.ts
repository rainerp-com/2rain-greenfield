// postgres-suite: postgres-565 (estimate 230 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: the pick list over an owner's orders whose lines take
 * stock. By place, of a day or of ticked records, with what is short; read
 * only; by the reader's own rights. Booked units: shop-stock-pick-units.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { pickListSaid } from '../../apps/web/src/daily-stock.js';
import { pickListRead } from '../../packages/postgres-provider/src/pick-list-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SemanticQueryPolicyDeniedError,
  type SemanticQueryRequestEnvelope,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  managerIsOwner,
  openDailyStock,
  pickListUrl,
  pickRows,
} from '../helpers/daily-stock-world.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import { lineStockMember } from '../helpers/line-stock-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

const ORDERS = `${NS}entity.custom_repair_order`;

test('SHOP-STOCK-1 pick list', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'shop-stock-pick',
    async ({ connection, pool }) => {
      const line = await prepareLineStockWorld(connection, pool, 'shop-pick', {
        lineStock: false,
      });
      try {
        const { world } = line;
        const scope = {
          tenantId: line.app.runtime.identity.tenantId,
          environmentId: line.app.runtime.identity.environmentId,
        };
        await line.ship({
          kind: 'changeSet',
          patches: [
            {
              kind: 'addField',
              entity: ORDERS,
              field: { label: 'Needed by', type: 'date' },
            },
            {
              kind: 'addField',
              entity: `${ORDERS}_lines`,
              field: { label: 'Unit', type: 'text' },
            },
            // BATCH-271: only a cancelling action leads back to Open, where
            // every new order stands: all of them are still on the list.
            {
              kind: 'extendLifecycle',
              entity: ORDERS,
              states: [],
              transitions: [],
              meanings: [{ action: 'Reopen', cancels: true }],
            },
          ],
        });
        await line.ship(lineStockMember({ noun: 'parts', unit: true }));
        await line.reloadPlan();
        const page = async (
          asked?: Parameters<typeof pickListUrl>[1],
          cookie = MANAGER.headers.cookie,
        ) => {
          const response = await fetch(pickListUrl(line.app.baseUrl, asked), {
            headers: { cookie },
          });
          return { status: response.status, html: await response.text() };
        };
        const press = (act: string, cookie = MANAGER.headers.cookie) =>
          fetch(pickListUrl(line.app.baseUrl), {
            method: 'POST',
            redirect: 'manual',
            headers: { cookie, origin: line.app.baseUrl },
            body: new URLSearchParams({ act }),
          });
        const needed = async (recordId: string, day: string) =>
          line.succeeded(
            await world.invoke('custom_repair_order_update', {
              recordId,
              expectedRevision: (
                await world.read('custom_repair_order', recordId)
              ).revision,
              patch: { [`${NS}field.custom_repair_order_needed_by`]: day },
            } as Record<string, ImmutableJsonValue>),
          );
        let paint = '';
        const DAY = '2027-05-04';
        const bolt = await line.stockItem('BOLT', '6');
        const van = (await world.read('location', line.van)).values;
        const place = `${String(van[`${NS}field.location_name`])} (${String(van[`${NS}field.location_code`])})`;
        const job = async (
          name: string,
          qty: string,
          item: string,
          day = DAY,
        ) => {
          const made = await line.order(name, [
            { description: 'Part', qty, item },
            { description: 'Work', qty: '2', item: line.labour },
          ]);
          await needed(made.recordId, day);
          return made;
        };
        const one = await job('Job 1', '4', bolt);
        const two = await job('Job 2', '5', bolt);
        await job('Job 3', '1', bolt, '2027-05-05');

        await t.test(
          'nothing is there until it is opened and the owner adds it',
          async () => {
            assert.equal((await page()).status, 403);
            assert.equal((await press('on')).status, 403);
            await openDailyStock(pool, scope, ['pickList']);
            assert.equal((await page()).status, 403, 'opened, and not added');
            const owner = await managerIsOwner(line, pool, scope);
            await switchStockTracking(pool, scope, owner, COMPANY);
            assert.match((await page()).html, /data-pick-list-off/u);
            assert.equal((await press('on')).status, 303);
            assert.equal((await page()).status, 200);
          },
        );

        const day = { type: ORDERS, day: DAY };
        await t.test(
          'of a day: 6 here, 4 and 5 wanted, 3 short on the second',
          async () => {
            const { html } = await page(day);
            assert.deepEqual(pickRows(html), [
              [
                place,
                `4 ${line.baseUnit}`,
                'BOLT (BOLT)',
                `Job 1 ${DAY}`,
                '4',
                '0',
                '',
              ],
              [
                place,
                `5 ${line.baseUnit}`,
                'BOLT (BOLT)',
                `Job 2 ${DAY}`,
                '2',
                '3',
                '',
              ],
            ]);
            assert.match(words(html), /1 line is short\./u);
          },
        );
        await t.test(
          'of ticked records: only those, and all that is free is theirs',
          async () => {
            const { html } = await page({
              type: ORDERS,
              record: [two.recordId],
            });
            assert.deepEqual(
              pickRows(html).map((row) => row.slice(3, 6)),
              [[`Job 2 ${DAY}`, '5', '0']],
            );
          },
        );
        await t.test(
          'a page to print has the same rows and no form',
          async () => {
            const { html } = await page({ ...day, print: '1' });
            assert.match(html, /class="standalone print-page"/u);
            assert.doesNotMatch(html.slice(html.indexOf('<main')), /<form/u);
            assert.equal(pickRows(html).length, 2);
          },
        );
        await t.test(
          'what was taken is not listed again; the list itself wrote nothing',
          async () => {
            const before = await line.onHand(bolt);
            await page(day);
            assert.equal(await line.onHand(bolt), before);
            line.succeeded(
              await line.take(one.recordId, {
                recordId: one.recordId,
                quantities: [{ lineId: one.lineIds[0], quantity: '3' }],
              }),
            );
            const [slip] = await line.slips(one.recordId);
            line.succeeded(
              (await line.post(await line.review(slip!.id))) as never,
            );
            assert.deepEqual(
              pickRows((await page(day)).html).map((row) => row.slice(1, 6)),
              [
                [`1 ${line.baseUnit}`, 'BOLT (BOLT)', `Job 1 ${DAY}`, '1', '0'],
                [`5 ${line.baseUnit}`, 'BOLT (BOLT)', `Job 2 ${DAY}`, '2', '3'],
              ],
            );
          },
        );
        await t.test(
          'lots with a date: the one that ends first, once',
          async () => {
            await openDailyStock(pool, scope, ['lotExpiry']);
            paint = await itemsOf(line)('batch', 'PAINT');
            await comesIn(world, paint, line.van, [
              ['Y', '8'],
              ['X', '5'],
            ]);
            const expiry = `${line.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: COMPANY, item: paint }).toString()}`;
            for (const form of [
              { act: 'on' },
              { act: 'date', lot: 'X', expires: '2098-01-31' },
              { act: 'date', lot: 'Y', expires: '2098-03-31' },
            ] as Record<string, string>[])
              assert.equal(
                (
                  await fetch(expiry, {
                    method: 'POST',
                    redirect: 'manual',
                    headers: { ...MANAGER.headers, origin: line.app.baseUrl },
                    body: new URLSearchParams(form),
                  })
                ).status,
                303,
              );
            await job('Job 4', '4', paint, '2027-05-06');
            await job('Job 5', '3', paint, '2027-05-06');
            assert.deepEqual(
              pickRows(
                (await page({ type: ORDERS, day: '2027-05-06' })).html,
              ).map((row) => row[6]),
              [
                '4 of X (expires 2098-01-31)',
                '1 of X (expires 2098-01-31), 2 of Y (expires 2098-03-31)',
              ],
            );
          },
        );
        await t.test(
          'what is past its date is not counted as here',
          async () => {
            const { rows } = await pool.query<{ id: string; day: string }>(
              `SELECT item_id::text AS id,(north_star_internal.inventory_business_period(tenant_id,clock_timestamp())-1)::text AS day
           FROM platform.stock_lot_dates LIMIT 1`,
            );
            const { id, day: yesterday } = rows[0]!;
            const dated = await fetch(
              `${line.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: COMPANY, item: id }).toString()}`,
              {
                method: 'POST',
                redirect: 'manual',
                headers: { ...MANAGER.headers, origin: line.app.baseUrl },
                body: new URLSearchParams({
                  act: 'date',
                  lot: 'Y',
                  expires: yesterday,
                  reason: 'Read wrong on the box',
                }),
              },
            );
            assert.equal(dated.status, 303);
            // 5 of X are left: 4 for the first, 1 of 3 for the second.
            assert.deepEqual(
              pickRows(
                (await page({ type: ORDERS, day: '2027-05-06' })).html,
              ).map((row) => row.slice(4)),
              [
                ['4', '0', '4 of X (expires 2098-01-31)'],
                ['1', '2', '1 of X (expires 2098-01-31)'],
              ],
            );
          },
        );
        /** The list as somebody without the right to one of the lists. */
        const without = async (denied: string, day: string) => {
          const runtimePool = new pg.Pool({
            host: String(connection.host),
            port: Number(connection.port),
            database: String(connection.database),
            user: 'north_star_runtime',
          });
          try {
            return await line.app.runtime.entry.run(MANAGER, async (view) => {
              const { queryGateway } = line.app.runtime;
              const read = pickListRead(runtimePool, {
                invoke: (
                  ...asked: [typeof view, SemanticQueryRequestEnvelope]
                ) =>
                  asked[1].queryId === `${NS}query.${denied}`
                    ? Promise.reject(
                        new SemanticQueryPolicyDeniedError(
                          asked[1].queryId,
                          asked[0],
                        ),
                      )
                    : queryGateway.invoke(...asked),
                previewEligibility: (
                  ...asked: Parameters<typeof queryGateway.previewEligibility>
                ) =>
                  asked[1] === `${NS}query.${denied}`
                    ? Promise.resolve('denied')
                    : queryGateway.previewEligibility(...asked),
              } as never);
              const type = (await read.types(view, COMPANY)).find(
                ({ entityId }) => entityId === ORDERS,
              )!;
              const asked = {
                type,
                dayField: `${NS}field.custom_repair_order_needed_by`,
                day,
                recordIds: [],
              };
              // Another company's list holds nothing of this one.
              assert.deepEqual(
                (await read.list(view, randomUUID(), asked)).records,
                [],
              );
              return read.list(view, COMPANY, asked);
            });
          } finally {
            await runtimePool.end();
          }
        };
        const figures = (list: Awaited<ReturnType<typeof without>>) =>
          list.rows.map(({ take, here, short }) => [take, here, short]);
        await t.test(
          'a person who may not read reservations is not told what is here or short',
          async () => {
            const list = await without('reservation_list', DAY);
            assert.equal(list.stockWithheld, true);
            assert.deepEqual(figures(list), [
              ['1', null, null],
              ['5', null, null],
            ]);
          },
        );
        await t.test(
          'who may not see movements is told that expired stock is not taken off, and no figure',
          async () => {
            const list = await without('inventory_movement_list', '2027-05-06');
            assert.deepEqual(figures(list), [
              ['4', null, null],
              ['3', null, null],
            ]);
            assert.match(
              pickListSaid(list, ''),
              /expired stock could not be taken off for 2 lines/u,
            );
            assert.doesNotMatch(pickListSaid(list, ''), /Nothing is short/u);
            // Of an item without dates nothing can be expired.
            assert.deepEqual(
              figures(await without('inventory_movement_list', DAY)),
              [
                ['1', '1', '0'],
                ['5', '2', '3'],
              ],
            );
          },
        );
        await t.test(
          'lines that may not be read are named with their records, never as nothing',
          async () => {
            const list = await without('custom_repair_order_lines_list', DAY);
            assert.deepEqual(list.rows, []);
            const said = pickListSaid(list, '');
            assert.match(said, /You may not read the lines of Job 1, Job 2/u);
            assert.doesNotMatch(said, /Nothing is to be taken/u);
          },
        );
        await t.test(
          '2 boxes of an item counted in pieces: not known, and no lot is given to them',
          async () => {
            const boxes = await job('Job 6', '2', paint, '2027-05-07');
            const lineId = boxes.lineIds[0]!;
            line.succeeded(
              await world.invoke('custom_repair_order_lines_update', {
                recordId: lineId,
                expectedRevision: (
                  await world.read('custom_repair_order_lines', lineId)
                ).revision,
                patch: { [`${NS}field.custom_repair_order_lines_unit`]: 'BOX' },
              } as Record<string, ImmutableJsonValue>),
            );
            const that = { type: ORDERS, day: '2027-05-07' };
            const alone = (await page(that)).html;
            assert.deepEqual(
              pickRows(alone).map((row) => row.slice(1)),
              [
                [
                  '2 BOX',
                  'PAINT (PAINT)',
                  'Job 6 2027-05-07',
                  'Not known',
                  'Not known',
                  'Change the line to EA first',
                ],
              ],
            );
            assert.doesNotMatch(words(alone), /Nothing is short/u);
            // The boxes take nothing away from the line after them.
            await job('Job 7', '5', paint, '2027-05-07');
            assert.deepEqual(pickRows((await page(that)).html)[1]?.slice(4), [
              '5',
              '0',
              '5 of X (expires 2098-01-31)',
            ]);
          },
        );
        await t.test('taken off again: the page is gone', async () => {
          assert.equal((await press('off')).status, 303);
          assert.match((await page(day)).html, /data-pick-list-off/u);
          await openDailyStock(pool, scope, ['pickList'], false);
          assert.equal((await page(day)).status, 403);
        });
      } finally {
        await line.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
