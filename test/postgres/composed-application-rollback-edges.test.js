"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-composed-relation-install
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const release_reverse_transition_policy_js_1 = require("../../packages/postgres-provider/src/release-reverse-transition-policy.js");
const postgres_js_1 = require("../helpers/postgres.js");
const composed_application_suite_js_1 = require("../helpers/composed-application-suite.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// SPLIT OUT of "composed product activates through the kernel" by `LANG-ADOPT-v5`,
// and the split is that test's own standing instruction rather than a new idea:
//
//   "If this ever reds on timing, the fix is to split the `-source-edge` tenant
//    into its own test with its own lifecycle. It is NOT to raise the bound."
//
// BOTH ADR-0047 §6 rollback directions now live here, and it took two rounds to
// get there. Adoption made the artifact's head source-changing rather than a
// profile sibling, which swapped which direction could borrow the real head:
// the profile-only one suddenly needed a served tenant of its own. Moving only
// the source-changing direction out left the parent driving three tenants; that
// measured 251.1s standalone and then TIMED OUT at 300s IN-MATRIX, where the
// parent's own comment records a 1.79x load factor over standalone. So the
// second direction followed the first, the parent is back to its two
// gateway-persistence tenants, and each direction has its own budget.
//
// They belong together anyway: each is the other's discriminating half. Direction
// 1 alone is satisfied by a refusal that fires on every edge; direction 2 alone
// is satisfied by one that fires on none.
//
// SPLIT AGAIN by RETURNS, one test per direction, each on a database of its own
// under this same bound: its two fresh installs and the verified rollback
// reached the 300 s bound in-matrix at lineage entry 6 (CI 37273179606, having
// passed at 295 s and 291 s in 37261615364). The pair stays each other's
// discriminating half: both are in this file and both must pass.
(0, node_test_1.default)('ADR-0047 §6 refuses a profile-only rollback edge by name', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('rollback-edge-profile-only', async ({ connection }) => {
        const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath);
        const databaseUrl = (0, composed_application_suite_js_1.connectionUrl)(connection);
        const tenantSlug = 'composed-tenant-b';
        // DIRECTION 1 -- the refusal FIRES on a profile-only edge. A serving head and
        // its predecessor that share a normalized definition (ADR-0047 §4) share one
        // package revision, so the revision graph has no edge to reverse. The target
        // IS the immediate predecessor -- the index check passes and control reaches
        // the authorization -- so this must NOT borrow
        // ROLLBACK_TARGET_NOT_IMMEDIATE_PREDECESSOR (ADR-0047 §6).
        //
        // ADR-0066: construct identical source under v1 then v2 in memory.
        const profileEdgeLineage = (0, composed_application_suite_js_1.throughProfileSiblingHead)(compiledApplication);
        const profileEdge = (0, composed_application_runtime_js_1.parseCompiledApplication)(profileEdgeLineage);
        const target = profileEdge.applications.at(-2);
        strict_1.default.ok(target);
        strict_1.default.ok((0, composed_application_suite_js_1.equalNormalizedDefinition)(target.normalizedDefinitionBytes, profileEdge.application.normalizedDefinitionBytes), 'this direction is only meaningful while the head is a profile sibling');
        // The tenant must already serve that head for the rollback to be eligible at
        // all, exactly as direction 2 records below.
        const profileEdgeSlug = `${tenantSlug}-profile-edge`;
        const profileEdgeRuntime = await (0, composed_application_suite_js_1.createRuntime)(profileEdgeLineage, databaseUrl, profileEdgeSlug);
        strict_1.default.equal(profileEdgeRuntime.releaseRoot, profileEdge.application.compiled.releaseRoot);
        await profileEdgeRuntime.close();
        await strict_1.default.rejects((0, composed_application_suite_js_1.createRuntime)(profileEdgeLineage, databaseUrl, profileEdgeSlug, {
            kind: 'rollback',
            targetReleaseRoot: target.compiled.releaseRoot,
        }), (error) => {
            strict_1.default.ok(error instanceof release_reverse_transition_policy_js_1.ReleaseReverseTransitionRefusal);
            strict_1.default.equal(error.code, 'ROLLBACK_ACROSS_PROFILE_ONLY_EDGE');
            strict_1.default.match(error.message, /shares its package revision/u);
            return true;
        }, 'ADR-0047 §6: a profile-only edge refuses by its own name, not as a wrong predecessor');
    }, 
    // The 1 GB volume the combined parent took when its two installs filled
    // the default 256 MB at lineage entry 6 (sqlstate 53100).
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
// DIRECTION 2 of the pair above, on a database of its own.
(0, node_test_1.default)('ADR-0047 §6 leaves a source-changing rollback edge eligible, serving it only after verification', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('rollback-edge-source-changing', async ({ connection }) => {
        const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath);
        const databaseUrl = (0, composed_application_suite_js_1.connectionUrl)(connection);
        const tenantSlug = 'composed-tenant-b';
        // ADR-0066: the source-changing synthetic edge has a usable target.
        // Actual successful rollback discriminates this from deny-every-edge.
        // The obsolete pre-search first-party target is no longer retained.
        const sourceChangingLineage = (0, composed_application_suite_js_1.syntheticSourceChangingLineage)(compiledApplication);
        const truncated = (0, composed_application_runtime_js_1.parseCompiledApplication)(sourceChangingLineage);
        const sourceChangingTarget = truncated.applications.at(-2);
        strict_1.default.ok(sourceChangingTarget);
        strict_1.default.ok(!(0, composed_application_suite_js_1.equalNormalizedDefinition)(sourceChangingTarget.normalizedDefinitionBytes, truncated.application.normalizedDefinitionBytes), 'direction 2 must cross an edge whose endpoints differ in source');
        // The tenant must already be serving this head before the rollback is
        // eligible at all: on a fresh tenant `activeLineageIndex` is still the
        // fresh-install intermediate, so the index check at the FIRST refusal site
        // fires and control never reaches the authorization this direction is about.
        //
        // This fixture serves only the source-changing tenant; the profile-only
        // discriminator above has its own database and the same unchanged bound.
        const sourceEdgeSlug = `${tenantSlug}-source-edge`;
        const sourceEdgeRuntime = await (0, composed_application_suite_js_1.createRuntime)(sourceChangingLineage, databaseUrl, sourceEdgeSlug);
        strict_1.default.equal(sourceEdgeRuntime.releaseRoot, truncated.application.compiled.releaseRoot);
        await sourceEdgeRuntime.close();
        const reversed = await (0, composed_application_suite_js_1.createRuntime)(sourceChangingLineage, databaseUrl, sourceEdgeSlug, {
            kind: 'rollback',
            targetReleaseRoot: sourceChangingTarget.compiled.releaseRoot,
        });
        try {
            strict_1.default.equal(reversed.releaseRoot, sourceChangingTarget.compiled.releaseRoot, 'a source-changing edge remains eligible and serves only after verification');
        }
        finally {
            await reversed.close();
        }
    }, 
    // The 1 GB volume the combined parent took when its two installs filled
    // the default 256 MB at lineage entry 6 (sqlstate 53100).
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
