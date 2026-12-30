"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * APP-SIZE-1, cure 2: any number of changes can be compiled one after another,
 * in parts, and the steps are kept packed. WRITTEN-AT-APPLY-1: recorded, live
 * changes are no longer among them. A stand-in for the
 * isolated worker: no compile runs here.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const root = (index) => `root-${String(index)}`;
const tip = { artifacts: [], releaseRoot: 'tip' };
/** The text of a release, different in each, that packs to nearly its size. */
const noise = (seed, bytes) => {
    let state = seed + 1;
    return Buffer.from(Array.from({ length: bytes }, () => {
        state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
        return state >>> 24;
    })).toString('base64');
};
const chainOf = (length, name = 'change') => Array.from({ length }, (_, index) => ({
    kind: `${name}-${String(index)}`,
}));
const request = (chain) => ({
    acknowledgement: {},
    base: {},
    chain,
    recorded: true,
    tip,
});
function worker({ most = Infinity, bytes = 0, fails = 'SANDBOX_TIMED_OUT', rootOf = root, } = {}) {
    const parts = [];
    const compile = (input) => {
        const from = input.startAt ?? 0;
        const to = input.chain.length;
        if (to - from > most)
            return Promise.reject(new index_js_1.SandboxFailure(fails, 'too much at once'));
        parts.push({
            from,
            to,
            preview: input.changeSetPreview === true,
            after: input.tip.releaseRoot,
        });
        return Promise.resolve({
            status: 'compiled',
            steps: input.chain.slice(from).map((_, offset) => ({
                diff: {},
                rendered: {},
                release: {
                    artifacts: [{ canonicalBytesBase64: noise(from + offset, bytes) }],
                    releaseRoot: rootOf(from + offset),
                },
            })),
        });
    };
    return { parts, compile };
}
const upTo = (length) => Array.from({ length }, (_, index) => index);
(0, node_test_1.default)('ninety changes are compiled in parts, each from the release before it, and then kept', async () => {
    const cache = (0, index_js_1.createSandboxStepCache)();
    const { parts, compile } = worker();
    const made = await (0, index_js_1.compileInSandboxWithStepCache)(request(chainOf(90)), cache, {}, compile);
    strict_1.default.ok(made.status === 'compiled');
    strict_1.default.deepEqual(made.steps.map(({ release }) => release.releaseRoot), upTo(90).map(root));
    strict_1.default.ok(parts.every(({ from, to }) => to - from <= index_js_1.SANDBOX_STEPS_PER_COMPILE));
    strict_1.default.deepEqual(parts.map(({ after }) => after), parts.map(({ from }) => (from ? root(from - 1) : 'tip')));
    strict_1.default.equal(cache.size, 90);
    const before = parts.length;
    await (0, index_js_1.compileInSandboxWithStepCache)(request(chainOf(90)), cache, {}, compile);
    strict_1.default.equal(parts.length, before, 'a kept change was compiled again');
    // WRITTEN-AT-APPLY-1: a save compiles its own change and nothing else, also
    // on a server that has kept nothing.
    await (0, index_js_1.compileInSandboxWithStepCache)({
        ...request(chainOf(91)),
        base: 'tip',
        startAt: 90,
        tip: made.steps.at(-1).release,
    }, (0, index_js_1.createSandboxStepCache)(), {}, compile);
    strict_1.default.deepEqual(parts.slice(before).map(({ from, to }) => [from, to]), [[90, 91]]);
});
(0, node_test_1.default)('a part that is too much for one compile is tried again smaller, down to one change', async () => {
    for (const fails of ['SANDBOX_TIMED_OUT', 'SANDBOX_CRASHED']) {
        const { parts, compile } = worker({ most: 3, fails });
        const replayed = await (0, index_js_1.compileInSandboxWithStepCache)(request(chainOf(20)), (0, index_js_1.createSandboxStepCache)(), {}, compile);
        strict_1.default.equal(replayed.status, 'compiled');
        strict_1.default.deepEqual(parts.flatMap(({ from, to }) => upTo(to).slice(from)), upTo(20));
    }
    await strict_1.default.rejects((0, index_js_1.compileInSandboxWithStepCache)(request(chainOf(20)), (0, index_js_1.createSandboxStepCache)(), {}, worker({ most: 0 }).compile), /too much at once/u);
});
(0, node_test_1.default)('an answer for fewer changes than asked never stands for all of them', async () => {
    const { compile } = worker();
    await strict_1.default.rejects((0, index_js_1.compileInSandboxWithStepCache)(request(chainOf(5)), (0, index_js_1.createSandboxStepCache)(), {}, async (input) => {
        const answer = await compile(input);
        return answer.status === 'compiled'
            ? { ...answer, steps: answer.steps.slice(0, -1) }
            : answer;
    }), /did not answer for every change/u);
});
(0, node_test_1.default)('the sections of a set are asked of the last change alone', async () => {
    const { parts, compile } = worker();
    await (0, index_js_1.compileInSandboxWithStepCache)({ ...request(chainOf(40)), changeSetPreview: true }, (0, index_js_1.createSandboxStepCache)(), {}, compile);
    strict_1.default.deepEqual(parts.map(({ preview }) => preview), [false, false, true]);
});
(0, node_test_1.default)('a store that is full drops what was used longest ago, and never the beginning of the design in use', async () => {
    const bytes = 4_000;
    const { parts, compile } = worker({ bytes });
    // Room for about ten steps.
    const cache = (0, index_js_1.createSandboxStepCache)(undefined, 10 * (bytes + 200));
    const replay = (name, length) => (0, index_js_1.compileInSandboxWithStepCache)(request(chainOf(length, name)), cache, {}, compile);
    await replay('older', 6);
    await replay('design', 8);
    strict_1.default.ok(cache.bytes <= cache.maximumBytes);
    let before = parts.length;
    await replay('design', 8);
    strict_1.default.equal(parts.length, before, 'the design in use was dropped');
    // More changes than fit: the first ones stay, the rest is compiled again.
    await replay('design', 14);
    strict_1.default.ok(cache.bytes <= cache.maximumBytes);
    before = parts.length;
    await replay('design', 14);
    const from = parts[before].from;
    strict_1.default.ok(from >= 8, `compiled again from change ${String(from)}`);
    // One more change on top takes no place from the beginning either.
    await (0, index_js_1.compileInSandboxWithStepCache)({ ...request(chainOf(15, 'design')), startAt: 14 }, cache, {}, compile);
    before = parts.length;
    await replay('design', 14);
    const later = parts[before].from;
    strict_1.default.ok(later >= 8, `the beginning was dropped: ${String(later)}`);
});
