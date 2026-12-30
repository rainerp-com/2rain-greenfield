"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-678 (estimate 150 s)
/**
 * LINK-SET-LATER S3, B2: goods are given back by quantity. Of 12 pieces that
 * went out 5 come back: 7 still stand on the record. With the 7 back as well,
 * nothing does.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const link_rests_js_1 = require("../../packages/postgres-provider/src/link-rests.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const goods_marks_world_js_1 = require("../helpers/goods-marks-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('12 out and 5 back leaves 7', { timeout: 600_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('link-later-goods', async ({ connection, pool }) => {
    const w = await (0, goods_marks_world_js_1.goodsMarksWorld)('link-later-goods', connection, pool);
    // As the server itself signs in.
    const login = new pg_1.Pool({ ...connection, user: 'north_star_runtime' });
    try {
        const pump = await w.item('PUMP');
        await w.shelfAt(w.main, [[pump, '12', '40']]);
        const job = await w.jobFor('Sale', null, [[pump, '12']]);
        const stands = (recordId = job) => w.runtime.entry.run(w.manager, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(login, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (db) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(db, async () => {
            const { rests } = await (0, link_rests_js_1.linkRestsNow)(db, w.storage, view, view, {
                entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                recordId,
                company: agent_world_js_1.COMPANY,
                values: {},
            }, ['stock'], { relationId: goods_marks_world_js_1.JOB_SHOP, targetEntityId: goods_marks_world_js_1.SHOP, now: null });
            return rests.map(({ how }) => how);
        })));
        strict_1.default.deepEqual(await stands(), []);
        const slip = await w.takeSlip(job);
        strict_1.default.deepEqual(await stands(), ['waiting']);
        await w.confirmTake(slip);
        strict_1.default.deepEqual(await stands(), ['taken']);
        await w.partBack(slip, '5');
        strict_1.default.deepEqual(await stands(), ['taken'], '7 pieces are forgotten');
        await w.partBack(slip, '7');
        strict_1.default.deepEqual(await stands(), []);
        // Stock that came in for a line is kept for it until it is let go.
        const hose = await w.item('HOSE');
        const waits = await w.job('Waits', [[hose, '4']]);
        const bought = await w.order('For it', [
            { item: hose, quantity: '4', for: waits.lines[0] },
        ]);
        await w.receive(await w.arrival('Truck', bought.recordId, [
            { item: hose, quantity: '4', origin: bought.lines[0], cost: '12' },
        ]));
        strict_1.default.deepEqual(await stands(waits.recordId), ['kept']);
        strict_1.default.equal(await w.letGo(waits.lines[0]), 1);
        strict_1.default.deepEqual(await stands(waits.recordId), []);
    }
    finally {
        await login.end();
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
