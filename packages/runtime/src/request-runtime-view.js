import { recordWriterHost } from './record-writer-host.js';
import { AGENT_READER_MAXIMUM, MODEL_READER_MAXIMUM, OPERATION_READER_MAXIMUM, QUERY_READER_MAXIMUM, SURFACE_READER_MAXIMUM, } from '../../canonical-model/src/reader-rungs.js';
import { CONNECTOR_FAMILY } from '@north-star/canonical-model';
import { assertTrustedRequestContext, AuthenticatedRequestEntryAdapter, standingAuthorityOf, } from './request-context.js';
import { DOCUMENTS_PROJECTION_FAMILY } from '../../canonical-model/src/documents.js';
import { WORKFLOW_PROJECTION_FAMILY, WORKFLOW_RUNTIME_CAPABILITY, } from '../../canonical-model/src/workflows.js';
export const REQUEST_RUNTIME_VIEW_VERSION = 'northstar.request-runtime-view/v1';
export const PINNED_RUNTIME_CONTEXT_VERSION = 'northstar.pinned-runtime-context/v1';
export const PIN_VALIDATION_RESULT_VERSION = 'northstar.pin-validation-result/v1';
export const CURRENT_POLICY_DECISION_VERSION = 'northstar.current-policy-decision/v1';
export const LEGAL_ENTITY_READ_SCOPE_VERSION = 'northstar.legal-entity-read-scope/v1';
const LEGAL_ENTITY_READ_SCOPE_POLICY_INPUT_VERSION = 'northstar.legal-entity-read-scope-policy-input/v1';
export const LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID = 'northstar.runtime:permission.legal-entity-read-scope';
export const REQUEST_RUNTIME_PROJECTION_FAMILIES = Object.freeze({
    agent: 'northstar.compiler:projection-family.agent-discovery',
    catalog: 'northstar.compiler:projection-family.semantic-model',
    operation: 'northstar.compiler:projection-family.operation-catalog',
    query: 'northstar.compiler:projection-family.query-catalog',
    surface: 'northstar.compiler:projection-family.surface-manifest',
});
export const REQUEST_RUNTIME_FORMULA_RULE_FAMILY = 'northstar.compiler:projection-family.formula-rule';
/**
 * What THIS runtime can actually serve, per capability.
 *
 * **INDEPENDENT OF PAYLOAD-SCHEMA SUPPORT BY CONSTRUCTION, and that independence
 * is the whole point of the table.** A registry derived from the supported
 * payload-schema versions would restate what the parser already accepts: green
 * forever, unable to refuse anything, which is precisely the failure the version
 * floor exists to avoid. The two answer different questions -- the payload
 * schema asks *can I parse these bytes*, the capability asks *may I serve what
 * they mean*.
 *
 * **What would have to change for the two to disagree, written down so a later
 * reader can check it rather than trust it.** They disagree whenever a
 * projection changes meaning without changing payload shape, or changes shape in
 * a way an older parser still accepts. Both have already happened on the surface
 * family:
 *
 *   - floor 1 -> 2: `navigation` is ADDITIVE, so a v0 payload parser still
 *     parsed the bytes -- and silently reconstructed unreachable overflow, a
 *     WRONG render rather than a parse failure.
 *   - floor 2 -> 3: `fields` is likewise additive and parses fine when ignored,
 *     but a reader that drops it renders declared enums, dates and booleans as
 *     bare text boxes.
 *
 * In both cases payload-schema support said yes while capability support had to
 * say no. That is why this table is AUTHORED, not derived.
 *
 * `maximumSupportedVersion` is the HIGHEST floor this runtime can honour. A
 * projection demanding more is refused; one demanding less is served, because a
 * floor is a minimum and support is cumulative.
 *
 * **KEYED BY FAMILY, AND THE PAIR IS THE UNIT — corrected on round-2 review.**
 * The first version of this table keyed on `capabilityId` alone, and the
 * comparison never saw the family. That let a projection **borrow another
 * family's capability**: a surface manifest declaring
 * `northstar.runtime:capability.semantic-model` at floor 1 is self-consistent,
 * survives admission (which only checks the reference and manifest agree with
 * *each other*), finds a known id in this table, and is served -- while the
 * surface floor it actually owed was never compared. A future surface shape
 * needing floor 4 could reach a floor-3 reader that way.
 *
 * The compiler already binds the pair (`runtimeCapabilities` in
 * `packages/compiler/src/projections.ts`). Nothing downstream did. **A
 * capability id is meaningless without the family that must carry it**, so the
 * two are declared together here and compared together below.
 */
