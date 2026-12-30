"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const hash_js_1 = require("../../packages/compiler/src/hash.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const package_byte_boundary_js_1 = require("../helpers/package-byte-boundary.js");
const helpers_js_1 = require("./helpers.js");
(0, node_test_1.default)('bootstrap emits one complete hierarchical release with no tenant identity', () => {
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('bootstrap')));
    strict_1.default.match(compiled.releaseRoot, /^[0-9a-f]{64}$/);
    strict_1.default.equal(compiled.bundle.releaseManifest.completeSnapshot, true);
    strict_1.default.equal(compiled.bundle.releaseManifest.runtimeOverlayEvaluation, 'forbidden');
    strict_1.default.equal(compiled.bundle.releaseManifest.policyDecisionDependency, 'liveCurrentDenyCapable');
    strict_1.default.deepEqual(compiled.bundle.releaseManifest.projections.map((entry) => entry.familyId), [...index_js_2.REQUIRED_MODULE_PROJECTION_FAMILIES].sort());
    strict_1.default.equal(compiled.bundle.artifacts.length, 19);
    strict_1.default.equal(compiled.bundle.nodeContracts.length, 9);
    strict_1.default.equal(compiled.diagnostics.length, 0);
    const text = (0, index_js_1.canonicalize)(compiled.bundle.releaseManifest);
    strict_1.default.doesNotMatch(text, /tenantId|coordinatorId|environmentId|principalId|approvalId/);
    for (const projection of compiled.bundle.releaseManifest.projections) {
        strict_1.default.match(projection.artifactRoot, /^[0-9a-f]{64}$/);
        strict_1.default.match(projection.semanticDigest, /^[0-9a-f]{64}$/);
        strict_1.default.ok(projection.familyId.startsWith('northstar.compiler:'));
        strict_1.default.equal(projection.chunkingSchemeVersion.includes('single'), true);
        strict_1.default.equal(projection.manifestVersion.includes('experimental'), true);
        strict_1.default.equal(projection.outputProtocolVersion.includes('experimental'), true);
        strict_1.default.equal(projection.compatibility.unknownRequiredFamily, 'reject');
    }
});
// The version `bootstrap.authored.json` is actually authored at, pinned to a
// literal. Deriving it from a "current" constant makes the next version cut
// silently re-author every node this file builds.
const BOOTSTRAP_LANGUAGE_VERSION = index_js_1.LANGUAGE_VERSIONS.v3;
const BOOTSTRAP_NORMALIZATION_PROFILE_VERSION = index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3;
(0, node_test_1.default)('release manifests derive v3 versions from the adopted canonical package', () => {
    const input = (0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('bootstrap'));
    strict_1.default.equal(input.profile.languageVersion, BOOTSTRAP_LANGUAGE_VERSION);
    strict_1.default.equal(input.profile.normalizationProfileVersion, BOOTSTRAP_NORMALIZATION_PROFILE_VERSION);
    const compiled = (0, helpers_js_1.mustCompile)(input);
    strict_1.default.equal(compiled.bundle.releaseManifest.languageVersion, BOOTSTRAP_LANGUAGE_VERSION);
    strict_1.default.equal(compiled.bundle.releaseManifest.normalizationProfileVersion, BOOTSTRAP_NORMALIZATION_PROFILE_VERSION);
});
(0, node_test_1.default)('v0, v1, and v2 readers still normalize and compile after v3 adoption', () => {
    for (const [languageVersion, normalizationProfileVersion] of [
        [index_js_1.LEGACY_LANGUAGE_VERSION, index_js_1.LEGACY_NORMALIZATION_PROFILE_VERSION],
        [index_js_1.PREVIOUS_LANGUAGE_VERSION, index_js_1.PREVIOUS_NORMALIZATION_PROFILE_VERSION],
        [index_js_1.LANGUAGE_VERSION, index_js_1.NORMALIZATION_PROFILE_VERSION],
    ]) {
        const authored = (0, helpers_js_1.authoredFixture)('bootstrap');
        delete authored.impactAnalyses;
        replaceSchemaVersion(authored, languageVersion);
        authored.languageVersion = languageVersion;
        authored.normalizationProfileVersion = normalizationProfileVersion;
        const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)));
        strict_1.default.equal(compiled.bundle.releaseManifest.languageVersion, index_js_1.LANGUAGE_VERSION);
        strict_1.default.equal(compiled.bundle.releaseManifest.normalizationProfileVersion, index_js_1.NORMALIZATION_PROFILE_VERSION);
    }
});
(0, node_test_1.default)('identical input is byte-identical across deterministic schedules', () => {
    const input = (0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1'));
    const canonical = (0, index_js_2.compileApplication)(input, {
        projectionSchedule: 'canonical',
    });
    const reverse = (0, index_js_2.compileApplication)(input, { projectionSchedule: 'reverse' });
    const interleaved = (0, index_js_2.compileApplication)(input, {
        projectionSchedule: 'interleaved',
    });
    strict_1.default.equal(canonical.status, 'compiled');
    strict_1.default.equal(reverse.status, 'compiled');
    strict_1.default.equal(interleaved.status, 'compiled');
    if (canonical.status !== 'compiled' ||
        reverse.status !== 'compiled' ||
        interleaved.status !== 'compiled') {
        return;
    }
    strict_1.default.equal(canonical.releaseRoot, reverse.releaseRoot);
    strict_1.default.equal(canonical.releaseRoot, interleaved.releaseRoot);
    strict_1.default.deepEqual((0, helpers_js_1.artifactSummary)(canonical), (0, helpers_js_1.artifactSummary)(reverse));
    strict_1.default.deepEqual((0, helpers_js_1.artifactSummary)(canonical), (0, helpers_js_1.artifactSummary)(interleaved));
    strict_1.default.deepEqual(canonical.bundle.nodeContracts, reverse.bundle.nodeContracts);
    for (const node of canonical.bundle.nodeContracts) {
        strict_1.default.match(node.stableNodeId, /^northstar\.bootstrap:/);
        strict_1.default.match(node.normalizedInputDigest, /^[0-9a-f]{64}$/);
        strict_1.default.match(node.cacheInputIdentity, /^[0-9a-f]{64}$/);
        strict_1.default.match(node.semanticProfileIdentity, /^[0-9a-f]{64}$/);
        strict_1.default.match(node.outputFingerprint, /^[0-9a-f]{64}$/);
        strict_1.default.equal(node.orderedDependencyDigests.length, 0);
    }
});
(0, node_test_1.default)('revision two adds one optional field to storage and the existing form', () => {
    const first = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    const second = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v2'), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const transition = (0, helpers_js_1.projectionPayload)(second, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.equal(transition.fromReleaseRoot, first.releaseRoot);
    strict_1.default.equal(transition.kind, 'storageTransitionEnvelope');
    strict_1.default.equal(transition.schemaVersion, index_js_2.STORAGE_TRANSITION_ENVELOPE_VERSION);
    // The new optional field, plus (compiler profile v4, LIST-SEARCH-1) the
    // deferred rebuild of the item's grown search key, identified by its layout.
    strict_1.default.equal(transition.elements.length, 2);
    const itemKey = (0, helpers_js_1.projectionPayload)(second, index_js_2.PROJECTION_FAMILY_IDS.storageTarget).entities.find((entity) => entity.entityId === 'northstar.bootstrap:entity.item').searchKey;
    strict_1.default.match(transition.elements[0]?.elementId ?? '', /^[0-9a-f]{64}$/);
    strict_1.default.deepEqual(transition.elements.map(({ elementId, ...element }) => {
        void elementId;
        return element;
    }), [
        {
            classification: {
                dataEffect: 'catalogOnly',
                operationalRisk: 'boundedCatalogLock',
                preparationValidity: 'preApprovalInert',
                semanticEffect: 'additive',
            },
            coexistence: {
                admission: 'additive',
                newRead: 'requiresReadFallback',
                newWrite: 'compatible',
                oldRead: 'compatible',
                oldWrite: 'compatible',
            },
            coexistenceImpact: 'requiresReadFallback',
            declaredDependencyIds: [],
            fieldId: 'northstar.bootstrap:field.item_description',
            kind: 'addColumn',
            physicalObjectName: (0, index_js_2.physicalNameFor)('column', 'northstar.bootstrap:field.item_description'),
            schemaVersion: index_js_2.STORAGE_ELEMENT_CONTRACT_VERSION,
            scope: {
                keyColumns: ['tenant_id', 'environment_id'],
                kind: 'tenantEnvironment',
            },
            storageDomain: 'managedModule',
            storageGeneration: 'dedicatedTyped/v1',
            subjectId: 'northstar.bootstrap:entity.item',
        },
        {
            classification: {
                dataEffect: 'rowMutation',
                operationalRisk: 'onlineStrategyRequired',
                preparationValidity: 'deferredOnlineFamily',
                semanticEffect: 'additive',
            },
            coexistence: {
                admission: 'deferred',
                newRead: 'requiresReadFallback',
                newWrite: 'compatible',
                oldRead: 'compatible',
                oldWrite: 'compatible',
            },
            coexistenceImpact: 'requiresReadFallback',
            declaredDependencyIds: [],
            fieldId: (0, storage_js_1.searchKeyLayoutDigest)(itemKey),
            kind: 'addColumn',
            physicalObjectName: (0, index_js_2.physicalNameFor)('column', 'northstar.bootstrap:entity.item/search-key-v1'),
            schemaVersion: index_js_2.STORAGE_ELEMENT_CONTRACT_VERSION,
            scope: {
                keyColumns: ['tenant_id', 'environment_id'],
                kind: 'tenantEnvironment',
            },
            storageDomain: 'managedModule',
            storageGeneration: 'dedicatedTyped/v1',
            subjectId: 'northstar.bootstrap:entity.item',
        },
    ]);
    const surface = (0, helpers_js_1.projectionPayload)(second, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.deepEqual(surface.surfaces.find((entry) => entry.surfaceId === 'northstar.bootstrap:surface.item_form'), 
    // GREW BY `profile-v2-adoption`. This whole-object `deepEqual` is the
    // clearest statement in the suite of what adoption did to a compiled
    // surface: exactly two keys appear, and both are accumulated v2 emissions.
    //
    //   `fields`                  one entry per selected field, in fieldIds order
    //   `slots[].disclosureTier`  resolved at projection time
    //
    // `disclosureTier: 'always'` here is the DEFAULT resolving, not an authored
    // declaration -- this bootstrap fixture declares no tier anywhere. That is
    // the documented behaviour of `?? DEFAULT_DISCLOSURE_TIER`, and it is also
    // why an authored `always` is indistinguishable from an absent one in any
    // compiled artifact. The authored declaration this packet lands on
    // `party_detail`'s keyFacts slot is observable in the NORMALIZED definition
    // and in the language conformance ledger, never here.
    {
        archetype: 'record',
        dataSourceQueryId: 'northstar.bootstrap:query.item_get',
        fieldIds: [
            'northstar.bootstrap:field.item_name',
            'northstar.bootstrap:field.item_description',
        ],
        fields: [
            {
                fieldId: 'northstar.bootstrap:field.item_name',
                kind: 'textFieldType',
                required: false,
            },
            {
                fieldId: 'northstar.bootstrap:field.item_description',
                kind: 'textFieldType',
                required: false,
            },
        ],
        label: 'Item form',
        lifecycle: 'active',
        slots: [
            {
                contentReferenceId: 'northstar.bootstrap:capability.auto_form',
                disclosureTier: 'always',
                orderKey: 10,
                slot: 'keyFacts',
                slotId: 'northstar.bootstrap:slot.item_key_facts',
            },
        ],
        statusRoles: [],
        surfaceId: 'northstar.bootstrap:surface.item_form',
        surfaceRole: 'form',
    });
    const diff = (0, index_js_2.diffCompiledReleases)(first, second);
    strict_1.default.ok(diff.impactCodes.includes('surface-only'));
    strict_1.default.ok(diff.impactCodes.includes('storage-transition-required'));
    strict_1.default.ok(diff.impactCodes.includes('authorization-surface-added'));
    strict_1.default.match(diff.transitionPlanDigest ?? '', /^[0-9a-f]{64}$/);
    strict_1.default.match(diff.canonicalDiffDigest, /^[0-9a-f]{64}$/);
    strict_1.default.ok(diff.changes.some((change) => change.subjectId === 'northstar.bootstrap:field.item_description' &&
        change.changeKind === 'added'));
});
(0, node_test_1.default)('transition bases are verified through the release and projection hierarchy', () => {
    const first = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    const expected = (0, index_js_2.expectedActiveReleaseFrom)(first);
    const tampered = structuredClone(expected);
    tampered.storageTargetCanonicalBytes[0] =
        (tampered.storageTargetCanonicalBytes[0] ?? 0) ^ 1;
    const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v2'), tampered));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(result.diagnostics.map(({ code, phase }) => ({ code, phase })), [{ code: 'COMPILER_TRANSITION_BASE_INVALID', phase: 'resolve' }]);
});
(0, node_test_1.default)('transition bases reject contradictory release and projection descriptors', () => {
    const first = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    const expected = (0, index_js_2.expectedActiveReleaseFrom)(first);
    const releaseManifest = JSON.parse(new TextDecoder().decode(expected.releaseManifestBytes));
    const storage = releaseManifest.projections.find((entry) => entry.familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.ok(storage);
    storage.payloadSchemaVersion = 'northstar.mismatched-payload/v999';
    expected.releaseManifestBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(releaseManifest));
    expected.releaseRoot = (0, hash_js_1.hashBytes)(protocol_js_1.HASH_DOMAINS.releaseManifest, expected.releaseManifestBytes);
    const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v2'), expected));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.equal(result.diagnostics[0]?.code, 'COMPILER_TRANSITION_BASE_INVALID');
});
(0, node_test_1.default)('the provisional transition lowerer rejects changes to existing storage fields', () => {
    const first = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v2');
    const existing = authored.fields.find((field) => field.fieldId === 'northstar.bootstrap:field.item_name');
    strict_1.default.equal(existing?.fieldType.kind, 'textFieldType');
    if (existing?.fieldType.kind !== 'textFieldType')
        return;
    existing.fieldType.maximumLength = 120;
    const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(result.diagnostics.map(({ code, subjectId }) => ({ code, subjectId })), [
        {
            code: 'COMPILER_STORAGE_RETYPE_UNSUPPORTED',
            subjectId: 'northstar.bootstrap:field.item_name',
        },
    ]);
});
(0, node_test_1.default)('identical releases have identical roots and an empty factual diff', () => {
    const first = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    const second = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    strict_1.default.equal(first.releaseRoot, second.releaseRoot);
    const diff = (0, index_js_2.diffCompiledReleases)(first, second);
    strict_1.default.deepEqual(diff.changes, []);
    strict_1.default.deepEqual(diff.impactCodes, []);
    strict_1.default.equal(diff.transitionPlanDigest, null);
    strict_1.default.equal(diff.fromManifestRoot, diff.toManifestRoot);
});
(0, node_test_1.default)('release diff fails closed on a missing or mismatched transition pair', () => {
    const bootstrap = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('bootstrap')));
    const first = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    const preparedSecond = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v2'), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const unpreparedSecond = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v2')));
    strict_1.default.throws(() => (0, index_js_2.diffCompiledReleases)(bootstrap, preparedSecond), /transition does not bind supplied pair/);
    strict_1.default.throws(() => (0, index_js_2.diffCompiledReleases)(first, unpreparedSecond), /storage change has no transition plan/);
});
(0, node_test_1.default)('retired unsupported capabilities are never advertised as supported facts', () => {
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v1');
    const capability = authored.capabilityRequirements[0];
    capability.lifecycle = 'retired';
    capability.supportStatus = 'unsupported';
    capability.requiredProjections = ['reporting'];
    const result = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)));
    strict_1.default.deepEqual(result.bundle.releaseManifest.capabilityFacts, []);
});
(0, node_test_1.default)('derived state fields are present in the complete storage target', () => {
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v1');
    authored.stateMachines.push({
        entity: {
            kind: 'entityReference',
            schemaVersion: BOOTSTRAP_LANGUAGE_VERSION,
            targetId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:entity.item'),
        },
        initialState: {
            kind: 'stateReference',
            schemaVersion: BOOTSTRAP_LANGUAGE_VERSION,
            targetId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:state.item_active'),
        },
        kind: 'stateMachineDefinition',
        machineId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:machine.item_lifecycle'),
        schemaVersion: BOOTSTRAP_LANGUAGE_VERSION,
        states: [
            {
                kind: 'stateDefinition',
                label: 'Active',
                orderKey: 10,
                schemaVersion: BOOTSTRAP_LANGUAGE_VERSION,
                stateId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:state.item_active'),
            },
        ],
        transitions: [],
    });
    const result = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)));
    const storage = (0, helpers_js_1.projectionPayload)(result, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.deepEqual(storage.entities[0]?.derivedStateFields.map(({ fieldId, stateMachineId }) => ({ fieldId, stateMachineId })), [
        {
            fieldId: 'northstar.bootstrap:derived_state_field.machine.item_lifecycle',
            stateMachineId: 'northstar.bootstrap:machine.item_lifecycle',
        },
    ]);
});
(0, node_test_1.default)('storage targets use the mapping selected by canonical entity identity', () => {
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v1');
    authored.storageMappings.push({
        entity: {
            kind: 'entityReference',
            schemaVersion: BOOTSTRAP_LANGUAGE_VERSION,
            targetId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:entity.item'),
        },
        kind: 'storageMappingDefinition',
        schemaVersion: BOOTSTRAP_LANGUAGE_VERSION,
        storageClass: 'dedicatedTable',
        storageMappingId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:storage.item_alternative'),
    });
    const result = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)));
    const storage = (0, helpers_js_1.projectionPayload)(result, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.equal(storage.entities[0]?.entityId, 'northstar.bootstrap:entity.item');
    strict_1.default.equal(storage.entities[0]?.storageClass, 'dedicatedTable');
    strict_1.default.equal(storage.entities[0]?.storageMappingId, 'northstar.bootstrap:storage.item');
});
(0, node_test_1.default)('diagnostic truncation preserves the frozen structural order', () => {
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v1');
    const capability = authored.capabilityRequirements[0];
    capability.supportStatus = 'unsupported';
    authored.capabilityRequirements.push({
        ...structuredClone(capability),
        capabilityId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:capability.unsupported_b'),
    }, {
        ...structuredClone(capability),
        capabilityId: index_js_1.CanonicalIdSchema.parse('northstar.bootstrap:capability.unsupported_c'),
    });
    const input = (0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored));
    input.limits.maximumDiagnostics = 2;
    const result = (0, index_js_2.compileApplication)(input);
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(result.diagnostics.map(({ code, occurrenceIndex, path, phase, subjectId }) => ({
        code,
        occurrenceIndex,
        path,
        phase,
        subjectId,
    })), [
        {
            code: 'COMPILER_DIAGNOSTIC_LIMIT_REACHED',
            occurrenceIndex: 1,
            path: '$',
            phase: 'wholeModelValidation',
            subjectId: null,
        },
        {
            code: 'COMPILER_CAPABILITY_NOT_SUPPORTED',
            occurrenceIndex: 0,
            path: '$.capabilityRequirements.supportStatus',
            phase: 'wholeModelValidation',
            subjectId: 'northstar.bootstrap:capability.auto_form',
        },
    ]);
});
(0, node_test_1.default)('unsupported capability requirements fail before lowering', () => {
    const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('partial-lowering')));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.equal(result.releaseRoot, null);
    strict_1.default.equal(result.bundle, null);
    strict_1.default.equal(result.stagedArtifacts.some((artifact) => artifact.artifactKind === 'releaseManifest'), false);
    strict_1.default.equal(result.attestation, null);
    strict_1.default.equal(result.stagedArtifacts.length, 0);
    strict_1.default.deepEqual(result.diagnostics.map(({ code, occurrenceIndex, path, phase, subjectId }) => ({
        code,
        occurrenceIndex,
        path,
        phase,
        subjectId,
    })), [
        {
            code: 'COMPILER_CAPABILITY_NOT_SUPPORTED',
            occurrenceIndex: 0,
            path: '$.capabilityRequirements.supportStatus',
            phase: 'wholeModelValidation',
            subjectId: 'northstar.partial:capability.reporting',
        },
    ]);
});
function replaceSchemaVersion(value, version) {
    if (Array.isArray(value)) {
        for (const entry of value)
            replaceSchemaVersion(entry, version);
        return;
    }
    if (value === null || typeof value !== 'object')
        return;
    const record = value;
    if ('schemaVersion' in record)
        record.schemaVersion = version;
    for (const entry of Object.values(record))
        replaceSchemaVersion(entry, version);
}
(0, node_test_1.default)('the output limit covers the final release manifest as well as staged leaves', () => {
    const input = (0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('bootstrap'));
    const compiled = (0, helpers_js_1.mustCompile)(input);
    const stagedByteLength = compiled.bundle.artifacts
        .filter((artifact) => artifact.artifactKind !== 'releaseManifest')
        .reduce((sum, artifact) => sum + artifact.canonicalBytes.byteLength, 0);
    input.limits.maximumOutputBytes = stagedByteLength;
    const result = (0, index_js_2.compileApplication)(input);
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.equal(result.releaseRoot, null);
    strict_1.default.equal(result.bundle, null);
    strict_1.default.equal(result.stagedArtifacts.some((artifact) => artifact.artifactKind === 'releaseManifest'), false);
    strict_1.default.deepEqual(result.diagnostics.map(({ code, phase }) => ({ code, phase })), [{ code: 'COMPILER_OUTPUT_LIMIT_EXCEEDED', phase: 'emit' }]);
});
/**
 * STRUCTURAL-LIMITS-RAISE (ADR-0070, owner ruling 2026-10-05): the compiler's own
 * decode (`decodeNormalizedPackage`) admits a package of exactly the
 * normalized maximum and compiles it, and refuses one byte more at
 * `decodeSchemaCheck` with one deterministic diagnostic, before any lowering.
 */
