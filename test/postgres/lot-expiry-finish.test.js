"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-634 (estimate 120 s)
/**
 * LOT-EXPIRY-1 on PostgreSQL: a finished product that is followed by lot is
 * asked for its day on the page that puts it into stock, at the same cost and
 * with the same entry as without one. A day that cannot be kept posts nothing.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const hiddenOf = (html) => Object.fromEntries([...html.matchAll(/<input type="hidden"[^>]*>/gu)].map(([input]) => {
    const read = (name) => new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
    return [read('name'), read('value').replaceAll('&quot;', '"')];
}));
(0, node_test_1.default)('LOT-EXPIRY-1 finish', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('lot-expiry-finish', async ({ connection, pool }) => {
        const w = await (0, finish_world_js_1.finishWorld)('lot-expiry-finish', connection, pool);
        try {
            const [tenantId, environmentId] = w.scope;
            const scope = { tenantId, environmentId };
            const owner = await (0, daily_stock_world_js_1.managerIsOwner)({ app: { runtime: w.runtime } }, pool, scope);
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
            const pigment = await w.item('PIGMENT');
            const paint = await w.item('PAINT', {
                tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_batch`,
            });
            await w.shelf([[pigment, '20', '10']]);
            const { dailyStock, queryGateway, operationGateway } = w.runtime;
            const { operationMediation } = w.runtime;
            const send = (recordId, fields) => w.runtime.entry.run(MANAGER, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.${finish_world_js_1.FINISHED}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${finish_world_js_1.FINISHED}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`, fields, {
                queryGateway,
                operationGateway,
                operationMediation,
                dailyStock: dailyStock,
            }));
            const open = async (name, lot) => {
                const job = await w.making(name, paint, '2', [[pigment, '2']]);
                await w.take(job.recordId);
                const id = await w.finished(job.recordId, paint, '2', {
                    serial: lot,
                });
                const { revision } = await w.world.read(finish_world_js_1.FINISHED, id);
                const page = await send(id, {
                    operationId: finish_world_js_1.IDS.finish,
                    recordId: id,
                    expectedRevision: String(revision),
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                });
                return { id, html: page.html };
            };
            const dates = async () => (await pool.query('SELECT lot,expires_on::text AS day FROM platform.stock_lot_dates ORDER BY change_no')).rows.map(({ lot, day }) => [lot, day]);
            await t.test('not added: the page asks nothing more', async () => {
                const { id, html } = await open('Batch 1', 'B-1');
                strict_1.default.match(html, /name="confirmationGrant"/u, (0, tracked_stock_world_js_1.words)(html));
                strict_1.default.doesNotMatch(html, /lotDay~/u);
                await send(id, hiddenOf(html));
                strict_1.default.deepEqual(await w.held(paint), ['2', '20.00']);
            });
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['lotExpiry']);
            strict_1.default.equal(await w.runtime.entry.run(MANAGER, (view) => dailyStock.setPart(view, {
                company: agent_world_js_1.COMPANY,
                part: 'lotExpiry',
                itemId: paint,
                on: true,
            })), null);
            await t.test('the day is asked beside the yes, and kept with the goods', async () => {
                const { id, html } = await open('Batch 2', 'b-2');
                const box = `lotDay~${paint}~B-2`;
                strict_1.default.ok(html.includes(`name="${box}"`), (0, tracked_stock_world_js_1.words)(html));
                const wrong = await send(id, {
                    ...hiddenOf(html),
                    [box]: '2048-13-01',
                });
                strict_1.default.match((0, tracked_stock_world_js_1.words)(wrong.html), /“2048-13-01” is not a day lot B-2 can be good to/u);
                strict_1.default.deepEqual(await w.held(paint), ['2', '20.00']);
                strict_1.default.deepEqual(await dates(), []);
                // The same page again, with its yes.
                await send(id, { ...hiddenOf(wrong.html), [box]: '2048-01-31' });
                strict_1.default.deepEqual(await w.held(paint), ['4', '40.00']);
                strict_1.default.deepEqual(await dates(), [['B-2', '2048-01-31']]);
                strict_1.default.deepEqual(await w.reconciled(), [
                    { difference: '0', first: null },
                ]);
            });
            await t.test('a lot that got another day while the page was open is not put into stock', async () => {
                const { id, html } = await open('Batch 3', 'B-3');
                const set = (lot, expires) => w.runtime.entry.run(MANAGER, (view) => dailyStock.setDate(view, {
                    company: agent_world_js_1.COMPANY,
                    itemId: paint,
                    lot,
                    expires,
                }));
                strict_1.default.equal(await set('B-3', '2048-05-31'), null);
                const page = await send(id, {
                    ...hiddenOf(html),
                    [`lotDay~${paint}~B-3`]: '2048-06-30',
                });
                strict_1.default.match((0, tracked_stock_world_js_1.words)(page.html), /Lot B-3 is good to 2048-05-31 already/u);
                strict_1.default.deepEqual(await w.held(paint), ['4', '40.00']);
                // The page now says the day it has and asks for none.
                strict_1.default.match(page.html, /data-arriving-lot="B-3">[^<]*is good to 2048-05-31 already/u);
                await send(id, hiddenOf(page.html));
                strict_1.default.deepEqual(await w.held(paint), ['6', '60.00']);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
