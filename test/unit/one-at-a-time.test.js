"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** LINES-AT-ONCE-1: one long piece of work at a time for a host, and what a
 * card tells of a long list of differences. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const one_at_a_time_js_1 = require("../../packages/postgres-provider/src/one-at-a-time.js");
const record_with_lines_js_1 = require("../../packages/runtime/src/record-with-lines.js");
const held = () => {
    let release = () => undefined;
    const until = new Promise((resolve) => {
        release = resolve;
    });
    return { until, release: () => release() };
};
const settled = () => new Promise((resolve) => setImmediate(resolve));
(0, node_test_1.default)('one at a time, in the order they came', async () => {
    const waits = [];
    const turn = (0, one_at_a_time_js_1.oneAtATime)(9_500, (ms) => {
        waits.push(ms);
        return { over: new Promise(() => undefined), stop: () => undefined };
    });
    const first = held();
    const seen = [];
    const a = turn(async () => {
        seen.push('a');
        await first.until;
        seen.push('a ends');
        return 1;
    });
    const b = turn(() => {
        seen.push('b');
        return Promise.reject(new Error('refused'));
    });
    const c = turn(() => {
        seen.push('c');
        return Promise.resolve(3);
    });
    await settled();
    strict_1.default.deepEqual(seen, ['a']);
    first.release();
    strict_1.default.equal(await a, 1);
    // A failure is its own: the next still has its turn.
    await strict_1.default.rejects(b, /refused/u);
    strict_1.default.equal(await c, 3);
    strict_1.default.deepEqual(seen, ['a', 'a ends', 'b', 'c']);
    strict_1.default.deepEqual(waits, [9_500, 9_500]);
    strict_1.default.equal(await turn(() => Promise.resolve(4)), 4);
    strict_1.default.equal(waits.length, 2, 'nobody was before it, and it waited');
});
(0, node_test_1.default)('whose turn does not come is told so, and nothing of it began', async () => {
    const over = [held(), held()];
    let at = 0;
    const turn = (0, one_at_a_time_js_1.oneAtATime)(9_500, () => ({
        over: over[at++].until,
        stop: () => undefined,
    }));
    const first = held();
    const a = turn(() => first.until.then(() => 'a'));
    let began = false;
    const b = turn(() => {
        began = true;
        return Promise.resolve('b');
    });
    const c = turn(() => Promise.resolve('c'));
    over[0].release();
    strict_1.default.equal(await b, null);
    strict_1.default.equal(began, false);
    // The one after it still waits for the one that runs.
    let came = false;
    void c.then(() => (came = true));
    await settled();
    strict_1.default.equal(came, false);
    first.release();
    strict_1.default.equal(await a, 'a');
    strict_1.default.equal(await c, 'c');
});
(0, node_test_1.default)('every number that differs is told at once, and the rest is counted', () => {
    const one = (line, figure) => ({
        kind: 'Kites',
        line,
        column: figure ? 'Price' : 'Colour',
        given: 'a',
        ours: 'b',
        kept: 'given',
        ...(figure && { figure }),
    });
    // Twenty-seven colours, and then a price on the last line.
    const { shown, more } = (0, record_with_lines_js_1.differencesTold)([
        ...Array.from({ length: 27 }, (_, i) => one(i + 1, false)),
        one(28, true),
    ]);
    strict_1.default.equal(shown.length, 20);
    strict_1.default.match(shown.at(-1), /^Line 28 of Kites, Price/u);
    strict_1.default.equal(more.length, 8);
    strict_1.default.match(more[0], /^Line 20 of Kites, Colour/u);
    const prices = Array.from({ length: 300 }, (_, i) => one(i + 1, true));
    strict_1.default.equal((0, record_with_lines_js_1.differencesTold)(prices).shown.length, 300);
    strict_1.default.deepEqual((0, record_with_lines_js_1.differencesTold)(prices).more, []);
});
