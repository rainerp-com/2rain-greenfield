"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/platform-runtime/src/index.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const root = new Uint8Array(32).fill(7);
const otherRoot = new Uint8Array(32).fill(9);
const generation = 'a1000000-0000-4000-8000-000000000001';
(0, node_test_1.default)('transition compatibility v2 adds schema/data dimensions without changing v1', () => {
    const v1 = (0, index_js_1.evaluateTransitionCompatibility)({
        compilerExactPair: true,
        compilerFactsVersion: 'northstar.compiler-transition-facts/v1',
        compilerStaticCompatibility: 'SATISFIED',
        compilerTransitionClass: 'NO_STORAGE_TRANSITION',
        executorAppliedState: 'NOT_REQUIRED',
        executorEvidenceVersion: index_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
        executorExactPair: true,
        policyVersion: index_js_1.TRANSITION_COMPATIBILITY_POLICY_VERSION,
        sourceManifestRoot: null,
        targetManifestRoot: root,
    });
    strict_1.default.equal(v1.verdict, 'ALLOW');
    strict_1.default.equal(v1.recoveryMode, 'NO_STORAGE_RECOVERY_REQUIRED');
    const v2 = (0, index_js_1.evaluateTransitionCompatibilityV2)({
        compilerExactPair: true,
        compilerFactsVersion: 'northstar.compiler-transition-facts/v1',
        compilerStaticCompatibility: 'SATISFIED',
        dataState: 'PENDING_IN_ATTEMPT',
        executorEvidenceVersion: index_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
        executorExactPair: true,
        policyVersion: index_js_1.TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
        preparedSubsetDigest: root,
        remainingPlanDigest: otherRoot,
        schemaGeneration: 1,
        schemaState: 'APPLIED',
        sourceManifestRoot: root,
        targetManifestRoot: otherRoot,
    });
    strict_1.default.equal(v2.verdict, 'ALLOW');
    strict_1.default.equal((0, index_js_1.evaluateTransitionCompatibilityV2)({
        compilerExactPair: true,
        compilerFactsVersion: 'northstar.compiler-transition-facts/v1',
        compilerStaticCompatibility: 'SATISFIED',
        dataState: 'PENDING_IN_ATTEMPT',
        executorEvidenceVersion: index_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
        executorExactPair: false,
        policyVersion: index_js_1.TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
        preparedSubsetDigest: root,
        remainingPlanDigest: otherRoot,
        schemaGeneration: 1,
        schemaState: 'APPLIED',
        sourceManifestRoot: root,
        targetManifestRoot: otherRoot,
    }).verdict, 'DENY');
    strict_1.default.throws(() => (0, index_js_1.evaluateTransitionCompatibilityV2)({
        compilerExactPair: true,
        compilerFactsVersion: 'northstar.compiler-transition-facts/v1',
        compilerStaticCompatibility: 'SATISFIED',
        dataState: 'APPLIED',
        executorEvidenceVersion: index_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
        executorExactPair: true,
        policyVersion: index_js_1.TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
        preparedSubsetDigest: new Uint8Array(31),
        remainingPlanDigest: otherRoot,
        schemaGeneration: 1,
        schemaState: 'APPLIED',
        sourceManifestRoot: root,
        targetManifestRoot: otherRoot,
    }), /preparedSubsetDigest/);
});
(0, node_test_1.default)('prepared and remaining receipts digest exact ordered element identities', () => {
    const first = (0, index_js_1.digestModuleTransitionElements)([
        {
            disposition: 'APPLIED',
            elementId: 'b',
            kind: 'createTable',
            physicalObjectName: 'b_table',
        },
        {
            disposition: 'APPLIED',
            elementId: 'a',
            kind: 'addColumn',
            physicalObjectName: 'a_column',
        },
    ]);
    const reordered = (0, index_js_1.digestModuleTransitionElements)([
        {
            disposition: 'PENDING_IN_ATTEMPT',
            elementId: 'a',
            kind: 'addColumn',
            physicalObjectName: 'a_column',
        },
        {
            disposition: 'PENDING_DEFERRED',
            elementId: 'b',
            kind: 'createTable',
            physicalObjectName: 'b_table',
        },
    ]);
    strict_1.default.deepEqual(first, reordered);
    strict_1.default.notDeepEqual(first, (0, index_js_1.digestModuleTransitionElements)([
        {
            disposition: 'APPLIED',
            elementId: 'a',
            kind: 'addColumn',
            physicalObjectName: 'different_column',
        },
    ]));
});
(0, node_test_1.default)('destructive DDL, delete-capable callbacks, and deletion grants fail closed', () => {
    for (const kind of [
        'deleteCapableRule',
        'deleteCapableTrigger',
        'dropBusinessObject',
        'onDeleteCascade',
        'removePartition',
        'truncateTable',
    ]) {
        strict_1.default.throws(() => (0, module_storage_materializer_js_1.assertNonDestructiveStorageStatements)([{ kind }]), /destructive storage operation rejected/);
    }
    strict_1.default.doesNotThrow(() => (0, module_storage_materializer_js_1.assertNonDestructiveStorageStatements)([
        { kind: 'createTable' },
        { kind: 'addColumn' },
        { kind: 'addForeignKey', onDelete: 'restrict', onUpdate: 'restrict' },
    ]));
});
(0, node_test_1.default)('retention and tenant/root governance are typed seams, never root deletion', () => {
    const expired = (0, index_js_1.evaluatePreparedCandidateRetention)({
        activeRoot: false,
        ancientRoot: false,
        expiresAt: '2026-01-01T00:00:00.000Z',
        generationId: generation,
        nonTerminalPreparation: false,
        observedAt: '2026-01-02T00:00:00.000Z',
    });
    strict_1.default.deepEqual({ action: expired.action, reason: expired.reason }, { action: 'EXPIRE_CANDIDATE', reason: 'EXPIRED' });
    const active = (0, index_js_1.evaluatePreparedCandidateRetention)({
        activeRoot: true,
        ancientRoot: false,
        expiresAt: '2026-01-01T00:00:00.000Z',
        generationId: generation,
        nonTerminalPreparation: false,
        observedAt: '2026-01-02T00:00:00.000Z',
    });
    strict_1.default.equal(active.action, 'RETAIN');
    for (const tenantLifecycle of ['SUSPENDED', 'DECOMMISSIONED']) {
        const seam = (0, index_js_1.evaluateModuleGovernanceSeam)({
            ancientRootIds: ['old-root'],
            environmentId: 'a2000000-0000-4000-8000-000000000002',
            tenantId: 'a1000000-0000-4000-8000-000000000001',
            tenantLifecycle,
        });
        strict_1.default.equal(seam.requiredAction, 'ISOLATE');
        strict_1.default.equal(seam.rootRemoval, 'FORBIDDEN_WITHOUT_GOVERNED_EXECUTION');
    }
});
(0, node_test_1.default)('materializer lock is a finite non-queueing superset of kernel ordering', () => {
    strict_1.default.equal(index_js_1.MODULE_STORAGE_MIGRATION_LOCK.key, 'north-star:platform-migrations:v1');
    strict_1.default.ok(index_js_1.MODULE_STORAGE_MIGRATION_LOCK.maximumRetries > 0);
    strict_1.default.ok(index_js_1.MODULE_STORAGE_MIGRATION_LOCK.timeoutMilliseconds <= 5_000);
    strict_1.default.match(index_js_1.MODULE_STORAGE_MIGRATION_LOCK.starvationRule, /kernel migrations.*priority/);
});
(0, node_test_1.default)('materializer runtime SQL reaches the kernel only through scoped readers', () => {
    const source = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/module-storage-materializer.ts', 'utf8');
    const migration = (0, node_fs_1.readFileSync)('db/migrations/0007_module_storage_transitions.sql', 'utf8');
    strict_1.default.doesNotMatch(source, /\b(?:FROM|JOIN)\s+platform\./i);
    strict_1.default.doesNotMatch(migration, /CREATE POLICY[^;]*\bON\s+platform\.[^;]*\bTO\s+north_star_module_materializer/i);
    strict_1.default.doesNotMatch(migration, /GRANT SELECT ON platform\.[^;]*TO north_star_module_materializer/i);
});
(0, node_test_1.default)('crash classification consumes definitive mismatches and reconciles ambiguity', () => {
    const definitive = (0, index_js_1.classifyActivationTransition)('DEFINITIVE_BLOCKING_FAILURE');
    strict_1.default.deepEqual(definitive, {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    });
    const ambiguous = (0, index_js_1.classifyActivationTransition)('AMBIGUOUS_COMMIT');
    strict_1.default.deepEqual(ambiguous, {
        approvalDisposition: 'RETAINED',
        resumable: true,
        terminal: false,
        workflowStatus: 'RECONCILING',
    });
    strict_1.default.deepEqual((0, index_js_1.decisiveActivationOutcomeDimensions)('SWAPPED'), {
        outcomeVersion: 'northstar.release-activation-outcome/v1',
        pointerOutcome: 'SWAPPED',
        terminal: false,
        verificationOutcome: 'NOT_RUN',
        workflowDisposition: 'CONSUMED',
        workflowStatus: 'RUNNING',
    });
    for (const code of [
        '08000',
        '08003',
        '08006',
        '40001',
        '40P01',
        '55P03',
        '57014',
        '57P01',
        '57P02',
        '57P03',
        '53300',
        '53400',
        'ECONNREFUSED',
        'ECONNRESET',
        'EHOSTUNREACH',
        'ENETDOWN',
        'ENETUNREACH',
        'EPIPE',
        'ETIMEDOUT',
    ]) {
        strict_1.default.equal((0, module_storage_materializer_js_1.isAmbiguousModuleStorageDatabaseError)(Object.assign(new Error('database unavailable'), { code })), true, code);
    }
    strict_1.default.equal((0, module_storage_materializer_js_1.isAmbiguousModuleStorageDatabaseError)(new Error('connection terminated unexpectedly')), true);
    strict_1.default.equal((0, module_storage_materializer_js_1.isAmbiguousModuleStorageDatabaseError)(Object.assign(new Error('constraint mismatch'), { code: '23514' })), false);
});
