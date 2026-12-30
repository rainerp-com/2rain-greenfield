"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const empty_application_definition_js_1 = require("../../apps/web/scripts/empty-application-definition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const helpers_js_1 = require("./helpers.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// Release roots recorded on `main` at 66c8d96, BEFORE v1 was cut. Frozen
// rather than compared against a second fresh compile: comparing two fresh
// compiles proves DETERMINISM, not identity with the pre-cut output, and a
// deterministic change to v0 lowering would move both and stay green.
const PRE_CUT_V0_RELEASE_ROOTS = Object.freeze({
    bootstrap: '283ce0505f8f8349f5841d594183dd39f2b6f91ae4c303c4257d632930c329c3',
    'vertical-v1': '07819a2ec1e2e9288294d53f3bb66daa767ffaf62754b01ad40aadc721a0f5f7',
});
// Victim: `ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION` and the
// DEFAULT_COMPILER_PROFILE key in compiler.ts. The analogue on the language
// axis is `legal-entity-query-scope.test.ts`'s "cutting v4 leaves v3 output
// byte-identical", which fired correctly during proj-disc's design pass.
(0, node_test_1.default)('cutting compiler-semantic profile v1 leaves v0 output byte-identical', () => {
    // Observed DIRECTLY on the constant. test/compiler/helpers.ts derives its
    // profile from the package under compile and would never notice this
    // constant moving -- the language control's first run missed exactly that
    // and passed while the default profile pointed at the unadopted version.
    // A control that derives the profile from the artifact cannot see the
    // defect it exists to catch, so this half must not go through a compile.
    //
    // On its own this assertion is DEGENERATE, and `profile-v2-adoption` MADE IT
    // WORSE rather than resolving it. The degeneracy does not move position; it
    // deepens, and the packet that deepened it says so here rather than leaving
    // the next reader to find out.
    //
    // Adopted and latest-readable are both v2 now, so a "take the last readable
    // member" implementation still satisfies this. That much is the same as
    // before. What CHANGED is that the compiler-semantic axis used to be the one
    // place in the tree where the two rules could actually disagree: readable was
    // [v0, v1, v2] while adoption sat on v1, so substituting
    // `SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.at(-1)` for the adopted
    // constant moved the default profile from v1 to v2 and would have moved every
    // recorded release root -- a loud, unmissable red.
    //
    // Adoption consumed that, at the time: compiler-semantic readable was
    // [v0, v1, v2] with v2 adopted, so `.at(-1)` matched the adopted constant.
    //
    // AI-UNDO-1 RE-ARMED IT. It cut v3 without adopting it, so the
    // compiler-semantic axis is again [v0, v1, v2, v3] with v2 adopted.
    // Substituting `.at(-1)` for the adopted constant would now compile every
    // default release under v3: the agent-discovery chunk gains the
    // reversibility key and check:app-release goes red. The language axis
    // ([v0-experimental, v1..v5], v5 adopted) is still adopted == last.
    //
    // The separate selector proof below still carries EXACTLY the weight its own
    // comment claims, no more: `selectAdoptedProfileVersion` is genuinely proven
    // on a constructed readable set whose adopted member is not its last, and
    // that proof is unaffected by adoption. What it does not establish, and never
    // did, is that production is BUILT by that function rather than by an inlined
    // rule that happens to agree -- "the default profile is the selector applied
    // to the live axes" is an equality between two expressions that cannot
    // disagree while adoption is last. It armed when v3 was cut without being
    // adopted (AI-UNDO-1).
    //
    // This is `adoption-selector-seam`'s subject, not this packet's, and this
    // packet did not repair it. It is recorded here because a row saying "gates
    // the NEXT version cut" now understates the position: the next cut is the
    // first moment ANY gate in the tree can observe the choice.
    strict_1.default.equal(index_js_2.DEFAULT_COMPILER_PROFILE.compilerSemanticProfileVersion, index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION);
    strict_1.default.equal(index_js_2.MODULE_COMPILER_PROFILE.compilerSemanticProfileVersion, index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION);
    // The axis is append-only: v0 stays readable after v1 is cut, and the
    // adopted version is a member of the supported list rather than a free
    // string. Cutting a version never renames or drops an existing one.
    strict_1.default.deepEqual([...index_js_2.SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS], [
        index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION,
        index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION,
        index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION,
        // Cut by AI-UNDO-1 (the reversibility key); adopted with v4.
        index_js_2.COMPILER_SEMANTIC_PROFILE_V3_VERSION,
        // Cut and adopted by LIST-SEARCH-1 (the stored search key).
        index_js_2.COMPILER_SEMANTIC_PROFILE_V4_VERSION,
    ]);
    strict_1.default.ok(index_js_2.SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.includes(index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION));
    // The byte-identity half. Compiled at an EXPLICIT v0 so it is independent of
    // wherever the default currently points, which is what lets these two halves
    // together cover both the constant and the output.
    for (const [name, expectedRoot] of Object.entries(PRE_CUT_V0_RELEASE_ROOTS)) {
        strict_1.default.equal(compileAt(name, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION).releaseRoot, expectedRoot, `${name} v0 release root moved when v1 was cut`);
    }
});
// Pre-cut v1 roots, measured on `main` at 3b74fc1 BEFORE v2 was cut, from a
// clean checkout rather than from the branch that cuts it. Deriving them from
// the post-cut tree would be circular: it would record whatever the cut
// produced and then assert the cut did not change it.
const PRE_CUT_V1_RELEASE_ROOTS = Object.freeze({
    bootstrap: 'b8d5353634eec9b97e146523801b333a993117fc67196fb033f740142c5a0093',
    'vertical-v1': '64bf0535c2453feade300de7c5d46ec85a48bd2bb8c3f7d5d051515117dd80ee',
});
// The control ADR-0047's Consequences owes on every new cut, now on v2. Its v1
// sibling above is what fired correctly when v1 was cut; this is the same
// instrument one version along, and it is what makes "cutting is inert"
// observable rather than asserted. `U5b` relies on that inertness: every field
// it gates on v2 is invisible until adoption, and if a cut were NOT inert the
// recorded lineage would move the moment the constant was appended.
(0, node_test_1.default)('cutting compiler-semantic profile v2 leaves v1 output byte-identical', () => {
    for (const [name, expectedRoot] of Object.entries(PRE_CUT_V1_RELEASE_ROOTS)) {
        strict_1.default.equal(compileAt(name, index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION).releaseRoot, expectedRoot, `${name} v1 release root moved when v2 was cut`);
    }
});
// HALF ONE of the adoption rule: the selector is exercised on a CONSTRUCTED
// readable set whose adopted member is not its last, so "take the latest
// readable version" -- the defect -- produces a recorded red. Against today's
// live constants the two rules agree, which is exactly why this cannot be
// proven from the constants alone.
(0, node_test_1.default)('the adoption selector takes the adopted version, not the latest readable', () => {
    const readable = ['v0', 'v1'];
    strict_1.default.equal((0, index_js_2.selectAdoptedProfileVersion)(readable, 'v0'), 'v0');
    strict_1.default.notEqual((0, index_js_2.selectAdoptedProfileVersion)(readable, 'v0'), readable.at(-1));
    strict_1.default.equal((0, index_js_2.selectAdoptedProfileVersion)(readable, 'v1'), 'v1');
    // The same shape as the live axes: three readable, adoption lagging by one.
    const threeReadable = ['v0', 'v1', 'v2'];
    strict_1.default.equal((0, index_js_2.selectAdoptedProfileVersion)(threeReadable, 'v1'), 'v1');
    // Fails closed rather than substituting a default.
    strict_1.default.throws(() => (0, index_js_2.selectAdoptedProfileVersion)(readable, 'v2'), /not a member of the readable set/u);
});
// HALF TWO: production routes through that selector rather than an inlined
// copy. Structural by nature -- while adoption and latest-readable coincide no
// runtime observation can separate them -- so this asserts the selector,
// applied to the real inputs, yields exactly what production selected. It
// arms fully the moment either axis cuts without adopting.
(0, node_test_1.default)('the default profile is the selector applied to the live axes', () => {
    strict_1.default.equal(index_js_2.DEFAULT_COMPILER_PROFILE.compilerSemanticProfileVersion, (0, index_js_2.selectAdoptedProfileVersion)(index_js_2.SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS, index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION));
    strict_1.default.equal(index_js_2.DEFAULT_COMPILER_PROFILE.languageVersion, (0, index_js_2.selectAdoptedProfileVersion)(index_js_1.SUPPORTED_LANGUAGE_VERSIONS, index_js_1.ADOPTED_LANGUAGE_VERSION));
});
// ADR-0047 §1: the profile is hashed whole into
// `releaseManifest.semanticProfileDigest`, which is what makes it a real
// discriminator rather than a label.
(0, node_test_1.default)('the compiler-semantic profile discriminates the release root', () => {
    const v0 = compileAt('vertical-v1', index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION);
    const v1 = compileAt('vertical-v1', index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION);
    strict_1.default.notEqual(v0.releaseRoot, v1.releaseRoot);
    strict_1.default.notEqual(v0.bundle.releaseManifest.semanticProfileDigest, v1.bundle.releaseManifest.semanticProfileDigest);
    strict_1.default.equal(v0.bundle.releaseManifest.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION);
    strict_1.default.equal(v1.bundle.releaseManifest.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION);
    // The attestation is the DURABLE per-entry discriminator -- it is what
    // reproduction reads back. It must carry the selected profile, not the
    // module constant, or a recorded entry cannot say what it was compiled under.
    strict_1.default.equal(v0.attestation.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION);
    strict_1.default.equal(v1.attestation.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION);
    // This packet lands the discriminator ALONE: no projection payload changes
    // shape at v1 yet. Pinning that here means the first consumer's added field
    // is visible as a deliberate move of this assertion, not as drift.
    const projectionArtifacts = (compiled) => compiled.bundle.releaseManifest.projections
        .map((projection) => [projection.instanceId, projection.artifactRoot])
        .sort((left, right) => (left[0] < right[0] ? -1 : 1));
    strict_1.default.deepEqual(projectionArtifacts(v0), projectionArtifacts(v1));
});
// ADR-0047 §4: the lineage advances when the OUTPUT CONTRACT changes, not only
// when the authored source does, so two consecutive entries may have
// byte-identical normalized definitions and different release roots. Observed
// on the recorded artifact rather than declared.
//
// ADDRESSED BY THE FACT, NOT BY POSITION -- corrected by `LANG-ADOPT-v5`.
// This read `at(-1)` and `at(-2)`, which named the pair only for as long as the
// profile-adoption entry stayed the head. It was the head for exactly one
// packet. The next entry appended for ANY reason silently re-pointed the
// control at a pair that has no reason to share a definition, and the control
// then fails while nothing it exists to protect has moved -- which is what an
// authored-source adoption did to it here. A control whose subject moves when
// the tree grows is not observing the fact it names.
(0, node_test_1.default)('consecutive lineage entries may share a normalized definition', () => {
    const lineage = readLineage();
    const sharedPairs = lineage.applications.flatMap((entry, index) => {
        const predecessor = lineage.applications[index - 1];
        return predecessor &&
            entry.normalizedDefinitionBytesBase64 ===
                predecessor.normalizedDefinitionBytesBase64
            ? [{ predecessor, successor: entry }]
            : [];
    });
    // Non-vacuity: an empty lineage, or one where no pair shares a definition,
    // would satisfy every assertion below by iterating nothing.
    strict_1.default.equal(sharedPairs.length, 1, 'exactly one recorded pair shares a normalized definition; a second means a lineage entry was minted with no reason recorded');
    const { predecessor, successor } = sharedPairs[0];
    strict_1.default.notEqual(successor.releaseRoot, predecessor.releaseRoot);
    // The axis that moved across this pair is the compiler-semantic profile, and
    // it moved FORWARD in the supported order. Asserting the two recorded
    // versions differ would also pass if history were rewritten backwards.
    strict_1.default.ok(index_js_2.SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.indexOf(successor.attestation.compilerSemanticProfileVersion) >
        index_js_2.SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.indexOf(predecessor.attestation.compilerSemanticProfileVersion), 'the shared-definition pair must advance along the compiler-semantic axis');
    strict_1.default.equal(predecessor.attestation.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION);
    // The predecessor is retired to history, never rewritten in place: its root
    // is recorded and may be activated, so overwriting it is the history rewrite
    // the freeze exists to prevent.
    strict_1.default.equal(predecessor.releaseManifest.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION);
    // The HEAD is a separate claim from the pair above, and it is the one that
    // was silently riding on the pair being at the end of the lineage: every
    // freshly minted entry compiles at the ADOPTED profile, whatever position it
    // lands in.
    strict_1.default.equal(lineage.applications.at(-1).attestation.compilerSemanticProfileVersion, index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION);
});
// ADR-0047 §5: every entry reproduces under the profile its OWN attestation
// records, never under today's constant. The red is asserted here rather than
// remembered -- reproduction that inherits the current constant fails at the
// bootstrap root, and that failure is the reason this control exists.
(0, node_test_1.default)('historical reproduction reads the profile from the entry, not the constant', () => {
    const lineage = readLineage();
    const bootstrap = lineage.bootstrap;
    const recorded = bootstrap.attestation.compilerSemanticProfileVersion;
    // The recorded profile differs from today's adopted one; without that this
    // control would be vacuous, because inheriting the constant and reading the
    // attestation would be indistinguishable.
    strict_1.default.notEqual(recorded, index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION);
    strict_1.default.equal(reproduceBootstrapUnder(bootstrap, recorded).status, 'compiled');
    const inherited = reproduceBootstrapUnder(bootstrap, index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION);
    strict_1.default.equal(inherited.status, 'failed');
    if (inherited.status !== 'failed')
        return;
    strict_1.default.deepEqual(inherited.diagnostics.map((diagnostic) => diagnostic.code), ['COMPILER_HISTORICAL_REPRODUCTION_MISMATCH']);
});
// ADR-0043 keeps experimental lineage truncation available while the output
// protocol is v0-experimental, and ADR-0047 deliberately leaves it there. The
// truncation path re-compiles stored bytes and exact-compares against their
// recorded serialization, so it must use each entry's OWN recorded profile.
// `check:app-release` cannot catch a regression here: that command runs the
// ordinary verification path, never the flag.
//
// Built as a constructed lineage rather than the checked-in one because the
// real v0 history survives only under historical leniency, so truncation
// legitimately refuses it with "no valid application prefix to retain" -- a
// different outcome that would hide this defect.
// TITLE CORRECTED by `profile-v2-adoption` on review: it said "while the adopted
// profile is v1" and the body never asserted v1 -- it asserts only that adoption
// has moved OFF v0, which is what the control actually needs. The title was a
// version-pinned restatement of a version-agnostic assertion, so moving the
// constant to v2 made it read as a false claim about the tree. Named for the
// assertion instead, so the next adoption does not have to touch it.
(0, node_test_1.default)('--truncate-invalid-lineage retains a v0 prefix once adoption has moved off v0', () => {
    strict_1.default.notEqual(index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION, 'this control is only meaningful while adoption has moved off v0');
    const workspace = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'northstar-truncate-'));
    try {
        const authoredPath = (0, node_path_1.join)(workspace, 'app.authored.json');
        const compiledPath = (0, node_path_1.join)(workspace, 'app.compiled');
        const fixture = buildV0LineageWithInvalidSuffix(authoredPath, compiledPath);
        const run = (0, node_child_process_1.spawnSync)(process.execPath, [
            '--import',
            'tsx',
            'apps/web/scripts/compile-app-release.ts',
            '--truncate-invalid-lineage',
        ], {
            encoding: 'utf8',
            env: {
                ...process.env,
                NORTH_STAR_APP_AUTHORED_PATH: authoredPath,
                NORTH_STAR_APP_COMPILED_PATH: compiledPath,
            },
        });
        strict_1.default.equal(run.status, 0, `truncation failed: ${run.stderr || run.stdout}`);
        strict_1.default.match(run.stdout, /TRUNCATED_INVALID_LINEAGE kept=1 dropped=1 firstInvalid=1/u);
        const rewritten = (0, compiled_release_files_js_1.readCompiledRelease)(compiledPath);
        // Two entries, and the distinction between them is the whole point: the
        // invalid suffix is dropped, the valid v0 prefix is RETAINED byte-for-byte
        // under the profile it was recorded with, and the ordinary flow then mints
        // a fresh head at today's adopted profile. Truncation repairs the tail; it
        // never re-adopts or rewrites what it keeps.
        strict_1.default.equal(rewritten.applications.length, 2);
        strict_1.default.equal(rewritten.applications[0].releaseRoot, fixture.validRoot);
        strict_1.default.equal(rewritten.applications[0].attestation.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION);
        strict_1.default.equal(rewritten.applications[1].attestation.compilerSemanticProfileVersion, index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION);
        strict_1.default.notEqual(rewritten.applications[1].releaseRoot, fixture.validRoot, 'the re-minted head must be a new release, not the retained entry');
        // The bootstrap is reproduced, never re-minted.
        strict_1.default.equal(rewritten.bootstrap.releaseRoot, fixture.bootstrapRoot);
        strict_1.default.equal(rewritten.bootstrap.attestation.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION);
    }
    finally {
        (0, node_fs_1.rmSync)(workspace, { force: true, recursive: true });
    }
});
function compileAt(fixture, version) {
    const base = (0, helpers_js_1.compilerInput)((0, helpers_js_1.fixtureBytes)(fixture));
    return (0, helpers_js_1.mustCompile)({
        ...base,
        profile: { ...base.profile, compilerSemanticProfileVersion: version },
    });
}
/**
 * A lineage whose bootstrap and first application are valid and recorded at
 * compiler-semantic v0, followed by an entry that does not compile under
 * current conformance. Mirrors the shape `compile-app-release.ts` writes; the
 * serialized-release expression is copied verbatim from that script because
 * truncation exact-compares against it, key order included.
 */