export const SUPPORTED_RUNTIME_CAPABILITIES = Object.freeze({
    [CONNECTOR_FAMILY]: Object.freeze({
        capabilityId: 'northstar.runtime:capability.connector',
        maximumSupportedVersion: 1,
    }),
    [WORKFLOW_PROJECTION_FAMILY]: {
        capabilityId: WORKFLOW_RUNTIME_CAPABILITY,
        maximumSupportedVersion: 1,
    },
    [DOCUMENTS_PROJECTION_FAMILY]: Object.freeze({
        capabilityId: 'northstar.runtime:capability.documents',
        maximumSupportedVersion: 1,
    }),
    [REQUEST_RUNTIME_PROJECTION_FAMILIES.agent]: {
        capabilityId: 'northstar.runtime:capability.agent-discovery',
        // HOT-FILES-1: the highest rung in AGENT_READER_RUNGS (reader-rungs.ts); a new
        // rung is registered there, never written here.
        maximumSupportedVersion: AGENT_READER_MAXIMUM,
    },
    [REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog]: {
        capabilityId: 'northstar.runtime:capability.semantic-model',
        maximumSupportedVersion: MODEL_READER_MAXIMUM,
    },
    [REQUEST_RUNTIME_PROJECTION_FAMILIES.operation]: {
        capabilityId: 'northstar.runtime:capability.operation-catalog',
        // HOT-FILES-1: the highest rung in OPERATION_READER_RUNGS (reader-rungs.ts); a new
        // rung is registered there, never written here.
        maximumSupportedVersion: OPERATION_READER_MAXIMUM,
    },
    [REQUEST_RUNTIME_FORMULA_RULE_FAMILY]: {
        capabilityId: 'northstar.runtime:capability.formula-rule',
        maximumSupportedVersion: 1,
    },
    [REQUEST_RUNTIME_PROJECTION_FAMILIES.query]: {
        capabilityId: 'northstar.runtime:capability.query-catalog',
        // HOT-FILES-1: the highest rung in QUERY_READER_RUNGS (reader-rungs.ts); a new
        // rung is registered there, never written here.
        maximumSupportedVersion: QUERY_READER_MAXIMUM,
    },
    [REQUEST_RUNTIME_PROJECTION_FAMILIES.surface]: {
        capabilityId: 'northstar.runtime:capability.surface-manifest',
        // HOT-FILES-1: the highest rung in SURFACE_READER_RUNGS (reader-rungs.ts); a new
        // rung is registered there, never written here.
        maximumSupportedVersion: SURFACE_READER_MAXIMUM,
    },
});
/**
 * `null` when this runtime may serve the projection; otherwise a reason naming
 * the family, the capability and BOTH versions, so an operator learns what is
 * missing rather than only that something is wrong.
 *
 * **Takes the FAMILY, not just the requirement — corrected on round-2 review.**
 * Three refusals, in the order they can be established:
 *
 *   1. the family is unknown to this runtime;
 *   2. the family is known but the projection declares a DIFFERENT family's
 *      capability id -- the borrowed-capability bypass;
 *   3. the family and capability match and the demanded floor is too high.
 *
 * (2) is the one the first version could not see. It fails closed in every
 * direction: an unknown family, a mismatched pair, and a non-integer floor are
 * all refusals, because treating any of them as permitted is how a projection
 * serves itself into a reader that cannot honour it.
 */
export function unsupportedRuntimeCapability(familyId, requirement, 
// A SEAM, taking the registry as a parameter rather than closing over it, and
// the repository has already paid for this lesson: `adoption-selector-seam`
// records five rounds establishing that "only a seam that takes the choice as
// a parameter can observe the CHOICE." A comparison that could only ever be
// called against the live table would be untestable in the one direction that
// matters -- a supported version LOWER than the demanded floor -- because the
// live table is, by construction, high enough to serve what ships.
supported = SUPPORTED_RUNTIME_CAPABILITIES) {
    const entry = Object.hasOwn(supported, familyId)
        ? supported[familyId]
        : undefined;
    if (entry === undefined) {
        return `projection family is unknown to this runtime: ${familyId}`;
    }
    if (requirement.capabilityId !== entry.capabilityId) {
        return `projection family ${familyId} must declare ${entry.capabilityId} and declares ${requirement.capabilityId}`;
    }
    if (!Number.isSafeInteger(requirement.minimumVersion)) {
        return `runtime capability floor is not a safe integer: ${requirement.capabilityId}`;
    }
    if (requirement.minimumVersion > entry.maximumSupportedVersion) {
        return `runtime capability ${requirement.capabilityId} requires version ${String(requirement.minimumVersion)} and this runtime supports ${String(entry.maximumSupportedVersion)}`;
    }
    return null;
}
/**
 * Provider load refusals that the runtime entry boundary can preserve for its
 * transport consumers. The runtime owns this vocabulary: consumers must not
 * import a concrete persistence provider merely to distinguish an identified
 * refusal from an unavailable loader.
 */