(0, node_test_1.default)('compiler decode admits exactly the normalized byte maximum and refuses one byte more', () => {
    const boundary = (0, package_byte_boundary_js_1.packageAtByteBoundary)((0, helpers_js_1.authoredFixture)('vertical-v1'), package_byte_boundary_js_1.normalizedCanonicalBytes);
    const atMaximum = (0, helpers_js_1.normalizedBytes)(boundary.atTarget);
    strict_1.default.equal(atMaximum.byteLength, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0);
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(atMaximum));
    strict_1.default.equal(compiled.status, 'compiled');
    strict_1.default.ok(compiled.stagedArtifacts.reduce((sum, artifact) => sum + artifact.canonicalBytes.byteLength, 0) <= index_js_2.DEFAULT_COMPILER_LIMITS.maximumOutputBytes);
    const decoded = JSON.parse(new TextDecoder().decode(atMaximum));
    const shortDefault = decoded.fields.find((field) => typeof field.defaultValue?.value === 'string' &&
        field.defaultValue.value.length < 4_000).defaultValue;
    shortDefault.value = `${String(shortDefault.value)}x`;
    const oneByteOver = new TextEncoder().encode((0, index_js_1.canonicalize)(decoded));
    strict_1.default.equal(oneByteOver.byteLength, package_byte_boundary_js_1.PACKAGE_BYTE_MAXIMUM_V0 + 1);
    const refusals = [1, 2].map(() => {
        const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)(oneByteOver));
        strict_1.default.equal(result.status, 'failed');
        strict_1.default.equal(result.releaseRoot, null);
        strict_1.default.deepEqual(result.stagedArtifacts, []);
        return result.diagnostics;
    });
    strict_1.default.deepEqual(refusals[0], [
        {
            acceptedAlternative: 'split the package or reduce canonical definitions',
            code: 'CANON_LIMIT_NORMALIZED_BYTES',
            diagnosticVersion: 'northstar.compiler-diagnostic/v0-experimental',
            occurrenceIndex: 0,
            path: '$',
            phase: 'decodeSchemaCheck',
            rule: 'normalized package bytes must not exceed 7667712',
            severity: 'error',
            subjectId: null,
        },
    ]);
    strict_1.default.deepEqual(refusals[1], refusals[0], 'refusal must be deterministic');
});
