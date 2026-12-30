export * from './module-storage-transition.js';
export const APPROVAL_CONTRACT_VERSION = 'northstar.release-approval/v1';
export const ACTIVATION_ATTEMPT_CONTRACT_VERSION = 'northstar.release-activation-attempt/v1';
export const ACTIVATION_OUTCOME_VERSION = 'northstar.release-activation-outcome/v1';
export const ACTIVATION_PHASE_RECEIPT_VERSION = 'northstar.release-activation-phase-receipt/v1';
export const ACTIVATION_HISTORY_VERSION = 'northstar.release-activation-history/v1';
export const ACTIVATION_OUTBOX_ENVELOPE_VERSION = 'northstar.release-activation-outbox/v1';
export const ACTIVATION_SWAP_RECEIPT_VERSION = 'northstar.release-activation-swap-receipt/v1';
export const ACTIVATION_VERIFICATION_RECEIPT_VERSION = 'northstar.release-activation-verification/v1';
export const ACTIVATION_RECONCILIATION_START_VERSION = 'northstar.release-activation-reconciliation-start/v1';
export const ACTIVATION_RECONCILIATION_ALARM_VERSION = 'northstar.release-activation-reconciliation-alarm/v1';
export const ACTIVATION_INVALIDATION_EVENT_VERSION = 'northstar.release-activation-invalidation/v1';
export const ACTIVATION_INVALIDATION_EVENT_CODE = 'ACTIVE_RELEASE_POINTER_CHANGED';
export const RELEASE_EXECUTOR_AUTHORITY_POLICY_VERSION = 'northstar.release-executor-authority/v1';
export const RELEASE_ACTIVATION_CONTROL_POLICY_VERSION = 'northstar.release-activation-control/v1';
export const APPROVER_AUTHORITY_POLICY_VERSION = 'northstar.release-approver-authority/v1';
export const APPROVAL_EXPIRY_POLICY_VERSION = 'northstar.release-approval-expiry/v1';
export const APPROVAL_DEFAULT_EXPIRY_MILLISECONDS = 24 * 60 * 60 * 1000;
export const APPROVAL_MAX_EXPIRY_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;
/** Greater than the bounded two-second backward wall-clock step. */
export const APPROVAL_EXPIRY_SKEW_MARGIN_MILLISECONDS = 3_000;
export const RECONCILIATION_MAX_AGE_MILLISECONDS = 5 * 60 * 1000;
export const INITIAL_ACTIVATION_BINDING_VERSION = 'northstar.initial-activation-binding/v1';
export const RELEASE_DIFF_BINDING_VERSION = 'northstar.release-diff-binding/v1';
export const TRANSITION_PREPARATION_RECEIPT_VERSION = 'northstar.transition-preparation-receipt/v1';
export const COMPILER_TRANSITION_FACTS_VERSION = 'northstar.compiler-transition-facts/v1';
export const EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION = 'northstar.executor-applied-state-evidence/v1';
export const TRANSITION_COMPATIBILITY_POLICY_VERSION = 'northstar.transition-compatibility-policy/v1';
export const ROLLOUT_CONTROL_POLICY_VERSION = 'northstar.rollout-control-deny-only/v1';
/** A reserved non-human identity for future dispatcher/reconciler mechanics. */
export const SYSTEM_EXECUTION_PRINCIPAL = Object.freeze({
    kind: 'SYSTEM',
    principalId: '00000000-0000-4000-8000-000000000001',
    version: 'northstar.system-execution-principal/v1',
});
/**
 * The versioned policy is the sole allow/deny contributor. Compiler facts and
 * executor evidence are factual inputs; neither is itself an authorization.
 */
