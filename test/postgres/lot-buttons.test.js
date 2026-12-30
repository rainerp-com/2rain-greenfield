"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-691 (estimate 90 s)
/**
 * BUTTON-ACTS-2, door 5: a company names and places the two acts on lots its
 * own way. One form gives one yes however often it is sent, a lot that was not
 * offered is refused, and a person who may bring no stock in dates nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const lot_press_js_1 = require("../helpers/lot-press.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const OWN = `${engine_press_js_1.N}action.custom_look_at_the_tin`;
const DATED = `${engine_press_js_1.N}action.custom_stamp_the_tin`;
(0, node_test_1.default)('BUTTON-ACTS-2 lots', { timeout: 500_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await (0, tracked_stock_world_js_1.trackedStockWorld)(f);
        const scope = {
            tenantId: f.app.runtime.identity.tenantId,
            environmentId: f.app.runtime.identity.environmentId,
        };
        await (0, daily_stock_world_js_1.managerIsOwner)(f, f.pool, scope);
        const paint = await w.item('batch', 'Paint');
        const other = await w.item('batch', 'Varnish');
        const COOKIE = 'northstar-demo-actor=manager';
        const http = (0, engine_press_js_1.engineHttp)(f.app.baseUrl, { cookie: COOKIE });
        const day = async (after) => (await f.pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`, [scope.tenantId, after])).rows[0].day;
        const yesterday = await day(-1);
        const at = new Date().toISOString();
        for (const [item, lot] of [
            [paint, 'T-1'],
            [other, 'V-1'],
        ]) {
            const recordId = (0, node_crypto_1.randomUUID)();
            const header = await f.create('inventory_transaction', {
                actor_id: 'fixture',
                effective_at: at,
                recorded_at: at,
                reason_code: 'SETUP',
                reason_narrative: 'Counted in',
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${engine_press_js_1.N}option.inventory_transaction_state_draft`,
                type: `${engine_press_js_1.N}option.inventory_transaction_type_adjustment`,
            }, {}, true, recordId);
            await f.create('inventory_transaction_line', {
                item_id: item,
                to_location_id: f.location,
                line_number: '1',
                quantity: '6',
                unit_id: 'EA',
                tracking_number: lot,
            }, { transaction: recordId });
            await w.operate('inventory_transaction_post', header, 'manager');
        }
        const button = (html, id) => html.includes(`name="stepButton" value="${id}"`);
        const page = async () => (await fetch(new URL((0, lot_press_js_1.itemPage)(paint), f.app.baseUrl), {
            headers: { cookie: COOKIE },
        })).text();
        const yeses = async () => (await f.pool.query('SELECT lot,trim_scale(quantity)::text AS quantity FROM platform.stock_expired_yes')).rows;
        await t.test('no lots with a day here: no button', async () => {
            const html = await page();
            strict_1.default.deepEqual([button(html, OWN), button(html, DATED)], [false, false]);
        });
        await (0, daily_stock_world_js_1.openDailyStock)(f.pool, scope, ['lotExpiry']);
        const on = await fetch(`${f.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: f.scope, item: paint }).toString()}`, {
            method: 'POST',
            redirect: 'manual',
            headers: { cookie: COOKIE, origin: f.app.baseUrl },
            body: new URLSearchParams({ act: 'on' }),
        });
        strict_1.default.equal(on.status, 303);
        await t.test('the company’s own words on the page and the form', async () => {
            const html = await page();
            strict_1.default.ok(button(html, OWN) && button(html, DATED));
            strict_1.default.match((0, tracked_stock_world_js_1.words)(html), /Look at the tin/u);
            const asked = await http.open((0, lot_press_js_1.itemPage)(paint), OWN);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(asked.html), /Look at the tin/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(asked.html), /No expired lot of this item is on hand/u);
        });
        await t.test('a day, then one form sent twice gives one yes', async () => {
            const dated = await http.review((0, lot_press_js_1.itemPage)(paint), DATED, {
                company: f.scope,
                lot: 'T-1',
                expires: yesterday,
            });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(dated.html), new RegExp(`no day ${yesterday}`, 'u'));
            const stamp = (0, engine_press_js_1.engineForm)(dated.html, 'review');
            strict_1.default.match((await http.post((0, lot_press_js_1.itemPage)(paint), stamp)).html, /data-step-done/u);
            const review = await http.review((0, lot_press_js_1.itemPage)(paint), OWN, {
                company: f.scope,
                lot: 'T-1',
                quantity: '2',
                reason: 'Smelled it, still good',
            });
            const form = (0, engine_press_js_1.engineForm)(review.html, 'review');
            strict_1.default.ok(form.stepDigest, (0, tracked_stock_world_js_1.words)(review.html).slice(0, 800));
            strict_1.default.deepEqual(await yeses(), []);
            const both = await Promise.all([
                http.post((0, lot_press_js_1.itemPage)(paint), form),
                http.post((0, lot_press_js_1.itemPage)(paint), form),
            ]);
            strict_1.default.ok(both.some(({ html }) => / data-step-done/u.test(html)));
            strict_1.default.equal((await yeses()).length, 1, 'one form gave two yeses to an expired lot');
            const third = await http.post((0, lot_press_js_1.itemPage)(paint), form);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(third.html), /Your yes for 2 of lot T-1 was given/u);
            strict_1.default.deepEqual(await yeses(), [{ lot: 'T-1', quantity: '2' }]);
            // The day of the lot has changed since: that review is no yes to it.
            const old = await http.review((0, lot_press_js_1.itemPage)(paint), OWN, {
                company: f.scope,
                lot: 'T-1',
                quantity: '3',
                reason: 'Smelled it, still good',
            });
            const again = await http.review((0, lot_press_js_1.itemPage)(paint), DATED, {
                company: f.scope,
                lot: 'T-1',
                expires: await day(-2),
                reason: 'Read wrong on the tin',
            });
            await http.post((0, lot_press_js_1.itemPage)(paint), (0, engine_press_js_1.engineForm)(again.html, 'review'));
            const late = await http.post((0, lot_press_js_1.itemPage)(paint), (0, engine_press_js_1.engineForm)(old.html, 'review'));
            strict_1.default.doesNotMatch(late.html, / data-step-done/u);
            strict_1.default.equal((await yeses()).length, 1);
        });
        await t.test('a lot or a company that was not offered is refused', async () => {
            for (const forged of [
                { company: f.scope, lot: 'V-1' },
                { company: (0, node_crypto_1.randomUUID)(), lot: 'T-1' },
            ]) {
                const { html } = await http.review((0, lot_press_js_1.itemPage)(paint), OWN, {
                    ...forged,
                    quantity: '1',
                    reason: 'Made up by hand',
                });
                strict_1.default.equal((0, engine_press_js_1.engineForm)(html, 'review').stepDigest, undefined);
            }
            strict_1.default.deepEqual((await yeses()).filter(({ quantity }) => quantity === '1'), []);
        });
        await t.test('who may bring no stock in finds no button for the day, and a form sent by hand dates nothing', async () => {
            const buyer = await f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => Promise.resolve(view.principalId));
            const role = (0, node_crypto_1.randomUUID)();
            await f.pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'looks-only')", [scope.tenantId, scope.environmentId, role]);
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT DISTINCT tenant_id,environment_id,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
              WHERE (tenant_id,environment_id)=($1,$2) AND revoked_at IS NULL
                AND split_part(permission_id,':permission.',2) NOT IN ('goods_receipt_post','inventory_transaction_post','stock_count_post')`, [scope.tenantId, scope.environmentId, role]);
            await f.pool.query('UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)', [scope.tenantId, scope.environmentId, buyer]);
            await f.pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [scope.tenantId, scope.environmentId, buyer, role]);
            const theirs = (0, engine_press_js_1.engineHttp)(f.app.baseUrl, {
                cookie: 'northstar-demo-actor=buyer',
            });
            const html = await (await fetch(new URL((0, lot_press_js_1.itemPage)(paint), f.app.baseUrl), {
                headers: { cookie: 'northstar-demo-actor=buyer' },
            })).text();
            strict_1.default.deepEqual([button(html, OWN), button(html, DATED)], [true, false]);
            const forged = await theirs.review((0, lot_press_js_1.itemPage)(paint), DATED, {
                company: f.scope,
                lot: 'T-1',
                expires: '2098-01-31',
                reason: 'Made up by hand',
            });
            strict_1.default.equal((0, engine_press_js_1.engineForm)(forged.html, 'review').stepDigest, undefined);
            const { rows } = await f.pool.query("SELECT 1 FROM platform.stock_lot_dates WHERE expires_on='2098-01-31'");
            strict_1.default.equal(rows.length, 0);
        });
    }, undefined, undefined, undefined, (0, combined_business_js_1.installableRelease)([], (authored) => {
        (0, lot_press_js_1.placeLotButtons)(authored);
        // Renamed, and the first two on the page instead of the last.
        const surface = authored.surfaces.find(({ surfaceId }) => surfaceId === `${engine_press_js_1.N}surface.item_detail`);
        const own = surface.popupActions.splice(-2);
        Object.assign(own[0], {
            actionId: DATED,
            label: { schemaVersion: 'v6', text: 'Stamp the tin' },
        });
        Object.assign(own[1], {
            actionId: OWN,
            label: { schemaVersion: 'v6', text: 'Look at the tin' },
        });
        surface.popupActions.unshift(...own);
    }));
});
