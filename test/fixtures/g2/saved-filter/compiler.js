"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compilePlatformFixture = compilePlatformFixture;
exports.platformDefinitionBytes = platformDefinitionBytes;
exports.platformCompilerInput = platformCompilerInput;
exports.mustCompile = mustCompile;
exports.platformRuntimeProjections = platformRuntimeProjections;
const index_js_1 = require("../../../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../../../packages/compiler/src/index.js");
const index_js_3 = require("../../../../packages/domain/src/platform/index.js");
function compilePlatformFixture(definition = (0, index_js_3.platformModuleDefinition)()) {
    const compiled = mustCompile(platformCompilerInput(definition));
    return { compiled, definition };
}
function platformDefinitionBytes(definition) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function platformCompilerInput(definition) {
    return {
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: platformDefinitionBytes(definition),
        profile: { ...index_js_2.MODULE_COMPILER_PROFILE },
    };
}
function mustCompile(input) {
    const result = (0, index_js_2.compileApplication)(input);
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function platformRuntimeProjections(compiled) {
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
