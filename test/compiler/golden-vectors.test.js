"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const helpers_js_1 = require("./helpers.js");
(0, node_test_1.default)('compiler leaf, projection, and release golden vectors are stable', () => {
    const bootstrap = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('bootstrap')));
    strict_1.default.equal(bootstrap.releaseRoot, golden('bootstrap.release-root.golden.sha256'));
    const storageReference = bootstrap.bundle.releaseManifest.projections.find((entry) => entry.familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.ok(storageReference);
    const manifest = bootstrap.bundle.artifacts.find((artifact) => artifact.contentHash === storageReference.artifactRoot);
    strict_1.default.ok(manifest);
    strict_1.default.equal(Buffer.from(manifest.canonicalBytes).toString('hex'), golden('bootstrap.storage-target.manifest.golden.bytes'));
    strict_1.default.equal(manifest.contentHash, golden('bootstrap.storage-target.manifest.golden.sha256'));
    const manifestValue = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes));
    const chunk = bootstrap.bundle.artifacts.find((artifact) => artifact.contentHash === manifestValue.chunks[0]?.contentHash);
    strict_1.default.ok(chunk);
    strict_1.default.equal(Buffer.from(chunk.canonicalBytes).toString('hex'), golden('bootstrap.storage-target.chunk.golden.bytes'));
    strict_1.default.equal(chunk.contentHash, golden('bootstrap.storage-target.chunk.golden.sha256'));
});
(0, node_test_1.default)('vertical roots and factual release diff have pinned hashes', () => {
    const first = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v1')));
    const second = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('vertical-v2'), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    strict_1.default.equal(first.releaseRoot, golden('vertical-v1.release-root.golden.sha256'));
    strict_1.default.equal(second.releaseRoot, golden('vertical-v2.release-root.golden.sha256'));
    strict_1.default.equal((0, index_js_2.diffCompiledReleases)(first, second).canonicalDiffDigest, golden('vertical-v1-v2.diff.golden.sha256'));
});
(0, node_test_1.default)('negative diagnostic golden contains structural fields and no prose', () => {
    const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)('partial-lowering')));
    strict_1.default.equal(result.status, 'failed');
    if (result.status !== 'failed')
        return;
    const structural = result.diagnostics.map(({ code, occurrenceIndex, path, phase, subjectId }) => ({
        code,
        occurrenceIndex,
        path,
        phase,
        subjectId,
    }));
    strict_1.default.equal(Buffer.from((0, index_js_1.canonicalize)(structural)).toString('hex'), golden('partial-lowering.diagnostics.golden.bytes'));
});
function golden(name) {
    return (0, node_fs_1.readFileSync)(`test/fixtures/g1/compiler/${name}`, 'utf8').trim();
}
