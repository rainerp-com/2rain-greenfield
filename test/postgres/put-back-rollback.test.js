"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-411 (estimate 304 s)
/**
 * RETURN-PART-2, review round 1 (defect 2): before any return used it, a change
 * to part returns is rolled back, and whole returns stay what they were.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const put_back_steps_js_1 = require("../helpers/put-back-steps.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('RETURN-PART-2: a change to part returns is rolled back while no return uses it', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('put-back-rollback', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'put-back-rollback', {});
        try {
            const { order, takeAll, confirmBack, draftBack, rollback, partReturns, newOrder, } = await (0, put_back_steps_js_1.putBackSteps)(w);
            const whole = await newOrder('WHOLE', '4');
            await confirmBack(await draftBack(await takeAll(whole.id)));
            const seven = await newOrder('SEVEN', '7');
            await takeAll(seven.id);
            await t.test('before any such return it works, and whole returns stay whole', async () => {
                strict_1.default.deepEqual(await order(whole.id, whole.line), [
                    ...['4', '4', '4', '0', '4'],
                ]);
                await partReturns();
                strict_1.default.equal(await rollback(), 'rolledBack');
                strict_1.default.deepEqual(await order(whole.id, whole.line), [
                    ...['4', '4', '4', '0', '4'],
                ]);
                strict_1.default.deepEqual(await order(seven.id, seven.line), [
                    ...['7', '7', '0', '0', '0'],
                ]);
            });
            const size = await pool.query('SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database');
            t.diagnostic(`databases at the end: ${size.rows[0].mb} MB`);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