/**
 * THE DISCRIMINATING TRUNCATION SPECIMEN.
 *
 * The v0-prefix control above executes `--truncate-invalid-lineage`, but it
 * cannot tell you anything about permission governance on that route: its
 * retained revision's acknowledgement is generated from its own complete
 * census, so narrowing has nothing to remove, and its invalid suffix declares
 * zero permissions and fails a different rule, so it would be dropped with or
 * without governance. Round 3's review said exactly that, and it was right.
 *
 * This specimen is built so that BOTH properties are load-bearing:
 *
 *   - RETAINED entry: plain `vertical-v1`, five permissions, while the
 *     checked-in list carries SIX. Narrowing must drop the sixth, or the entry
 *     is judged stale against a permission it never declared and the whole
 *     lineage loses its valid prefix.
 *   - DROPPED entry: `vertical-v1` plus one permission the list does NOT name.
 *     It must be refused as unbound. The test first proves this entry compiles
 *     cleanly WHEN acknowledged, so its refusal can only be governance and not
 *     some unrelated conformance rule.
 *
 * Remove narrowing and the retained entry dies; remove governance and the
 * dropped entry survives. Either way this test fails, which is what the
 * pre-existing control could not do.
 */
(0, node_test_1.default)('--truncate-invalid-lineage governs recorded revisions: it narrows to each revision census and drops one declaring an unacknowledged permission', () => {
    const workspace = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'northstar-truncate-governed-'));
    try {
        const authoredPath = (0, node_path_1.join)(workspace, 'app.authored.json');
        const compiledPath = (0, node_path_1.join)(workspace, 'app.compiled');
        const retainedAuthored = (0, helpers_js_1.authoredFixture)('vertical-v1');
        const listedExtra = permissionOn('northstar.bootstrap:permission.item_listed_extra', 'read');
        const unacknowledged = permissionOn('northstar.bootstrap:permission.item_unacknowledged', 'read');
        // The HEAD declares six; the checked-in list acknowledges those six.
        const headAuthored = withPermissions(retainedAuthored, [listedExtra]);
        // The DROPPED revision declares a seventh the list never names.
        const droppedAuthored = withPermissions(retainedAuthored, [unacknowledged]);
        const retainedBytes = (0, helpers_js_1.normalizedBytes)(retainedAuthored);
        const droppedBytes = (0, helpers_js_1.normalizedBytes)(droppedAuthored);
        const bootstrapBytes = (0, helpers_js_1.normalizedBytes)((0, empty_application_definition_js_1.emptyApplicationDefinition)(retainedAuthored));
        const bootstrap = compileFixtureAtV0(bootstrapBytes, null);
        const retained = compileFixtureAtV0(retainedBytes, (0, index_js_2.expectedActiveReleaseFrom)(bootstrap));
        const headCensus = (0, index_js_1.parseNormalizedApplicationPackageJson)((0, helpers_js_1.normalizedBytes)(headAuthored));
        const listEntries = headCensus.permissions.map((permission) => ({
            permissionId: permission.permissionId,
            resource: permission.resource.targetId,
        }));
        strict_1.default.equal(listEntries.length, 6);
        strict_1.default.ok(listEntries.some((entry) => entry.permissionId ===
            'northstar.bootstrap:permission.item_listed_extra'));
        strict_1.default.ok(!listEntries.some((entry) => entry.permissionId ===
            'northstar.bootstrap:permission.item_unacknowledged'));
        // The dropped revision is otherwise VALID: acknowledged in full it
        // compiles, so its refusal below is governance and nothing else.
        const droppedCensus = (0, index_js_1.parseNormalizedApplicationPackageJson)(droppedBytes);
        const acknowledgedInFull = (0, index_js_2.compileApplicationRelease)(compilerInputAtV0(droppedBytes, (0, index_js_2.expectedActiveReleaseFrom)(retained)), {
            entries: droppedCensus.permissions.map((permission) => ({
                permissionId: permission.permissionId,
                resource: permission.resource.targetId,
            })),
            packageId: droppedCensus.package.packageId,
        });
        strict_1.default.equal(acknowledgedInFull.status, 'compiled', `the dropped revision must be valid apart from governance: ${JSON.stringify(acknowledgedInFull.status === 'failed'
            ? acknowledgedInFull.diagnostics
            : [])}`);
        (0, node_fs_1.writeFileSync)(authoredPath, JSON.stringify(headAuthored));
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(workspace, unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_FILE), JSON.stringify({
            header: ['discriminating truncation specimen'],
            packages: { [headCensus.package.packageId]: listEntries },
            schemaVersion: unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_VERSION,
        }));
        writeEmptyCurrentPolicyBindings(workspace, headCensus.package.packageId);
        (0, compiled_release_files_js_1.writeCompiledRelease)(compiledPath, {
            applications: [
                serializeRelease(retainedBytes, retained),
                {
                    attestation: {
                        compilerSemanticProfileVersion: index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION,
                    },
                    normalizedDefinitionBytesBase64: Buffer.from(droppedBytes).toString('base64'),
                    outputProtocolVersion: 'northstar.compiler-output/v0-experimental',
                    releaseRoot: '0'.repeat(64),
                },
            ],
            bootstrap: serializeRelease(bootstrapBytes, bootstrap),
            schemaVersion: 'northstar.web:compiled-application-release/v2',
        });
        const run = (0, node_child_process_1.spawnSync)(process.execPath, [
            '--import',
            'tsx',
            'apps/web/scripts/compile-app-release.ts',
            '--truncate-invalid-lineage',
        ], {
            encoding: 'utf8',
            env: {
                ...process.env,
                NORTH_STAR_APP_AUTHORED_PATH: authoredPath,
                NORTH_STAR_APP_COMPILED_PATH: compiledPath,
            },
        });
        strict_1.default.equal(run.status, 0, `truncation failed: ${run.stderr || run.stdout}`);
        strict_1.default.match(run.stdout, /TRUNCATED_INVALID_LINEAGE kept=1 dropped=1 firstInvalid=1/u, 'the narrowed revision must be retained and the unacknowledged one dropped');
        // Truncation drops the invalid suffix and then mints the current head, so
        // the rewritten lineage is [retained, head] -- two entries, and the
        // unacknowledged revision is not one of them. Its root is known because
        // the pre-check above compiled it WITH a full acknowledgement.
        const rewritten = (0, compiled_release_files_js_1.readCompiledRelease)(compiledPath);
        const roots = rewritten.applications.map((entry) => entry.releaseRoot);
        strict_1.default.equal(roots[0], retained.releaseRoot, 'the narrowed revision is retained');
        strict_1.default.equal(roots.length, 2, 'the head is minted after the suffix is dropped');
        strict_1.default.ok(acknowledgedInFull.status === 'compiled' &&
            !roots.includes(acknowledgedInFull.releaseRoot), 'the revision declaring an unacknowledged permission must not survive truncation');
    }
    finally {
        (0, node_fs_1.rmSync)(workspace, { force: true, recursive: true });
    }
});
function permissionOn(permissionId, action) {
    return {
        action,
        kind: 'permissionDefinition',
        label: 'probe permission',
        permissionId,
        resource: {
            kind: 'entityReference',
            schemaVersion: 'v3',
            targetId: 'northstar.bootstrap:entity.item',
        },
        schemaVersion: 'v3',
    };
}
function withPermissions(authored, extra) {
    const next = structuredClone(authored);
    const permissions = next.permissions;
    strict_1.default.ok(Array.isArray(permissions));
    next.permissions = [...permissions, ...extra];
    return next;
}
function compilerInputAtV0(normalizedDefinitionBytes, expectedActiveRelease) {
    const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            compilerSemanticProfileVersion: index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION,
            languageVersion: normalizedDefinition.languageVersion,
            normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
        },
    };
}
function buildV0LineageWithInvalidSuffix(authoredPath, compiledPath) {
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v1');
    const bootstrapBytes = (0, helpers_js_1.normalizedBytes)((0, empty_application_definition_js_1.emptyApplicationDefinition)(authored));
    const applicationBytes = (0, helpers_js_1.normalizedBytes)(authored);
    const bootstrap = compileFixtureAtV0(bootstrapBytes, null);
    const application = compileFixtureAtV0(applicationBytes, (0, index_js_2.expectedActiveReleaseFrom)(bootstrap));
    // Normalizes cleanly but fails current conformance, which is precisely the
    // "invalid suffix" truncation exists to drop.
    const invalidBytes = (0, helpers_js_1.fixtureBytes)('partial-lowering');
    (0, node_fs_1.writeFileSync)(authoredPath, JSON.stringify(authored));
    // A release-input directory carries its acknowledgement of every declared
    // permission no evaluator binds; the release script refuses to compile the
    // head without one (policy-unbound-refusal). This fixture's is derived from
    // its own census, written beside its authored file exactly as the real one is.
    const census = (0, index_js_1.parseNormalizedApplicationPackageJson)(applicationBytes);
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)((0, node_path_1.dirname)(authoredPath), unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_FILE), JSON.stringify({
        header: ['truncation fixture: every declared permission acknowledged'],
        packages: {
            [census.package.packageId]: census.permissions.map((permission) => ({
                permissionId: permission.permissionId,
                resource: permission.resource.targetId,
            })),
        },
        schemaVersion: unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_VERSION,
    }));
    writeEmptyCurrentPolicyBindings((0, node_path_1.dirname)(authoredPath), census.package.packageId);
    (0, compiled_release_files_js_1.writeCompiledRelease)(compiledPath, {
        applications: [
            serializeRelease(applicationBytes, application),
            {
                attestation: {
                    compilerSemanticProfileVersion: index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION,
                },
                normalizedDefinitionBytesBase64: Buffer.from(invalidBytes).toString('base64'),
                outputProtocolVersion: 'northstar.compiler-output/v0-experimental',
                releaseRoot: '0'.repeat(64),
            },
        ],
        bootstrap: serializeRelease(bootstrapBytes, bootstrap),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    });
    return {
        bootstrapRoot: bootstrap.releaseRoot,
        validRoot: application.releaseRoot,
    };
}
function writeEmptyCurrentPolicyBindings(directory, packageId) {
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(directory, unbound_permission_acknowledgement_js_1.CURRENT_POLICY_BINDINGS_FILE), JSON.stringify({
        packages: { [packageId]: [] },
        schemaVersion: unbound_permission_acknowledgement_js_1.CURRENT_POLICY_BINDINGS_VERSION,
    }));
}
function compileFixtureAtV0(normalizedDefinitionBytes, expectedActiveRelease) {
    const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
    const result = (0, index_js_2.compileApplication)({
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            compilerSemanticProfileVersion: index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION,
            languageVersion: normalizedDefinition.languageVersion,
            normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
        },
    });
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function serializeRelease(normalizedDefinitionBytes, compiled) {
    return {
        attestation: compiled.attestation,
        artifacts: compiled.bundle.artifacts.map((artifact) => ({
            ...artifact,
            canonicalBytesBase64: Buffer.from(artifact.canonicalBytes).toString('base64'),
            canonicalBytes: undefined,
        })),
        nodeContracts: compiled.bundle.nodeContracts,
        normalizedDefinitionBytesBase64: Buffer.from(normalizedDefinitionBytes).toString('base64'),
        outputProtocolVersion: compiled.bundle.outputProtocolVersion,
        releaseManifest: compiled.bundle.releaseManifest,
        releaseManifestBytesBase64: Buffer.from(compiled.bundle.releaseManifestBytes).toString('base64'),
        releaseRoot: compiled.releaseRoot,
        stagedArtifactHashes: compiled.stagedArtifacts.map((artifact) => artifact.contentHash),
    };
}
/** Every relation input in an entry's decoded artifact bytes. */
function relationInputsIn(entry) {
    const found = [];
    const walk = (node) => {
        if (node === null || typeof node !== 'object')
            return;
        if (Array.isArray(node)) {
            node.forEach(walk);
            return;
        }
        const record = node;
        if (Array.isArray(record.relationInputs)) {
            found.push(...record.relationInputs);
        }
        Object.values(record).forEach(walk);
    };
    for (const artifact of entry.artifacts) {
        try {
            walk(JSON.parse(Buffer.from(artifact.canonicalBytesBase64, 'base64').toString('utf8')));
        }
        catch {
            // Not every artifact is JSON; a non-JSON artifact carries no relation
            // input and is correctly skipped rather than failing the scan.
        }
    }
    return found;
}
/** Artifacts whose decoded bytes contain the given key, by artifactKind. */
function artifactsCarrying(entry, key) {
    return entry.artifacts
        .filter((artifact) => Buffer.from(artifact.canonicalBytesBase64, 'base64')
        .toString('utf8')
        .includes(`"${key}"`))
        .map((artifact) => artifact.artifactKind);
}
/**
 * THE CONTROL THIS PACKET EXISTS TO SHIP, and it is written against a named
 * prior failure rather than invented.
 *
 * `U5b` declared `disclosureTier` on a real slot, minted a lineage entry, and
 * reported eight artifacts differing between the two entries. **The tier
 * appeared in ZERO artifacts of either one.** All eight differences were digest
 * churn -- release roots and cache inputs folding in a changed profile hash --
 * and every count-based or digest-based assertion available at the time was
 * satisfied by that. ADR-0047 §4a is the rule written from it: a feature that
 * reaches no artifact must not mint an entry.
 *
 * So a digest is not evidence that a field shipped. This reads the entry's
 * artifact BYTES, decodes them, and counts the field itself.
 *
 * The pair is the discrimination: the last v1 entry before adoption and the
 * first v2 entry. Asserting only the presence half would be
 * satisfied by a projection that emitted the key under every profile, which is
 * precisely what would have moved the recorded roots and broken history.
 */