export const REQUEST_RUNTIME_VIEW_REFUSAL_CODES = Object.freeze({
    ACTIVE_POINTER_MISSING: true,
    ACTIVE_RELEASE_NOT_ADMITTED: true,
    ACTIVE_RELEASE_NOT_VISIBLE: true,
    INVALIDATION_AHEAD_OF_AUTHORITY: true,
    INVALIDATION_CONTEXT_MISMATCH: true,
    MALFORMED_RELEASE: true,
    MALFORMED_REQUIRED_PROJECTION: true,
    NULL_ACTIVE_RELEASE: true,
    PIN_CONTEXT_MISMATCH: true,
    POINTER_CHANGED_DURING_LOAD: true,
    POINTER_IDENTITY_CHANGED: true,
    REQUEST_CONTEXT_MISMATCH: true,
    REQUIRED_PROJECTION_DUPLICATE: true,
    REQUIRED_PROJECTION_MISSING: true,
    UNSUPPORTED_RUNTIME_CAPABILITY: true,
});
/** The provider-neutral refusal exposed by authenticated runtime entry. */
export class RequestRuntimeViewRefusalError extends Error {
    code;
    name = 'RequestRuntimeViewRefusalError';
    constructor(code) {
        super(`request runtime view load refused: ${code}`);
        this.code = code;
    }
}
const issuedViews = new WeakSet();
const issuedViewContexts = new WeakMap();
const issuedPolicySubjects = new WeakMap();
const issuedPolicyDecisionRequests = new WeakMap();
/**
 * BATCH-249G: one gateway invocation's live permission read (the ruling on
 * S1: LIVE means read from the database after this invocation began and
 * outside the page's snapshot, not one transaction per decision). The gateway
 * opens one per invocation and hands it, explicitly, to the decisions it takes
 * before its door; `door()` ends it. Nothing else reaches it: no ambient
 * state, so no nested invocation, later step, request, person or view can be
 * answered from it. The policy gateway decides what may share (never an AI
 * employee, never a narrowed grant ceiling, never a decision on a record
 * write's held client) and how the read is taken; this handle only scopes it.
 */
const takenInvocationReads = new WeakMap();
export class InvocationDecisionRead {
    view;
    #open = true;
    constructor(view) {
        this.view = view;
    }
    get open() {
        return this.#open;
    }
    /** The invocation reached its door: later decisions are read live again. */
    door() {
        this.#open = false;
        takenInvocationReads.delete(this);
    }
    /** What the read is kept under: this invocation alone. */
    #key() {
        return this;
    }
    /** The invocation's one read, taken by its first sharing decision. */
    shared(read) {
        if (!this.#open)
            throw new RequestRuntimeViewIntegrityError('an invocation decision read was used after its door');
        const key = this.#key();
        let taken = takenInvocationReads.get(key);
        if (!taken) {
            const reading = read();
            taken = reading;
            takenInvocationReads.set(key, reading);
            // A failed read is never served to a later decision of this invocation.
            reading.catch(() => {
                if (takenInvocationReads.get(key) === reading)
                    takenInvocationReads.delete(key);
            });
        }
        return taken;
    }
}
const requestInvocationReads = new WeakMap();
/**
 * Run one gateway invocation of `view` with a decision read of its own, ended
 * when `work` settles (or earlier, at the door).
 */
export async function withInvocationDecisionRead(view, work) {
    assertRequestRuntimeView(view);
    const read = new InvocationDecisionRead(view);
    try {
        return await work(read);
    }
    finally {
        read.door();
    }
}
/** The open invocation read a policy decision request may share, if any. */
export function invocationDecisionReadOf(request) {
    const read = requestInvocationReads.get(request);
    return read?.open ? read : null;
}
const issuedLegalEntityReadScopes = new WeakMap();
const sha256Pattern = /^[0-9a-f]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class RequestRuntimeViewIntegrityError extends Error {
    name = 'RequestRuntimeViewIntegrityError';
}
export class InvalidLegalEntityReadScopeSelectionError extends Error {
    code = 'LEGAL_ENTITY_READ_SCOPE_SELECTION_INVALID';
    name = 'InvalidLegalEntityReadScopeSelectionError';
}
export class LegalEntityReadScopeIntegrityError extends Error {
    subjectId;
    code = 'LEGAL_ENTITY_READ_SCOPE_INTEGRITY_INVALID';
    name = 'LegalEntityReadScopeIntegrityError';
    constructor(message, subjectId = null) {
        super(message);
        this.subjectId = subjectId;
    }
}
export class LegalEntityReadScopePolicyDeniedError extends Error {
    code = 'LEGAL_ENTITY_READ_SCOPE_POLICY_DENIED';
    legalEntityId;
    policyVersion;
    name = 'LegalEntityReadScopePolicyDeniedError';
    constructor(legalEntityId, policyVersion) {
        super(`current policy denied legal-entity read scope ${legalEntityId}`);
        this.legalEntityId = legalEntityId;
        this.policyVersion = policyVersion;
    }
}
/**
 * Authenticated entry composition. One invocation constructs exactly one view
 * and passes it explicitly to exactly one unit of work.
 */
