"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.governedStorageTarget = governedStorageTarget;
exports.governedStorageTargetArtifact = governedStorageTargetArtifact;
exports.governedReleaseRoot = governedReleaseRoot;
exports.governedProjection = governedProjection;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
/** Read the actual checked-in governed head; never compile an isolated fixture. */
async function governedStorageTarget() {
    return (await governedStorageTargetArtifact()).payload;
}
/** Read the governed payload together with the persisted projection-chunk hash. */
async function governedStorageTargetArtifact() {
    const projection = await governedProjection('northstar.compiler:projection-family.storage-target');
    strict_1.default.equal(projection.payload.kind, 'storageTargetPayload');
    return projection;
}
/** The governed head's release root, as the activated release records it. */
async function governedReleaseRoot() {
    return (await governedHead()).releaseRoot;
}
/** One projection family's payload from the governed head. */
async function governedProjection(familyId) {
    const head = await governedHead();
    const reference = head.releaseManifest.projections.find((projection) => projection.familyId === familyId);
    strict_1.default.ok(reference);
    const artifact = head.artifacts.find((candidate) => candidate.artifactKind === 'projectionManifest' &&
        candidate.contentHash === reference.artifactRoot);
    strict_1.default.ok(artifact);
    const manifest = JSON.parse(Buffer.from(artifact.canonicalBytesBase64, 'base64').toString('utf8'));
    strict_1.default.equal(manifest.chunks.length, 1);
    const chunk = head.artifacts.find((candidate) => candidate.artifactKind === 'projectionChunk' &&
        candidate.contentHash === manifest.chunks[0].contentHash);
    strict_1.default.ok(chunk);
    return {
        contentHash: chunk.contentHash,
        payload: JSON.parse(Buffer.from(chunk.canonicalBytesBase64, 'base64').toString('utf8')),
    };
}
async function governedHead() {
    // Loaded when used: Playwright loads this helper as CommonJS, and a static
    // import there is a require that cannot map `.js` to the TypeScript source.
    const { readCompiledRelease } = await import('../../apps/web/scripts/compiled-release-files.js');
    const release = readCompiledRelease((0, node_path_1.resolve)(__dirname, '../../apps/web/release/app.compiled'));
    const head = release.applications?.at(-1) ?? release.application;
    strict_1.default.ok(head);
    return head;
}
