"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const verification_js_1 = require("../../packages/compiler/src/verification.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
(0, node_test_1.default)('the tenant runner preserves the full v6 envelope when the workflow declaration is absent', {
    skip: !process.env.CI,
}, () => (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('840c1b48c9694e62fdb7e284fa5a8397a1360dfd', archived_customization_runtime_js_1.assertArchivedTenantEnvelope));
const hash = (bytes) => (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
(0, node_test_1.default)('workflow-free canonical bytes, release closure and verification evidence match the pre-workflow fixture', async () => {
    const fixture = (0, compiler_js_1.compilePartyFixture)();
    const { artifactClosureDigest, plan, releaseRoot, verificationPlanArtifactRoot, verificationPlanSemanticDigest, workflows, } = (0, release_verification_service_js_1.releaseVerificationBinding)(fixture.compiled);
    strict_1.default.equal(workflows, undefined);
    strict_1.default.ok(!fixture.compiled.bundle.releaseManifest.projections.some(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.workflow));
    const evidence = await (0, verification_js_1.executeVerificationPlan)(plan, {
        artifactClosureDigest,
        releaseRoot,
        verificationPlanArtifactRoot,
        verificationPlanSemanticDigest,
        providerRunId: 'workflow-absence-fixed-verification',
    }, ({ scenarioId }) => Promise.resolve({
        positiveProbe: { scenarioId, observed: true },
        negativeProbe: { scenarioId, observed: false },
    }));
    // Captured on the pre-workflow trunk at 840c1b48 with these fixture identities.
    // Re-derived by LIST-SEARCH-1: adopting compiler profile v4 moved the root,
    // the closure and the evidence (was 83599963..., 0c911a5c..., e91baf95...);
    // the definition bytes did not move.
    strict_1.default.deepEqual({
        definition: hash((0, compiler_js_1.partyDefinitionBytes)(fixture.definition)),
        releaseRoot,
        artifactClosureDigest,
        evidence: hash((0, index_js_1.canonicalize)(evidence)),
    }, {
        definition: '210383a2569e8e1b4493194f6cae60c12da52bc4da587871cb532289d721710b',
        releaseRoot: '306b08c862274e66b078f6e833851daff88ac5cde3238f43da3d5bb82926e7b9',
        artifactClosureDigest: 'cbae8264a067a20d0e1e693f49edf8b33beda2027e9c53e531d5ec83d4b3638b',
        evidence: 'b81afbe441d375ae891901bfcbe7f58eca0dd8a7cbb5dcc780534528bc4b6bc5',
    });
});
(0, node_test_1.default)('a workflow release pins the declarations, SDK catalog and required reader', () => {
    const { definition } = (0, compiler_js_1.compilePartyFixture)();
    const workflow = {
        workflowId: 'after-receiving',
        schemaVersion: 'v6',
        trigger: 'goodsReceiptPosted',
        bodyDigest: 'a'.repeat(64),
        grants: { queries: [], operations: [] },
    };
    const draft = (0, compiler_js_1.compilePartyFixture)({
        ...definition,
        workflows: [workflow],
    }).compiled;
    const changed = (0, compiler_js_1.compilePartyFixture)({
        ...definition,
        workflows: [{ ...workflow, bodyDigest: 'b'.repeat(64) }],
    }).compiled;
    const binding = (0, release_verification_service_js_1.releaseVerificationBinding)(draft);
    strict_1.default.equal(binding.workflows?.[0]?.bodyDigest, workflow.bodyDigest);
    strict_1.default.notEqual(draft.releaseRoot, changed.releaseRoot);
    strict_1.default.match(binding.workflows?.[0]?.sdkDigest ?? '', /^[a-f0-9]{64}$/u);
    const surface = draft.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal(surface?.requiredRuntimeCapability.minimumVersion, workflows_js_1.WORKFLOW_SURFACE_FLOOR);
    const reference = draft.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.workflow);
    const manifest = draft.bundle.artifacts.find(({ contentHash }) => contentHash === reference?.artifactRoot);
    strict_1.default.ok(manifest);
    const { chunks } = JSON.parse(Buffer.from(manifest.canonicalBytes).toString());
    strict_1.default.ok(reference);
    const requiresV2 = {
        ...reference.requiredRuntimeCapability,
        minimumVersion: 2,
    };
    strict_1.default.throws(() => (0, release_verification_service_js_1.releaseVerificationBinding)({
        ...draft,
        bundle: {
            ...draft.bundle,
            releaseManifest: {
                ...draft.bundle.releaseManifest,
                projections: draft.bundle.releaseManifest.projections.map((projection) => projection === reference
                    ? { ...projection, requiredRuntimeCapability: requiresV2 }
                    : projection),
            },
            artifacts: draft.bundle.artifacts.map((artifact) => artifact === manifest
                ? {
                    ...artifact,
                    canonicalBytes: Buffer.from((0, index_js_1.canonicalize)({
                        ...JSON.parse(Buffer.from(manifest.canonicalBytes).toString()),
                        requiredRuntimeCapability: requiresV2,
                    })),
                }
                : artifact),
        },
    }), { code: 'UNSUPPORTED_RUNTIME_CAPABILITY' });
    const changeProjection = (overrides) => ({
        ...draft,
        bundle: {
            ...draft.bundle,
            artifacts: draft.bundle.artifacts.map((artifact) => artifact.contentHash === chunks[0]?.contentHash
                ? {
                    ...artifact,
                    canonicalBytes: Buffer.from((0, index_js_1.canonicalize)({
                        ...JSON.parse(Buffer.from(artifact.canonicalBytes).toString()),
                        workflows: [{ ...binding.workflows?.[0], ...overrides }],
                    })),
                }
                : artifact),
        },
    });
    strict_1.default.throws(() => (0, release_verification_service_js_1.releaseVerificationBinding)(changeProjection({ sdkDigest: 'b'.repeat(64) })), { code: 'WORKFLOW_PROJECTION_MISMATCH' });
    strict_1.default.throws(() => (0, release_verification_service_js_1.releaseVerificationBinding)(changeProjection({ trigger: 'untrustedEvent' })), /goodsReceiptPosted/u);
    strict_1.default.throws(() => (0, compiler_js_1.compilePartyFixture)({
        ...definition,
        workflows: [
            {
                ...workflow,
                grants: {
                    operations: ['northstar.app:operation.no_such_action'],
                    queries: [],
                },
            },
        ],
    }), /Workflow grant does not resolve/);
});
(0, node_test_1.default)('release verification refuses a member below its own reader rung (WORKFLOW-3 s1 B6)', () => {
    const { definition } = (0, compiler_js_1.compilePartyFixture)();
    const draft = (0, compiler_js_1.compilePartyFixture)({
        ...definition,
        workflows: [
            {
                workflowId: 'after-receiving',
                schemaVersion: 'v6',
                trigger: 'goodsReceiptPosted',
                bodyDigest: 'a'.repeat(64),
                grants: { queries: [], operations: [] },
            },
        ],
    }).compiled;
    const workflowReference = draft.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.workflow);
    const manifest = draft.bundle.artifacts.find(({ contentHash }) => contentHash === workflowReference?.artifactRoot);
    strict_1.default.ok(manifest);
    const [chunk] = JSON.parse(Buffer.from(manifest.canonicalBytes).toString()).chunks;
    strict_1.default.ok(chunk);
    // The release claims the recordCreated rung and declares a member.
    const forged = (trigger) => ({
        ...draft,
        bundle: {
            ...draft.bundle,
            releaseManifest: {
                ...draft.bundle.releaseManifest,
                projections: draft.bundle.releaseManifest.projections.map((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest
                    ? {
                        ...projection,
                        requiredRuntimeCapability: {
                            ...projection.requiredRuntimeCapability,
                            minimumVersion: workflows_js_1.RECORD_CREATED_TRIGGER_READER,
                        },
                    }
                    : projection),
            },
            artifacts: draft.bundle.artifacts.map((artifact) => {
                if (artifact.contentHash !== chunk.contentHash)
                    return artifact;
                const payload = JSON.parse(Buffer.from(artifact.canonicalBytes).toString());
                return {
                    ...artifact,
                    canonicalBytes: Buffer.from((0, index_js_1.canonicalize)({
                        ...payload,
                        workflows: payload.workflows.map((workflow) => ({
                            ...workflow,
                            trigger,
                        })),
                    })),
                };
            }),
        },
    });
    const recordTypeId = 'northstar.party:entity.party';
    // The recordCreated rung serves recordCreated...
    strict_1.default.doesNotThrow(() => (0, release_verification_service_js_1.releaseVerificationBinding)(forged({ kind: 'recordCreated', triggerVersion: 'v1', recordTypeId })));
    // ...and refuses recordTransitioned, whose rung is higher.
    strict_1.default.throws(() => (0, release_verification_service_js_1.releaseVerificationBinding)(forged({
        kind: 'recordTransitioned',
        triggerVersion: 'v1',
        recordTypeId,
        toStateId: 'northstar.party:state.party_closed',
    })), { code: 'WORKFLOW_PROJECTION_MISMATCH' }, 'a recordTransitioned release at the recordCreated rung passed verification');
});
