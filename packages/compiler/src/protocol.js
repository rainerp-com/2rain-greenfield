export const COMPILER_VERSION = 'northstar.compiler/0.1.0';
/**
 * Stable, append-only compiler-semantic profile identifiers, mirroring
 * `LANGUAGE_VERSIONS`. Cutting a reader appends a named constant and a
 * supported-list member; an existing version is never renamed or redefined.
 * The whole profile object is hashed into `releaseManifest.semanticProfileDigest`
 * (ADR-0047 §1), so this identifier is the per-entry discriminator on which a
 * compiled projection may evolve without invalidating recorded history.
 */
export const COMPILER_SEMANTIC_PROFILE_VERSION = 'northstar.compiler-semantic/v0-experimental';
export const COMPILER_SEMANTIC_PROFILE_V1_VERSION = 'northstar.compiler-semantic/v1';
/**
 * Cut by `U5b`, and deliberately NOT adopted.
 *
 * `U5-design` measured that a profile version freezes at ADOPTION, not at the
 * cut (probe preserved at `packet/u5-design` `38ade5b`): a field gated on the
 * adopted v1 fails `check:app-release` outright, while a field gated on a
 * cut-but-unadopted version leaves the entire lineage byte-identical.
 *
 * So v2 is an accumulation window. Projection fields land on it one packet at a
 * time and cost nothing; adoption is a separate, schedulable event that mints
 * exactly one lineage entry no matter how many fields accumulated first.
 * No DEFAULT compile and no recorded lineage entry uses v2 until
 * `ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION` moves. Tests do compile under it
 * by passing the version explicitly -- that is how a readable-but-unadopted
 * version is exercised at all -- and nothing they produce is recorded.
 */
export const COMPILER_SEMANTIC_PROFILE_V2_VERSION = 'northstar.compiler-semantic/v2';
/**
 * Cut by AI-UNDO-1 slice 2, and deliberately NOT adopted (ADR-0047 §2): v2
 * plus the agent-discovery reversibility declaration, and nothing else. No
 * default compile and no recorded entry uses it, so every adopted release,
 * every older-reader proof and every recorded customization stays
 * byte-identical; a release compiled under it requires agent discovery 5.
 * Adoption is a later, lineage-minting packet.
 */
export const COMPILER_SEMANTIC_PROFILE_V3_VERSION = 'northstar.compiler-semantic/v3';
/**
 * Cut by LIST-SEARCH-1 (fix round 1): v3 plus the stored, segmented search
 * key on each record type's storage target (and the transition element that
 * builds it). Gated here so every root compiled under an earlier profile
 * reproduces byte-identically (ADR-0047 §4); adopting it is the
 * lineage-minting event that appends one entry.
 */
export const COMPILER_SEMANTIC_PROFILE_V4_VERSION = 'northstar.compiler-semantic/v4';
export const SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS = Object.freeze([
    COMPILER_SEMANTIC_PROFILE_VERSION,
    COMPILER_SEMANTIC_PROFILE_V1_VERSION,
    COMPILER_SEMANTIC_PROFILE_V2_VERSION,
    COMPILER_SEMANTIC_PROFILE_V3_VERSION,
    COMPILER_SEMANTIC_PROFILE_V4_VERSION,
]);
/**
 * Whether `version` carries everything `floor` introduced: the axis is
 * append-only (ADR-0047 §2), so a later profile keeps every earlier output.
 */
