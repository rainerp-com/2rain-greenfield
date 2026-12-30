"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const release_activation_js_1 = require("../../packages/platform-runtime/src/release-activation.js");
const read = (path) => (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8');
(0, node_test_1.default)('P4b exposes one attempt-only activation kernel with its reconciler', () => {
    const contracts = read('packages/platform-runtime/src/release-activation.ts');
    const approvalService = read('packages/postgres-provider/src/release-approval-service.ts');
    const activationService = read('packages/postgres-provider/src/release-activation-service.ts');
    const manifest = JSON.parse(read('packages/postgres-provider/package.json'));
    const command = contracts.match(/export interface ActivateReleaseCommand \{([\s\S]*?)\n\}/)?.[1];
    strict_1.default.ok(command);
    const commandShape = command.replaceAll(/\/\*[\s\S]*?\*\//g, '');
    strict_1.default.doesNotMatch(commandShape, /tenantId|environmentId|pointerId|releaseId|expectedFence|manifestRoot|Digest|policyVersion|authority|verdict/i);
    strict_1.default.match(commandShape, /activationAttemptId: MintedUuid/);
    strict_1.default.equal(manifest.exports['./release-activation-service'], './src/release-activation-service.ts');
    strict_1.default.equal(manifest.exports['./release-approval-service'], './src/release-approval-service.ts');
    strict_1.default.deepEqual(Object.keys(manifest.exports).filter((key) => /activat|rollback|reconcil|compare|cas/i.test(key)), ['./release-activation-service']);
    strict_1.default.match(approvalService, /async createApproval\(/);
    strict_1.default.match(activationService, /async activate\(/);
    strict_1.default.match(activationService, /async reconcileActivation\(/);
    strict_1.default.match(activationService, /async cancelActivation\(/);
    strict_1.default.match(activationService, /async verifyActivation\(/);
    strict_1.default.match(activationService, /readInvalidationEvent\(/);
    strict_1.default.match(activationService, /loadAttemptRecord/);
    strict_1.default.match(activationService, /loadSwapReceipt/);
    strict_1.default.match(activationService, /insertCommittedSwapFacts/);
    strict_1.default.doesNotMatch(activationService, /rollbackRelease|dispatchActivation/);
});
(0, node_test_1.default)('initial activation is a separate null-base contract and policy verdict', () => {
    const contracts = read('packages/platform-runtime/src/release-activation.ts');
    const compilerProtocol = read('packages/compiler/src/protocol.ts');
    const initial = contracts.match(/export interface InitialActivationBinding \{([\s\S]*?)\n\}/)?.[1];
    strict_1.default.ok(initial);
    strict_1.default.match(initial, /sourceManifestRoot: null/);
    strict_1.default.match(initial, /sourceReleaseId: null/);
    strict_1.default.match(initial, /releaseDiffVersion: null/);
    strict_1.default.match(initial, /releaseDiffAlgorithmVersion: null/);
    strict_1.default.match(compilerProtocol, /interface ReleaseDiffEnvelope[\s\S]*fromManifestRoot: string/);
    const digest = new Uint8Array(32);
    const allowed = (0, release_activation_js_1.evaluateTransitionCompatibility)({
        compilerExactPair: true,
        compilerFactsVersion: release_activation_js_1.COMPILER_TRANSITION_FACTS_VERSION,
        compilerStaticCompatibility: 'SATISFIED',
        compilerTransitionClass: 'NO_STORAGE_TRANSITION',
        executorAppliedState: 'NOT_REQUIRED',
        executorEvidenceVersion: release_activation_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
        executorExactPair: true,
        policyVersion: release_activation_js_1.TRANSITION_COMPATIBILITY_POLICY_VERSION,
        sourceManifestRoot: null,
        targetManifestRoot: digest,
    });
    strict_1.default.deepEqual(allowed, {
        policyVersion: release_activation_js_1.TRANSITION_COMPATIBILITY_POLICY_VERSION,
        recoveryMode: 'NO_STORAGE_RECOVERY_REQUIRED',
        verdict: 'ALLOW',
    });
    const noOpIsNotSufficient = (0, release_activation_js_1.evaluateTransitionCompatibility)({
        compilerExactPair: true,
        compilerFactsVersion: release_activation_js_1.COMPILER_TRANSITION_FACTS_VERSION,
        compilerStaticCompatibility: 'SATISFIED',
        compilerTransitionClass: 'NO_STORAGE_TRANSITION',
        executorAppliedState: 'UNKNOWN',
        executorEvidenceVersion: release_activation_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
        executorExactPair: true,
        policyVersion: release_activation_js_1.TRANSITION_COMPATIBILITY_POLICY_VERSION,
        sourceManifestRoot: null,
        targetManifestRoot: digest,
    });
    strict_1.default.equal(noOpIsNotSufficient.verdict, 'DENY');
    const irreversibleCanBeCompatible = (0, release_activation_js_1.evaluateTransitionCompatibility)({
        compilerExactPair: true,
        compilerFactsVersion: release_activation_js_1.COMPILER_TRANSITION_FACTS_VERSION,
        compilerStaticCompatibility: 'SATISFIED',
        compilerTransitionClass: 'IRREVERSIBLE',
        executorAppliedState: 'APPLIED',
        executorEvidenceVersion: release_activation_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
        executorExactPair: true,
        policyVersion: release_activation_js_1.TRANSITION_COMPATIBILITY_POLICY_VERSION,
        sourceManifestRoot: digest,
        targetManifestRoot: digest,
    });
    strict_1.default.deepEqual(irreversibleCanBeCompatible, {
        policyVersion: release_activation_js_1.TRANSITION_COMPATIBILITY_POLICY_VERSION,
        recoveryMode: 'FORWARD_RECOVERY_ONLY',
        verdict: 'ALLOW',
    });
});
(0, node_test_1.default)('transition classification is exhaustive and keeps outcome dimensions orthogonal', () => {
    strict_1.default.equal(Object.keys(release_activation_js_1.ACTIVATION_TRANSITION_CLASSIFICATIONS).length, 14);
    for (const condition of [
        'STALE_POINTER',
        'EXPIRED_APPROVAL',
        'INVALID_BINDING',
        'LOST_RACE',
        'OBSOLETE_POLICY',
        'DEFINITIVE_BLOCKING_FAILURE',
        'CANCELLATION',
        'APPROVER_REVOCATION',
        'PRE_CAS_POLICY_DENY',
    ]) {
        strict_1.default.deepEqual((0, release_activation_js_1.classifyActivationTransition)(condition), {
            approvalDisposition: 'CONSUMED',
            resumable: false,
            terminal: true,
            workflowStatus: condition === 'CANCELLATION' ? 'CANCELLED' : 'FAILED',
        });
    }
    for (const condition of [
        'INFRASTRUCTURE_ERROR',
        'TIMEOUT',
        'AMBIGUOUS_COMMIT',
        'EXECUTOR_UNAVAILABLE',
        'ROLLOUT_PAUSE',
    ]) {
        const classification = (0, release_activation_js_1.classifyActivationTransition)(condition);
        strict_1.default.equal(classification.approvalDisposition, 'RETAINED');
        strict_1.default.equal(classification.resumable, true);
        strict_1.default.equal(classification.terminal, false);
    }
    strict_1.default.equal((0, release_activation_js_1.classifyActivationTransition)('ROLLOUT_PAUSE').workflowStatus, 'PAUSED');
    strict_1.default.deepEqual(release_activation_js_1.DECISIVE_ACTIVATION_OUTCOME_CODES, [
        'SWAPPED',
        'STALE_POINTER',
        'EXPIRED_APPROVAL',
        'INVALID_BINDING',
        'LOST_RACE',
        'OBSOLETE_POLICY',
        'DEFINITIVE_BLOCKING_FAILURE',
        'CANCELLATION',
        'APPROVER_REVOCATION',
        'PRE_CAS_POLICY_DENY',
    ]);
    strict_1.default.deepEqual((0, release_activation_js_1.decisiveActivationOutcomeDimensions)('SWAPPED'), {
        outcomeVersion: 'northstar.release-activation-outcome/v1',
        pointerOutcome: 'SWAPPED',
        terminal: false,
        verificationOutcome: 'NOT_RUN',
        workflowDisposition: 'CONSUMED',
        workflowStatus: 'RUNNING',
    });
    strict_1.default.deepEqual((0, release_activation_js_1.decisiveActivationOutcomeDimensions)('CANCELLATION'), {
        outcomeVersion: 'northstar.release-activation-outcome/v1',
        pointerOutcome: 'NOT_SWAPPED',
        terminal: true,
        verificationOutcome: 'NOT_RUN',
        workflowDisposition: 'CONSUMED',
        workflowStatus: 'CANCELLED',
    });
    for (const outcomeCode of release_activation_js_1.DECISIVE_ACTIVATION_OUTCOME_CODES.filter((code) => code !== 'SWAPPED' && code !== 'CANCELLATION')) {
        strict_1.default.deepEqual((0, release_activation_js_1.decisiveActivationOutcomeDimensions)(outcomeCode), {
            outcomeVersion: 'northstar.release-activation-outcome/v1',
            pointerOutcome: 'NOT_SWAPPED',
            terminal: true,
            verificationOutcome: 'NOT_RUN',
            workflowDisposition: 'CONSUMED',
            workflowStatus: 'FAILED',
        });
    }
    for (const resumableCondition of [
        'INFRASTRUCTURE_ERROR',
        'TIMEOUT',
        'AMBIGUOUS_COMMIT',
        'EXECUTOR_UNAVAILABLE',
        'ROLLOUT_PAUSE',
    ]) {
        strict_1.default.equal(release_activation_js_1.DECISIVE_ACTIVATION_OUTCOME_CODES.includes(resumableCondition), false);
    }
    const contracts = read('packages/platform-runtime/src/release-activation.ts');
    strict_1.default.match(contracts, /type PointerOutcome =[\s\S]*'SWAPPED_THEN_SUPERSEDED'/);
    strict_1.default.match(contracts, /type VerificationOutcome =/);
    strict_1.default.match(contracts, /type WorkflowDisposition =/);
    strict_1.default.match(contracts, /SYSTEM_EXECUTION_PRINCIPAL/);
    strict_1.default.match(contracts, /DenyOnlyRolloutControlResult/);
    strict_1.default.match(contracts, /ReleaseActivationOutboxEnvelope/);
});
(0, node_test_1.default)('P5 invalidation consumer is monotonic and cache fill remains fence-tagged', () => {
    const state = new release_activation_js_1.ReleaseInvalidationFenceState();
    const pointerId = 'aa000000-0000-4000-8000-000000000001';
    const baseEvent = {
        activationAttemptId: 'aa000000-0000-4000-8000-000000000002',
        deduplicationKey: 'activation:1',
        environmentId: 'aa000000-0000-4000-8000-000000000003',
        eventCode: release_activation_js_1.ACTIVATION_INVALIDATION_EVENT_CODE,
        fence: 1,
        historyId: 'aa000000-0000-4000-8000-000000000004',
        newReleaseId: 'aa000000-0000-4000-8000-000000000005',
        oldReleaseId: null,
        outboxId: 'aa000000-0000-4000-8000-000000000006',
        pointerId,
        schemaVersion: release_activation_js_1.ACTIVATION_INVALIDATION_EVENT_VERSION,
        tenantId: 'aa000000-0000-4000-8000-000000000007',
    };
    strict_1.default.deepEqual(state.consume(baseEvent), {
        decision: 'ACCEPTED_CONTIGUOUS',
        highestFence: 1,
        requestPointerReread: false,
    });
    strict_1.default.deepEqual(state.consume(baseEvent), {
        decision: 'REJECTED_STALE_OR_DUPLICATE',
        highestFence: 1,
        requestPointerReread: false,
    });
    strict_1.default.deepEqual(state.consume({
        ...baseEvent,
        deduplicationKey: 'activation:3',
        fence: 3,
    }), {
        decision: 'ACCEPTED_GAP_REREAD_REQUIRED',
        highestFence: 3,
        requestPointerReread: true,
    });
    strict_1.default.deepEqual(state.consume({ ...baseEvent, deduplicationKey: 'activation:2', fence: 2 }, { doubt: true }), {
        decision: 'REJECTED_STALE_OR_DUPLICATE',
        highestFence: 3,
        requestPointerReread: true,
    });
    strict_1.default.equal((0, release_activation_js_1.shouldDiscardFenceTaggedCache)({ filledAtFence: 2, pointerId }, 3), true);
    strict_1.default.equal((0, release_activation_js_1.shouldDiscardFenceTaggedCache)({ filledAtFence: 3, pointerId }, 3), false);
});
(0, node_test_1.default)('raw pointer mutation is confined to the trusted kernel and migration privilege', () => {
    const providerDirectory = (0, node_path_1.resolve)('packages/postgres-provider/src');
    const providerFiles = (0, node_fs_1.readdirSync)(providerDirectory).filter((name) => name.endsWith('.ts'));
    const activationService = read('packages/postgres-provider/src/release-activation-service.ts');
    const otherProductionSources = providerFiles
        .filter((name) => name !== 'release-activation-service.ts')
        .filter((name) => name.endsWith('.ts'))
        .map((name) => read(`packages/postgres-provider/src/${name}`))
        .join('\n');
    strict_1.default.doesNotMatch(otherProductionSources, /(?:UPDATE|DELETE\s+FROM|INSERT\s+INTO)\s+platform\.active_release_pointers/i);
    strict_1.default.equal([
        ...activationService.matchAll(/UPDATE\s+platform\.active_release_pointers/g),
    ].length, 1);
    strict_1.default.doesNotMatch(activationService, /(?:DELETE\s+FROM|INSERT\s+INTO)\s+platform\.active_release_pointers/i);
    const substrate = read('db/migrations/0004_release_activation_contracts.sql');
    const kernel = read('db/migrations/0005_release_activation_kernel.sql');
    strict_1.default.match(substrate, /CREATE TRIGGER active_release_pointer_exact_swap/);
    strict_1.default.match(substrate, /NEW\.fence IS DISTINCT FROM OLD\.fence \+ 1/);
    strict_1.default.doesNotMatch(substrate, /UPDATE\s+platform\.active_release_pointers/i);
    strict_1.default.match(kernel, /GRANT UPDATE ON platform\.active_release_pointers TO north_star_runtime/);
    strict_1.default.match(kernel, /release_activation_swap_receipts/);
    strict_1.default.match(kernel, /lock_release_activation_authority_epoch/);
    strict_1.default.match(kernel, /clock_timestamp\(\)/);
    strict_1.default.match(kernel, /release_executor_authority_events/);
    strict_1.default.match(kernel, /release_activation_verification_receipts/);
    strict_1.default.match(kernel, /release_activation_reconciliation_starts/);
    strict_1.default.match(kernel, /release_activation_reconciliation_alarms/);
    strict_1.default.doesNotMatch(kernel, /GRANT EXECUTE ON FUNCTION platform\.set_release_(?:approver_eligibility|executor_authority|activation_control)/);
});
