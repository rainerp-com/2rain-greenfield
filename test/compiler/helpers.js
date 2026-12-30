"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authoredFixture = authoredFixture;
exports.normalizedBytes = normalizedBytes;
exports.fixtureBytes = fixtureBytes;
exports.compilerInput = compilerInput;
exports.mustCompile = mustCompile;
exports.projectionPayload = projectionPayload;
exports.artifactSummary = artifactSummary;
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
function authoredFixture(name) {
    return (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(`test/fixtures/g1/compiler/${name}.authored.json`));
}
function normalizedBytes(authored) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(authored)));
}
function fixtureBytes(name) {
    return normalizedBytes(authoredFixture(name));
}
function compilerInput(bytes, expectedActiveRelease = null) {
    let languageVersion = index_js_2.DEFAULT_COMPILER_PROFILE.languageVersion;
    let normalizationProfileVersion = index_js_2.DEFAULT_COMPILER_PROFILE.normalizationProfileVersion;
    try {
        const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(bytes);
        languageVersion = normalizedDefinition.languageVersion;
        normalizationProfileVersion =
            normalizedDefinition.normalizationProfileVersion;
    }
    catch {
        // Invalid-wire tests must reach the compiler's own fail-closed decoder.
    }
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: bytes,
        profile: {
            ...index_js_2.DEFAULT_COMPILER_PROFILE,
            languageVersion,
            normalizationProfileVersion,
        },
    };
}
function mustCompile(input) {
    const result = (0, index_js_2.compileApplication)(input);
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    if (!reference)
        throw new Error(`missing projection ${familyId}`);
    const manifestArtifact = compiled.bundle.artifacts.find((entry) => entry.contentHash === reference.artifactRoot);
    if (!manifestArtifact)
        throw new Error(`missing manifest ${familyId}`);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((entry) => entry.contentHash === manifest.chunks[0]?.contentHash);
    if (!chunk)
        throw new Error(`missing chunk ${familyId}`);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function artifactSummary(compiled) {
    return compiled.bundle.artifacts.map((artifact) => ({
        artifactKind: artifact.artifactKind,
        bytes: [...artifact.canonicalBytes],
        contentHash: artifact.contentHash,
        domainTag: artifact.domainTag,
    }));
}
