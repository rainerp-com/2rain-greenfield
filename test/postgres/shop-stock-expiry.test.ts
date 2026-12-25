// postgres-suite: postgres-400 (estimate 200 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: an expiry date on a lot, by the pages a person
 * uses, over an owner-built record whose lines take stock. The lot that ends
 * first is offered first; an expired one leaves only on the taker's own yes
 * with a reason; another company and an item without dates behave as before.
 * And stock typed in more than seven days late says the last day possible.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
  TAKE,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf, refused } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

test('SHOP-STOCK-1 expiry', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'shop-stock-expiry',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'shop-expiry');
      try {
        const scope = {
          tenantId: w.app.runtime.identity.tenantId,
          environmentId: w.app.runtime.identity.environmentId,
        };
        const owner = await managerIsOwner(w, pool, scope);
        await switchStockTracking(pool, scope, owner, COMPANY);
        const make = itemsOf(w);
        const day = async (after: number) =>
          (
            await pool.query<{ day: string }>(
              `SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`,
              [scope.tenantId, after],
            )
          ).rows[0]!.day;
        const [yesterday, soon, later] = [
          await day(-1),
          await day(20),
          await day(80),
        ] as [string, string, string];
        const at = (item?: string, days?: number) =>
          `${w.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: COMPANY, ...(item && { item }), ...(days !== undefined && { days: String(days) }) }).toString()}`;
        const open = async (url: string, cookie = MANAGER.headers.cookie) => {
          const response = await fetch(url, { headers: { cookie } });
          return { status: response.status, html: await response.text() };
        };
        const press = async (url: string, form: Record<string, string>) => {
          const response = await fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: { ...MANAGER.headers, origin: w.app.baseUrl },
            body: new URLSearchParams(form),
          });
          return { status: response.status, html: await response.text() };
        };
        const flour = await make('batch', 'FLOUR');
        await comesIn(w.world, flour, w.van, [
          ['Y', '8'],
          ['Z', '4'],
          ['X', '5'],
        ]);
        const orderPage = (recordId: string) =>
          `${w.app.baseUrl}/?${new URLSearchParams({
            surface: `${NS}surface.custom_repair_order_detail`,
            record: recordId,
            [`${NS}parameter.custom_repair_order_get_legal_entity_scope`]:
              COMPANY,
          }).toString()}`;
        /** What the boxes of Take start with, by lot, in the order shown. */
        const boxes = async (qty: string) => {
          const order = await w.order(`RP-${randomUUID().slice(0, 6)}`, [
            { description: 'Flour', qty, item: flour },
          ]);
          const { html } = await press(orderPage(order.recordId), {
            compositionAction: `${NS}action.${TAKE}`,
          });
          return [
            ...html.matchAll(
              /<input[^>]*name="take-quantity\.[^"~]*~([^"]+)"[^>]*>/gu,
            ),
          ].map(([input, lot]) => [
            lot,
            /value="([^"]*)"/u.exec(input)?.[1] ?? '',
          ]);
        };
        const takes = async (lots: readonly (readonly [string, string])[]) => {
          const total = lots.reduce((sum, [, q]) => sum + Number(q), 0);
          const order = await w.order(`RP-${randomUUID().slice(0, 6)}`, [
            { description: 'Flour', qty: String(total), item: flour },
          ]);
          w.succeeded(
            await w.take(order.recordId, {
              recordId: order.recordId,
              quantities: lots.map(([trackingNumber, quantity]) => ({
                lineId: order.lineIds[0]!,
                quantity,
                trackingNumber,
              })) as unknown as ImmutableJsonValue,
            }),
          );
          const [slip] = await w.slips(order.recordId);
          return () => w.review(slip!.id).then((review) => w.post(review));
        };

        await t.test(
          'closed: no page, no date, and the lots are offered as before',
          async () => {
            assert.equal((await open(at())).status, 403);
            assert.equal((await press(at(flour), { act: 'on' })).status, 403);
            assert.deepEqual(await boxes('7'), [
              ['X', ''],
              ['Y', ''],
              ['Z', ''],
            ]);
          },
        );
        await openDailyStock(pool, scope, ['lotExpiry']);

        await t.test(
          'the owner turns it on for one item, a lot gets its date, and 7 is 5 of X and 2 of Y',
          async () => {
            // Open here, and still nothing until the owner adds it.
            assert.match(
              (await press(at(flour), { act: 'date', lot: 'X', expires: soon }))
                .html,
              /have no expiry date in this company\. Nothing was changed/u,
            );
            assert.equal((await press(at(flour), { act: 'on' })).status, 303);
            for (const [lot, expires] of [
              ['X', soon],
              ['Y', later],
            ] as const)
              assert.equal(
                (await press(at(flour), { act: 'date', lot, expires })).status,
                303,
              );
            const shown = words((await open(at(flour))).html);
            assert.match(shown, new RegExp(`X 5 at [^.]*?${soon}`, 'u'));
            assert.match(shown, /Kim Specimen/u);
            assert.deepEqual(await boxes('7'), [
              ['X', '5'],
              ['Y', '2'],
              ['Z', ''],
            ]);
            // More than the dated lots hold: the rest is the person's choice.
            assert.deepEqual(await boxes('15'), [
              ['X', '5'],
              ['Y', '8'],
              ['Z', ''],
            ]);
          },
        );

        await t.test(
          'the list names what ends within the days asked, and no undated lot',
          async () => {
            const within = async (days: number) =>
              [
                ...(await open(at(undefined, days))).html.matchAll(
                  /<tr data-lot="([^"]+)"/gu,
                ),
              ].map(([, lot]) => lot);
            assert.deepEqual(await within(19), []);
            assert.deepEqual(await within(20), ['X']);
            assert.deepEqual(await within(90), ['X', 'Y']);
          },
        );

        await t.test(
          'an expired lot is offered last and leaves only on a yes with a reason, once',
          async () => {
            const good = await takes([['X', '1']]);
            assert.equal((await good()).outcome, 'succeeded');
            assert.equal(
              (
                await press(at(flour), {
                  act: 'date',
                  lot: 'X',
                  expires: yesterday,
                })
              ).status,
              303,
            );
            assert.deepEqual(await boxes('7'), [
              ['Y', '7'],
              ['Z', ''],
              ['X', ''],
            ]);
            const confirm = await takes([['X', '2']]);
            const why = await refused(confirm());
            assert.match(why, /INVENTORY_LOT_EXPIRED/u);
            assert.match(
              why,
              new RegExp(
                `Lot X expired on ${yesterday}, so nothing was taken`,
                'u',
              ),
            );
            const yes = (form: Record<string, string>) =>
              press(at(flour), {
                act: 'allow',
                lot: 'X',
                shown: yesterday,
                quantity: '2',
                reason: 'Tested, good for animal feed',
                ...form,
              });
            assert.match((await yes({ reason: ' ' })).html, /Say why/u);
            assert.match(
              (await yes({ shown: soon })).html,
              /has another date now, or it is not expired/u,
            );
            // A yes for less than is taken does not open it.
            assert.equal((await yes({ quantity: '1' })).status, 303);
            assert.match(await refused(confirm()), /INVENTORY_LOT_EXPIRED/u);
            assert.equal((await yes({})).status, 303);
            assert.equal((await confirm()).outcome, 'succeeded');
            // It is used up: the same again is asked again.
            const second = await takes([['X', '2']]);
            assert.match(await refused(second()), /INVENTORY_LOT_EXPIRED/u);
            const page = words((await open(at(flour))).html);
            assert.match(
              page,
              /Kim Specimen .*Tested, good for animal feed 2 on \d{4}-\d{2}-\d{2}/u,
            );
          },
        );

        await t.test(
          'a yes of somebody else is not this person’s yes',
          async () => {
            await pool.query(
              `INSERT INTO platform.stock_expired_yes(tenant_id,environment_id,company_id,item_id,lot,expires_on,quantity,reason,principal_id)
               VALUES($1,$2,$3,$4,'X',$5,2,'said by a colleague',$6)`,
              [
                scope.tenantId,
                scope.environmentId,
                COMPANY,
                flour,
                yesterday,
                randomUUID(),
              ],
            );
            const confirm = await takes([['X', '2']]);
            assert.match(await refused(confirm()), /INVENTORY_LOT_EXPIRED/u);
          },
        );

        await t.test(
          'only the owner turns it on, a colleague without the right gives no date, and no row is rewritten',
          async () => {
            const asked = async (principal: string, sql: string) => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query('SET LOCAL ROLE north_star_runtime');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [scope.tenantId, scope.environmentId, principal],
                );
                return await refused(client.query(sql));
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            const stranger = randomUUID();
            assert.match(
              await asked(
                stranger,
                `SELECT platform.stock_part_set('${COMPANY}','lotExpiry','${flour}',false)`,
              ),
              /stockLot\.ownerOnly/u,
            );
            assert.match(
              await asked(
                stranger,
                `SELECT platform.stock_lot_date_set('${COMPANY}','${flour}','X','2099-01-01')`,
              ),
              /stockLot\.denied/u,
            );
            assert.match(
              await asked(
                stranger,
                `SELECT platform.stock_expired_allow('${COMPANY}','${flour}','X','${yesterday}',1,'because')`,
              ),
              /stockLot\.denied/u,
            );
            assert.match(
              await refused(
                pool.query("UPDATE platform.stock_expired_yes SET reason='no'"),
              ),
              /stockLot\.kept/u,
            );
            // Another company that shares the item has no date at all.
            const { rows } = await pool.query(
              `SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)`,
              [scope.tenantId, scope.environmentId],
            );
            assert.equal(rows.length, 1);
            assert.equal(
              (
                await pool.query(
                  'SELECT * FROM north_star_internal.stock_lot_dates_of($1,ARRAY[$2::uuid],NULL)',
                  [randomUUID(), flour],
                )
              ).rowCount,
              0,
            );
          },
        );

        await t.test(
          'off again: everything is as before, and the dates are kept',
          async () => {
            assert.equal((await press(at(flour), { act: 'off' })).status, 303);
            const confirm = await takes([['X', '1']]);
            assert.equal((await confirm()).outcome, 'succeeded');
            assert.deepEqual(
              (await boxes('3')).map(([lot]) => lot),
              ['X', 'Y', 'Z'],
            );
            assert.equal((await press(at(flour), { act: 'on' })).status, 303);
            assert.deepEqual(
              (await boxes('3')).map(([lot]) => lot),
              ['Y', 'Z', 'X'],
            );
          },
        );

        await t.test(
          'SHOP-STOCK-1 late: eight days late is refused with the last day possible',
          async () => {
            const recordId = randomUUID();
            const effective = new Date(Date.now() - 8 * 86_400_000);
            await w.world.create(
              'inventory_transaction',
              {
                actor_id: 'fixture',
                effective_at: effective.toISOString(),
                recorded_at: new Date().toISOString(),
                reason_code: 'SETUP',
                reason_narrative: 'Found the slip later',
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${NS}option.inventory_transaction_state_draft`,
                type: `${NS}option.inventory_transaction_type_adjustment`,
              },
              {},
              recordId,
            );
            await w.world.create(
              'inventory_transaction_line',
              {
                item_id: w.item,
                to_location_id: w.van,
                line_number: '1',
                quantity: '1',
                unit_id: w.baseUnit,
              },
              { transaction: recordId },
            );
            let failure: unknown;
            await w.world
              .invoke('inventory_transaction_post', {
                recordId,
                expectedRevision: 1,
              })
              .catch((error: unknown) => (failure = error));
            assert.match(
              plainRefusalSentence(failure) ?? String(failure),
              new RegExp(
                `at most 7 days late, .*The last day possible today is ${await day(-7)}\\.`,
                'u',
              ),
            );
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