export function evaluateTransitionCompatibility(input) {
    if (input.policyVersion !== TRANSITION_COMPATIBILITY_POLICY_VERSION ||
        input.compilerFactsVersion !== COMPILER_TRANSITION_FACTS_VERSION ||
        input.executorEvidenceVersion !== EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION) {
        throw new Error('unsupported transition compatibility contract version');
    }
    if (input.targetManifestRoot.byteLength !== 32) {
        throw new Error('target manifest root must be an exact SHA-256 digest');
    }
    if (input.sourceManifestRoot !== null &&
        input.sourceManifestRoot.byteLength !== 32) {
        throw new Error('source manifest root must be null or an exact SHA-256 digest');
    }
    const executorStateSatisfied = input.compilerTransitionClass === 'NO_STORAGE_TRANSITION'
        ? input.executorAppliedState === 'NOT_REQUIRED'
        : input.executorAppliedState === 'APPLIED';
    const verdict = input.compilerExactPair &&
        input.executorExactPair &&
        input.compilerStaticCompatibility === 'SATISFIED' &&
        executorStateSatisfied
        ? 'ALLOW'
        : 'DENY';
    const recoveryMode = input.compilerTransitionClass === 'IRREVERSIBLE'
        ? 'FORWARD_RECOVERY_ONLY'
        : input.compilerTransitionClass === 'NO_STORAGE_TRANSITION'
            ? 'NO_STORAGE_RECOVERY_REQUIRED'
            : 'REVERSIBLE';
    return Object.freeze({
        policyVersion: TRANSITION_COMPATIBILITY_POLICY_VERSION,
        recoveryMode,
        verdict,
    });
}
export const ACTIVATION_TRANSITION_CLASSIFICATIONS = Object.freeze({
    AMBIGUOUS_COMMIT: {
        approvalDisposition: 'RETAINED',
        resumable: true,
        terminal: false,
        workflowStatus: 'RECONCILING',
    },
    APPROVER_REVOCATION: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    CANCELLATION: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'CANCELLED',
    },
    DEFINITIVE_BLOCKING_FAILURE: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    EXECUTOR_UNAVAILABLE: {
        approvalDisposition: 'RETAINED',
        resumable: true,
        terminal: false,
        workflowStatus: 'RUNNING',
    },
    EXPIRED_APPROVAL: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    INFRASTRUCTURE_ERROR: {
        approvalDisposition: 'RETAINED',
        resumable: true,
        terminal: false,
        workflowStatus: 'RUNNING',
    },
    INVALID_BINDING: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    LOST_RACE: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    OBSOLETE_POLICY: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    PRE_CAS_POLICY_DENY: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    ROLLOUT_PAUSE: {
        approvalDisposition: 'RETAINED',
        resumable: true,
        terminal: false,
        workflowStatus: 'PAUSED',
    },
    STALE_POINTER: {
        approvalDisposition: 'CONSUMED',
        resumable: false,
        terminal: true,
        workflowStatus: 'FAILED',
    },
    TIMEOUT: {
        approvalDisposition: 'RETAINED',
        resumable: true,
        terminal: false,
        workflowStatus: 'RECONCILING',
    },
});
export function classifyActivationTransition(condition) {
    return ACTIVATION_TRANSITION_CLASSIFICATIONS[condition];
}
export const DECISIVE_ACTIVATION_OUTCOME_CODES = Object.freeze([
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
const TERMINAL_FAILED_NO_SWAP_OUTCOME = Object.freeze({
    outcomeVersion: ACTIVATION_OUTCOME_VERSION,
    pointerOutcome: 'NOT_SWAPPED',
    terminal: true,
    verificationOutcome: 'NOT_RUN',
    workflowDisposition: 'CONSUMED',
    workflowStatus: 'FAILED',
});
export const DECISIVE_ACTIVATION_OUTCOME_DIMENSIONS = Object.freeze({
    SWAPPED: Object.freeze({
        outcomeVersion: ACTIVATION_OUTCOME_VERSION,
        pointerOutcome: 'SWAPPED',
        terminal: false,
        verificationOutcome: 'NOT_RUN',
        workflowDisposition: 'CONSUMED',
        workflowStatus: 'RUNNING',
    }),
    STALE_POINTER: TERMINAL_FAILED_NO_SWAP_OUTCOME,
    EXPIRED_APPROVAL: TERMINAL_FAILED_NO_SWAP_OUTCOME,
    INVALID_BINDING: TERMINAL_FAILED_NO_SWAP_OUTCOME,
    LOST_RACE: TERMINAL_FAILED_NO_SWAP_OUTCOME,
    OBSOLETE_POLICY: TERMINAL_FAILED_NO_SWAP_OUTCOME,
    DEFINITIVE_BLOCKING_FAILURE: TERMINAL_FAILED_NO_SWAP_OUTCOME,
    CANCELLATION: Object.freeze({
        outcomeVersion: ACTIVATION_OUTCOME_VERSION,
        pointerOutcome: 'NOT_SWAPPED',
        terminal: true,
        verificationOutcome: 'NOT_RUN',
        workflowDisposition: 'CONSUMED',
        workflowStatus: 'CANCELLED',
    }),
    APPROVER_REVOCATION: TERMINAL_FAILED_NO_SWAP_OUTCOME,
    PRE_CAS_POLICY_DENY: TERMINAL_FAILED_NO_SWAP_OUTCOME,
});
export function decisiveActivationOutcomeDimensions(outcomeCode) {
    return DECISIVE_ACTIVATION_OUTCOME_DIMENSIONS[outcomeCode];
}
/** G1 declares no post-swap check nonblocking, so no warning verdict exists. */
export const NONBLOCKING_POST_SWAP_VERIFICATION_CHECKS = Object.freeze([]);
/**
 * P5 consumer helper. It retains only the maximum fence per stable pointer,
 * rejects duplicate/reordered delivery, and asks for an authoritative pointer
 * reread on a gap or whenever the caller reports doubt.
 */
export class ReleaseInvalidationFenceState {
    #highestFenceByPointer = new Map();
    consume(event, options = {}) {
        assertInvalidationEvent(event);
        const previous = this.#highestFenceByPointer.get(event.pointerId);
        if (previous !== undefined && event.fence <= previous) {
            return Object.freeze({
                decision: 'REJECTED_STALE_OR_DUPLICATE',
                highestFence: previous,
                requestPointerReread: Boolean(options.doubt),
            });
        }
        this.#highestFenceByPointer.set(event.pointerId, event.fence);
        const gap = previous === undefined ? event.fence !== 1 : event.fence !== previous + 1;
        const doubt = Boolean(options.doubt);
        return Object.freeze({
            decision: gap || doubt ? 'ACCEPTED_GAP_REREAD_REQUIRED' : 'ACCEPTED_CONTIGUOUS',
            highestFence: event.fence,
            requestPointerReread: gap || doubt,
        });
    }
    highestFence(pointerId) {
        return this.#highestFenceByPointer.get(pointerId) ?? null;
    }
}
/** Derived cache entries below the highest invalidated fence are discarded. */
export function shouldDiscardFenceTaggedCache(entry, highestInvalidatedFence) {
    return entry.filledAtFence < highestInvalidatedFence;
}
function assertInvalidationEvent(event) {
    if (event.schemaVersion !== ACTIVATION_INVALIDATION_EVENT_VERSION ||
        event.eventCode !== ACTIVATION_INVALIDATION_EVENT_CODE ||
        !Number.isSafeInteger(event.fence) ||
        event.fence <= 0 ||
        event.deduplicationKey.trim() === '') {
        throw new Error('invalid release activation invalidation event');
    }
}
