"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_v8_1 = require("node:v8");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// G18: a Customize action re-reproduces the recorded chain; the step cache
// compiles only links whose inputs it has not compiled, and returns exactly
// what the uncached worker returns.
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const authored = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, index_js_1.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application);
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const equipment = patch({
    fields: [
        { label: 'Name', required: true, type: 'text' },
        { label: 'Status', options: ['In service', 'Retired'], type: 'choice' },
    ],
    kind: 'addRecordType',
    label: 'Equipment',
});
const serial = patch({
    entity: 'northstar.app:entity.party',
    field: { label: 'Serial reference', type: 'text' },
    kind: 'addField',
    screens: 'record',
});
const lost = patch({
    enumField: 'northstar.app:field.custom_equipment_status',
    kind: 'addChoice',
    option: 'Lost',
});
function request(chain) {
    return { acknowledgement, base: authored, chain, tip };
}
function counting() {
    const calls = [];
    const compile = (input, options) => {
        calls.push(input);
        return (0, index_js_1.compileInSandbox)(input, options);
    };
    return { calls, compile };
}
(0, node_test_1.default)('a growing chain compiles only its new link and returns the uncached bytes', async () => {
    const cache = (0, index_js_1.createSandboxStepCache)();
    const worker = counting();
    const first = await (0, index_js_1.compileInSandboxWithStepCache)(request([equipment]), cache, {}, worker.compile);
    strict_1.default.equal(first.status, 'compiled');
    const grown = await (0, index_js_1.compileInSandboxWithStepCache)(request([equipment, serial, lost]), cache, {}, worker.compile);
    strict_1.default.deepEqual(worker.calls.map((call) => call.startAt ?? 0), [0, 1], 'the second call starts the worker after the cached link');
    strict_1.default.equal(worker.calls[1].tip, first.status === 'compiled' ? first.steps[0].release : undefined, 'and from the cached release, not from the tip');
    const uncached = await (0, index_js_1.compileInSandbox)(request([equipment, serial, lost]));
    assertSameBytes(grown, uncached);
    const again = await (0, index_js_1.compileInSandboxWithStepCache)(request([equipment, serial, lost]), cache, {}, worker.compile);
    strict_1.default.equal(worker.calls.length, 2, 'a fully cached chain needs no worker');
    assertSameBytes(again, uncached);
    const later = await (0, index_js_1.compileInSandboxWithStepCache)({
        ...request([equipment, serial, lost]),
        startAt: 2,
        tip: again.status === 'compiled' ? again.steps[1].release : tip,
    }, cache, {}, worker.compile);
    strict_1.default.equal(worker.calls.length, 2, 'a later start from a cached parent hits');
    assertSameBytes(later, {
        status: 'compiled',
        steps: uncached.status === 'compiled' ? uncached.steps.slice(2) : [],
    });
});
/** Each step's V8 bytes and the whole response's JSON are identical. */
function assertSameBytes(actual, expected) {
    strict_1.default.equal(actual.status, 'compiled');
    strict_1.default.equal(expected.status, 'compiled');
    if (actual.status !== 'compiled' || expected.status !== 'compiled')
        return;
    strict_1.default.equal(actual.steps.length, expected.steps.length);
    actual.steps.forEach((step, index) => {
        strict_1.default.ok(Buffer.from((0, node_v8_1.serialize)(step)).equals(Buffer.from((0, node_v8_1.serialize)(expected.steps[index]))), `step ${String(index)} is byte-identical to the uncached worker's`);
    });
    strict_1.default.equal(JSON.stringify(actual), JSON.stringify(expected));
}
const fakeStep = (index, input) => ({
    diff: { index },
    release: {
        ...tip,
        releaseRoot: `root-${String(index)}-${input.chain.length}`,
    },
    rendered: { text: String(index) },
});
function fake(status = 'compiled') {
    const calls = [];
    const compile = async (input) => {
        calls.push(input);
        if (status !== 'compiled')
            return { message: 'refused', patchIndex: input.chain.length - 1, status };
        const steps = [];
        for (let index = input.startAt ?? 0; index < input.chain.length; index += 1)
            steps.push(fakeStep(index, input));
        return { status: 'compiled', steps: steps };
    };
    return { calls, compile };
}
(0, node_test_1.default)('any change to an input the step reads misses the cache', async () => {
    const variants = [
        [
            'the parent release',
            (r) => ({ ...r, tip: { ...r.tip, releaseManifestBytesBase64: 'AA==' } }),
        ],
        ['a prefix patch', (r) => ({ ...r, chain: [serial, ...r.chain.slice(1)] })],
        [
            'the acknowledgement',
            (r) => ({
                ...r,
                acknowledgement: { ...r.acknowledgement, evaluatorBindings: [] },
            }),
        ],
        [
            'the step acknowledgement',
            (r) => ({
                ...r,
                stepAcknowledgements: [{ ...r.acknowledgement, evaluatorBindings: [] }],
            }),
        ],
        [
            'the base',
            (r) => ({ ...r, base: { ...r.base, extra: true } }),
        ],
        ['starting from the stored release', (r) => ({ ...r, base: 'tip' })],
        [
            'the origins',
            (r) => ({
                ...r,
                origins: [{ patchId: 'p', differentBase: false }],
            }),
        ],
        ['the role keys', (r) => ({ ...r, activeRoleKeys: ['clerk'] })],
        // A recorded step was asked less than a saved one (BOOKING-EDGES-1).
        ['the word “recorded”', (r) => ({ ...r, recorded: true })],
    ];
    for (const [name, change] of variants) {
        const cache = (0, index_js_1.createSandboxStepCache)();
        const worker = fake();
        const original = request([equipment, lost]);
        await (0, index_js_1.compileInSandboxWithStepCache)(original, cache, {}, worker.compile);
        await (0, index_js_1.compileInSandboxWithStepCache)(change(original), cache, {}, worker.compile);
        strict_1.default.equal(worker.calls.length, 2, `${name} must miss`);
        strict_1.default.equal(worker.calls[1].startAt ?? 0, 0, `${name} recompiles from the start`);
    }
    const limits = (0, index_js_1.createSandboxStepCache)();
    const worker = fake();
    await (0, index_js_1.compileInSandboxWithStepCache)(request([equipment]), limits, {}, worker.compile);
    await (0, index_js_1.compileInSandboxWithStepCache)(request([equipment]), limits, { heapLimitMegabytes: 256 }, worker.compile);
    strict_1.default.equal(worker.calls.length, 2, 'the sandbox limits are part of the key');
});
(0, node_test_1.default)('refusals, upgrade replays and historical compiles are never cached', async () => {
    const cache = (0, index_js_1.createSandboxStepCache)();
    const refusing = fake('rejected');
    for (let round = 0; round < 2; round += 1)
        await (0, index_js_1.compileInSandboxWithStepCache)(request([equipment]), cache, {}, refusing.compile);
    strict_1.default.equal(refusing.calls.length, 2);
    strict_1.default.equal(cache.size, 0);
    for (const extra of [{ upgradeBaseRoot: 'root' }, { historical: true }]) {
        const worker = fake();
        for (let round = 0; round < 2; round += 1)
            await (0, index_js_1.compileInSandboxWithStepCache)({ ...request([equipment]), ...extra }, cache, {}, worker.compile);
        strict_1.default.equal(worker.calls.length, 2);
        strict_1.default.equal(cache.size, 0);
    }
});
(0, node_test_1.default)('the cache is bounded and hands out frozen steps', async () => {
    const cache = (0, index_js_1.createSandboxStepCache)(2);
    const worker = fake();
    const out = await (0, index_js_1.compileInSandboxWithStepCache)(request([equipment, serial, lost]), cache, {}, worker.compile);
    strict_1.default.equal(cache.size, 2);
    strict_1.default.ok(out.status === 'compiled' && Object.isFrozen(out.steps[0].release));
    strict_1.default.throws(() => (0, index_js_1.createSandboxStepCache)(0), RangeError);
});
function patch(input) {
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(JSON.stringify(parsed));
    return parsed.patch;
}
(0, node_test_1.default)('COMPILE-PERF-3: a caller’s release is digested on every lookup; only a stored, frozen release keeps its digest', async () => {
    // A fake worker: each step's release is a fresh copy of the tip, marked
    // with its index, so no isolated compile runs.
    const fake = (input) => Promise.resolve({
        status: 'compiled',
        steps: input.chain.slice(input.startAt ?? 0).map((_, offset) => ({
            diff: {},
            release: {
                ...structuredClone(input.tip),
                releaseRoot: `step-${String((input.startAt ?? 0) + offset)}`,
            },
            rendered: {},
        })),
    });
    const calls = [];
    const counted = (input) => {
        calls.push(input);
        return fake(input);
    };
    const cache = (0, index_js_1.createSandboxStepCache)();
    const parent = structuredClone(tip);
    const ask = () => (0, index_js_1.compileInSandboxWithStepCache)({
        acknowledgement,
        base: authored,
        chain: [equipment, serial],
        tip: parent,
    }, cache, {}, counted);
    await ask();
    await ask();
    strict_1.default.equal(calls.length, 1, 'the same inputs are answered from the cache');
    // The caller changes its own (unfrozen) parent release: a different input.
    parent.releaseRoot = 'another parent';
    await ask();
    strict_1.default.equal(calls.length, 2, 'a changed parent release is a new input');
    strict_1.default.equal(calls[1].startAt, 0);
});