export class AuthenticatedRequestRuntimeEntryAdapter {
    requestEntry;
    loader;
    currentPolicy;
    constructor(requestEntry, loader, currentPolicy) {
        this.requestEntry = requestEntry;
        this.loader = loader;
        this.currentPolicy = currentPolicy;
    }
    async run(request, unitOfWork) {
        const context = await this.requestEntry.enter(request);
        assertTrustedRequestContext(context);
        const subject = policySubject(context);
        const definitionLoad = startRuntimeDefinitionLoad(this.loader, context);
        const policyRead = this.currentPolicy.readCurrentVersion(subject);
        const [definition, policyEvidence] = await joinRuntimeDefinitionAndPolicy(definitionLoad, policyRead);
        const view = constructRequestRuntimeView(context, definition, policyEvidence);
        return unitOfWork(view);
    }
}
function startRuntimeDefinitionLoad(loader, context) {
    try {
        return loader.load(context);
    }
    catch (error) {
        throw runtimeDefinitionFailure(error);
    }
}
/**
 * A two-input join with loader-only rejection translation.
 *
 * Contract controls observe five timing classes: a synchronous loader throw
 * before policy; a synchronous policy throw after loader return but before the
 * join; loader-first handling when both original promises are already rejected;
 * no-wait settlement when either pending promise rejects while its sibling stays
 * pending; and synchronous or asynchronous unit-of-work failure after this join
 * remaining outside loader translation.
 *
 * They do not establish policy-first identity when two pending promises reject
 * in one turn through a post-invocation policy-promise wrapper. That same-turn
 * case is routed as `runtime-refusal-same-turn-precedence` and becomes required
 * before any production-reachable policy-side branch participating in this join
 * can fail, whether caller-supplied or derived here. Fallibility includes a
 * gateway, version read, validation, normalization, adapter, or promise wrapper.
 */
function joinRuntimeDefinitionAndPolicy(definitionLoad, policyRead) {
    return new Promise((resolve, reject) => {
        let definition;
        let policyEvidence;
        let remaining = 2;
        const resolveWhenComplete = () => {
            remaining -= 1;
            if (remaining === 0) {
                resolve([definition, policyEvidence]);
            }
        };
        void definitionLoad.then((loaded) => {
            definition = loaded;
            resolveWhenComplete();
        }, (error) => {
            reject(runtimeDefinitionFailure(error));
        });
        void policyRead.then((evidence) => {
            policyEvidence = evidence;
            resolveWhenComplete();
        }, (error) => {
            reject(error);
        });
    });
}
function runtimeDefinitionFailure(error) {
    const code = requestRuntimeViewRefusalCode(error);
    if (code !== null) {
        return new RequestRuntimeViewRefusalError(code);
    }
    return error;
}
function requestRuntimeViewRefusalCode(error) {
    if (!(error instanceof Error) ||
        error.name !== 'RequestRuntimeViewLoadError' ||
        !('code' in error) ||
        typeof error.code !== 'string' ||
        !Object.hasOwn(REQUEST_RUNTIME_VIEW_REFUSAL_CODES, error.code)) {
        return null;
    }
    return error.code;
}
/**
 * Every call reaches the gateway again; no ALLOW is stored in the view.
 * ADR-0071: live per request for reads, live per call for writes -- inside a
 * page's read snapshot the gateway may decide a read from that snapshot's
 * grants, and the page is discarded if the live policy moved meanwhile; an
 * invocation's decision is always read live, outside the page's snapshot,
 * after the invocation began: the decisions before its door may share one
 * such read (`InvocationDecisionRead`, passed by the gateway), never one taken
 * before or after.
 */
