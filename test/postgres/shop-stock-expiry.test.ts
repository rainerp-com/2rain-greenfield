// postgres-suite: postgres-579 (estimate 200 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: an expiry date on a lot, by the pages a person
 * uses, over an owner-built record whose lines take stock. The lot that ends
 * first is offered first; an expired one leaves only on the taker's own yes
 * with a reason; another company and an item without dates behave as before.
 * And stock typed in more than seven days late says the last day possible.
 */
import '../helpers/use-orders-design.js';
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
  lotButtons,
  lotPress,
  lotSetup,
  itemPage,
} from '../helpers/lot-press.js';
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
import {
  lotsReport,
  reportRows,
  sourceReportUrl,
  STOCK_LIST,
} from '../helpers/source-report-designs.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf, refused } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

const LOTS = lotsReport();

test('SHOP-STOCK-1 expiry', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'shop-stock-expiry',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'shop-expiry', {
        before: [LOTS, lotButtons()],
      });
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
        const at = (item: string) => `${w.app.baseUrl}${itemPage(item)}`;
        const setup = lotSetup(w.app.baseUrl);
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
        const lot = lotPress(w.app.baseUrl);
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
            assert.equal((await setup.turn(flour, true)).given, false);
            assert.doesNotMatch(
              (await open(at(flour))).html,
              /numbers:source\.lots/u,
            );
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
              (await lot(flour, { act: 'date', lot: 'X', expires: soon })).html,
              /have no expiry date in any company of yours/u,
            );
            assert.equal((await setup.turn(flour, true)).given, true);
            for (const [name, expires] of [
              ['X', soon],
              ['Y', later],
            ] as const)
              assert.equal(
                (await lot(flour, { act: 'date', lot: name, expires })).given,
                true,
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
          'nobody but an owner is offered whether an item has dates',
          async () => {
            // An owner's own hand alone: nobody else finds the button, and a
            // form of theirs changes nothing.
            const buyer = 'northstar-demo-actor=buyer';
            const button = /Expiry dates for its lots/u;
            assert.match((await open(at(flour))).html, button);
            const theirs = await open(at(flour), buyer);
            assert.equal(theirs.status, 200);
            assert.doesNotMatch(theirs.html, button);
            const other = lotSetup(w.app.baseUrl, buyer);
            assert.equal((await other.turn(flour, false)).given, false);
            assert.equal((await other.rule('refuse')).given, false);
          },
        );

        await t.test(
          'two lines of one item share a lot: 4 of X, then 1 of X and 2 of Y, and never more than is there',
          async () => {
            const order = await w.order('RP-TWO', [
              { description: 'Flour', qty: '4', item: flour },
              { description: 'More flour', qty: '3', item: flour },
            ]);
            const [first, second] = order.lineIds as [string, string];
            const { html } = await press(orderPage(order.recordId), {
              compositionAction: `${NS}action.${TAKE}`,
            });
            const start = (line: string, lot: string) =>
              new RegExp(
                `<input[^>]*name="take-quantity\\.${line}~${lot}"[^>]*>`,
                'u',
              )
                .exec(html)?.[0]
                .match(/value="([^"]*)"/u)?.[1] ?? '';
            assert.deepEqual(
              [first, second].map((line) => [
                start(line, 'X'),
                start(line, 'Y'),
              ]),
              [
                ['4', ''],
                ['1', '2'],
              ],
            );
            const take = (of: readonly (readonly [string, string, string])[]) =>
              w.take(order.recordId, {
                recordId: order.recordId,
                quantities: of.map(([lineId, trackingNumber, quantity]) => ({
                  lineId,
                  trackingNumber,
                  quantity,
                })) as unknown as ImmutableJsonValue,
              });
            assert.match(
              await refused(
                take([
                  [first, 'X', '4'],
                  [second, 'X', '3'],
                ]),
              ),
              /only 5 of X is on hand where this line takes from, and with the lines before it 7 would be taken/u,
            );
            assert.equal((await w.slips(order.recordId)).length, 0);
          },
        );

        await t.test(
          'the list names what ends within the days asked, and no undated lot',
          async () => {
            const within = async (days: number) =>
              reportRows(
                (
                  await open(
                    sourceReportUrl(w.app.baseUrl, LOTS, STOCK_LIST, COMPANY, {
                      days: String(days),
                    }),
                  )
                ).html,
              ).flatMap((row) => (row[3] ? [row[3]] : []));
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
                await lot(flour, {
                  act: 'date',
                  lot: 'X',
                  expires: yesterday,
                  reason: 'Read wrong on the box',
                })
              ).given,
              true,
            );
            assert.deepEqual(await boxes('7'), [
              ['Y', '7'],
              ['Z', ''],
              ['X', ''],
            ]);
            // More than the good lots hold: the expired one stays empty.
            assert.deepEqual(await boxes('10'), [
              ['Y', '8'],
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
              lot(flour, {
                act: 'allow',
                lot: 'X',
                quantity: '2',
                reason: 'Tested, good for animal feed',
                ...form,
              });
            assert.match((await yes({ reason: ' ' })).html, /Fill in “Why”/u);
            assert.match((await yes({ reason: 'ok' })).html, /Say why/u);
            assert.match(
              (await w.app.runtime.entry.run(MANAGER, (view) =>
                w.app.runtime.dailyStock.allow(view, {
                  company: COMPANY,
                  itemId: flour,
                  lot: 'X',
                  expires: soon,
                  quantity: '2',
                  reason: 'Tested, good for animal feed',
                  form: randomUUID(),
                }),
              )) ?? 'the yes was given',
              /has another date now, or it is not expired/u,
            );
            // A yes for less than is taken does not open it.
            assert.equal((await yes({ quantity: '1' })).given, true);
            assert.match(await refused(confirm()), /INVENTORY_LOT_EXPIRED/u);
            assert.equal((await yes({})).given, true);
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
          'a slip prepared while the lot was good is asked about on the day it is confirmed',
          async () => {
            const milk = await make('batch', 'MILK');
            await comesIn(
              w.world,
              milk,
              w.van,
              [['W', '2']],
              new Date(Date.now() - 5 * 86_400_000).toISOString(),
            );
            assert.equal((await setup.turn(milk, true)).given, true);
            assert.equal(
              (
                await lot(milk, {
                  act: 'date',
                  lot: 'W',
                  expires: yesterday,
                })
              ).given,
              true,
            );
            const order = await w.order('RP-AGED', [
              { description: 'Milk', qty: '2', item: milk },
            ]);
            w.succeeded(
              await w.take(order.recordId, {
                recordId: order.recordId,
                quantities: [
                  {
                    lineId: order.lineIds[0]!,
                    quantity: '2',
                    trackingNumber: 'W',
                  },
                ],
              }),
            );
            const [slip] = await w.slips(order.recordId);
            // Prepared three days ago; the lot was good to yesterday.
            await w.ageSlip(slip!.id, 3);
            const confirm = async () => w.post(await w.review(slip!.id));
            assert.match(await refused(confirm()), /INVENTORY_LOT_EXPIRED/u);
            // With the yes it goes, and the yes is kept with the day it left.
            assert.equal(
              (
                await lot(milk, {
                  act: 'allow',
                  lot: 'W',
                  quantity: '2',
                  reason: 'For the pigs',
                })
              ).given,
              true,
            );
            assert.equal((await confirm()).outcome, 'succeeded');
            assert.match(
              words((await open(at(milk))).html),
              new RegExp(`For the pigs 2 on ${await day(0)}`, 'u'),
            );
          },
        );

        await t.test(
          'off again: everything is as before, and the dates are kept',
          async () => {
            assert.equal((await setup.turn(flour, false)).given, true);
            const confirm = await takes([['X', '1']]);
            assert.equal((await confirm()).outcome, 'succeeded');
            assert.deepEqual(
              (await boxes('3')).map(([lot]) => lot),
              ['X', 'Y', 'Z'],
            );
            // Who entered a day and who let an expired lot go stays to be read.
            const off = (await open(at(flour))).html;
            assert.doesNotMatch(
              off,
              /data-known="northstar\.numbers:source\.lots"/u,
            );
            assert.match(
              off,
              /data-known="northstar\.numbers:source\.lot_days"/u,
            );
            assert.match(
              off,
              /data-known="northstar\.numbers:source\.expired_allowed"/u,
            );
            assert.equal((await setup.turn(flour, true)).given, true);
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
            const why = async () => {
              const failure = await w.world
                .invoke('inventory_transaction_post', {
                  recordId,
                  expectedRevision: 1,
                })
                .catch((error: unknown) => error);
              return plainRefusalSentence(failure) ?? String(failure);
            };
            assert.match(
              await why(),
              new RegExp(
                `at most 7 days late, .*The last day possible today is ${await day(-7)}\\.`,
                'u',
              ),
            );
            // Closed through three days ago: that day is not named any more.
            const lock = `${NS}entity.inventory_period_lock`;
            await pool.query(
              `UPDATE ${w.table(lock)} SET ${w.column(lock, `${NS}field.inventory_period_lock_closed_through`)} =
                 (SELECT min(at)-interval '1 millisecond' FROM generate_series(date_trunc('minute',clock_timestamp())-interval '6 days',clock_timestamp(),interval '1 minute') at
                   WHERE north_star_internal.inventory_business_period($1,at)::text=$2)`,
              [scope.tenantId, await day(-2)],
            );
            assert.match(
              await why(),
              new RegExp(
                `The last day possible today is ${await day(-2)}, because the books are closed before it`,
                'u',
              ),
            );
            // A slip: nobody types its day. The limit is set to today only.
            const tea = await make('none', 'TEA');
            const inAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
            const came = randomUUID();
            await w.world.create(
              'inventory_transaction',
              {
                actor_id: 'fixture',
                effective_at: inAt,
                recorded_at: new Date().toISOString(),
                reason_code: 'SETUP',
                reason_narrative: 'Came earlier',
                source_id: came,
                source_type: 'inventoryTransaction',
                state: `${NS}option.inventory_transaction_state_draft`,
                type: `${NS}option.inventory_transaction_type_adjustment`,
              },
              {},
              came,
            );
            await w.world.create(
              'inventory_transaction_line',
              {
                item_id: tea,
                to_location_id: w.van,
                line_number: '1',
                quantity: '1',
                unit_id: 'EA',
              },
              { transaction: came },
            );
            await pool.query(
              `UPDATE ${w.table(lock)} SET ${w.column(lock, `${NS}field.inventory_period_lock_closed_through`)} = NULL`,
            );
            w.succeeded(
              (await w.world.invoke('inventory_transaction_post', {
                recordId: came,
                expectedRevision: 1,
              })) as never,
            );
            const order = await w.order('RP-LATE', [
              { description: 'Tea', qty: '1', item: tea },
            ]);
            w.succeeded(await w.take(order.recordId));
            const [slip] = await w.slips(order.recordId);
            await w.ageSlip(slip!.id, 1);
            await pool.query(
              'UPDATE platform.inventory_posting_configurations SET maximum_backdate_days = 0',
            );
            const failure = await w.review(slip!.id).then(
              (review) => w.post(review).catch((error: unknown) => error),
              (error: unknown) => error,
            );
            assert.match(
              plainRefusalSentence(failure) ?? String(failure),
              new RegExp(
                `This was prepared on ${await day(-1)}, .*Discard it and prepare it again today`,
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
