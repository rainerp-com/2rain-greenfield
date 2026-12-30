"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-325 (estimate 130 s)
/**
 * BATCH-272: the menu's question about the dates of lots is
 * carried by the statement that opens a page's read snapshot. The two links
 * still come and go with the owner's switch on the very next page, and only
 * for a person who works in the company that added the part.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
const BUYER = as('buyer');
const MANAGER = as('manager');
const ITEMS = '/?surface=northstar.app:surface.item_list';
(0, node_test_1.default)('BATCH-272 menu', { timeout: 600_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async ({ app, pool, scope: company }) => {
        const { runtime } = app;
        const scope = {
            tenantId: runtime.identity.tenantId,
            environmentId: runtime.identity.environmentId,
        };
        const { dailyStock } = runtime;
        const person = (who) => runtime.entry.run(who, (view) => Promise.resolve(view.principalId));
        /** The links of daily stock in the menu of this person's next page. */
        const links = async (who, path = '') => {
            const response = await fetch(app.baseUrl + path, who);
            const html = await response.text();
            strict_1.default.equal(response.status, 200);
            strict_1.default.match(html, /class="shell-account/u, 'the page has its menu');
            return [
                ...html.matchAll(/<a href="[^"]*">(Pick list|Expiry dates of lots)<\/a>/gu),
            ].map(([, name]) => name);
        };
        /** What a page is told, and what the same read says alone. */
        const told = async (who) => {
            const ask = () => runtime.entry.run(who, (view) => dailyStock.shown(view));
            const alone = await ask();
            strict_1.default.deepEqual(await runtime.readSnapshot(ask), alone);
            return alone;
        };
        const item = (0, node_crypto_1.randomUUID)();
        const turn = async (part, on, where = company) => strict_1.default.equal(await runtime.entry.run(MANAGER, (view) => dailyStock.setPart(view, {
            company: where,
            part,
            // Off needs no lot-followed item; on is written below.
            itemId: part === 'lotExpiry' ? item : null,
            on,
        })), null);
        /** Everything the buyer does, in this one company only. */
        const buyerWorksIn = (where) => pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id=$4
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`, [scope.tenantId, scope.environmentId, buyer, where]);
        const buyer = await person(BUYER);
        /** The date of one item; its own page asks more of the item (0306). */
        const dated = () => pool.query(`INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
         VALUES($1,$2,$3,'lotExpiry',$4,true,$5)`, [scope.tenantId, scope.environmentId, company, item, owner]);
        const owner = await (0, daily_stock_world_js_1.managerIsOwner)({ app }, pool, scope);
        await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, company);
        await t.test('closed here: no link, for the owner either', async () => {
            strict_1.default.deepEqual(await links(MANAGER), []);
            strict_1.default.deepEqual(await links(BUYER), []);
        });
        await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['lotExpiry', 'pickList']);
        await t.test('open: the owner’s menu leads there at once', async () => {
            strict_1.default.deepEqual(await links(MANAGER), ['Expiry dates of lots']);
            strict_1.default.deepEqual(await links(BUYER), [], 'no company added one yet');
        });
        await t.test('the links come and go with the owner’s switch, on the next page', async () => {
            // Which records take from stock is no page of a buyer's.
            await turn('pickList', true);
            strict_1.default.deepEqual(await links(BUYER), []);
            await turn('pickList', false);
            await dated();
            strict_1.default.deepEqual(await links(BUYER), ['Expiry dates of lots']);
            await turn('lotExpiry', false);
            strict_1.default.deepEqual(await links(BUYER), []);
            await dated();
            strict_1.default.deepEqual(await links(BUYER), ['Expiry dates of lots']);
        });
        await t.test('a person of another company, and one with no role, get no link', async () => {
            strict_1.default.equal((await told(BUYER)).added.length, 1);
            const before = await pool.query(`SELECT membership_id AS id, legal_entity_id AS at FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`, [scope.tenantId, scope.environmentId, buyer]);
            await buyerWorksIn((0, node_crypto_1.randomUUID)());
            strict_1.default.deepEqual((await told(BUYER)).added, []);
            strict_1.default.equal((await told(BUYER)).owner, false);
            // Items are shared: this page serves a person of any company.
            strict_1.default.deepEqual(await links(BUYER, ITEMS), []);
            await buyerWorksIn(company);
            strict_1.default.deepEqual(await links(BUYER, ITEMS), ['Expiry dates of lots']);
            strict_1.default.equal((await told(BUYER)).added.length, 1);
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`, [scope.tenantId, scope.environmentId, buyer]);
            strict_1.default.deepEqual((await told(BUYER)).added, []);
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=NULL
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`, [scope.tenantId, scope.environmentId, buyer]);
            for (const { id, at } of before.rows)
                await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE membership_id=$1', [id, at]);
        });
        await t.test('one held snapshot: two people keep their own answers, and a write is seen', async () => {
            const seen = await runtime.readSnapshot(async () => {
                const ask = (who) => runtime.entry.run(who, (view) => dailyStock.shown(view));
                const first = [
                    (await ask(MANAGER)).owner,
                    (await ask(BUYER)).owner,
                    (await ask(MANAGER)).owner,
                ];
                await turn('lotExpiry', false);
                return [...first, (await ask(BUYER)).added.length];
            });
            strict_1.default.deepEqual(seen, [true, false, true, 0]);
        });
        await t.test('on a page the question is no statement of its own', () => runtime.readSnapshot(() => runtime.entry.run(BUYER, async (view) => {
            // The page's first read opens its snapshot.
            await dailyStock.parts(view, company);
            const meter = new request_work_meter_js_1.RequestWorkMeter();
            await (0, request_work_meter_js_1.runWithRequestWorkMeter)(meter, () => dailyStock.shown(view));
            strict_1.default.equal(meter.counts().statements, 0);
            await (0, request_work_meter_js_1.runWithRequestWorkMeter)(meter, () => dailyStock.parts(view, company));
            strict_1.default.equal(meter.counts().statements, 1, 'the meter counts here');
        })));
    });
});
