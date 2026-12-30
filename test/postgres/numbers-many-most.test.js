"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-811 (estimate 300 s)
/**
 * NUMBERS-MANY-1: the most one press takes. 200 pieces of 1,000.01 in one
 * press, each cent accounted for; 201 are refused in words. The press and the
 * undo of all of them stay under a time a person waits for.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const finish_world_js_1 = require("../helpers/finish-world.js");
const numbers_many_world_js_1 = require("../helpers/numbers-many-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const many = (count) => (0, numbers_many_world_js_1.pieces)(...Array.from({ length: count }, (_, at) => `M-${String(at + 1).padStart(3, '0')}`));
(0, node_test_1.default)('NUMBERS-MANY-1: two hundred in one press', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('numbers-many-most', async ({ connection, pool }) => {
        const w = await (0, numbers_many_world_js_1.numbersManySteps)(await (0, finish_world_js_1.finishWorld)('numbers-many-most', connection, pool), pool);
        const timed = async (what, run) => {
            const from = node_perf_hooks_1.performance.now();
            await run();
            const seconds = (node_perf_hooks_1.performance.now() - from) / 1000;
            t.diagnostic(`${what}: ${seconds.toFixed(1)} s`);
            strict_1.default.ok(seconds < 45, `${what} took ${seconds.toFixed(1)} s`);
        };
        try {
            const cent = await w.item('CENT');
            const tag = await w.followed('TAG', 'unit');
            await w.shelf([[cent, '1', '1000.01']]);
            const job = await w.making('Job 1', tag, '201', [[cent, '1']]);
            await w.take(job.recordId);
            const over = await w.several(job.recordId, tag, many(201));
            await strict_1.default.rejects(w.putIn(over), /Put at most 200 lines into stock at once/u);
            strict_1.default.deepEqual(await w.held(tag), ['0', '0.00']);
            const most = await w.several(job.recordId, tag, many(200), '200');
            await timed('review', () => w.review(finish_world_js_1.IDS.finish, most));
            await timed('put into stock', () => w.putIn(most));
            strict_1.default.deepEqual(await w.held(tag), ['200', '1000.01']);
            const costs = Object.values(await w.costs(most)).map(Number);
            strict_1.default.deepEqual([costs[0], costs[1], costs.at(-1)], [501, 500, 500]);
            strict_1.default.equal(costs.reduce((sum, minor) => sum + minor, 0), 100_001);
            const undo = await w.pressUndo(most);
            await timed('take out again', () => w.takeOut(undo));
            strict_1.default.deepEqual(await w.held(tag), ['0', '0.00']);
            strict_1.default.deepEqual(await w.reconciled(), [
                { difference: '0', first: null },
            ]);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
