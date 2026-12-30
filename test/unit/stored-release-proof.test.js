"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITTEN-AT-APPLY-1: the next change starts from the live, stored release,
 * and nothing recorded is made again to prove it. So whatever is altered in
 * what is stored is refused when it is loaded. The database side stands in
 * `test/postgres/written-at-apply.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const stored_release_proof_js_1 = require("../../packages/postgres-provider/src/stored-release-proof.js");
const { application, applications, bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
const company = { tenantId: 'company-a', environmentId: 'production' };
const asStored = (release) => ({
    ...company,
    root: release.compiled.releaseRoot,
    attestationDigest: release.compiled.attestation.attestationDigest,
    design: release.normalizedDefinitionBytes,
    designDigest: (0, stored_release_proof_js_1.designDigestOf)(release.normalizedDefinitionBytes),
    artifacts: release.compiled.bundle.artifacts,
});
const stored = asStored(application);
const part = stored.artifacts.findIndex(({ artifactKind }) => artifactKind === 'projectionChunk');
const altered = Buffer.from(Buffer.from(stored.design)
    .toString('utf8')
    .replace('"label":"Item"', '"label":"Thing"'));
(0, node_test_1.default)('a release that is what it was stored as is proved, every one of the shipped lineage too', () => {
    for (const release of applications)
        strict_1.default.equal((0, stored_release_proof_js_1.proveStoredRelease)(company, asStored(release)).status, 'proved');
});
(0, node_test_1.default)('an altered stored release is refused, whichever part of it was altered', () => {
    strict_1.default.notDeepEqual(altered, Buffer.from(stored.design));
    // The lineage may hold one release; the empty one it began with is another.
    const other = bootstrap;
    const plants = [
        ['the design', { design: altered }, /not the one its release/u],
        [
            'the design with its digest',
            { design: altered, designDigest: (0, stored_release_proof_js_1.designDigestOf)(altered) },
            /not the one its release/u,
        ],
        [
            'the digest beside the design',
            { designDigest: (0, stored_release_proof_js_1.designDigestOf)(altered) },
            /not the one its release/u,
        ],
        [
            'the bytes of a part',
            {
                artifacts: stored.artifacts.with(part, {
                    ...stored.artifacts[part],
                    canonicalBytes: Buffer.from('{}'),
                }),
            },
            /a stored part .* was altered/u,
        ],
        [
            'a part left out',
            { artifacts: stored.artifacts.toSpliced(part, 1) },
            /are not those of its manifest/u,
        ],
        [
            'a part of another release added',
            {
                artifacts: [
                    ...stored.artifacts,
                    other.compiled.bundle.artifacts.find((one) => !stored.artifacts.some(({ contentHash }) => contentHash === one.contentHash)),
                ],
            },
            /are not those of its manifest/u,
        ],
        ['another root', { root: other.compiled.releaseRoot }, /has no manifest/u],
        [
            'the attestation',
            { attestationDigest: '0'.repeat(64) },
            /does not match its registered compiler attestation/u,
        ],
    ];
    for (const [name, change, reason] of plants) {
        const proof = (0, stored_release_proof_js_1.proveStoredRelease)(company, { ...stored, ...change });
        strict_1.default.ok(proof.status === 'altered', `${name} was altered and believed`);
        strict_1.default.match(proof.message, reason, name);
    }
});
(0, node_test_1.default)("another company's release is never a starting point", () => {
    for (const asked of [
        { ...company, tenantId: 'company-b' },
        { ...company, environmentId: 'staging' },
    ])
        strict_1.default.deepEqual((0, stored_release_proof_js_1.proveStoredRelease)(asked, stored), {
            status: 'altered',
            message: 'the recorded release belongs to another company',
        }, 'a release of another company was a starting point');
});
(0, node_test_1.default)('a recorded change is the live one only if the approval names it, with these bytes', () => {
    const change = { patchId: 'approved', payloadDigest: 'a' };
    const beside = { patchId: 'beside', payloadDigest: 'b' };
    const approval = [{ patch: 'approved', digest: 'a' }];
    strict_1.default.equal((0, stored_release_proof_js_1.approvedChange)([beside, change], approval), change);
    strict_1.default.deepEqual((0, stored_release_proof_js_1.approvedChange)([beside], approval), {
        problem: 'the recorded release has a missing patch',
    });
    strict_1.default.deepEqual((0, stored_release_proof_js_1.approvedChange)([{ ...change, payloadDigest: 'altered' }], approval), { problem: 'patch approved is not the one that was approved' }, 'an altered change was taken for the approved one');
});
