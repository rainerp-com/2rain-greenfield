"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_url_1 = require("node:url");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const script = (path) => import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)(path)).href);
const queueRef = 'refs/heads/gh-readonly-queue/main/pr-42-a';
const prRef = 'refs/pull/42/merge';
const direct = {
    select: { result: 'success', outputs: { tier: 'full', promote: 'false' } },
    promote: { result: 'skipped' },
    reachability: { result: 'success' },
};
const promoted = {
    select: { result: 'success', outputs: { tier: 'full', promote: 'true' } },
    promote: { result: 'success' },
    reachability: { result: 'skipped' },
};
(0, node_test_1.default)('the merge group event and every queue ref require full selection', async () => {
    const { isQueueRun } = await script('.github/scripts/ci-selection.mjs');
    strict_1.default.equal(isQueueRun('merge_group', prRef), true, 'merge group requires full');
    strict_1.default.equal(isQueueRun('workflow_dispatch', queueRef), true);
    strict_1.default.equal(isQueueRun('pull_request', prRef), false);
    strict_1.default.equal(isQueueRun('workflow_dispatch', 'refs/heads/gh-readonly-queue-copy/main/x'), false);
});
(0, node_test_1.default)('CI gate accepts a successful direct run or a successful non-queue promotion', async () => {
    const { passesGate } = await script('.github/scripts/ci-gate.mjs');
    for (const tier of ['quick', 'full']) {
        const select = { result: 'success', outputs: { tier, promote: 'false' } };
        strict_1.default.equal(passesGate('pull_request', prRef, { ...direct, select }), true);
    }
    strict_1.default.equal(passesGate('merge_group', queueRef, direct), true);
    strict_1.default.equal(passesGate('pull_request', prRef, promoted), true);
    const packetRef = 'refs/heads/packet/MERGE-QUEUE-1';
    strict_1.default.equal(passesGate('workflow_dispatch', packetRef, promoted), true);
    strict_1.default.equal(passesGate('pull_request', queueRef, promoted), false);
    strict_1.default.equal(passesGate('workflow_dispatch', queueRef, promoted), false);
    strict_1.default.equal(passesGate('merge_group', packetRef, promoted), false);
    for (const result of ['skipped', 'cancelled', 'failure']) {
        strict_1.default.equal(passesGate('pull_request', prRef, {
            ...direct,
            select: { ...direct.select, result },
        }), false);
        strict_1.default.equal(passesGate('pull_request', prRef, { ...promoted, promote: { result } }), false);
    }
    for (const result of ['success', 'failure', 'cancelled']) {
        strict_1.default.equal(passesGate('pull_request', prRef, { ...direct, promote: { result } }), false);
        strict_1.default.equal(passesGate('pull_request', prRef, {
            ...promoted,
            reachability: { result },
        }), false);
    }
    for (const outputs of [
        {},
        { tier: 'full' },
        { tier: 'unknown', promote: 'false' },
    ])
        strict_1.default.equal(passesGate('pull_request', prRef, {
            ...direct,
            select: { result: 'success', outputs },
        }), false);
});
(0, node_test_1.default)('CI gate refuses incomplete reachability on an unpromoted run', async () => {
    const { passesGate } = await script('.github/scripts/ci-gate.mjs');
    for (const result of ['skipped', 'cancelled', 'failure', undefined])
        strict_1.default.equal(passesGate('merge_group', queueRef, {
            ...direct,
            reachability: { result },
        }), false, `CI gate admitted ${result} reachability`);
});
(0, node_test_1.default)('CI gate refuses a quick dispatch on a queue ref', async () => {
    const { passesGate } = await script('.github/scripts/ci-gate.mjs');
    const select = {
        result: 'success',
        outputs: { tier: 'quick', promote: 'false' },
    };
    strict_1.default.equal(passesGate('workflow_dispatch', queueRef, { ...direct, select }), false, 'quick dispatch admitted on queue ref');
    strict_1.default.equal(passesGate('merge_group', prRef, { ...direct, select }), false);
});
(0, node_test_1.default)('the train overlap check includes packet parents', async () => {
    const { sharedQueueCommit } = await script('scripts/check-merge-window.mjs');
    strict_1.default.equal(sharedQueueCommit(['train', 'packet'], ['queue', 'packet']), 'packet');
    strict_1.default.equal(sharedQueueCommit(['train'], ['queue']), undefined);
    strict_1.default.equal(sharedQueueCommit(['train'], []), undefined);
});
(0, node_test_1.default)('the loader rejects two migrations with the same ordinal', async (t) => {
    const dir = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'merge-queue-migrations-'));
    t.after(() => (0, promises_1.rm)(dir, { recursive: true, force: true }));
    await (0, promises_1.writeFile)((0, node_path_1.join)(dir, '0001_first.sql'), 'SELECT 1;');
    await (0, promises_1.writeFile)((0, node_path_1.join)(dir, '0001_second.sql'), 'SELECT 2;');
    await strict_1.default.rejects((0, migrations_js_1.loadMigrations)(dir), /migration stream must be contiguous: expected 0002, found 0001_second\.sql/u, 'migration stream must be contiguous');
});