export async function authorizeCurrentPolicy(gateway, view, permissionId, decisionInput, 
/** BATCH-249G: the calling invocation's read, before its door only. */
invocationRead) {
    assertRequestRuntimeView(view);
    assertNonBlank(permissionId, 'permissionId');
    const request = Object.freeze({
        decisionInput: cloneImmutableJson(decisionInput, '$.decisionInput'),
        entryPolicyVersion: view.entryPolicyVersion,
        environmentId: view.environmentId,
        permissionId,
        pinnedReleaseContentHash: view.release.contentHash,
        pinnedReleaseId: view.release.releaseId,
        pointerFence: view.pointer.fence,
        pointerId: view.pointer.pointerId,
        principalId: view.principalId,
        tenantId: view.tenantId,
    });
    const context = issuedViewContexts.get(view);
    if (!context) {
        throw new RequestRuntimeViewIntegrityError('current policy decision requires an issued request context');
    }
    issuedPolicyDecisionRequests.set(request, context);
    // Only the invocation of this very view may share its read.
    if (invocationRead?.open && invocationRead.view === view)
        requestInvocationReads.set(request, invocationRead);
    const decision = await gateway.authorize(request);
    if (decision.decisionVersion !== CURRENT_POLICY_DECISION_VERSION ||
        (decision.decision !== 'ALLOW' && decision.decision !== 'DENY')) {
        throw new RequestRuntimeViewIntegrityError('current policy gateway returned an invalid decision contract');
    }
    assertNonBlank(decision.policyVersion, 'policyVersion');
    if (decision.namesOnly !== undefined && decision.decision !== 'DENY')
        throw new RequestRuntimeViewIntegrityError('only a refusal can say that a name may be seen');
    if (decision.sharedRecord !== undefined && decision.decision !== 'DENY')
        throw new RequestRuntimeViewIntegrityError('only a refusal can say that a shared record may be seen');
    if (decision.rolePress !== undefined && decision.decision !== 'DENY')
        throw new RequestRuntimeViewIntegrityError('only a refusal can say that a tick opens a press');
    if (decision.pressCompanyIds !== undefined && decision.decision !== 'DENY')
        throw new RequestRuntimeViewIntegrityError('only a refusal can say where a tick opens a press');
    if (decision.heldLegalEntityIds !== undefined && decision.decision !== 'DENY')
        throw new RequestRuntimeViewIntegrityError('only a refusal can say in which companies a read is held');
    return Object.freeze({ ...decision });
}
/**
 * Issues one nonempty authorized set. Each member receives its own live policy
 * decision so a future restrictive policy kernel can deny individual entities.
 */
