"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compileSurfaceGrammarFixture = compileSurfaceGrammarFixture;
exports.compiledSurfaceGrammarSurfaces = compiledSurfaceGrammarSurfaces;
exports.surfaceGrammarRuntimeFixture = surfaceGrammarRuntimeFixture;
exports.runtimeProjection = runtimeProjection;
const canonical_model_1 = require("@north-star/canonical-model");
const index_js_1 = require("../../../../packages/compiler/src/index.js");
const definitions_js_1 = require("./definitions.js");
function compileSurfaceGrammarFixture(options = {}) {
    const normalizedDefinitionBytes = new TextEncoder().encode((0, canonical_model_1.canonicalize)((0, canonical_model_1.normalizeApplicationPackage)((0, definitions_js_1.authoredSurfaceGrammarFixture)(options))));
    const normalizedDefinition = (0, canonical_model_1.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
    const result = (0, index_js_1.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_1.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_1.DEFAULT_COMPILER_PROFILE,
            languageVersion: normalizedDefinition.languageVersion,
            normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
        },
    });
    if (result.status !== 'compiled') {
        throw new Error(`surface grammar fixture did not compile: ${JSON.stringify(result.diagnostics)}`);
    }
    return result;
}
function compiledSurfaceGrammarSurfaces(compiled = compileSurfaceGrammarFixture()) {
    return runtimeProjection(compiled, index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest)
        .payload.surfaces;
}
function surfaceGrammarRuntimeFixture(options = {}) {
    const compiled = compileSurfaceGrammarFixture(options);
    return Object.freeze({
        compilerVersion: compiled.bundle.releaseManifest.compilerVersion,
        normalizedDefinitionDigest: compiled.bundle.releaseManifest.normalizedDefinitionDigest,
        outputProtocolVersion: compiled.bundle.outputProtocolVersion,
        projections: Object.freeze({
            agent: runtimeProjection(compiled, index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery),
            catalog: runtimeProjection(compiled, index_js_1.PROJECTION_FAMILY_IDS.semanticModel),
            operation: runtimeProjection(compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
            query: runtimeProjection(compiled, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
            surface: runtimeProjection(compiled, index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest),
        }),
        releaseRoot: compiled.releaseRoot,
        schemaVersion: 'northstar.web:compiled-shell-fixture/v1',
    });
}
function runtimeProjection(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    if (!reference)
        throw new Error(`missing projection ${familyId}`);
    const manifestArtifact = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === reference.artifactRoot);
    if (!manifestArtifact)
        throw new Error(`missing manifest ${familyId}`);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash);
    if (!chunk)
        throw new Error(`missing payload chunk ${familyId}`);
    const payload = JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
    return Object.freeze({
        artifactRoot: reference.artifactRoot,
        familyId: reference.familyId,
        instanceId: reference.instanceId,
        payload,
        payloadSchemaVersion: reference.payloadSchemaVersion,
        semanticDigest: reference.semanticDigest,
    });
}
