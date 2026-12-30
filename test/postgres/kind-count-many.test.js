"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-721 (estimate 240 s)
/**
 * KIND-COUNT-1: a count has no limit of its own. Four hundred machines of one
 * kind, three hundred asked for on one line; and forty machines with three
 * hundred places asked for in a chain of days. The answer is exact, and it
 * comes while a person waits for a page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const MANY = 400;
/** What a person waits for at most, on a slow machine. */
const PATIENCE = 6_000;
const timed = async (what, run) => {
    const from = performance.now();
    const answer = await run();
    const took = performance.now() - from;
    console.log(`# ${what}: ${took.toFixed(0)} ms`);
    strict_1.default.ok(took < PATIENCE, `${what} took ${took.toFixed(0)} ms`);
    return answer;
};
const day = (n) => `${new Date(Date.UTC(2027, 7, 1 + n)).toISOString().slice(0, 10)}T09:00`;
async function machines(w, y, kind, many) {
    const names = Array.from({ length: many }, (_, k) => `M-${String(k + 1)}`);
    while (names.length) {
        const some = await Promise.all(names.splice(0, 6).map((n) => y.pump(n)));
        for (const one of some)
            strict_1.default.equal(await y.belongs('add', kind, one), 'succeeded');
    }
}
(0, node_test_1.default)('hundreds of one kind', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kind-count-many', (0, kind_count_steps_js_1.KIND_STEPS)('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await (0, kind_count_world_js_1.kindYard)(w, '', { stocked: '500' });
    await t.test('forty machines, three hundred places', async () => {
        const chain = await w.create(several_units_js_1.KIND, { name: 'Chain' });
        await machines(w, y, chain, 40);
        // Sixty lines of five, each for three days, a new two every day: at most
        // six run on one day, so thirty of forty are taken.
        for (let k = 0; k < 60; k += 1) {
            const [from, to] = [day(Math.floor(k / 2)), day(Math.floor(k / 2) + 3)];
            const { asks } = await y.lineOf(`C${String(k)}`, from, to);
            strict_1.default.equal(await asks.hold('5', from, to, chain), 'succeeded');
        }
        const mid = [day(10), day(11)];
        strict_1.default.equal(await timed('chain free', () => y.free(...mid, chain)), 10);
        const { asks } = await y.lineOf('Last', ...mid);
        strict_1.default.match(await timed('chain refused', () => asks.hold('11', ...mid, chain)), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await timed('chain hold', () => asks.hold('10', ...mid, chain)), 'succeeded');
        strict_1.default.equal(await y.free(...mid, chain), 0);
    });
    await t.test('four hundred, three hundred asked for', async () => {
        const panels = await w.create(several_units_js_1.KIND, { name: 'Panels' });
        await machines(w, y, panels, MANY);
        strict_1.default.equal(await timed('free', () => y.free(kind_count_world_js_1.FROM, kind_count_world_js_1.TO, panels)), MANY);
        const [one, two] = [await y.lineOf('Alder'), await y.lineOf('Birk')];
        const ask = (count, line = one) => line.asks.hold(count, kind_count_world_js_1.FROM, kind_count_world_js_1.TO, panels);
        strict_1.default.equal(await timed('hold 300', () => ask('300')), 'succeeded');
        strict_1.default.equal(await timed('confirm', () => one.asks.confirm()), 'succeeded');
        strict_1.default.equal(await timed('100 left', () => y.free(kind_count_world_js_1.FROM, kind_count_world_js_1.TO, panels)), 100);
        strict_1.default.match(await ask('101', two), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await ask('100', two), 'succeeded');
        strict_1.default.equal(await y.free(kind_count_world_js_1.FROM, kind_count_world_js_1.TO, panels), 0);
        strict_1.default.equal(await timed('short', () => y.short(panels)), null);
    });
}));