export async function issueLegalEntityReadScope(gateway, view, requestedLegalEntityIds) {
    assertRequestRuntimeView(view);
    if (!Array.isArray(requestedLegalEntityIds)) {
        throw new InvalidLegalEntityReadScopeSelectionError('legal-entity read scope must be requested as an array');
    }
    if (requestedLegalEntityIds.length === 0 ||
        requestedLegalEntityIds.some((legalEntityId) => typeof legalEntityId !== 'string' || !uuidPattern.test(legalEntityId))) {
        throw new InvalidLegalEntityReadScopeSelectionError('legal-entity read scope must contain one or more UUIDs');
    }
    const legalEntityIds = [
        ...new Set(requestedLegalEntityIds.map((legalEntityId) => legalEntityId.toLowerCase())),
    ].sort();
    let policyVersion;
    for (const legalEntityId of legalEntityIds) {
        const decision = await authorizeCurrentPolicy(gateway, view, LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, legalEntityReadScopePolicyInput(view, legalEntityId));
        if (decision.decision === 'DENY') {
            throw new LegalEntityReadScopePolicyDeniedError(legalEntityId, decision.policyVersion);
        }
        if (policyVersion !== undefined &&
            policyVersion !== decision.policyVersion) {
            throw new LegalEntityReadScopeIntegrityError('current policy version changed while legal-entity scope was issued');
        }
        policyVersion = decision.policyVersion;
    }
    if (policyVersion === undefined) {
        throw new LegalEntityReadScopeIntegrityError('legal-entity read scope was not backed by a policy decision');
    }
    const scope = Object.freeze({
        legalEntityIds: Object.freeze(legalEntityIds),
        policyVersion,
        requestId: view.requestId,
        schemaVersion: LEGAL_ENTITY_READ_SCOPE_VERSION,
    });
    issuedLegalEntityReadScopes.set(scope, view);
    return scope;
}
/** Copying the visible fields never copies the issued capability. */
export function legalEntityIdsFromIssuedReadScope(value, view) {
    assertRequestRuntimeView(view);
    if (typeof value !== 'object' ||
        value === null ||
        issuedLegalEntityReadScopes.get(value) !== view) {
        throw new LegalEntityReadScopeIntegrityError('legal-entity read scope must be issued for this request runtime view');
    }
    const scope = value;
    if (scope.schemaVersion !== LEGAL_ENTITY_READ_SCOPE_VERSION ||
        scope.requestId !== view.requestId ||
        !Array.isArray(scope.legalEntityIds) ||
        scope.legalEntityIds.length === 0 ||
        scope.legalEntityIds.some((legalEntityId) => typeof legalEntityId !== 'string' || !uuidPattern.test(legalEntityId))) {
        throw new LegalEntityReadScopeIntegrityError('issued legal-entity read scope has an invalid version or shape');
    }
    return scope.legalEntityIds;
}
/** Issuance is evidence only; every execution rechecks every member live. */
export async function verifyLegalEntityReadScope(gateway, value, view, subjectId) {
    let legalEntityIds;
    try {
        legalEntityIds = legalEntityIdsFromIssuedReadScope(value, view);
    }
    catch (error) {
        if (error instanceof LegalEntityReadScopeIntegrityError) {
            throw new LegalEntityReadScopeIntegrityError(error.message, subjectId);
        }
        throw error;
    }
    const scope = value;
    assertNonBlank(scope.policyVersion, 'policyVersion');
    let decisionPolicyVersion;
    for (const legalEntityId of legalEntityIds) {
        const decision = await authorizeCurrentPolicy(gateway, view, LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, legalEntityReadScopePolicyInput(view, legalEntityId));
        if (decision.decision === 'DENY') {
            throw new LegalEntityReadScopePolicyDeniedError(legalEntityId, decision.policyVersion);
        }
        if (decisionPolicyVersion !== undefined &&
            decisionPolicyVersion !== decision.policyVersion) {
            throw new LegalEntityReadScopeIntegrityError('current policy version changed while legal-entity scope was verified', subjectId);
        }
        decisionPolicyVersion = decision.policyVersion;
    }
    const currentPolicy = await gateway.readCurrentVersion(policySubject(view));
    assertNonBlank(currentPolicy.policyVersion, 'policyVersion');
    if (decisionPolicyVersion !== currentPolicy.policyVersion) {
        throw new LegalEntityReadScopeIntegrityError('current policy version changed while legal-entity scope was verified', subjectId);
    }
    if (currentPolicy.policyVersion !== scope.policyVersion) {
        throw new LegalEntityReadScopeIntegrityError('issued legal-entity read scope policy is no longer current', subjectId);
    }
    return scope;
}
export function createPinnedRuntimeContextEnvelope(view) {
    assertRequestRuntimeView(view);
    return Object.freeze({
        entryPolicyVersion: view.entryPolicyVersion,
        environmentId: view.environmentId,
        pointerFence: view.pointer.fence,
        pointerId: view.pointer.pointerId,
        principalId: view.principalId,
        releaseContentHash: view.release.contentHash,
        releaseId: view.release.releaseId,
        schemaVersion: PINNED_RUNTIME_CONTEXT_VERSION,
        tenantId: view.tenantId,
    });
}
export function parsePinnedRuntimeContextEnvelope(serialized) {
    let value;
    try {
        value = JSON.parse(serialized);
    }
    catch {
        throw new RequestRuntimeViewIntegrityError('pinned runtime context is not valid JSON');
    }
    if (!isRecord(value)) {
        throw new RequestRuntimeViewIntegrityError('pinned runtime context must be an object');
    }
    const exactKeys = [
        'entryPolicyVersion',
        'environmentId',
        'pointerFence',
        'pointerId',
        'principalId',
        'releaseContentHash',
        'releaseId',
        'schemaVersion',
        'tenantId',
    ];
    if (Object.keys(value).sort().join('\0') !== exactKeys.sort().join('\0') ||
        value.schemaVersion !== PINNED_RUNTIME_CONTEXT_VERSION ||
        !Number.isSafeInteger(value.pointerFence) ||
        Number(value.pointerFence) < 0) {
        throw new RequestRuntimeViewIntegrityError('pinned runtime context has an invalid version or shape');
    }
    for (const key of exactKeys.filter((key) => key !== 'pointerFence' && key !== 'schemaVersion')) {
        assertNonBlank(value[key], key);
    }
    if (!sha256Pattern.test(String(value.releaseContentHash))) {
        throw new RequestRuntimeViewIntegrityError('releaseContentHash must be a lowercase SHA-256 digest');
    }
    return Object.freeze({
        entryPolicyVersion: String(value.entryPolicyVersion),
        environmentId: String(value.environmentId),
        pointerFence: Number(value.pointerFence),
        pointerId: String(value.pointerId),
        principalId: String(value.principalId),
        releaseContentHash: String(value.releaseContentHash),
        releaseId: String(value.releaseId),
        schemaVersion: PINNED_RUNTIME_CONTEXT_VERSION,
        tenantId: String(value.tenantId),
    });
}
export function assertRequestRuntimeView(value) {
    if (typeof value !== 'object' || value === null || !issuedViews.has(value)) {
        throw new TypeError('request runtime view must be issued by AuthenticatedRequestRuntimeEntryAdapter');
    }
}
/**
 * Supplies the original issued context only to the semantic gateways' generic
 * executor port. Identity is never reconstructed from operation or query input.
 */
export function trustedContextForRequestRuntimeView(view) {
    assertRequestRuntimeView(view);
    const context = issuedViewContexts.get(view);
    if (!context) {
        throw new RequestRuntimeViewIntegrityError('issued request runtime view is missing its trusted context binding');
    }
    assertTrustedRequestContext(context);
    return context;
}
/** An import child is a separate trust invocation in the parent's pinned release.
 * Only the request ID changes. Projections and identity come from an issued view. */
