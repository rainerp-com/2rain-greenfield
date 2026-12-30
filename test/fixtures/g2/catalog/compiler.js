"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compileCatalogFixture = compileCatalogFixture;
exports.emptyCatalogDefinition = emptyCatalogDefinition;
exports.catalogDefinitionBytes = catalogDefinitionBytes;
exports.catalogCompilerInput = catalogCompilerInput;
exports.mustCompile = mustCompile;
exports.projectionPayload = projectionPayload;
exports.catalogStorageTarget = catalogStorageTarget;
exports.catalogRuntimeProjections = catalogRuntimeProjections;
const index_1 = require("../../../../packages/canonical-model/src/index");
const index_2 = require("../../../../packages/compiler/src/index");
const index_3 = require("../../../../packages/domain/src/catalog/index");
function compileCatalogFixture() {
    const definition = (0, index_3.catalogModuleDefinition)();
    const emptyDefinition = emptyCatalogDefinition(definition);
    const empty = mustCompile(catalogCompilerInput(emptyDefinition));
    const compiled = mustCompile(catalogCompilerInput(definition, (0, index_2.expectedActiveReleaseFrom)(empty)));
    return { compiled, definition, empty, emptyDefinition };
}
function emptyCatalogDefinition(source = (0, index_3.catalogModuleDefinition)()) {
    const definition = structuredClone(source);
    for (const family of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        definition[family] = [];
    }
    return definition;
}
function catalogDefinitionBytes(definition) {
    return new TextEncoder().encode((0, index_1.canonicalize)((0, index_1.normalizeApplicationPackage)(definition)));
}
function catalogCompilerInput(definition, expectedActiveRelease = null) {
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: catalogDefinitionBytes(definition),
        profile: { ...index_2.MODULE_COMPILER_PROFILE },
    };
}
function mustCompile(input) {
    const result = (0, index_2.compileApplication)(input);
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    if (!reference)
        throw new Error(`missing projection ${familyId}`);
    const manifest = decode(artifact(compiled, reference.artifactRoot));
    if (!isRecord(manifest) || !Array.isArray(manifest.chunks)) {
        throw new Error(`invalid projection manifest ${familyId}`);
    }
    const descriptor = manifest.chunks[0];
    if (!isRecord(descriptor) || typeof descriptor.contentHash !== 'string') {
        throw new Error(`invalid projection chunk ${familyId}`);
    }
    return decode(artifact(compiled, descriptor.contentHash));
}
function catalogStorageTarget(compiled) {
    return projectionPayload(compiled, index_2.PROJECTION_FAMILY_IDS.storageTarget);
}
function catalogRuntimeProjections(compiled) {
    return {
        agent: runtimeProjection(compiled, 'northstar.compiler:projection-family.agent-discovery'),
        catalog: runtimeProjection(compiled, 'northstar.compiler:projection-family.semantic-model'),
        operation: runtimeProjection(compiled, 'northstar.compiler:projection-family.operation-catalog'),
        query: runtimeProjection(compiled, 'northstar.compiler:projection-family.query-catalog'),
        surface: runtimeProjection(compiled, 'northstar.compiler:projection-family.surface-manifest'),
    };
}
function runtimeProjection(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    if (!reference)
        throw new Error(`missing runtime projection ${familyId}`);
    return {
        artifactRoot: reference.artifactRoot,
        familyId,
        instanceId: reference.instanceId,
        payload: projectionPayload(compiled, familyId),
        payloadSchemaVersion: reference.payloadSchemaVersion,
        semanticDigest: reference.semanticDigest,
    };
}
function artifact(compiled, contentHash) {
    const value = compiled.bundle.artifacts.find((candidate) => candidate.contentHash === contentHash);
    if (!value)
        throw new Error(`missing artifact ${contentHash}`);
    return value;
}
function decode(value) {
    return JSON.parse(new TextDecoder().decode(value.canonicalBytes));
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
