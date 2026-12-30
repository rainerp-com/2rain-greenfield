"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-217 (estimate 418 s)
/**
 * DELIVER-UNIT-1 beside SERVICE-DUE-1: the check a return opens is what a unit
 * is due for, so each return waits for that unit's own key. Two lists that take
 * back the same two units in opposite order: one is done whole, the other is
 * told, and the database ends neither. One check each, counted.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const collected_unit_fixture_js_1 = require("../helpers/collected-unit-fixture.js");
const collected_unit_world_js_1 = require("../helpers/collected-unit-world.js");
const returned_unit_stocked_js_1 = require("../helpers/returned-unit-stocked.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
const ROUNDS = 6;
let opened;
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
(0, node_test_1.test)('two lists return the same two units in opposite order at once: one whole, no deadlock, one check each', async () => {
    const w = await (opened = (0, returned_unit_world_js_1.returnedUnitWorld)('collected-unit-due', (0, collected_unit_fixture_js_1.collectedUnitRelease)(true)));
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    const deadlocks = async () => (await admin.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()')).rows[0].n;
    try {
        const before = await deadlocks();
        for (let round = 0; round < ROUNDS; round += 1) {
            const a = await (0, returned_unit_stocked_js_1.stockedRental)(w, `A${String(round)}`);
            const b = await (0, returned_unit_stocked_js_1.stockedRental)(w, `B${String(round)}`);
            const lists = [
                await (0, collected_unit_world_js_1.returningJob)(w, collected_unit_fixture_js_1.SWEEP, { first: a.rental, second: b.rental }),
                await (0, collected_unit_world_js_1.returningJob)(w, collected_unit_fixture_js_1.SWEEP, { first: b.rental, second: a.rental }),
            ];
            await a.later(async () => {
                const read = [await lists[0].review(), await lists[1].review()];
                const settled = await Promise.allSettled(lists.map((list, at) => list.confirm(read[at])));
                strict_1.default.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1, JSON.stringify(settled.map((one) => 'reason' in one && String(one.reason))));
                const lost = settled.find((one) => one.status === 'rejected');
                strict_1.default.equal(lost.reason.code, 'MODULE_LINKED_STEP_REFUSED', String(lost.reason));
            });
            for (const hire of [a, b]) {
                strict_1.default.equal((await w.named(w.CHECK, hire.name)).length, 1);
                strict_1.default.deepEqual(await hire.stock(), { [hire.make.place]: 1 });
            }
        }
        // Statistics arrive a moment after the transaction.
        await admin.query('SELECT pg_stat_force_next_flush()');
        await new Promise((done) => setTimeout(done, 1_500));
        strict_1.default.equal(await deadlocks(), before, 'the database ended one of them');
    }
    finally {
        await admin.end();
    }
});
