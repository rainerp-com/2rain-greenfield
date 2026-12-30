"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-567 (estimate 240 s)
/**
 * BATCH-273, joined tests on PostgreSQL: while a declined approval waits,
 * nothing that arrives is held for its record, and nobody else is given its goods. The approved move then holds
 * for every line, not only where nothing came in between.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_273_waiting_design_js_1 = require("../helpers/batch-273-waiting-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const batch_273_steps_js_1 = require("../helpers/batch-273-steps.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
(0, node_test_1.default)('BATCH-273: what comes while a declined approval waits is held by the approved move', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('batch-273-declined', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, batch_273_waiting_design_js_1.waitingAndSaved)('approval'), 'batch-273-declined', connection, pool);
    const { bring, take } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
    const { job, held } = (0, batch_273_steps_js_1.savedSteps)(w);
    const as = (work) => w.runtime.entry.run(w.manager, work);
    const answer = async (recordId, decision) => {
        const { revision } = await w.world.read(part_for_record_designs_js_1.JOB, recordId);
        const approval = await as((view) => w.runtime.recordApprovals.submit(view, batch_273_waiting_design_js_1.START, { recordId, expectedRevision: revision }, agent_world_js_1.COMPANY));
        await as((view) => w.runtime.recordApprovals.decide(view, approval, decision, 'Said'));
    };
    try {
        await t.test('goods ordered for one line arrive while a declined approval waits: the approved start holds every line', async () => {
            const [strap, bolt] = [
                await w.item('STRAP'),
                await w.item('BOLT'),
            ];
            await bring(strap, '2');
            await bring(bolt, '3');
            const j = await job('Declined', [
                [strap, '2'],
                [bolt, '3'],
            ], 'open');
            strict_1.default.deepEqual(await held(...j.lines), [2, 3]);
            await answer(j.recordId, 'DECLINED');
            strict_1.default.deepEqual(await held(...j.lines), [0, 0]);
            const next = await job('Next in line', [[strap, '4']], 'open');
            strict_1.default.deepEqual(await held(...next.lines), [2]);
            const order = await w.order('For the straps', [
                { item: strap, quantity: '2', for: j.lines[0] },
            ]);
            await w.receive(await w.arrival('Straps', order.recordId, [
                {
                    item: strap,
                    quantity: '2',
                    origin: order.lines[0],
                    cost: '2',
                },
            ]));
            strict_1.default.deepEqual(await held(...j.lines, ...next.lines), [0, 0, 2], 'goods that came while a declined approval waits were held, or went to another record');
            await answer(j.recordId, 'APPROVED');
            await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'start');
            strict_1.default.deepEqual(await held(...j.lines), [2, 3], 'the approved start did not hold for every line');
        });
        await t.test('a part cannot come back in between: its return is confirmed or discarded before the record can ask again', async () => {
            const belt = await w.item('BELT');
            await bring(belt, '2');
            const j = await job('Put back', [[belt, '2']], 'open');
            await answer(j.recordId, 'APPROVED');
            await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'start');
            const slip = await take(j.recordId);
            const { recordId } = w.succeeded(await w.press(batch_273_waiting_design_js_1.STOCK.putBackOperationId, {
                recordId: slip,
                sendAgain: true,
            }));
            await strict_1.default.rejects(w.move(part_for_record_designs_js_1.JOB, j.recordId, 'step_back'), /is waiting\. Take or discard it before this move/u);
            await w.posted(batch_273_waiting_design_js_1.STOCK.returnOperationId, recordId);
            await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'step_back');
            strict_1.default.deepEqual(await held(...j.lines), [2]);
            await answer(j.recordId, 'DECLINED');
            strict_1.default.deepEqual(await held(...j.lines), [0]);
        });
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
