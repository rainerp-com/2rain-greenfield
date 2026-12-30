"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SAMPLE = exports.SEED = void 0;
// postgres-suite: postgres-705 (estimate 400 s)
/**
 * PAIRS-1, step 3: 42 of the 45 pairs of ten actions that touch money, stock
 * or bookings, drawn by weight with a fixed seed. On one order each pair is
 * pressed one after the other; the figures are exactly what the two add, to
 * the cent and the piece, and both are taken back until nothing is left.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const part_pairs_world_js_1 = require("../helpers/part-pairs-world.js");
const part_pairs_run_js_1 = require("../helpers/part-pairs-run.js");
exports.SEED = 264;
exports.SAMPLE = 42;
const WEIGHT = { money: 3, stock: 3, booking: 2, record: 1 };
const weightOf = (action) => action.touches.reduce((sum, one) => sum + WEIGHT[one], 0);
/** Weighted, without putting back; the seed also says who comes first. */
function drawn(actions) {
    const next = (0, part_pairs_run_js_1.seededNumbers)(exports.SEED);
    const left = actions.flatMap((a, i) => actions.slice(i + 1).map((b) => ({ a, b, w: weightOf(a) * weightOf(b) })));
    const out = [];
    while (out.length < exports.SAMPLE && left.length) {
        let at = next() * left.reduce((sum, { w }) => sum + w, 0);
        const found = left.findIndex(({ w }) => (at -= w) < 0);
        const [{ a, b }] = left.splice(found, 1);
        out.push(next() < 0.5 ? [a, b] : [b, a]);
    }
    return out;
}
(0, node_test_1.default)('two parts pressed on one order add up, and are taken back', async (t) => {
    const w = await (0, part_pairs_world_js_1.partPairsWorld)('part-pairs');
    const pairs = drawn(w.actions);
    strict_1.default.equal(pairs.length, exports.SAMPLE);
    strict_1.default.deepEqual([...new Set(pairs.flat().map(({ id }) => id))].sort(), w.actions.map(({ id }) => id).sort(), 'every action is in the sample');
    for (const [first, second] of pairs)
        await t.test(`${first.id}, then ${second.id}`, async () => {
            const on = await w.start();
            const before = await w.figures(on);
            await first.press(on);
            await second.press(on);
            strict_1.default.deepEqual(await w.figures(on), (0, part_pairs_world_js_1.plus)((0, part_pairs_world_js_1.plus)(before, first.adds), second.adds), 'the two together are not what each adds alone');
            await second.undo(on);
            await first.undo(on);
            strict_1.default.deepEqual(await w.figures(on), before, 'something is left behind');
        });
    const { rows } = await w.admin.query('SELECT pg_database_size(current_database())::text AS size');
    t.diagnostic(`database bytes at the end: ${rows[0].size}`);
});
