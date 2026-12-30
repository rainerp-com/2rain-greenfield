"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITTEN-AT-APPLY-1, test (b): the changes of the combined rental, repair
 * and distribution design and the seven of a named approver, as in
 * `stored-start-chains.test.ts`; and the compiled release both ways.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const sandbox_chain_js_1 = require("../../packages/customization/src/sandbox-chain.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const stored_start_js_1 = require("../helpers/stored-start.js");
const authoredPath = 'apps/web/release/app.authored.json';
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const read = (path) => JSON.parse((0, node_fs_1.readFileSync)(`test/fixtures/${path}`, 'utf8'));
const combined = read('compile-perf/combined-rental-distribution.chain.json')
    .chain;
const approver = read('stored-reads/recorded-approver.json').changes.map(({ change }) => change);
// Of its 63 changes, four touch a built-in order or bill.
for (const [name, chain, count] of [
    ['the combined design of the speed tests', combined, 59],
    ['a named approver', approver, approver.length],
])
    (0, node_test_1.default)(`${name}: every change gives the same design from the stored release as from the replayed chain`, () => {
        const taken = (0, stored_start_js_1.takenBy)(base, (0, stored_start_js_1.recordedChanges)(chain));
        strict_1.default.equal(taken.length, count);
        strict_1.default.ok(count > 1);
        (0, stored_start_js_1.assertSameBothWays)(name, base, taken);
    });
(0, node_test_1.default)('the release compiled from the stored one has the root of the replayed chain', () => {
    const chain = (0, stored_start_js_1.recordedChanges)(approver);
    const request = {
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain,
        recorded: true,
        tip: (0, index_js_1.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application),
    };
    const isolated = {
        kind: 'processIsolatedCompile',
        heapLimitBytes: 1024 * 1024 * 1024,
        wallClockLimitMilliseconds: 90_000,
    };
    const replayed = (0, sandbox_chain_js_1.compileChain)(request, isolated);
    strict_1.default.ok(replayed.status === 'compiled', JSON.stringify(replayed));
    const roots = replayed.steps.map(({ release }) => release.releaseRoot);
    // The first from the shipped release, the last from the one before it.
    for (const index of [0, chain.length - 1]) {
        const next = (0, sandbox_chain_js_1.compileChain)({
            ...request,
            base: 'tip',
            chain: chain.slice(0, index + 1),
            startAt: index,
            ...(index > 0 && { tip: replayed.steps[index - 1].release }),
        }, isolated);
        strict_1.default.ok(next.status === 'compiled', JSON.stringify(next));
        strict_1.default.deepEqual(next.steps.map(({ release }) => release.releaseRoot), [roots[index]]);
    }
});
