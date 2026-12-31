// postgres-suite: postgres-633 (estimate 180 s)
/**
 * LOT-EXPIRY-1 on PostgreSQL, through the application's own pages: the day a
 * lot is good to is asked where a person confirms that it comes in, a company
 * may refuse an expired lot, a wrong day is corrected with a reason, and the
 * ready-made report says what runs out soon, where, with what it is worth.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  lotButtons,
  lotPress,
  lotSetup,
  itemPage,
} from '../helpers/lot-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  lotsReport,
  reportRows,
  servedWith,
  sourceReportUrl,
  STOCK_LIST,
} from '../helpers/source-report-designs.js';
import {
  OTHER_PLACE,
  trackedStockWorld,
  words,
} from '../helpers/tracked-stock-world.js';

const ns = 'northstar.app';
const MANAGER = 'northstar-demo-actor=manager';
const LOTS = lotsReport();

test('LOT-EXPIRY-1', { timeout: 600_000 }, async (t) => {
  await withOrderEntryFixture(
    async (f) => {
      const w = await trackedStockWorld(f);
      const scope = {
        tenantId: f.app.runtime.identity.tenantId,
        environmentId: f.app.runtime.identity.environmentId,
      };
      await managerIsOwner(f as never, f.pool, scope);
      const sealant = await w.item('batch', 'Sealant');
      const resin = await w.item('batch', 'Resin');
      /** An item's code, which a spreadsheet may name it by. */
      const code = async (item: string) =>
        f.app.runtime.entry.run(
          { headers: { cookie: MANAGER } },
          async (view) =>
            String(
              (
                await f.app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${ns}:query.item_get`,
                  arguments: { recordId: item, includeArchived: false },
                })
              ).records[0]!.values[`${ns}:field.item_sku`],
            ),
        );
      const day = async (after: number) =>
        (
          await f.pool.query<{ day: string }>(
            `SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`,
            [scope.tenantId, after],
          )
        ).rows[0]!.day;
      const [yesterday, soon, later] = [
        await day(-1),
        await day(20),
        await day(80),
      ];
      const open = async (item: string) =>
        (
          await fetch(`${f.app.baseUrl}${itemPage(item)}`, {
            headers: { cookie: MANAGER },
          })
        ).text();
      const setup = lotSetup(f.app.baseUrl, MANAGER, f.scope);
      const pressed = async (press: ReturnType<typeof setup.rule>) => {
        const { given, html } = await press;
        assert.ok(given, words(html).slice(0, 900));
      };
      const onItem = lotPress(f.app.baseUrl, MANAGER, f.scope);
      const lot = async (form: Parameters<typeof onItem>[1]) => {
        const { given, html } = await onItem(sealant, form);
        return { given, said: words(html) };
      };
      /** The lots a review asks a day for, and those that have one. */
      const asks = (review: string) => ({
        asked: [
          ...review.matchAll(
            /<input type="date" name="([^"]+)"[^>]*data-arriving-lot="([^"]+)"/gu,
          ),
        ].map(([, input, lot]) => [lot!, input!] as const),
        has: [
          ...review.matchAll(/<p data-arriving-lot="([^"]+)">([^<]*)</gu),
        ].map(([, lot, said]) => [lot!, said!] as const),
      });
      /** Which day the database holds of a lot, oldest entry first. */
      const history = async (item: string, lot: string) =>
        (
          await f.pool.query<{ expires: string | null; reason: string | null }>(
            'SELECT expires_on::text AS expires,reason FROM platform.stock_lot_dates WHERE item_id=$1 AND lot=$2 ORDER BY change_no',
            [item, lot],
          )
        ).rows.map(({ expires, reason }) => [expires, reason]);
      const receive = async (
        item: string,
        quantity: string,
        numbers: string,
        cost = '3.25',
      ) => {
        const order = await w.buy([[item, quantity, cost]]);
        const line = order.lines[0]!;
        return w.task(w.purchasePage(order.orderId), 'receive_lines_known', {
          receive_lines_location: f.location,
          receive_lines_currency: 'CAD',
          [`receive_lines_quantity@${line}`]: quantity,
          [`receive_lines_cost@${line}`]: cost,
          [`receive_lines_numbers@${line}`]: numbers,
        });
      };

      await t.test('closed, or not added: nothing is asked', async () => {
        const closed = await receive(sealant, '1', 'L-1');
        assert.doesNotMatch(closed.review, /data-arriving-lot/u);
        await closed.confirm();
        await openDailyStock(f.pool, scope, ['lotExpiry']);
        const open = await receive(sealant, '1', 'L-2');
        assert.doesNotMatch(open.review, /data-arriving-lot/u);
        await open.confirm();
        assert.deepEqual(await w.stock(sealant), { 'L-1': '1', 'L-2': '1' });
        assert.deepEqual(await history(sealant, 'L-1'), []);
      });
      await pressed(setup.turn(sealant, true));
      await pressed(setup.turn(resin, true));

      await t.test(
        'a receipt asks for the day of each lot, and one may stay empty',
        async () => {
          const run = await receive(sealant, '12', 'L-17 = 7\nl-18 = 5');
          const { asked } = asks(run.review);
          assert.deepEqual(
            asked.map(([lot]) => lot),
            ['L-17', 'L-18'],
          );
          await run.confirm({ [asked[0]![1]]: soon });
          assert.deepEqual(await w.stock(sealant), {
            'L-1': '1',
            'L-17': '7',
            'L-18': '5',
            'L-2': '1',
          });
          assert.deepEqual(await history(sealant, 'L-17'), [[soon, null]]);
          assert.deepEqual(await history(sealant, 'L-18'), []);
        },
      );

      await t.test(
        'more of a lot that has its day is not asked again',
        async () => {
          const run = await receive(sealant, '3', 'L-17');
          const { asked, has } = asks(run.review);
          assert.deepEqual(asked, []);
          assert.equal(has[0]![0], 'L-17');
          assert.match(
            has[0]![1],
            new RegExp(`is good to ${soon} already`, 'u'),
          );
          await run.confirm();
          assert.equal((await w.stock(sealant))['L-17'], '10');
        },
      );

      await t.test(
        'a day that is none, or another one than somebody just gave the lot, stops the receipt before anything moves',
        async () => {
          const run = await receive(sealant, '4', 'L-19');
          const [[, input]] = asks(run.review).asked as [
            readonly [string, string],
          ];
          const wrong = await run.confirm({ [input]: '2027-02-30' });
          assert.match(words(wrong), /“2027-02-30” is not a day lot L-19/u);
          await f.app.runtime.entry.run(
            { headers: { cookie: MANAGER } },
            (view) =>
              f.app.runtime.dailyStock.setDate(view, {
                company: f.scope,
                itemId: sealant,
                lot: 'L-19',
                expires: later,
              }),
          );
          const other = await run.confirm({ [input]: soon });
          assert.match(
            words(other),
            new RegExp(`Lot L-19 is good to ${later} already`, 'u'),
          );
          assert.equal((await w.stock(sealant))['L-19'], undefined);
          assert.deepEqual(await history(sealant, 'L-19'), [[later, null]]);
          // With the day it has, the same review goes through.
          await run.confirm({ [input]: later });
          assert.equal((await w.stock(sealant))['L-19'], '4');
          assert.deepEqual(await history(sealant, 'L-19'), [[later, null]]);
        },
      );

      await t.test(
        'a count that finds a lot asks for its day at Post',
        async () => {
          const option = (one: string) => `${ns}:option.stock_count_${one}`;
          const count = await f.create('stock_count', {
            state: option('state_draft'),
            kind: option('kind_initial'),
            counted_at: new Date().toISOString(),
            location_id: OTHER_PLACE,
            count_type: option('count_type_opening'),
            counting_mode: option('counting_mode_open'),
            reason_code: 'OPENING',
            reason_narrative: 'What was here',
          });
          await f.create(
            'stock_count_line',
            {
              line_number: '1',
              item_id: resin,
              unit_id: 'EA',
              expected_quantity: '0',
              counted_quantity: '0',
              variance_quantity: '0',
              physical_quantity: '6',
              tracking_number: 'r-1',
            },
            { session: count.recordId },
          );
          await w.operate('stock_count_start', count);
          await w.operate('stock_count_review', {
            ...count,
            revision: count.revision + 1,
          });
          const page = w.pageOf('stock_count_detail', 'stock_count_get', {
            record: count.recordId,
          });
          const run = await w.task(page, 'count_post', {});
          const { asked } = asks(run.review);
          assert.deepEqual(
            asked.map(([lot]) => lot),
            ['R-1'],
            words(run.review).slice(-900),
          );
          await run.confirm({ [asked[0]![1]]: soon });
          assert.deepEqual(await w.stock(resin), { 'R-1@other': '6' });
          assert.deepEqual(await history(resin, 'R-1'), [[soon, null]]);
        },
      );

      /** The report "Lots that run out soon", as this person reads it. */
      const list = async (
        asked: Record<string, string> = {},
        headers: Record<string, string> = { cookie: MANAGER },
      ) => {
        const response = await fetch(
          sourceReportUrl(f.app.baseUrl, LOTS, STOCK_LIST, f.scope, asked),
          { headers },
        );
        const html = await response.text();
        assert.equal(response.status, 200, words(html).slice(0, 600));
        return {
          said: words(html),
          rows: reportRows(html).filter((row) => row[3]),
        };
      };
      await t.test(
        'the list: which place, within the days asked, and what it is worth',
        async () => {
          const { rows, said } = await list();
          assert.equal(rows.length, 2);
          const [sealed, found] = rows.toSorted((a, b) =>
            a[3]! < b[3]! ? -1 : 1,
          ) as [string[], string[]];
          assert.notEqual(sealed[4], found[4], 'two places');
          // 10 at 3.25; the resin was found and nobody said what it cost.
          assert.deepEqual(
            [sealed[0], sealed[3], ...sealed.slice(5)],
            [soon, 'L-17', '10 EA', '32.50 CAD'],
          );
          assert.deepEqual(
            [found[3], ...found.slice(5)],
            ['R-1', '6 EA', 'Not known'],
          );
          assert.match(said, /3 lots that are there have no last day/u);
          // One look may ask further ahead than the company wrote down.
          const within = async (days: string) =>
            (await list({ days })).rows.map((row) => row[3]).toSorted();
          assert.deepEqual(await within('90'), ['L-17', 'L-19', 'R-1']);
          assert.deepEqual(await within('19'), []);
        },
      );

      await t.test(
        'goods found without a cost beside goods bought: no lot of the item is given a value',
        async () => {
          const values = async () =>
            (await list()).rows
              .filter((row) => row[3]!.startsWith('R-'))
              .map((row) => [row[3], ...row.slice(5)]);
          // 6 were found and nobody said what they cost; now 10 come at 3.25.
          const run = await receive(resin, '10', 'R-2');
          const [[, input]] = asks(run.review).asked as [
            readonly [string, string],
          ];
          await run.confirm({ [input]: soon });
          assert.deepEqual((await values()).toSorted(), [
            ['R-1', '6 EA', 'Not known'],
            ['R-2', '10 EA', 'Not known'],
          ]);
        },
      );

      await t.test(
        'who may not see what items cost sees the list without it, and only the owner chooses',
        async () => {
          const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
          const buyer = await f.app.runtime.entry.run(BUYER, (view) =>
            Promise.resolve(view.principalId),
          );
          const held = await f.pool.query<{ id: string; role: string }>(
            `SELECT m.membership_id AS id,m.role_id AS role FROM platform.current_policy_memberships m
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
            [scope.tenantId, scope.environmentId, buyer],
          );
          const role = randomUUID();
          await f.pool.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [scope.tenantId, scope.environmentId, role, 'store-keeper'],
          );
          const see = async () =>
            (await list({}, { cookie: 'northstar-demo-actor=buyer' })).rows;
          const before = await see();
          assert.ok(
            before.some((row) => row[6] === '32.50 CAD'),
            'the buyer sees costs',
          );
          await f.pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
            WHERE (tenant_id,environment_id)=($1,$2) AND role_id=ANY($4::uuid[]) AND revoked_at IS NULL
              AND permission_id NOT LIKE '%vendor_bill%' AND permission_id NOT LIKE '%inventory_value%'`,
            [
              scope.tenantId,
              scope.environmentId,
              role,
              held.rows.map((one) => one.role),
            ],
          );
          await f.pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE membership_id=ANY($1::uuid[])',
            [held.rows.map(({ id }) => id)],
          );
          await f.pool.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
            [scope.tenantId, scope.environmentId, buyer, role],
          );
          const after = await see();
          assert.deepEqual(
            after.map((row) => row.slice(0, 6)),
            before.map((row) => row.slice(0, 6)),
          );
          assert.deepEqual(
            [...new Set(after.map((row) => row[6]))],
            ['Not shown to you'],
          );
          assert.match(
            (await f.app.runtime.entry.run(BUYER, (view) =>
              f.app.runtime.dailyStock.setRule(view, f.scope, {
                refuse: true,
              }),
            )) ?? 'changed',
            /Only the owner can change this/u,
          );
        },
      );

      await t.test(
        'a wrong day is corrected with a reason, and the old one stays in the history',
        async () => {
          const change = {
            act: 'date' as const,
            lot: 'L-17',
            expires: yesterday,
          };
          for (const reason of ['', '  x '])
            assert.match(
              (await lot({ ...change, reason })).said,
              new RegExp(`Say why, .*Good to ${soon}`, 'u'),
            );
          assert.match(
            (await lot({ ...change, expires: '' })).said,
            /Say why/u,
          );
          assert.deepEqual(await history(sealant, 'L-17'), [[soon, null]]);
          // The database asks it too, whatever a page lets through.
          assert.match(
            (await f.app.runtime.entry.run(
              { headers: { cookie: MANAGER } },
              (view) =>
                f.app.runtime.dailyStock.setDate(view, {
                  company: f.scope,
                  itemId: sealant,
                  lot: 'L-17',
                  expires: yesterday,
                  reason: '  x ',
                }),
            )) ?? 'changed',
            new RegExp(
              `Lot L-17 is good to ${soon} already, so another day needs a reason`,
              'u',
            ),
          );
          const changed = await lot({
            ...change,
            reason: 'Read from the wrong box',
          });
          assert.ok(changed.given, changed.said.slice(0, 600));
          assert.deepEqual(await history(sealant, 'L-17'), [
            [soon, null],
            [yesterday, 'Read from the wrong box'],
          ]);
          const said = words(await open(sealant));
          assert.match(
            said,
            new RegExp(
              `L-17 ${yesterday} Kim Specimen .*? Read from the wrong box .*?L-17 ${soon} Kim Specimen`,
              'u',
            ),
          );
        },
      );

      const ship = async (lots: Record<string, string>) => {
        const quantity = String(
          Object.values(lots).reduce((sum, one) => sum + Number(one), 0),
        );
        const sale = await w.sell([[sealant, quantity]]);
        const line = sale.lines[0]!;
        return w.task(w.salesPage(sale.orderId), 'ship_lines', {
          ship_lines_location: f.location,
          ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
          ship_lines_reference: 'TRK-1',
          [`ship_lines_quantity@${line}`]: quantity,
          ...Object.fromEntries(
            Object.entries(lots).map(([lot, amount]) => [
              `ship_lines_numbers@${line}~${lot}`,
              amount,
            ]),
          ),
        });
      };
      const yes = () =>
        lot({
          act: 'allow',
          lot: 'L-17',
          quantity: '2',
          reason: 'Tested, still good',
        });

      await t.test(
        'a company that refuses an expired lot: no yes opens it, none given before either',
        async () => {
          assert.equal((await yes()).given, true);
          await pressed(setup.rule('refuse'));
          const run = await ship({ 'L-17': '2' });
          assert.match(
            words(await run.confirm()),
            new RegExp(
              `Lot L-17 expired on ${yesterday}, and this company does not let an expired lot go out`,
              'u',
            ),
          );
          assert.equal((await w.stock(sealant))['L-17'], '10');
          assert.match((await yes()).said, /there is no yes to give/u);
          // The database says it too, whatever a page lets through.
          assert.match(
            (await f.app.runtime.entry.run(
              { headers: { cookie: MANAGER } },
              (view) =>
                f.app.runtime.dailyStock.allow(view, {
                  company: f.scope,
                  itemId: sealant,
                  lot: 'L-17',
                  expires: yesterday,
                  quantity: '2',
                  reason: 'Tested, still good',
                  form: randomUUID(),
                }),
            )) ?? 'given',
            /there is no yes to give/u,
          );
          assert.doesNotMatch(
            await open(sealant),
            /not shipped or taken without a yes/u,
          );
          // A good lot goes out as ever.
          await (await ship({ 'L-19': '1' })).confirm();
          assert.equal((await w.stock(sealant))['L-19'], '3');
          // Asked again instead: the yes from before counts.
          await pressed(setup.rule('ask'));
          await (await ship({ 'L-17': '2' })).confirm();
          assert.equal((await w.stock(sealant))['L-17'], '8');
        },
      );

      await t.test(
        'days from a spreadsheet: all rows or none, each wrong one by its row',
        async () => {
          const seal = await code(sealant);
          const file = async (rows: string) => ({
            said: words((await setup.list(rows)).html),
          });
          for (const [rows, why] of [
            [
              `Item\tLot\tDay\n${seal}\tL-18\t${later}`,
              /Row 1: “Day” is not a day/u,
            ],
            [
              `${seal}\tL-18\t${later}\n${seal}\tL-99\t${later}`,
              /Row 2: no lot “L-99”/u,
            ],
            [
              `${seal}\tL-18\t${later}\nNobody\tL-1\t${later}`,
              /Row 2: no item .* “Nobody”/u,
            ],
            [
              `${seal};L-18;${later}\n${seal};L-18;${soon}`,
              /twice, with two days/u,
            ],
            [
              `${seal}\tL-18\t${later}\n${seal}\tL-19\t${soon}`,
              /Row 2: lot “L-19” of .* is good to/u,
            ],
          ] as const) {
            assert.match((await file(rows)).said, why);
            assert.deepEqual(await history(sealant, 'L-18'), [], rows);
          }
          await pressed(
            setup.list(
              `${seal}\tl-18\t${later}\r\nresin\tR-1\t${soon}\n\n${seal.toLowerCase()}\tL-1\t${soon}`,
            ),
          );
          assert.deepEqual(await history(sealant, 'L-18'), [[later, null]]);
          assert.deepEqual(await history(sealant, 'L-1'), [[soon, null]]);
          // It had this day already: nothing new is written.
          assert.deepEqual(await history(resin, 'R-1'), [[soon, null]]);
          // The database itself keeps all or none: a lot that got another day
          // after the list was read refuses the good one too, which is written first
          // (they go by item and lot).
          const days = async () =>
            (
              await f.pool.query<{ lot: string; day: string }>(
                'SELECT lot,expires_on::text AS day FROM platform.stock_lot_dates ORDER BY 1,2',
              )
            ).rows;
          const before = await days();
          const refused = await f.app.runtime.entry.run(
            { headers: { cookie: MANAGER } },
            (view) =>
              f.app.runtime.dailyStock.setDates(view, f.scope, [
                { itemId: sealant, lot: 'A-1', expires: later },
                { itemId: sealant, lot: 'L-18', expires: soon },
              ]),
          );
          assert.ok(refused);
          assert.deepEqual(await days(), before);
        },
      );

      await t.test(
        'another company that shares the item reads and asks nothing',
        async () => {
          const other = await f.create(
            'legal_entity',
            {
              code: 'SECOND',
              name: 'Second company',
              status: `${ns}:option.legal_entity_status_active`,
              is_default: false,
            },
            {},
            false,
          );
          // Ours refuses an expired lot now; the other one said nothing.
          await pressed(setup.rule('refuse'));
          const { dailyStock } = f.app.runtime;
          const [arriving, page, refusal] = await f.app.runtime.entry.run(
            { headers: { cookie: MANAGER } },
            async (view) => [
              await dailyStock.arriving(view, other.recordId, {
                operationIds: [`${ns}:operation.goods_receipt_post`],
                recordId: randomUUID(),
                typed: [{ itemId: sealant, lot: 'L-17' }],
              }),
              await dailyStock.page(view, other.recordId, {
                itemId: sealant,
              }),
              await dailyStock.setDates(view, other.recordId, [
                { itemId: sealant, lot: 'L-50', expires: later },
              ]),
            ],
          );
          assert.deepEqual(arriving, []);
          assert.ok(typeof page === 'object' && page && 'rule' in page);
          assert.deepEqual(page.rule, { refuse: false });
          assert.deepEqual([page.item!.on, page.item!.dates], [false, []]);
          assert.match(String(refusal), /have no expiry date in this company/u);
        },
      );
    },
    'demo',
    0,
    0,
    servedWith(LOTS, lotButtons()),
  );
});
