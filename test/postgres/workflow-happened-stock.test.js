"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-139 (estimate 484 s)
/**
 * HAPPENED-1 (i) on PostgreSQL: a slip confirmed as Taken starts one run and a
 * follow-up record appears; preparing or discarding a slip starts nothing.
 * Then the same by clicking in a real browser.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)('taking parts from stock starts an automation that makes one follow-up', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-happened-stock', async ({ connection, pool }) => {
        const { w, desk, close } = await (0, happened_world_js_1.happenedStockWorld)(connection, pool, 'workflow-happened-stock');
        const taken = async (name) => {
            const { recordId } = await w.order(name, [
                { description: 'Hose', qty: '1', item: w.item },
            ]);
            w.succeeded(await w.take(recordId));
            const [slip] = await w.slips(recordId);
            return slip.id;
        };
        try {
            const reads = await desk.automate({
                workflowId: 'parts-taken',
                trigger: {
                    kind: 'recordTransitioned',
                    triggerVersion: 'v1',
                    recordTypeId: line_stock_world_js_1.SLIP,
                    fromStateId: line_stock_world_js_1.STATE.ready,
                    toStateId: line_stock_world_js_1.STATE.taken,
                },
                name: 'Order the part again',
                key: 'recordId',
            });
            strict_1.default.match(reads, /moves from “Ready” to “Taken” starts it\./u, 'the approver is not told that taking parts starts it');
            await t.test('a part is taken and one follow-up appears; preparing or discarding starts none', async () => {
                const dropped = await taken('RP-1');
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_action_discard', { recordId: dropped, expectedRevision: 2 }));
                const slip = await taken('RP-2');
                await desk.work();
                strict_1.default.deepEqual([await desk.runs(dropped), await desk.runs(slip)], [[], []], 'a slip that is only ready started a run');
                const posted = await w.post(await w.review(slip));
                strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
                await desk.work();
                await desk.work();
                strict_1.default.deepEqual(await desk.runs(slip), [['parts-taken', 'COMPLETED', agent_world_js_1.COMPANY]], 'taking the part did not start exactly one run');
                strict_1.default.deepEqual(await desk.followUps(), [[slip, agent_world_js_1.COMPANY]]);
            });
            await t.test('putting the part back is recorded as Returned, once, in its company', async () => {
                const slip = await taken('RP-3');
                w.succeeded(await w.post(await w.review(slip)));
                const back = w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_draft_put_back', { recordId: slip }));
                const confirm = (0, line_stock_fixture_js_1.op)('repair_order_lines_stock_return_put_back');
                w.succeeded(await w.post(await w.review(back.recordId, confirm), confirm));
                const { rows } = await pool.query(`SELECT from_state, to_state, company_id
                   FROM platform.record_creation_occurrences
                  WHERE record_id=$1 AND kind='transitioned' ORDER BY to_state`, [back.recordId]);
                const state = (name) => `northstar.app:state.custom_repair_order_lines_stock_return_${name}`;
                strict_1.default.deepEqual(rows, [
                    {
                        from_state: state('draft'),
                        to_state: state('ready'),
                        company_id: agent_world_js_1.COMPANY,
                    },
                    {
                        from_state: state('ready'),
                        to_state: state('returned'),
                        company_id: agent_world_js_1.COMPANY,
                    },
                ]);
                await desk.work();
                strict_1.default.deepEqual(await desk.runs(back.recordId), []);
            });
            await t.test('by clicking: a part is taken for a job, and a follow-up is on the list', async () => {
                const { recordId } = await w.order('RP-CLICK', [
                    { description: 'Hose', qty: '1', item: w.item },
                ]);
                const { o, close: shut } = await (0, happened_world_js_1.clicksOn)(w.app.baseUrl);
                try {
                    await o.home();
                    await o.sidebar('Repair order');
                    await o.open('RP-CLICK');
                    await (0, three_in_one_js_1.task)(o, 'Take parts from stock');
                    const [slip] = await w.slips(recordId);
                    await o.press('Open parts slip');
                    await o.press('Take from stock');
                    await o.press('Confirm Take from stock');
                    strict_1.default.match(await o.text(), /Take from stock complete\./u);
                    await desk.work();
                    await o.home();
                    await o.sidebar('Follow up');
                    strict_1.default.equal(await (0, happened_world_js_1.listed)(o), (await desk.followUps()).length, 'the follow-up is not on the list once for each part taken');
                    strict_1.default.deepEqual((await desk.followUps()).map(([id]) => id).includes(slip.id), true);
                    o.assertClean('while parts are taken');
                }
                catch (error) {
                    error.message +=
                        '\n' +
                            o.trace().slice(-8).join('\n') +
                            '\n' +
                            (await o.text());
                    throw error;
                }
                finally {
                    await shut();
                }
            });
            const { rows } = await pool.query('SELECT pg_database_size(current_database())::text AS size');
            t.diagnostic('database bytes at the end: ' + rows[0].size);
        }
        finally {
            await close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
