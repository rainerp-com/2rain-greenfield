"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-633 (estimate 180 s)
/**
 * LOT-EXPIRY-1 on PostgreSQL, through the application's own pages: the day a
 * lot is good to is asked where a person confirms that it comes in, a company
 * may refuse an expired lot, a wrong day is corrected with a reason, and the
 * ready-made report says what runs out soon, where, with what it is worth.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const lot_press_js_1 = require("../helpers/lot-press.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const ns = 'northstar.app';
const MANAGER = 'northstar-demo-actor=manager';
const LOTS = (0, source_report_designs_js_1.lotsReport)();
(0, node_test_1.default)('LOT-EXPIRY-1', { timeout: 600_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await (0, tracked_stock_world_js_1.trackedStockWorld)(f);
        const scope = {
            tenantId: f.app.runtime.identity.tenantId,
            environmentId: f.app.runtime.identity.environmentId,
        };
        await (0, daily_stock_world_js_1.managerIsOwner)(f, f.pool, scope);
        const sealant = await w.item('batch', 'Sealant');
        const resin = await w.item('batch', 'Resin');
        /** An item's code, which a spreadsheet may name it by. */
        const code = async (item) => f.app.runtime.entry.run({ headers: { cookie: MANAGER } }, async (view) => String((await f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${ns}:query.item_get`,
            arguments: { recordId: item, includeArchived: false },
        })).records[0].values[`${ns}:field.item_sku`]));
        const day = async (after) => (await f.pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`, [scope.tenantId, after])).rows[0].day;
        const [yesterday, soon, later] = [
            await day(-1),
            await day(20),
            await day(80),
        ];
        const at = (more = {}) => `${f.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: f.scope, ...more }).toString()}`;
        const open = async (more) => (await fetch(at(more), { headers: { cookie: MANAGER } })).text();
        const press = async (form, more) => {
            const response = await fetch(at(more), {
                method: 'POST',
                redirect: 'manual',
                headers: { cookie: MANAGER, origin: f.app.baseUrl },
                body: new URLSearchParams(form),
            });
            return { status: response.status, said: (0, tracked_stock_world_js_1.words)(await response.text()) };
        };
        const pressed = async (...args) => {
            const { status, said } = await press(...args);
            strict_1.default.equal(status, 303, said.slice(0, 600));
        };
        const onItem = (0, lot_press_js_1.lotPress)(f.app.baseUrl, MANAGER, f.scope);
        const lot = async (form) => {
            const { given, html } = await onItem(sealant, form);
            return { given, said: (0, tracked_stock_world_js_1.words)(html) };
        };
        /** The lots a review asks a day for, and those that have one. */
        const asks = (review) => ({
            asked: [
                ...review.matchAll(/<input type="date" name="([^"]+)"[^>]*data-arriving-lot="([^"]+)"/gu),
            ].map(([, input, lot]) => [lot, input]),
            has: [
                ...review.matchAll(/<p data-arriving-lot="([^"]+)">([^<]*)</gu),
            ].map(([, lot, said]) => [lot, said]),
        });
        /** Which day the database holds of a lot, oldest entry first. */
        const history = async (item, lot) => (await f.pool.query('SELECT expires_on::text AS expires,reason FROM platform.stock_lot_dates WHERE item_id=$1 AND lot=$2 ORDER BY change_no', [item, lot])).rows.map(({ expires, reason }) => [expires, reason]);
        const receive = async (item, quantity, numbers, cost = '3.25') => {
            const order = await w.buy([[item, quantity, cost]]);
            const line = order.lines[0];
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
            strict_1.default.doesNotMatch(closed.review, /data-arriving-lot/u);
            await closed.confirm();
            await (0, daily_stock_world_js_1.openDailyStock)(f.pool, scope, ['lotExpiry']);
            const open = await receive(sealant, '1', 'L-2');
            strict_1.default.doesNotMatch(open.review, /data-arriving-lot/u);
            await open.confirm();
            strict_1.default.deepEqual(await w.stock(sealant), { 'L-1': '1', 'L-2': '1' });
            strict_1.default.deepEqual(await history(sealant, 'L-1'), []);
        });
        await pressed({ act: 'on' }, { item: sealant });
        await pressed({ act: 'on' }, { item: resin });
        await t.test('a receipt asks for the day of each lot, and one may stay empty', async () => {
            const run = await receive(sealant, '12', 'L-17 = 7\nl-18 = 5');
            const { asked } = asks(run.review);
            strict_1.default.deepEqual(asked.map(([lot]) => lot), ['L-17', 'L-18']);
            await run.confirm({ [asked[0][1]]: soon });
            strict_1.default.deepEqual(await w.stock(sealant), {
                'L-1': '1',
                'L-17': '7',
                'L-18': '5',
                'L-2': '1',
            });
            strict_1.default.deepEqual(await history(sealant, 'L-17'), [[soon, null]]);
            strict_1.default.deepEqual(await history(sealant, 'L-18'), []);
        });
        await t.test('more of a lot that has its day is not asked again', async () => {
            const run = await receive(sealant, '3', 'L-17');
            const { asked, has } = asks(run.review);
            strict_1.default.deepEqual(asked, []);
            strict_1.default.equal(has[0][0], 'L-17');
            strict_1.default.match(has[0][1], new RegExp(`is good to ${soon} already`, 'u'));
            await run.confirm();
            strict_1.default.equal((await w.stock(sealant))['L-17'], '10');
        });
        await t.test('a day that is none, or another one than somebody just gave the lot, stops the receipt before anything moves', async () => {
            const run = await receive(sealant, '4', 'L-19');
            const [[, input]] = asks(run.review).asked;
            const wrong = await run.confirm({ [input]: '2027-02-30' });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(wrong), /“2027-02-30” is not a day lot L-19/u);
            await f.app.runtime.entry.run({ headers: { cookie: MANAGER } }, (view) => f.app.runtime.dailyStock.setDate(view, {
                company: f.scope,
                itemId: sealant,
                lot: 'L-19',
                expires: later,
            }));
            const other = await run.confirm({ [input]: soon });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(other), new RegExp(`Lot L-19 is good to ${later} already`, 'u'));
            strict_1.default.equal((await w.stock(sealant))['L-19'], undefined);
            strict_1.default.deepEqual(await history(sealant, 'L-19'), [[later, null]]);
            // With the day it has, the same review goes through.
            await run.confirm({ [input]: later });
            strict_1.default.equal((await w.stock(sealant))['L-19'], '4');
            strict_1.default.deepEqual(await history(sealant, 'L-19'), [[later, null]]);
        });
        await t.test('a count that finds a lot asks for its day at Post', async () => {
            const option = (one) => `${ns}:option.stock_count_${one}`;
            const count = await f.create('stock_count', {
                state: option('state_draft'),
                kind: option('kind_initial'),
                counted_at: new Date().toISOString(),
                location_id: tracked_stock_world_js_1.OTHER_PLACE,
                count_type: option('count_type_opening'),
                counting_mode: option('counting_mode_open'),
                reason_code: 'OPENING',
                reason_narrative: 'What was here',
            });
            await f.create('stock_count_line', {
                line_number: '1',
                item_id: resin,
                unit_id: 'EA',
                expected_quantity: '0',
                counted_quantity: '0',
                variance_quantity: '0',
                physical_quantity: '6',
                tracking_number: 'r-1',
            }, { session: count.recordId });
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
            strict_1.default.deepEqual(asked.map(([lot]) => lot), ['R-1'], (0, tracked_stock_world_js_1.words)(run.review).slice(-900));
            await run.confirm({ [asked[0][1]]: soon });
            strict_1.default.deepEqual(await w.stock(resin), { 'R-1@other': '6' });
            strict_1.default.deepEqual(await history(resin, 'R-1'), [[soon, null]]);
        });
        /** The report "Lots that run out soon", as this person reads it. */
        const list = async (asked = {}, headers = { cookie: MANAGER }) => {
            const response = await fetch((0, source_report_designs_js_1.sourceReportUrl)(f.app.baseUrl, LOTS, source_report_designs_js_1.STOCK_LIST, f.scope, asked), { headers });
            const html = await response.text();
            strict_1.default.equal(response.status, 200, (0, tracked_stock_world_js_1.words)(html).slice(0, 600));
            return {
                said: (0, tracked_stock_world_js_1.words)(html),
                rows: (0, source_report_designs_js_1.reportRows)(html).filter((row) => row[3]),
            };
        };
        await t.test('the list: which place, within the days asked, and what it is worth', async () => {
            const { rows, said } = await list();
            strict_1.default.equal(rows.length, 2);
            const [sealed, found] = rows.toSorted((a, b) => a[3] < b[3] ? -1 : 1);
            strict_1.default.notEqual(sealed[4], found[4], 'two places');
            // 10 at 3.25; the resin was found and nobody said what it cost.
            strict_1.default.deepEqual([sealed[0], sealed[3], ...sealed.slice(5)], [soon, 'L-17', '10 EA', '32.50 CAD']);
            strict_1.default.deepEqual([found[3], ...found.slice(5)], ['R-1', '6 EA', 'Not known']);
            strict_1.default.match(said, /3 lots that are there have no last day/u);
            // One look may ask further ahead than the company wrote down.
            const within = async (days) => (await list({ days })).rows.map((row) => row[3]).toSorted();
            strict_1.default.deepEqual(await within('90'), ['L-17', 'L-19', 'R-1']);
            strict_1.default.deepEqual(await within('19'), []);
        });
        await t.test('goods found without a cost beside goods bought: no lot of the item is given a value', async () => {
            const values = async () => (await list()).rows
                .filter((row) => row[3].startsWith('R-'))
                .map((row) => [row[3], ...row.slice(5)]);
            // 6 were found and nobody said what they cost; now 10 come at 3.25.
            const run = await receive(resin, '10', 'R-2');
            const [[, input]] = asks(run.review).asked;
            await run.confirm({ [input]: soon });
            strict_1.default.deepEqual((await values()).toSorted(), [
                ['R-1', '6 EA', 'Not known'],
                ['R-2', '10 EA', 'Not known'],
            ]);
        });
        await t.test('who may not see what items cost sees the list without it, and only the owner chooses', async () => {
            const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
            const buyer = await f.app.runtime.entry.run(BUYER, (view) => Promise.resolve(view.principalId));
            const held = await f.pool.query(`SELECT m.membership_id AS id,m.role_id AS role FROM platform.current_policy_memberships m
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [scope.tenantId, scope.environmentId, buyer]);
            const role = (0, node_crypto_1.randomUUID)();
            await f.pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [scope.tenantId, scope.environmentId, role, 'store-keeper']);
            const see = async () => (await list({}, { cookie: 'northstar-demo-actor=buyer' })).rows;
            const before = await see();
            strict_1.default.ok(before.some((row) => row[6] === '32.50 CAD'), 'the buyer sees costs');
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
            WHERE (tenant_id,environment_id)=($1,$2) AND role_id=ANY($4::uuid[]) AND revoked_at IS NULL
              AND permission_id NOT LIKE '%vendor_bill%' AND permission_id NOT LIKE '%inventory_value%'`, [
                scope.tenantId,
                scope.environmentId,
                role,
                held.rows.map((one) => one.role),
            ]);
            await f.pool.query('UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE membership_id=ANY($1::uuid[])', [held.rows.map(({ id }) => id)]);
            await f.pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [scope.tenantId, scope.environmentId, buyer, role]);
            const after = await see();
            strict_1.default.deepEqual(after.map((row) => row.slice(0, 6)), before.map((row) => row.slice(0, 6)));
            strict_1.default.deepEqual([...new Set(after.map((row) => row[6]))], ['Not shown to you']);
            strict_1.default.match((await f.app.runtime.entry.run(BUYER, (view) => f.app.runtime.dailyStock.setRule(view, f.scope, {
                refuse: true,
            }))) ?? 'changed', /Only the owner can change this/u);
        });
        await t.test('a wrong day is corrected with a reason, and the old one stays in the history', async () => {
            const change = {
                act: 'date',
                lot: 'L-17',
                expires: yesterday,
            };
            for (const reason of ['', '  x '])
                strict_1.default.match((await lot({ ...change, reason })).said, new RegExp(`Say why, .*Good to ${soon}`, 'u'));
            strict_1.default.match((await lot({ ...change, expires: '' })).said, /Say why/u);
            strict_1.default.deepEqual(await history(sealant, 'L-17'), [[soon, null]]);
            // The database asks it too, whatever a page lets through.
            strict_1.default.match((await f.app.runtime.entry.run({ headers: { cookie: MANAGER } }, (view) => f.app.runtime.dailyStock.setDate(view, {
                company: f.scope,
                itemId: sealant,
                lot: 'L-17',
                expires: yesterday,
                reason: '  x ',
            }))) ?? 'changed', new RegExp(`Lot L-17 is good to ${soon} already, so another day needs a reason`, 'u'));
            const changed = await lot({
                ...change,
                reason: 'Read from the wrong box',
            });
            strict_1.default.ok(changed.given, changed.said.slice(0, 600));
            strict_1.default.deepEqual(await history(sealant, 'L-17'), [
                [soon, null],
                [yesterday, 'Read from the wrong box'],
            ]);
            const said = (0, tracked_stock_world_js_1.words)(await open({ item: sealant }));
            strict_1.default.match(said, new RegExp(`L-17 ${yesterday} Kim Specimen .*? Read from the wrong box .*?L-17 ${soon} Kim Specimen`, 'u'));
        });
        const ship = async (lots) => {
            const quantity = String(Object.values(lots).reduce((sum, one) => sum + Number(one), 0));
            const sale = await w.sell([[sealant, quantity]]);
            const line = sale.lines[0];
            return w.task(w.salesPage(sale.orderId), 'ship_lines', {
                ship_lines_location: f.location,
                ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                ship_lines_reference: 'TRK-1',
                [`ship_lines_quantity@${line}`]: quantity,
                ...Object.fromEntries(Object.entries(lots).map(([lot, amount]) => [
                    `ship_lines_numbers@${line}~${lot}`,
                    amount,
                ])),
            });
        };
        const yes = () => lot({
            act: 'allow',
            lot: 'L-17',
            quantity: '2',
            reason: 'Tested, still good',
        });
        await t.test('a company that refuses an expired lot: no yes opens it, none given before either', async () => {
            strict_1.default.equal((await yes()).given, true);
            await pressed({ act: 'rule', expired: 'refuse' });
            const run = await ship({ 'L-17': '2' });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(await run.confirm()), new RegExp(`Lot L-17 expired on ${yesterday}, and this company does not let an expired lot go out`, 'u'));
            strict_1.default.equal((await w.stock(sealant))['L-17'], '10');
            strict_1.default.match((await yes()).said, /there is no yes to give/u);
            // The database says it too, whatever a page lets through.
            strict_1.default.match((await f.app.runtime.entry.run({ headers: { cookie: MANAGER } }, (view) => f.app.runtime.dailyStock.allow(view, {
                company: f.scope,
                itemId: sealant,
                lot: 'L-17',
                expires: yesterday,
                quantity: '2',
                reason: 'Tested, still good',
                form: (0, node_crypto_1.randomUUID)(),
            }))) ?? 'given', /there is no yes to give/u);
            strict_1.default.doesNotMatch(await open({ item: sealant }), /data-lot-allow/u);
            // A good lot goes out as ever.
            await (await ship({ 'L-19': '1' })).confirm();
            strict_1.default.equal((await w.stock(sealant))['L-19'], '3');
            // Asked again instead: the yes from before counts.
            await pressed({ act: 'rule', expired: 'ask' });
            await (await ship({ 'L-17': '2' })).confirm();
            strict_1.default.equal((await w.stock(sealant))['L-17'], '8');
        });
        await t.test('days from a spreadsheet: all rows or none, each wrong one by its row', async () => {
            const seal = await code(sealant);
            const file = (rows) => press({ act: 'file', rows });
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
                    /Lot L-19 is good to/u,
                ],
            ]) {
                strict_1.default.match((await file(rows)).said, why);
                strict_1.default.deepEqual(await history(sealant, 'L-18'), [], rows);
            }
            await pressed({
                act: 'file',
                rows: `${seal}\tl-18\t${later}\r\nresin\tR-1\t${soon}\n\n${seal.toLowerCase()}\tL-1\t${soon}`,
            });
            strict_1.default.deepEqual(await history(sealant, 'L-18'), [[later, null]]);
            strict_1.default.deepEqual(await history(sealant, 'L-1'), [[soon, null]]);
            // It had this day already: nothing new is written.
            strict_1.default.deepEqual(await history(resin, 'R-1'), [[soon, null]]);
        });
        await t.test('another company that shares the item reads and asks nothing', async () => {
            const other = await f.create('legal_entity', {
                code: 'SECOND',
                name: 'Second company',
                status: `${ns}:option.legal_entity_status_active`,
                is_default: false,
            }, {}, false);
            // Ours refuses an expired lot now; the other one said nothing.
            await pressed({ act: 'rule', expired: 'refuse' });
            const { dailyStock } = f.app.runtime;
            const [arriving, page, refusal] = await f.app.runtime.entry.run({ headers: { cookie: MANAGER } }, async (view) => [
                await dailyStock.arriving(view, other.recordId, {
                    operationIds: [`${ns}:operation.goods_receipt_post`],
                    recordId: (0, node_crypto_1.randomUUID)(),
                    typed: [{ itemId: sealant, lot: 'L-17' }],
                }),
                await dailyStock.page(view, other.recordId, {
                    itemId: sealant,
                }),
                await dailyStock.setDates(view, other.recordId, [
                    { itemId: sealant, lot: 'L-50', expires: later },
                ]),
            ]);
            strict_1.default.deepEqual(arriving, []);
            strict_1.default.ok(typeof page === 'object' && page && 'rule' in page);
            strict_1.default.deepEqual(page.rule, { refuse: false });
            strict_1.default.deepEqual([page.item.on, page.item.dates], [false, []]);
            strict_1.default.match(String(refusal), /have no expiry date in this company/u);
        });
    }, 'demo', 0, 0, (0, source_report_designs_js_1.servedWith)(LOTS, (0, lot_press_js_1.lotButtons)()));
});
