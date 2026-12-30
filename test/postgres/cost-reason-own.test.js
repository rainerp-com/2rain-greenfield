"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-700 (estimate 120 s)
/**
 * BUILT-IN-OUT-1 on PostgreSQL: what goods cost comes from a company's own
 * arrivals now. Who may not read those is told that costs are the reason, when
 * goods go out and when they come back, and is sent to a role that can do it,
 * never to their own (LOST-UNIT-2 said it of the retired receipts only).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const own_stock_world_js_1 = require("../helpers/own-stock-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
const OWN = 'local-demo-manager';
const COSTS = /you may not see costs, so you cannot confirm this\./u;
(0, node_test_1.default)('who may not see costs is told so, and which role can do it', async (t) => {
    await (0, own_stock_world_js_1.withOwnStock)('cost-reason-own', (0, own_stock_world_js_1.ownStockDesign)(), async (w) => {
        const item = await w.item('CR-1');
        await w.arrives(item, [[null, '10', '7.77']]);
        const job = await w.job('Job 1', [[item, '4']]);
        const taken = await w.takeSlip(job.recordId);
        await w.confirmTake(taken);
        const back = w.succeeded(await w.press(STOCK.putBackOperationId, { recordId: taken })).recordId;
        const next = await w.job('Job 2', [[item, '2']]);
        const slip = await w.takeSlip(next.recordId);
        const without = async (right, run) => {
            const set = (value) => w.pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=${value}
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.role_key='local-demo-manager' AND g.permission_id=$1`, [`${part_for_record_designs_js_1.ns}permission.${right}`]);
            strict_1.default.equal((await set('clock_timestamp()')).rowCount, 1, right);
            try {
                await run();
            }
            finally {
                await set('NULL');
            }
        };
        const refusal = async (operationId, id) => w.post(operationId, id).then(({ outcome }) => outcome, (error) => (0, plain_refusals_js_1.plainRefusalSentence)(error) ?? String(error));
        const roles = (operationId) => w.runtime.entry.run(w.manager, (view) => w.runtime.pressTold.rolesFor(view, agent_world_js_1.COMPANY, [operationId]));
        for (const [what, operationId, id] of [
            ['goods that come back', STOCK.returnOperationId, back],
            ['goods that go out', STOCK.issueOperationId, slip],
        ])
            await t.test(what, async () => {
                const all = await roles(operationId);
                strict_1.default.ok(all.includes(OWN) && all.length > 1, all.join(', '));
                for (const part of ['', '_lines'])
                    await without(`${part_for_record_designs_js_1.ARRIVAL}${part}_read`, async () => {
                        const said = await refusal(operationId, id);
                        strict_1.default.match(said, COSTS);
                        strict_1.default.doesNotMatch(said, /7\.77/u);
                        strict_1.default.deepEqual(await roles(operationId), all.filter((role) => role !== OWN));
                    });
                // Another right that is missing is not called a cost.
                await without('location_read', async () => {
                    strict_1.default.doesNotMatch(await refusal(operationId, id), COSTS);
                });
                strict_1.default.equal(await refusal(operationId, id), 'succeeded');
            });
    });
});