export async function issueRecordWriterChildView(parent, host, 
/** STEPS-1: derived from the press and the step; absent, a new one. */
requestId) {
    if (host !== recordWriterHost)
        throw new TypeError('Record writer host required');
    const identity = trustedContextForRequestRuntimeView(parent);
    // JOURNAL-READY-1: a row of a run's own transaction is the run's too. Its
    // authority is read anew for each, as for the request it belongs to.
    const standing = standingAuthorityOf(identity);
    const context = await new AuthenticatedRequestEntryAdapter(async () => (standing ? { ...identity, standing } : identity), requestId === undefined ? undefined : () => requestId).enter({});
    const child = Object.freeze({ ...parent, requestId: context.requestId });
    issuedViews.add(child);
    issuedViewContexts.set(child, context);
    return child;
}
/**
 * APP-SIZE-1: the projection sets proved immutable when they were loaded. A
 * release is megabytes, and copying it for every request was the largest part
 * of a page. The payloads of such a set are shared by the requests of its
 * loaded release: always the whole set of one load, never one payload by its
 * digest, because what is remembered under one payload is worked out from its
 * siblings too. The view itself (person, request, policy) is new each time.
 */
const immutableProjections = new WeakSet();
/** Proves, once per load, that nothing of this set can ever change. */
export function admitImmutableProjections(projections) {
    assertImmutableJson(Object.values(projections).map(({ payload }) => payload), '$.projections', false);
    if (!Object.isFrozen(projections) ||
        !Object.values(projections).every(Object.isFrozen))
        throw new RequestRuntimeViewIntegrityError('$.projections must be frozen to be shared');
    immutableProjections.add(projections);
}
function assertImmutableJson(value, path, frozen = true) {
    if (value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        (typeof value === 'number' && Number.isFinite(value)))
        return;
    if (!(Array.isArray(value) || isRecord(value)) ||
        (frozen && !Object.isFrozen(value)))
        throw new RequestRuntimeViewIntegrityError(`${path} must contain only immutable JSON values`);
    for (const [key, entry] of Object.entries(value))
        assertImmutableJson(entry, `${path}.${key}`);
}
function constructRequestRuntimeView(context, definition, policyEvidence) {
    assertDefinitionIdentity(context, definition);
    assertNonBlank(policyEvidence.policyVersion, 'policyVersion');
    const shared = immutableProjections.has(definition.projections);
    const projections = Object.freeze({
        agent: cloneProjection(definition.projections.agent, REQUEST_RUNTIME_PROJECTION_FAMILIES.agent, shared),
        catalog: cloneProjection(definition.projections.catalog, REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog, shared),
        ...(definition.projections.formulaRule === undefined
            ? {}
            : {
                formulaRule: cloneProjection(definition.projections.formulaRule, REQUEST_RUNTIME_FORMULA_RULE_FAMILY, shared),
            }),
        operation: cloneProjection(definition.projections.operation, REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, shared),
        ...(definition.projections.connector
            ? {
                connector: cloneProjection(definition.projections.connector, CONNECTOR_FAMILY, shared),
            }
            : {}),
        ...(definition.projections.documents
            ? {
                documents: cloneProjection(definition.projections.documents, DOCUMENTS_PROJECTION_FAMILY, shared),
            }
            : {}),
        query: cloneProjection(definition.projections.query, REQUEST_RUNTIME_PROJECTION_FAMILIES.query, shared),
        surface: cloneProjection(definition.projections.surface, REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, shared),
    });
    const view = Object.freeze({
        ...(definition.formerStarts?.length
            ? { formerStarts: definition.formerStarts }
            : {}),
        ...(definition.engines ? { engines: definition.engines } : {}),
        entryPolicyVersion: policyEvidence.policyVersion,
        environmentId: context.environmentId,
        pointer: Object.freeze({ ...definition.pointer }),
        principalId: context.principalId,
        projections,
        release: Object.freeze({ ...definition.release }),
        requestId: context.requestId,
        schemaVersion: REQUEST_RUNTIME_VIEW_VERSION,
        tenantId: context.tenantId,
    });
    issuedViews.add(view);
    issuedViewContexts.set(view, context);
    return view;
}
function assertDefinitionIdentity(context, definition) {
    if (definition.tenantId !== context.tenantId ||
        definition.environmentId !== context.environmentId) {
        throw new RequestRuntimeViewIntegrityError('loaded definition identity does not match trusted request context');
    }
    if (!Number.isSafeInteger(definition.pointer.fence) ||
        definition.pointer.fence < 0) {
        throw new RequestRuntimeViewIntegrityError('loaded pointer fence must be a nonnegative safe integer');
    }
    for (const [name, value] of Object.entries({
        pointerId: definition.pointer.pointerId,
        releaseId: definition.release.releaseId,
    })) {
        assertNonBlank(value, name);
    }
    if (!sha256Pattern.test(definition.release.contentHash)) {
        throw new RequestRuntimeViewIntegrityError('loaded release content hash must be a lowercase SHA-256 digest');
    }
}
function cloneProjection(projection, expectedFamily, shared) {
    if (projection.familyId !== expectedFamily) {
        throw new RequestRuntimeViewIntegrityError(`loaded projection family mismatch: expected ${expectedFamily}`);
    }
    for (const [name, value] of Object.entries({
        artifactRoot: projection.artifactRoot,
        instanceId: projection.instanceId,
        payloadSchemaVersion: projection.payloadSchemaVersion,
        semanticDigest: projection.semanticDigest,
    })) {
        assertNonBlank(value, name);
    }
    if (!sha256Pattern.test(projection.artifactRoot) ||
        !sha256Pattern.test(projection.semanticDigest)) {
        throw new RequestRuntimeViewIntegrityError('projection digests must be lowercase SHA-256 values');
    }
    return Object.freeze({
        artifactRoot: projection.artifactRoot,
        familyId: expectedFamily,
        instanceId: projection.instanceId,
        payload: shared
            ? projection.payload
            : cloneImmutableJson(projection.payload, '$.projection.payload'),
        payloadSchemaVersion: projection.payloadSchemaVersion,
        // Carried through the clone, not re-derived. This function is the copy that
        // strips everything not named here, so omitting the requirement would
        // re-introduce the exact drop the field was retained to close -- one layer
        // further in, and invisible to the provider's own check.
        //
        // The spread is conditional so an absent requirement stays ABSENT rather
        // than becoming a materialized `undefined` key: a hand-built fixture that
        // never had a floor must not acquire one here, and a reader must be able to
        // tell "no floor was carried" from "a floor of nothing".
        ...(projection.requiredRuntimeCapability === undefined
            ? {}
            : {
                requiredRuntimeCapability: Object.freeze({
                    capabilityId: projection.requiredRuntimeCapability.capabilityId,
                    minimumVersion: projection.requiredRuntimeCapability.minimumVersion,
                }),
            }),
        semanticDigest: projection.semanticDigest,
    });
}
function cloneImmutableJson(value, path) {
    if (value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean') {
        return value;
    }
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (Array.isArray(value)) {
        return Object.freeze(value.map((entry, index) => cloneImmutableJson(entry, `${path}[${index}]`)));
    }
    if (isRecord(value)) {
        const clone = {};
        for (const [key, entry] of Object.entries(value)) {
            clone[key] = cloneImmutableJson(entry, `${path}.${key}`);
        }
        return Object.freeze(clone);
    }
    throw new RequestRuntimeViewIntegrityError(`${path} must contain only immutable JSON values`);
}
export function trustedContextForCurrentPolicySubject(subject) {
    const context = issuedPolicySubjects.get(subject);
    if (!context) {
        throw new RequestRuntimeViewIntegrityError('current policy subject was not issued from trusted request context');
    }
    return context;
}
export function trustedContextForCurrentPolicyDecision(request) {
    const context = issuedPolicyDecisionRequests.get(request);
    if (!context) {
        throw new RequestRuntimeViewIntegrityError('current policy decision was not issued from a request runtime view');
    }
    return context;
}
function policySubject(context) {
    const subject = Object.freeze({
        environmentId: context.environmentId,
        principalId: context.principalId,
        tenantId: context.tenantId,
    });
    const trustedContext = isTrustedRequestContext(context)
        ? context
        : issuedViewContexts.get(context);
    if (!trustedContext) {
        throw new RequestRuntimeViewIntegrityError('current policy subject requires trusted request context');
    }
    issuedPolicySubjects.set(subject, trustedContext);
    return subject;
}
function isTrustedRequestContext(value) {
    try {
        assertTrustedRequestContext(value);
        return true;
    }
    catch {
        return false;
    }
}
/**
 * The decision input of the company read-scope permission for one company;
 * exported so a write that reads company-owned rows (G13 fix round B3) asks
 * exactly what a get's scope issuance asks.
 */
export function legalEntityReadScopePolicyInput(view, legalEntityId) {
    return Object.freeze({
        kind: 'legalEntityReadScopePolicyInput',
        legalEntityId,
        requestId: view.requestId,
        schemaVersion: LEGAL_ENTITY_READ_SCOPE_POLICY_INPUT_VERSION,
    });
}
function assertNonBlank(value, name) {
    if (typeof value !== 'string' || value.trim() === '') {
        throw new RequestRuntimeViewIntegrityError(`${name} must not be blank`);
    }
}
function isRecord(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}