(0, node_test_1.default)('the adopted entry carries the gated fields in ARTIFACTS, not only in digests', () => {
    const lineage = readLineage();
    // THE PAIR IS LOCATED BY THE ADOPTION EDGE, NOT BY POSITION -- corrected by
    // `inventory-form-anatomy` (ADR-0054), the first packet to append an entry
    // after adoption. This read `.at(-1)`/`.at(-2)`, which named the edge only
    // while the v2 entry happened to be last; one ordinary authored-source entry
    // put a v2 entry at BOTH indices and the straddle assertion below failed
    // while nothing it protects had moved. That is exactly the defect the sibling
    // `consecutive lineage entries...` test above was rewritten to fix -- "a
    // control whose subject moves when the tree grows is not observing the fact
    // it names" -- and the class survived one test over. The edge is a property
    // of the lineage, so it is found as one: the FIRST v2 entry and the entry
    // immediately before it. That pair is now stable for every future entry.
    const adoptedIndex = lineage.applications.findIndex((entry) => entry.attestation.compilerSemanticProfileVersion ===
        index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    // Non-vacuity: no v2 entry at all, or one at index 0, leaves `previous`
    // undefined and every assertion below reading nothing.
    strict_1.default.ok(adoptedIndex > 0, 'the lineage must record a v2 entry with at least one entry before it, or there is no edge to straddle');
    const adopted = lineage.applications[adoptedIndex];
    const previous = lineage.applications[adoptedIndex - 1];
    strict_1.default.equal(adopted.attestation.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    strict_1.default.equal(previous.attestation.compilerSemanticProfileVersion, index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION, 'the pair must straddle the adoption or neither half discriminates');
    // targetEntityId -- the field `relation-scoped-enumeration` is blocked on.
    // Counted per relation input rather than per artifact, because "some artifact
    // mentions the key" would be satisfied by one relation out of six.
    const previousRelations = relationInputsIn(previous);
    const adoptedRelations = relationInputsIn(adopted);
    strict_1.default.ok(previousRelations.length > 0, 'the recorded release must declare relation inputs, or this reads nothing');
    strict_1.default.equal(adoptedRelations.length, previousRelations.length, 'adoption must not change how many relations exist, only what they carry');
    strict_1.default.equal(previousRelations.filter((relation) => relation.targetEntityId !== undefined).length, 0, 'no v1 relation input may carry a target, or the recorded roots would have moved');
    strict_1.default.equal(adoptedRelations.filter((relation) => relation.targetEntityId !== undefined)
        .length, adoptedRelations.length, 'every v2 relation input carries its target; a picker resolves its list from exactly this');
    // disclosureTier -- the field `U5b` measured in zero artifacts.
    strict_1.default.deepEqual(artifactsCarrying(previous, 'disclosureTier'), [], 'the v1 entry must carry the tier in no artifact -- this is the state U5b measured');
    strict_1.default.ok(artifactsCarrying(adopted, 'disclosureTier').length > 0, 'the v2 entry must carry the tier in a real artifact, which is what U5b could not claim');
    // The digest-churn twin, stated as an assertion so the distinction this test
    // rests on is itself observed: artifacts DO differ by hash across the pair,
    // and that difference is exactly what proved nothing last time.
    const previousHashes = new Set(previous.artifacts.map((artifact) => artifact.contentHash));
    strict_1.default.ok(adopted.artifacts.some((artifact) => !previousHashes.has(artifact.contentHash)), 'artifacts differ by digest across the pair, which is necessary and never sufficient');
});
function readLineage() {
    // ADR-0066: history reproduction is tested on a synthetic lineage, never
    // coupled to the number of disposable first-party releases retained today.
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    const bootstrapBytes = (0, helpers_js_1.normalizedBytes)((0, empty_application_definition_js_1.emptyApplicationDefinition)(definition));
    const bootstrap = compileFixtureAtV0(bootstrapBytes, null);
    let previous = bootstrap;
    const applications = [];
    // The head is minted at the ADOPTED profile (v4 since LIST-SEARCH-1) by an
    // authored-source edit after the v2 entry, so only v0 -> v1 shares bytes.
    for (const version of [
        index_js_2.COMPILER_SEMANTIC_PROFILE_VERSION,
        index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION,
        index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION,
        index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION,
    ]) {
        if (version === index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION) {
            definition.package.version = '1.0.1';
        }
        else if (version === index_js_2.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION) {
            definition.package.version = '1.0.2';
        }
        const bytes = (0, helpers_js_1.normalizedBytes)(definition);
        const base = (0, helpers_js_1.compilerInput)(bytes, (0, index_js_2.expectedActiveReleaseFrom)(previous));
        previous = (0, helpers_js_1.mustCompile)({
            ...base,
            profile: { ...base.profile, compilerSemanticProfileVersion: version },
        });
        applications.push(serializeRelease(bytes, previous));
    }
    return {
        applications,
        bootstrap: serializeRelease(bootstrapBytes, bootstrap),
    };
}
function reproduceBootstrapUnder(entry, version) {
    const normalizedDefinitionBytes = new Uint8Array(Buffer.from(entry.normalizedDefinitionBytesBase64, 'base64'));
    const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
    return (0, index_js_2.reproduceHistoricalApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            compilerSemanticProfileVersion: version,
            languageVersion: normalizedDefinition.languageVersion,
            normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
        },
    }, { releaseRoot: entry.releaseRoot });
}
