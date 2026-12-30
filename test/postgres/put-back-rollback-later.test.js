"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-213 (estimate 420 s)
/**
 * RETURN-PART-2, review round 1: a change made after part returns were used is
 * rolled back as ever and keeps the setting. And the hold of a record follows
 * what is owed: goods the order never owed are held once it is raised.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const put_back_steps_js_1 = require("../helpers/put-back-steps.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('RETURN-PART-2: a later change is rolled back and keeps part returns', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('put-back-rollback-later', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'put-back-rollback-later', { hold: put_back_steps_js_1.HOLDING, member: { partReturns: true } });
        try {
            const { order, takeAll, confirmBack, part, rollback, remark, newOrder, } = await (0, put_back_steps_js_1.putBackSteps)(w);
            const seven = await newOrder('SEVEN', '7');
            const slip = await takeAll(seven.id);
            await t.test('a later change that has nothing to do with it is rolled back as before, and keeps the setting', async () => {
                await confirmBack(await part(slip, '2', false));
                await remark('Remark two');
                strict_1.default.equal(await rollback(), 'rolledBack');
                strict_1.default.deepEqual(await order(seven.id, seven.line), [
                    ...['7', '7', '2', '2', '0'],
                ]);
                await confirmBack(await part(slip, '1', true));
                strict_1.default.deepEqual(await order(seven.id, seven.line), [
                    ...['7', '7', '3', '2', '1'],
                ]);
            });
            await t.test('the hold follows: goods the order never owed are held when it is raised', async () => {
                const held = await newOrder('HELD', '7');
                const move = async (local) => w.succeeded(await w.world.invoke(`custom_repair_order_action_${local}`, {
                    recordId: held.id,
                    expectedRevision: (await w.world.read('custom_repair_order', held.id)).revision,
                }));
                const quantity = async (qty) => w.succeeded(await w.world.invoke('custom_repair_order_lines_update', {
                    recordId: held.line,
                    expectedRevision: (await w.world.read('custom_repair_order_lines', held.line)).revision,
                    patch: { [`${line_stock_world_js_1.NS}field.custom_repair_order_lines_qty`]: qty },
                }));
                const heldSlip = await takeAll(held.id);
                // TAKEN-LINE-1: no door lowers it below what is out any more. Lines
                // from before that rule stand there; the table's owner still can.
                await strict_1.default.rejects(quantity('5'), {
                    code: 'LINE_STOCK_PARTS_OUT',
                });
                const LINES = `${line_stock_world_js_1.NS}entity.custom_repair_order_lines`;
                await pool.query(`UPDATE ${w.table(LINES)} SET ${w.column(LINES, `${line_stock_world_js_1.NS}field.custom_repair_order_lines_qty`)}=5, revision=revision+1 WHERE record_id=$1`, [held.line]);
                await confirmBack(await part(heldSlip, '2', false));
                await quantity('6');
                await move('parts_used');
                const RESERVATION = `${line_stock_world_js_1.NS}entity.reservation`;
                const field = (name) => w.column(RESERVATION, `${line_stock_world_js_1.NS}field.reservation_${name}`);
                const { rows } = await pool.query(`SELECT trim_scale(${field('quantity')})::text AS quantity FROM ${w.table(RESERVATION)}
                WHERE ${field('held_for_record')} = $1 AND ${field('state')} = $2`, [held.id, `${line_stock_world_js_1.NS}option.reservation_state_active`]);
                strict_1.default.deepEqual(rows, [{ quantity: '1' }]);
            });
            const size = await pool.query('SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database');
            t.diagnostic(`databases at the end: ${size.rows[0].mb} MB`);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
