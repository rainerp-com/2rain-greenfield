"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-285 (estimate 107 s)
/**
 * DAILY-STEP end to end on the seeded release: the run lists due records through
 * the application's own query gateway and changes each one through its operation
 * gateway, as the schedule's robot. The due reader and the step are this test's;
 * no real kind of work exists.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const arrange_js_1 = require("../agent/arrange.js");
const daily_step_run_js_1 = require("../helpers/daily-step-run.js");
(0, node_test_1.default)('the daily run works through the application’s own gateways, in its company, once per record', async (t) => {
    await (0, daily_step_run_js_1.withDailyRunWorld)('daily-step-run', 4, async (w) => {
        const { world, admin, ann, cora, orders, probed, act, drain, start, list, rows, written, getItem, } = w;
        const scheduleId = await start(ann);
        await t.test('it lists its company’s records and changes each once, a lost answer included', async () => {
            await list(scheduleId, '2027-05-03');
            const listed = await rows(scheduleId);
            strict_1.default.deepEqual(listed.map(({ record }) => record).filter((r) => orders.includes(r)), orders);
            strict_1.default.equal(probed.otherCompany, 'SemanticQueryPolicyDeniedError', 'another company’s records are not read, so never listed');
            let lost = false;
            await strict_1.default.rejects(drain(async (view, request) => {
                const done = await act(view, request);
                if (lost)
                    return done;
                lost = true;
                throw Object.assign(new Error('read ECONNRESET'), {
                    code: 'ECONNRESET',
                });
            }), AggregateError);
            strict_1.default.equal(await written(), listed.length);
            await admin.query("UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE state='claimed'");
            strict_1.default.equal((await drain()).done, 1);
            strict_1.default.equal(await written(), listed.length, 'the receipt was found');
            strict_1.default.ok((await rows(scheduleId)).every(({ state }) => state === 'done'));
            for (const recordId of orders) {
                const order = await world.read('purchase_order', recordId);
                strict_1.default.equal(order.values[(0, arrange_js_1.f)('purchase_order_notes')], daily_step_run_js_1.NOTE);
                strict_1.default.equal(order.revision, 2);
            }
        });
        await t.test('the next day finds nothing', async () => {
            const before = (await rows(scheduleId)).length;
            await list(scheduleId, '2027-05-04');
            strict_1.default.equal((await rows(scheduleId)).length, before);
        });
        await t.test('a record of no company is read as its holder may, and never written', async () => {
            const seen = {};
            for (const [who, owner] of [
                ['ann', ann],
                ['cora', cora],
            ]) {
                await world.invoke('purchase_order_update', {
                    recordId: orders[0],
                    expectedRevision: (await world.read('purchase_order', orders[0]))
                        .revision,
                    patch: { [(0, arrange_js_1.f)('purchase_order_notes')]: `for ${who}` },
                });
                const schedule = await start(owner);
                await list(schedule, '2027-05-03');
                strict_1.default.equal((await rows(schedule)).length, 1);
                await drain(async (view) => {
                    let cost = 'nothing';
                    seen[`${who} reads`] = await (0, daily_step_run_js_1.nameOf)(getItem(view).then((result) => {
                        cost = result.records[0].withheldFieldIds?.includes((0, arrange_js_1.f)('item_standard_cost_cad'))
                            ? 'the item without its cost'
                            : 'the item with its cost';
                    }));
                    seen[`${who} is shown`] = cost;
                    seen[`${who} lists companies`] = await (0, daily_step_run_js_1.nameOf)(world.runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: (0, arrange_js_1.q)('legal_entity_list'),
                        arguments: { includeArchived: false },
                    }));
                    seen[`${who} writes`] = await (0, daily_step_run_js_1.nameOf)(act(view, {
                        operationId: (0, arrange_js_1.op)('item_update'),
                        input: {
                            recordId: (0, arrange_js_1.ids)().notebook,
                            expectedRevision: 1,
                            patch: { [(0, arrange_js_1.f)('item_name')]: 'Changed' },
                        },
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    }));
                    return { succeeded: true, result: {} };
                });
            }
            strict_1.default.deepEqual(seen, {
                'ann reads': 'SemanticQueryPolicyDeniedError',
                'ann is shown': 'nothing',
                'ann lists companies': 'SemanticQueryPolicyDeniedError',
                'ann writes': 'SemanticOperationPolicyDeniedError',
                'cora reads': 'ok',
                // The run was not given the reads of what items cost (COST-HIDDEN-1).
                'cora is shown': 'the item without its cost',
                'cora lists companies': 'SemanticQueryPolicyDeniedError',
                'cora writes': 'SemanticOperationPolicyDeniedError',
            });
            const item = await admin.query("SELECT count(*) AS n FROM platform.trust_action_invocations WHERE action_id=$1 AND outcome='SUCCEEDED' AND execution_principal_kind='AUTOMATION'", [(0, arrange_js_1.op)('item_update')]);
            strict_1.default.equal(item.rows[0].n, '0', arrange_js_1.NAMES.notebook);
        });
    });
});
