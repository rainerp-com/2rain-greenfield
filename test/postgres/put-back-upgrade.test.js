"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-250 (estimate 396 s)
/**
 * RETURN-PART-2 on PostgreSQL: a design published before this packet asks
 * nothing and puts a slip back whole. Its owner's own change adds part returns;
 * what was confirmed before stays what it was, and what is still out can then
 * come back in part. (A repair order is a test case only.)
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const HOST = (0, line_stock_fixture_js_1.ent)('repair_order');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${line_stock_world_js_1.NS}operation.custom_repair_order_lines_stock_return_put_back`;
const rejected = async (promise) => {
    try {
        const r = (await promise);
        return `not refused: ${String(r.outcome)}`;
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)}`;
    }
};
(0, node_test_1.default)('RETURN-PART-2: a published design puts back parts only once its owner chose it', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('put-back-upgrade', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'put-back-upgrade', {
            hold: {
                on: [(0, line_stock_fixture_js_1.op)('repair_order_action_parts_used')],
                releaseOn: [
                    (0, line_stock_fixture_js_1.op)('repair_order_action_cancel'),
                    (0, line_stock_fixture_js_1.op)('repair_order_action_invoice'),
                    (0, line_stock_fixture_js_1.op)('repair_order_action_reopen'),
                ],
            },
        });
        try {
            const kit = await w.stockItem('KIT-1', '40');
            const gateway = () => w.app.runtime.queryGateway;
            const figures = (recordId) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, line_stock_position_read_js_1.lineStockPositionRead)(gateway())(view, agent_world_js_1.COMPANY, {
                entityId: HOST,
                recordId,
            }));
            const slipFigures = (recordId) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, line_stock_position_read_js_1.slipStockPositionRead)(gateway())(view, agent_world_js_1.COMPANY, {
                entityId: line_stock_world_js_1.SLIP,
                recordId,
            }));
            const row = (all, lineId) => {
                const [table] = all;
                strict_1.default.ok(table?.status === 'ready', JSON.stringify(all));
                const l = table.lines.find((line) => line.lineId === lineId);
                return [l.ordered, l.taken, l.putBack, l.notAgain ?? '0', l.owed];
            };
            const slipRow = async (slipId) => {
                const slip = await slipFigures(slipId);
                strict_1.default.ok(slip?.status === 'ready', JSON.stringify(slip));
                return slip.lines.map((l) => [l.taken, l.putBack, l.stillOut]);
            };
            const slipLineIds = async (slipId) => {
                const slip = await slipFigures(slipId);
                strict_1.default.ok(slip?.status === 'ready');
                return slip.lines.map((l) => l.lineId);
            };
            const takeAll = async (recordId) => {
                w.succeeded(await w.take(recordId));
                const slip = (await w.slips(recordId)).find((s) => s.state.endsWith('_ready'));
                w.succeeded(await w.post(await w.review(slip.id)));
                return slip.id;
            };
            const draftBack = (recordId, input = {}, idempotencyKey = (0, node_crypto_1.randomUUID)()) => w.world.invoke(PUT_BACK, { recordId, ...input }, { idempotencyKey });
            const confirmBack = async (returnId) => {
                const reviewed = await w.review(returnId, RETURN);
                w.succeeded(await w.post(reviewed, RETURN));
                return reviewed.review.summary;
            };
            // ---- a design published before this packet
            const old = await w.order('OLD-1', [
                { description: 'Kits', qty: '4', item: kit },
            ]);
            const oldSlip = await takeAll(old.recordId);
            const older = await w.order('OLD-2', [
                { description: 'Kits', qty: '5', item: kit },
            ]);
            const openSlip = await takeAll(older.recordId);
            await t.test('a published design puts a slip back whole until its owner changes it', async () => {
                const [line] = await slipLineIds(oldSlip);
                for (const input of [
                    { quantities: [{ lineId: line, quantity: '1' }] },
                    { sendAgain: false },
                    { place: w.van },
                ])
                    strict_1.default.match(await rejected(draftBack(oldSlip, input)), /key outside its compiled contract/u, 'a design changed without its owner');
                const back = w.succeeded(await draftBack(oldSlip));
                await confirmBack(back.recordId);
                strict_1.default.deepEqual(row(await figures(old.recordId), old.lineIds[0]), ['4', '4', '4', '0', '4']);
            });
            await w.ship((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { partReturns: true }));
            await w.reloadPlan();
            await t.test('after the change, what came back whole stays back and what was out comes back in part', async () => {
                strict_1.default.deepEqual(await slipRow(oldSlip), [['4', '4', '0']]);
                strict_1.default.match(await rejected(draftBack(oldSlip, { sendAgain: true })), /already been put back/u);
                strict_1.default.deepEqual(await slipRow(openSlip), [['5', '0', '5']]);
                const [line] = await slipLineIds(openSlip);
                const back = w.succeeded(await draftBack(openSlip, {
                    quantities: [{ lineId: line, quantity: '2' }],
                    sendAgain: true,
                }));
                await confirmBack(back.recordId);
                strict_1.default.deepEqual(await slipRow(openSlip), [['5', '2', '3']]);
                strict_1.default.deepEqual(row(await figures(older.recordId), older.lineIds[0]), ['5', '5', '2', '0', '2']);
            });
            await t.test('the hold is as it was: what comes back to the shelf is held for the order again, what is set aside never is', async () => {
                const held = await w.order('HOLD-1', [
                    { description: 'Kits', qty: '6', item: kit },
                ]);
                w.succeeded(await w.world.invoke('custom_repair_order_action_parts_used', {
                    recordId: held.recordId,
                    expectedRevision: 1,
                }));
                const RESERVATION = `${line_stock_world_js_1.NS}entity.reservation`;
                const field = (name) => w.column(RESERVATION, `${line_stock_world_js_1.NS}field.reservation_${name}`);
                const live = async () => (await pool.query(`SELECT trim_scale(sum(${field('quantity')}))::text AS quantity, ${field('location_id')} AS location
                     FROM ${w.table(RESERVATION)}
                    WHERE ${field('held_for_record')} = $1 AND ${field('state')} = $2
                    GROUP BY 2`, [held.recordId, `${line_stock_world_js_1.NS}option.reservation_state_active`])).rows;
                strict_1.default.deepEqual(await live(), [
                    { quantity: '6', location: w.van },
                ]);
                const slip = await takeAll(held.recordId);
                strict_1.default.deepEqual(await live(), []);
                const bay = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('location_create', {
                    recordId: bay,
                    values: {
                        [`${line_stock_world_js_1.NS}field.location_code`]: 'BAY',
                        [`${line_stock_world_js_1.NS}field.location_name`]: 'Damaged bay',
                        [`${line_stock_world_js_1.NS}field.location_type`]: `${line_stock_world_js_1.NS}option.warehouse`,
                        [`${line_stock_world_js_1.NS}field.location_status`]: `${line_stock_world_js_1.NS}option.location_status_damaged`,
                    },
                    relations: {},
                }));
                const [line] = await slipLineIds(slip);
                const back = async (quantity, more) => {
                    const drafted = w.succeeded(await draftBack(slip, {
                        quantities: [{ lineId: line, quantity }],
                        ...more,
                    }));
                    await confirmBack(drafted.recordId);
                };
                await back('1', { sendAgain: true, place: bay });
                strict_1.default.deepEqual(await live(), [], 'goods set aside were held for the order');
                await back('2', { sendAgain: false });
                strict_1.default.deepEqual(await live(), [{ quantity: '1', location: w.van }], 'only what the order still needs is held again');
            });
            const size = await pool.query('SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database');
            t.diagnostic(`databases at the end: ${size.rows[0].mb} MB`);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
