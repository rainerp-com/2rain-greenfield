"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-258 (estimate 391 s)
/**
 * RETURN-PART-2, review round 1 (defect 2): "Roll back the latest change" gives
 * a design whose returns have no lines, so a return of a part would read as the
 * whole slip. It is refused while one waits and once one is confirmed, at the
 * check and inside the switch.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const put_back_steps_js_1 = require("../helpers/put-back-steps.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('RETURN-PART-2: a change a return uses is not rolled back', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('put-back-rollback-used', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'put-back-rollback-used', {});
        try {
            const { order, takeAll, confirmBack, part, rollback, partReturns, newOrder, } = await (0, put_back_steps_js_1.putBackSteps)(w);
            const seven = await newOrder('SEVEN', '7');
            const slip = await takeAll(seven.id);
            await partReturns();
            await t.test('while a return of a part waits it is refused, with the way out: discard it', async () => {
                const waiting = await part(slip, '2', false);
                const said = await rollback();
                if (said === 'rolledBack') {
                    // What a person would have had: the draft of 2, confirmed.
                    const summary = await confirmBack(waiting);
                    strict_1.default.fail(`rolled back with a return of 2 waiting; it then reads: ${summary} ${JSON.stringify(await order(seven.id, seven.line))}`);
                }
                strict_1.default.match(said, /1 return with its own quantities waits.*Discard it, then roll back/u);
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_return_action_discard', {
                    recordId: waiting,
                    expectedRevision: (await w.world.read('custom_repair_order_lines_stock_return', waiting)).revision,
                }));
            });
            await t.test('a return of 2 of 7, confirmed after the check and before the switch: the switch itself refuses', async () => {
                let confirmed = 0;
                class ConfirmsFirst extends release_activation_service_js_1.PostgresReleaseActivationService {
                    async activate(...args) {
                        if (confirmed === 0) {
                            confirmed += 1;
                            await confirmBack(await part(slip, '2', false));
                        }
                        return super.activate(...args);
                    }
                }
                const racing = await (0, composition_root_js_1.openCustomizeService)({
                    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                    tenantSlug: 'put-back-rollback-used',
                    activationKernel: (runtimePool) => new ConfirmsFirst(runtimePool),
                });
                try {
                    strict_1.default.match(await rollback(racing.service), /1 return used it to put goods back line by line/u, 'the switch went through although a return used the change');
                    strict_1.default.equal(confirmed, 1, 'the check did not let it through after the discard');
                }
                finally {
                    await racing.close();
                }
            });
            await t.test('after 2 of 7 came back it is refused, and nothing is read otherwise', async () => {
                const before = await order(seven.id, seven.line);
                strict_1.default.deepEqual(before, ['7', '7', '2', '2', '0'], 'the whole slip reads as back');
                const status = await w.opened.service.status();
                const said = await rollback();
                strict_1.default.deepEqual(await order(seven.id, seven.line), before, 'after the rollback the whole slip reads as back');
                strict_1.default.match(said, /1 return used it to put goods back/u);
                strict_1.default.match(said, /still put a slip back whole/u);
                // The page says so instead of offering the button.
                strict_1.default.equal(status.rollbackAvailable, false);
                strict_1.default.match(String(status.rollbackRefused), /1 return used it to put goods back/u);
            });
            const size = await pool.query('SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database');
            t.diagnostic(`databases at the end: ${size.rows[0].mb} MB`);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
