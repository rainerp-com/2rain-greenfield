"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-429 (estimate 180 s)
/**
 * SHOP-STOCK-1 on PostgreSQL, through the supplied sales order: the shipment's
 * own page starts with the lots that end first, and refuses an expired one
 * until the person who ships it has said yes. Scrapping it needs no yes: that
 * is how an expired lot leaves the books.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const lot_press_js_1 = require("../helpers/lot-press.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const ns = 'northstar.app';
(0, node_test_1.default)('SHOP-STOCK-1 ship', { timeout: 600_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await (0, tracked_stock_world_js_1.trackedStockWorld)(f);
        const scope = {
            tenantId: f.app.runtime.identity.tenantId,
            environmentId: f.app.runtime.identity.environmentId,
        };
        const manager = await (0, daily_stock_world_js_1.managerIsOwner)(f, f.pool, scope);
        const paint = await w.item('batch', 'Paint');
        const adjust = async (lots) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const at = new Date().toISOString();
            const header = await f.create('inventory_transaction', {
                actor_id: 'fixture',
                effective_at: at,
                recorded_at: at,
                reason_code: 'SETUP',
                reason_narrative: 'Counted in or thrown away',
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${ns}:option.inventory_transaction_state_draft`,
                type: `${ns}:option.inventory_transaction_type_adjustment`,
            }, {}, true, recordId);
            for (const [index, [number, quantity]] of lots.entries())
                await f.create('inventory_transaction_line', {
                    item_id: paint,
                    ...(quantity.startsWith('-')
                        ? { from_location_id: f.location }
                        : { to_location_id: f.location }),
                    line_number: String(index + 1),
                    quantity,
                    unit_id: 'EA',
                    tracking_number: number,
                }, { transaction: recordId });
            await w.operate('inventory_transaction_post', header, 'manager');
        };
        await adjust([
            ['Y', '8'],
            ['X', '5'],
        ]);
        const day = async (after) => (await f.pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`, [scope.tenantId, after])).rows[0].day;
        const press = async (form) => {
            const response = await fetch(`${f.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: f.scope, item: paint }).toString()}`, {
                method: 'POST',
                redirect: 'manual',
                headers: {
                    cookie: 'northstar-demo-actor=manager',
                    origin: f.app.baseUrl,
                },
                body: new URLSearchParams(form),
            });
            return response.status;
        };
        const lot = (0, lot_press_js_1.lotPress)(f.app.baseUrl, undefined, f.scope);
        const pressed = async (form) => {
            const { given, html } = await lot(paint, form);
            strict_1.default.ok(given, `${JSON.stringify(form)} ${(0, tracked_stock_world_js_1.words)(html).slice(0, 600)}`);
        };
        const ship = async (quantity, lots) => {
            const sale = await w.sell([[paint, quantity]]);
            const line = sale.lines[0];
            const header = {
                ship_lines_location: f.location,
                ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                ship_lines_reference: 'TRK-1',
                [`ship_lines_quantity@${line}`]: quantity,
            };
            const at = w.salesPage(sale.orderId);
            return {
                at,
                line,
                task: (chosen = lots) => w.task(at, 'ship_lines', {
                    ...header,
                    ...Object.fromEntries(Object.entries(chosen ?? {}).map(([lot, amount]) => [
                        `ship_lines_numbers@${line}~${lot}`,
                        amount,
                    ])),
                }),
            };
        };
        /** What the shipment's own page starts each lot with. */
        const starts = (review, line) => ['X', 'Y'].map((lot) => new RegExp(`name="${ns}:input\\.ship_lines_numbers@${line}~${lot}" value="([^"]*)"`, 'u').exec(review)?.[1]);
        await t.test('closed: no page, and no lot is filled in', async () => {
            strict_1.default.equal(await press({ act: 'on' }), 403);
            const { line, task } = await ship('7');
            strict_1.default.deepEqual(starts((await task()).review, line), ['', '']);
        });
        await (0, daily_stock_world_js_1.openDailyStock)(f.pool, scope, ['lotExpiry']);
        strict_1.default.equal(await press({ act: 'on' }), 303);
        await pressed({ act: 'date', lot: 'X', expires: await day(20) });
        await pressed({ act: 'date', lot: 'Y', expires: await day(80) });
        await t.test('7 to ship starts with 5 of X and 2 of Y', async () => {
            const { line, task } = await ship('7');
            const { review } = await task();
            strict_1.default.deepEqual(starts(review, line), ['5', '2']);
            strict_1.default.ok(review.indexOf(`~X"`) < review.indexOf(`~Y"`));
            // Emptied by the person: it is not filled in again.
            const again = (await task({ X: '', Y: '' })).review;
            strict_1.default.match(again, new RegExp(`ship_lines_numbers@${line}~X" value=""`, 'u'));
        });
        await t.test('two lines of one item share a lot: 4 of X, then 1 of X and 2 of Y, and that is what leaves', async () => {
            const sale = await w.sell([
                [paint, '4'],
                [paint, '3'],
            ]);
            const [first, second] = sale.lines;
            const at = w.salesPage(sale.orderId);
            const press = (lots) => w.task(at, 'ship_lines', {
                ship_lines_location: f.location,
                ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                ship_lines_reference: 'TRK-1',
                [`ship_lines_quantity@${first}`]: '4',
                [`ship_lines_quantity@${second}`]: '3',
                ...Object.fromEntries(Object.entries(lots).map(([name, amount]) => [
                    `ship_lines_numbers@${name}`,
                    amount,
                ])),
            });
            const { review } = await press({});
            strict_1.default.deepEqual([starts(review, first), starts(review, second)], [
                ['4', ''],
                ['1', '2'],
            ]);
            // By hand, more of X than there is: said before anything is confirmed.
            const over = await press({
                [`${first}~X`]: '4',
                [`${second}~X`]: '3',
            });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(over.review), /Only 5 of X can be taken here, and the lines above take all but 1 of it/u);
            strict_1.default.doesNotMatch(over.review, /name="preparedId"/u);
            await (await press({
                [`${first}~X`]: '4',
                [`${second}~X`]: '1',
                [`${second}~Y`]: '2',
            })).confirm();
            strict_1.default.deepEqual(await w.stock(paint), { Y: '6' });
            await adjust([
                ['X', '5'],
                ['Y', '2'],
            ]);
        });
        const yesterday = await day(-1);
        const allow = (quantity) => pressed({
            act: 'allow',
            lot: 'X',
            quantity,
            reason: 'The customer knows',
        });
        await t.test('an expired lot is shipped on a yes for as many, and only once', async () => {
            await pressed({
                act: 'date',
                lot: 'X',
                expires: yesterday,
                reason: 'Read wrong on the box',
            });
            const { at, task } = await ship('2', { X: '2' });
            const stopped = await (await task()).confirm();
            strict_1.default.match((0, tracked_stock_world_js_1.words)(stopped), new RegExp(`Lot X expired on ${yesterday}, so nothing was taken`, 'u'));
            const again = async () => {
                const response = await fetch(at, {
                    method: 'POST',
                    headers: {
                        cookie: 'northstar-demo-actor=manager',
                        origin: f.app.baseUrl,
                    },
                    body: new URLSearchParams({
                        compositionAction: `${ns}:action.ship_lines`,
                        taskToken: /name="taskToken" value="([^"]+)"/u.exec(stopped)[1],
                        taskStage: 'retry',
                    }),
                });
                return (0, tracked_stock_world_js_1.words)(await response.text());
            };
            // Said for less than is taken.
            await allow('1');
            strict_1.default.match(await again(), /Lot X expired on/u);
            // Said by somebody else.
            await f.pool.query(`INSERT INTO platform.stock_expired_yes(tenant_id,environment_id,company_id,item_id,lot,expires_on,quantity,reason,principal_id)
           VALUES($1,$2,$3,$4,'X',$5,2,'said by a colleague',$6)`, [
                scope.tenantId,
                scope.environmentId,
                f.scope,
                paint,
                yesterday,
                (0, node_crypto_1.randomUUID)(),
            ]);
            strict_1.default.match(await again(), /Lot X expired on/u);
            // Said more than a day ago.
            await f.pool.query(`INSERT INTO platform.stock_expired_yes(tenant_id,environment_id,company_id,item_id,lot,expires_on,quantity,reason,principal_id,given_at)
           VALUES($1,$2,$3,$4,'X',$5,2,'said the day before',$6,clock_timestamp()-interval '25 hours')`, [
                scope.tenantId,
                scope.environmentId,
                f.scope,
                paint,
                yesterday,
                manager,
            ]);
            strict_1.default.match(await again(), /Lot X expired on/u);
            // Said to another date than the lot has now.
            const before = await day(-2);
            await allow('2');
            await pressed({
                act: 'date',
                lot: 'X',
                expires: before,
                reason: 'Read wrong on the box',
            });
            strict_1.default.match(await again(), new RegExp(`Lot X expired on ${before}`, 'u'));
            strict_1.default.deepEqual(await w.stock(paint), { X: '5', Y: '8' });
            await pressed({
                act: 'allow',
                lot: 'X',
                quantity: '2',
                reason: 'The customer knows',
            });
            await again();
            strict_1.default.deepEqual(await w.stock(paint), { X: '3', Y: '8' });
            // It is used up: the next shipment is asked again.
            const next = await ship('2', { X: '2' });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(await (await next.task()).confirm()), /Lot X expired on/u);
            strict_1.default.deepEqual(await w.stock(paint), { X: '3', Y: '8' });
        });
        await t.test('only the owner turns it on, only who may bring stock in gives a date, and no row is rewritten', async () => {
            const asked = async (principal, sql) => {
                const client = await f.pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query('SET LOCAL ROLE north_star_runtime');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [scope.tenantId, scope.environmentId, principal]);
                    return await (0, tracked_documents_js_1.refused)(client.query(sql));
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            // A person of this company who holds no right at all.
            const person = (0, node_crypto_1.randomUUID)();
            const role = (0, node_crypto_1.randomUUID)();
            await f.pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'no-rights')", [scope.tenantId, scope.environmentId, role]);
            await f.pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [scope.tenantId, scope.environmentId, person, role, f.scope]);
            strict_1.default.match(await asked(person, `SELECT platform.stock_part_set('${f.scope}','lotExpiry','${paint}',false)`), /stockLot\.ownerOnly/u);
            strict_1.default.match(await asked(person, `SELECT platform.stock_lot_date_set('${f.scope}','${paint}','X','2099-01-01',ARRAY['${ns}:operation.inventory_transaction_post','${ns}:operation.goods_receipt_post'],NULL)`), /stockLot\.denied/u);
            strict_1.default.match(await asked((0, node_crypto_1.randomUUID)(), `SELECT platform.stock_expired_allow('${f.scope}','${paint}','X','${yesterday}',1,'because',gen_random_uuid())`), /stockLot\.denied/u);
            // The day the form showed is compared under the lock, and one form
            // does one thing: for another lot or amount it does nothing.
            const dating = `ARRAY['${ns}:operation.inventory_transaction_post','${ns}:operation.goods_receipt_post']`;
            const form = (0, node_crypto_1.randomUUID)();
            strict_1.default.match(await asked(manager, `SELECT platform.stock_lot_date_set('${f.scope}','${paint}','X','2099-01-01',${dating},'Read wrong','${form}','2098-01-01')`), /stockLot\.changed/u, 'a day nobody was shown was replaced');
            const before = await day(-2);
            for (const [first, second] of [
                [
                    `platform.stock_lot_date_set('${f.scope}','${paint}','X','2099-01-01',${dating},'Read wrong','${form}','${before}')`,
                    `platform.stock_lot_date_set('${f.scope}','${paint}','Z','2099-01-01',${dating},'Read wrong','${form}')`,
                ],
                [
                    `platform.stock_expired_allow('${f.scope}','${paint}','X','${before}',1,'because','${form}')`,
                    `platform.stock_expired_allow('${f.scope}','${paint}','X','${before}',2,'because','${form}')`,
                ],
            ])
                strict_1.default.match(await asked(manager, `SELECT ${first}; SELECT ${second}`), /stockLot\.changed/u, 'one form did a second thing');
            // An AI employee in the owner's role gives neither a yes nor a date.
            const robot = (0, node_crypto_1.randomUUID)();
            await f.pool.query(`INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES ($1,$2,$3,'Assistant',$4)`, [scope.tenantId, scope.environmentId, robot, manager]);
            await f.pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
           SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,NULL FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4)`, [scope.tenantId, scope.environmentId, robot, manager]);
            for (const sql of [
                `SELECT platform.stock_expired_allow('${f.scope}','${paint}','X','${await day(-2)}',1,'because',gen_random_uuid())`,
                `SELECT platform.stock_lot_date_set('${f.scope}','${paint}','X','2099-01-01',ARRAY['${ns}:operation.inventory_transaction_post','${ns}:operation.goods_receipt_post'],NULL)`,
            ])
                strict_1.default.match(await asked(robot, sql), /stockLot\.denied/u);
            strict_1.default.match(await (0, tracked_documents_js_1.refused)(f.pool.query("UPDATE platform.stock_expired_yes SET reason='no'")), /stockLot\.kept/u);
        });
        await t.test('another company that dates the same item sees none of these dates', async () => {
            const other = (0, node_crypto_1.randomUUID)();
            await f.pool.query(`INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
           VALUES($1,$2,$3,'lotExpiry',$4,true,$5)`, [scope.tenantId, scope.environmentId, other, paint, (0, node_crypto_1.randomUUID)()]);
            const client = await f.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [scope.tenantId, scope.environmentId]);
                const dates = async (company) => (await client.query('SELECT * FROM north_star_internal.stock_lot_dates_of($1,ARRAY[$2::uuid],NULL)', [company, paint])).rowCount;
                strict_1.default.deepEqual([await dates(f.scope), await dates(other)], [2, 0]);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        });
        await t.test('an expired lot is thrown away without a yes', async () => {
            // The refused shipment still holds two of the three.
            await adjust([['X', '-1']]);
            strict_1.default.deepEqual(await w.stock(paint), { X: '2', Y: '8' });
        });
        await t.test('who may cancel orders but not receive changes no date, and a plain edit is no right to', async () => {
            const { rows: dated } = await f.pool.query("SELECT expires_on::text AS day FROM platform.stock_lot_dates WHERE item_id=$1 AND lot='X' ORDER BY change_no DESC LIMIT 1", [paint]);
            const before = dated[0].day;
            // The day it has: the same again changes nothing.
            strict_1.default.match((0, tracked_stock_world_js_1.words)((await lot(paint, {
                act: 'date',
                lot: 'X',
                expires: before,
                reason: 'Read wrong on the box',
            })).html), /It has that day already\. Nothing was changed/u);
            const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
            const buyer = await f.app.runtime.entry.run(BUYER, (view) => Promise.resolve(view.principalId));
            // The buyer now has every right but the three that post stock.
            const role = (0, node_crypto_1.randomUUID)();
            await f.pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'cancels-orders')", [scope.tenantId, scope.environmentId, role]);
            const kept = await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
            WHERE (tenant_id,environment_id)=($1,$2) AND revoked_at IS NULL
              AND split_part(permission_id,':permission.',2) NOT IN ('goods_receipt_post','inventory_transaction_post','stock_count_post')
           RETURNING permission_id`, [scope.tenantId, scope.environmentId, role]);
            for (const right of ['purchase_order_cancel', 'stock_count_cancel'])
                strict_1.default.ok(kept.rows.some((row) => row.permission_id === `${ns}:permission.${right}`), right);
            await f.pool.query('UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)', [scope.tenantId, scope.environmentId, buyer]);
            await f.pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [scope.tenantId, scope.environmentId, buyer, role]);
            const change = {
                company: f.scope,
                itemId: paint,
                lot: 'X',
                expires: '2098-12-31',
                reason: 'Read wrong on the box',
            };
            const { dailyStock } = f.app.runtime;
            strict_1.default.match((await f.app.runtime.entry.run(BUYER, (view) => dailyStock.setDate(view, change))) ?? 'the date was changed', /You may not do this in this company/u);
            const shown = await f.app.runtime.entry.run(BUYER, (view) => dailyStock.page(view, f.scope, { itemId: null }));
            strict_1.default.ok(shown !== 'withheld', 'this person sees movements');
            strict_1.default.equal(shown.mayDate, false);
            const stands = await f.pool.query("SELECT expires_on::text AS expires FROM platform.stock_lot_dates WHERE lot='X' ORDER BY change_no DESC LIMIT 1");
            strict_1.default.equal(stands.rows[0].expires, before);
            // The owner may, by the same road; not by the right to edit an item.
            const client = await f.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL ROLE north_star_runtime');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [scope.tenantId, scope.environmentId, manager]);
                const allowed = async (operation) => (await client.query('SELECT platform.stock_lot_date_allowed($1,ARRAY[$2]) AS may', [f.scope, `${ns}:operation.${operation}`])).rows[0].may;
                strict_1.default.equal(await allowed('inventory_transaction_post'), true);
                strict_1.default.equal(await allowed('goods_receipt_post'), true);
                strict_1.default.equal(await allowed('stock_count_post'), true);
                strict_1.default.equal(await allowed('item_update'), false);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        });
    }, undefined, undefined, undefined, (0, combined_business_js_1.installableRelease)([], lot_press_js_1.placeLotButtons));
});