export function compilerSemanticProfileAtLeast(version, floor) {
    return (SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.indexOf(version) >=
        SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.indexOf(floor));
}
export const OUTPUT_PROTOCOL_VERSION = 'northstar.compiler-output/v0-experimental';
export const RELEASE_MANIFEST_VERSION = 'northstar.release-manifest/v0-experimental';
export const PROJECTION_MANIFEST_VERSION = 'northstar.projection-manifest/v0-experimental';
export const CHUNK_DESCRIPTOR_VERSION = 'northstar.chunk-descriptor/v0-experimental';
export const CHUNKING_SCHEME_VERSION = 'northstar.chunking.single/v0-experimental';
export const COMPILER_DIAGNOSTIC_VERSION = 'northstar.compiler-diagnostic/v0-experimental';
export const RELEASE_DIFF_VERSION = 'northstar.release-diff/v0-experimental';
export const RELEASE_DIFF_ALGORITHM_VERSION = 'northstar.release-diff-algorithm/v0-experimental';
export const COMPILER_ATTESTATION_VERSION = 'northstar.compiler-attestation/v0-experimental';
export const POLICY_MODEL_VERSION = 'northstar.policy-model/v0-experimental';
export const STORAGE_TARGET_PAYLOAD_VERSION = 'northstar.storage-target-payload/v1';
export const STORAGE_TARGET_PAYLOAD_V2_VERSION = 'northstar.storage-target-payload/v2';
export const STORAGE_TARGET_PAYLOAD_V3_VERSION = 'northstar.storage-target-payload/v3';
export const SUPPORTED_STORAGE_TARGET_PAYLOAD_VERSIONS = Object.freeze([
    STORAGE_TARGET_PAYLOAD_VERSION,
    STORAGE_TARGET_PAYLOAD_V2_VERSION,
    STORAGE_TARGET_PAYLOAD_V3_VERSION,
]);
export const FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION = 'northstar.surface-manifest-payload/v0-provisional';
export const GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION = 'northstar.surface-manifest-payload/v1';
export const COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION = 'northstar.surface-manifest-payload/v2';
export const SUPPORTED_SURFACE_MANIFEST_PAYLOAD_VERSIONS = Object.freeze([
    FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION,
    GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION,
    COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION,
]);
export const MODULE_FIELD_CONTRACT_VERSION = 'northstar.module-field-contract/v1';
export const MODULE_INPUT_CONTRACT_VERSION = 'northstar.module-input-contract/v1';
export const MODULE_INPUT_CONTRACT_V2_VERSION = 'northstar.module-input-contract/v2';
// Generation 2 carries `targetEntityId` on every relation input, so a renderer
// can resolve what a relation points at without a module-specific id. The two
// constants preserve the v1/v2 systemInput biconditional exactly one axis over:
// systemInput is present iff v2 or v4, relation targets are present iff v3 or
// v4. A single generational constant would have collapsed those axes and made
// a systemInput-bearing contract indistinguishable from one without.
export const MODULE_INPUT_CONTRACT_V3_VERSION = 'northstar.module-input-contract/v3';
export const MODULE_INPUT_CONTRACT_V4_VERSION = 'northstar.module-input-contract/v4';
export const SUPPORTED_MODULE_INPUT_CONTRACT_VERSIONS = Object.freeze([
    MODULE_INPUT_CONTRACT_VERSION,
    MODULE_INPUT_CONTRACT_V2_VERSION,
    MODULE_INPUT_CONTRACT_V3_VERSION,
    MODULE_INPUT_CONTRACT_V4_VERSION,
]);
export const VERIFICATION_PLAN_PAYLOAD_VERSION = 'northstar.verification-plan-payload/v1';
export const VERIFICATION_SCENARIO_VERSION = 'northstar.verification-scenario/v1';
export const VERIFICATION_RESULT_VERSION = 'northstar.verification-result/v1';
export const VERIFICATION_RESULT_SET_VERSION = 'northstar.verification-result-set/v1';
export const VERIFICATION_PARTITIONED_RESULT_SET_VERSION = 'northstar.verification-result-set/v2';
export const VERIFICATION_DERIVATION_VERSION = 'northstar.verification-derivation/v1';
export const VERIFICATION_IMPACT_ANALYSIS_VERSION = 'northstar.verification-impact-analysis/v1';
export const STORAGE_TRANSITION_ENVELOPE_VERSION = 'northstar.storage-transition-envelope/v1';
export const STORAGE_ELEMENT_CONTRACT_VERSION = 'northstar.storage-transition-element/v1';
export const STORAGE_COMPATIBILITY_MATRIX_VERSION = 'northstar.storage-compatibility-matrix/v1';
export const PHYSICAL_MAPPING_VERSION = 'northstar.physical-mapping/v1';
export const POSTGRES_PROVIDER_ABI_VERSION = 'northstar.postgresql-module-provider-abi/v1';
export const STORAGE_RENDERER_POLICY_VERSION = 'northstar.storage-renderer-allowlist/v1';
export const TIGHTENING_DEBT_VERSION = 'northstar.tightening-debt/v2';
export const BACKFILL_ADMISSIBILITY_VERSION = 'northstar.backfill-admissibility/v1';
export const HASH_ALGORITHM = 'sha256';
export const HASH_DOMAINS = Object.freeze({
    cacheInput: 'northstar.compiler.cache-input/v0-experimental',
    compilerAttestation: 'northstar.compiler.attestation/v0-experimental',
    dependencyClosure: 'northstar.compiler.dependency-closure/v0-experimental',
    diff: 'northstar.compiler.release-diff/v0-experimental',
    limits: 'northstar.compiler.limits/v0-experimental',
    nodeOutput: 'northstar.compiler.node-output/v0-experimental',
    physicalName: 'northstar.compiler.physical-name/v1',
    profile: 'northstar.compiler.semantic-profile/v0-experimental',
    projectionChunk: 'northstar.compiler.projection-chunk/v0-experimental',
    projectionManifest: 'northstar.compiler.projection-manifest/v0-experimental',
    projectionSemantic: 'northstar.compiler.projection-semantic/v0-experimental',
    releaseManifest: 'northstar.compiler.release-manifest/v0-experimental',
    semanticConstruct: 'northstar.compiler.semantic-construct/v0-experimental',
    storageTransitionElement: 'northstar.compiler.storage-transition-element/v1',
    verificationScenario: 'northstar.compiler.verification-scenario/v1',
});
export const PROJECTION_FAMILY_IDS = Object.freeze({
    agentDiscovery: 'northstar.compiler:projection-family.agent-discovery',
    connector: 'northstar.compiler:projection-family.connector',
    documents: 'northstar.compiler:projection-family.documents',
    formulaRule: 'northstar.compiler:projection-family.formula-rule',
    operationCatalog: 'northstar.compiler:projection-family.operation-catalog',
    policyReferences: 'northstar.compiler:projection-family.policy-references',
    queryCatalog: 'northstar.compiler:projection-family.query-catalog',
    reporting: 'northstar.compiler:projection-family.reporting',
    semanticModel: 'northstar.compiler:projection-family.semantic-model',
    storageTarget: 'northstar.compiler:projection-family.storage-target',
    storageTransition: 'northstar.compiler:projection-family.storage-transition',
    surfaceManifest: 'northstar.compiler:projection-family.surface-manifest',
    verificationPlan: 'northstar.compiler:projection-family.verification-plan',
    workflow: 'northstar.compiler:projection-family.workflow',
});
export const REQUIRED_BASE_PROJECTION_FAMILIES = Object.freeze([
    PROJECTION_FAMILY_IDS.agentDiscovery,
    PROJECTION_FAMILY_IDS.operationCatalog,
    PROJECTION_FAMILY_IDS.policyReferences,
    PROJECTION_FAMILY_IDS.queryCatalog,
    PROJECTION_FAMILY_IDS.semanticModel,
    PROJECTION_FAMILY_IDS.storageTarget,
    PROJECTION_FAMILY_IDS.surfaceManifest,
    PROJECTION_FAMILY_IDS.verificationPlan,
]);
export const REQUIRED_MODULE_PROJECTION_FAMILIES = Object.freeze([
    ...REQUIRED_BASE_PROJECTION_FAMILIES,
    PROJECTION_FAMILY_IDS.reporting,
]);
export const OPERATIONS_AGENT_TOOL_IDS = Object.freeze([
    'erp_discover',
    'erp_query',
    'erp_plan',
    'erp_execute',
    'erp_verify',
]);
export const INCREMENTAL_EQUIVALENCE_INVARIANT = 'any cached, memoized, incremental, or parallel compile mode must produce bit-identical release roots and artifacts to a cold full compile for the same cache input identity';
export const UNTRUSTED_DEFINITION_SANDBOX_CAPS = Object.freeze({
    maximumHeapLimitBytes: 2 * 1024 * 1024 * 1024,
    maximumWallClockLimitMilliseconds: 120_000,
});
export const RELEASE_IMPACT_CODES = Object.freeze([
    'agent-discovery-changed',
    'authorization-surface-added',
    'operation-contract-changed',
    'policy-reference-changed',
    'query-contract-changed',
    'reporting-projection-changed',
    'semantic-contract-changed',
    'storage-target-changed',
    'storage-transition-required',
    'surface-only',
    'verification-plan-changed',
]);
export function narrowAcknowledgementToDeclared(acknowledgement, declaredPermissionIds) {
    return {
        ...(acknowledgement.evaluatorBindings
            ? {
                evaluatorBindings: acknowledgement.evaluatorBindings.filter((entry) => declaredPermissionIds.has(entry.permissionId)),
            }
            : {}),
        entries: acknowledgement.entries.filter((entry) => declaredPermissionIds.has(entry.permissionId)),
        packageId: acknowledgement.packageId,
    };
}
