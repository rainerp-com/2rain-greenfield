"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-582 (estimate 200 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, round 2: a declined approval lets go what its
 * record held, and the approved move will hold all of it again. Until that is
 * answered it is given to nobody, and the record gets no part of an arrival.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
(0, node_test_1.default)('WAITING-STOCK-1: what a declined approval lets go stays for that record', { timeout: 900_000 }, async () => {
    const start = `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_start`;
    const lines = (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`);
    const authored = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withOrderingFor)(true), {
        kind: 'changeSet',
        patches: [
            {
                kind: 'extendLifecycle',
                entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                states: [{ label: 'Working' }],
                transitions: [
                    { label: 'Start', from: 'Open', to: 'Working' },
                    { label: 'Drop', from: 'Working', to: 'Cancelled', cancels: true },
                ],
            },
            {
                kind: 'requireApproval',
                entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                action: 'Start',
                requesterMayDecide: true,
            },
            {
                kind: 'extendLifecycle',
                entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                states: [],
                transitions: [],
                stock: {
                    lines,
                    takeIn: ['Working'],
                    beforeApproval: { take: [], hold: ['Open'] },
                    waitsFrom: 'Draft',
                },
            },
        ],
    });
    await (0, postgres_js_1.withEphemeralPostgres)('waiting-stock-declined', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'waiting-stock-declined', connection, pool);
        const { bring, held } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        try {
            const pump = await w.item('PUMP');
            await bring(pump, '4');
            const k = await w.job('Asks to start', [[pump, '4']]);
            const l = await w.job('Waits', [[pump, '3']], true);
            strict_1.default.deepEqual(await held(k, l), [4, 0]);
            const as = (work) => w.runtime.entry.run(w.manager, work);
            const { revision } = await w.world.read(part_for_record_designs_js_1.JOB, k.recordId);
            const approval = await as((view) => w.runtime.recordApprovals.submit(view, start, { recordId: k.recordId, expectedRevision: revision }, agent_world_js_1.COMPANY));
            await as((view) => w.runtime.recordApprovals.decide(view, approval, 'DECLINED', 'Not yet'));
            // Its approved Start will hold all 4 again, so nobody is given them.
            strict_1.default.deepEqual(await held(k, l), [0, 0], 'what a declined approval let go was given away');
            // 5 come: K is older, but its approval answers for it, all or none.
            await bring(pump, '5');
            strict_1.default.deepEqual(await held(k, l), [0, 3], 'a record with a declined approval holds a part of what it needs');
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
