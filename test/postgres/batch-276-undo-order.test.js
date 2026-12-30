"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-659 (estimate 170 s)
/**
 * BATCH-276, START-UNDO-1 beside ORDERED-PARTS-1: one press on a job orders its
 * parts, and the page counts them as ordered; one yes takes the order back, and
 * "Ordered cost" is what it was. By hand:
 *
 * | step                                      | posted | ordered | together |
 * | 10 at 12.00 ordered by hand               |   0.00 |  120.00 |   120.00 |
 * | the press: 2 at 40.00 and 3 at 5.50       |   0.00 |  216.50 |   216.50 |
 * | the undo                                  |   0.00 |  120.00 |   120.00 |
 * | pressed again and sent; the undo refused  |   0.00 |  216.50 |   216.50 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const undo_orders_design_js_1 = require("../helpers/undo-orders-design.js");
(0, node_test_1.default)('the undo of a press that ordered parts puts what is ordered back', { timeout: 900_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('batch-276-undo-order', async ({ connection, pool }) => {
    const base = (0, undo_orders_design_js_1.undoOrdersBase)();
    const w = await (0, part_for_record_world_js_1.partForRecordService)(base, (0, undo_orders_design_js_1.undoOrdersChange)(base), 'batch-276-undo-order', connection, pool);
    try {
        await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        const gateway = w.runtime.operationGateway;
        const mediation = w.runtime.operationMediation;
        /** Posted, ordered and together, as the page of the job says them. */
        const figures = async (job) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${ordered_cost_designs_js_1.JOB}_detail`);
            url.searchParams.set('record', job);
            url.searchParams.set(`${agent_world_js_1.NS}:parameter.${ordered_cost_designs_js_1.JOB}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const html = await (await fetch(url, w.manager)).text();
            const said = (0, record_part_pages_js_1.orderedText)(html);
            strict_1.default.ok(said, 'the page says nothing of what is ordered');
            return /CAD (\S+) (\S+) (\S+)/u.exec(said)?.slice(1);
        };
        const orders = w.table((0, part_for_record_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER));
        /** The orders the press made for this job, the latest first. */
        const made = async (job) => (await pool.query(`SELECT record_id::text AS id FROM ${orders.name}
                  WHERE ${orders.link((0, part_for_record_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_job`))} = $1
                  ORDER BY age(xmin)`, [job])).rows.map(({ id }) => id);
        const state = async (order) => String((await w.world.read(ordered_cost_designs_js_1.ORDER, order)).values[`${agent_world_js_1.NS}:derived_state_field.machine.${ordered_cost_designs_js_1.ORDER}`]).split(`${ordered_cost_designs_js_1.ORDER}_`)[1];
        const revision = async (job) => (await w.world.read(ordered_cost_designs_js_1.JOB, job)).revision;
        const pressed = async (job) => w.succeeded(await w.press(undo_orders_design_js_1.PRESS, {
            recordId: job,
            expectedRevision: await revision(job),
        }));
        /** Read, reason and yes; what it answers, or why not. */
        const undo = (job) => w.runtime.entry.run(w.manager, async (view) => {
            const expectedRevision = await revision(job);
            const shown = await gateway.previewTaskStep(view, undo_orders_design_js_1.UNDO, {
                recordId: job,
                expectedRevision,
                company: agent_world_js_1.COMPANY,
            });
            if (shown?.kind !== 'preview')
                return String(shown?.message);
            const input = {
                recordId: job,
                expectedRevision,
                arguments: { reason: 'the wrong shop' },
                read: String(shown.carries?.read),
            };
            const done = await gateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: undo_orders_design_js_1.UNDO,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: mediation.issueOrdinaryGrant(view, undo_orders_design_js_1.UNDO, input),
            }, mediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done.capabilityResult.notes?.join(' ');
        });
        const service = (sku) => w.item(sku, {
            inventory_policy: `${agent_world_js_1.NS}:option.item_inventory_policy_non_stocked`,
        });
        const [shaft, seal] = [await service('SHAFT'), await service('SEAL')];
        const { recordId: job } = await w.world.create(ordered_cost_designs_js_1.JOB, { name: 'Pump house', currency: 'CAD' }, { customer: w.customer, location: w.main, shop: w.supplier });
        const lines = [];
        for (const [k, [product, needed, rate, amount]] of [
            [shaft, '2', '40', '80'],
            [seal, '3', '5.5', '16.5'],
        ].entries())
            lines.push((await w.world.create(`${ordered_cost_designs_js_1.JOB}_lines`, {
                line_number: String(k + 1),
                description: 'Part',
                needed,
                unit: 'EA',
                rate,
                amount,
            }, { parent: job, product })).recordId);
        await w.move(ordered_cost_designs_js_1.JOB, job, 'open');
        await w.order('By hand', [
            { item: shaft, quantity: '10', rate: '12', for: lines[0] },
        ]);
        await t.test('120.00 ordered; with the press 216.50; undone 120.00', async () => {
            strict_1.default.deepEqual(await figures(job), [
                '0.00',
                '120.00',
                '120.00',
            ]);
            await pressed(job);
            strict_1.default.deepEqual(await figures(job), ['0.00', '216.50', '216.50'], 'what the press ordered does not count');
            const [order] = await made(job);
            const { rows } = await pool.query(`SELECT count(*)::text AS n FROM ${w.table((0, part_for_record_designs_js_1.entity)(`${ordered_cost_designs_js_1.ORDER}_lines`)).name}
                  WHERE ${w.table((0, part_for_record_designs_js_1.entity)(`${ordered_cost_designs_js_1.ORDER}_lines`)).link((0, part_for_record_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_lines_parent`))} = $1
                    AND ${w.table((0, part_for_record_designs_js_1.entity)(`${ordered_cost_designs_js_1.ORDER}_lines`)).link((0, part_for_record_designs_js_1.relation)(ordered_cost_designs_js_1.FOR_JOB))} = ANY($2::uuid[])`, [order, lines]);
            strict_1.default.equal(rows[0].n, '2', 'a line is ordered for no line');
            strict_1.default.equal(await undo(job), 'Undone: 1 record is called off.');
            strict_1.default.equal(await state(order), 'cancelled');
            strict_1.default.deepEqual(await figures(job), ['0.00', '120.00', '120.00'], 'an order that was called off still counts');
        });
        await t.test('pressed again and sent to the shop: refused, and 216.50 stays', async () => {
            await pressed(job);
            const [order] = await made(job);
            strict_1.default.equal(await state(order), 'draft');
            await w.move(ordered_cost_designs_js_1.ORDER, order, 'open');
            strict_1.default.deepEqual(await figures(job), [
                '0.00',
                '216.50',
                '216.50',
            ]);
            strict_1.default.match(await undo(job).then(String), /something has happened with what this press made, so none of it is taken back\. .*was moved on since\./u);
            strict_1.default.equal(await state(order), 'open');
            strict_1.default.deepEqual(await figures(job), [
                '0.00',
                '216.50',
                '216.50',
            ]);
        });
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
