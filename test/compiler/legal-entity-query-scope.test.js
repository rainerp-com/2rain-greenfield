"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const helpers_js_1 = require("./helpers.js");
const v3_definition_js_1 = require("./v3-definition.js");
const v4_definition_js_1 = require("./v4-definition.js");
const ENTITY_A = '5a2b6f10-9c31-4d8e-b7a4-1f0c2d3e4a5b';
const ENTITY_B = '7c4d8e20-1a53-4f6b-9d82-3e5a7c9b1d0f';
function normalizedBytesFor(definition) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function catalogQuery(definition, queryId) {
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(normalizedBytesFor(definition)));
    const catalog = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const query = catalog.queries.find((candidate) => candidate.queryId === queryId);
    strict_1.default.ok(query, `compiled catalog is missing ${queryId}`);
    return query;
}
function rejectionReason(receipt) {
    strict_1.default.equal(receipt.outcome, 'rejected');
    return receipt.outcome === 'rejected' ? receipt.reason : '';
}
function diagnosticCodes(action) {
    try {
        action();
    }
    catch (error) {
        strict_1.default.ok(error instanceof index_js_1.CanonicalModelError);
        return error.diagnostics.map((entry) => entry.code);
    }
    throw new Error('expected the canonical model to refuse this document');
}
// THE ADR-0021 CONTROL. Adding a spelling to a released version retroactively
// widens it, so the member must be unreachable at v3. The victim is the absence
// of `legalEntityScope` from `normalizedV3RowQueryDefinition` and
// `normalizedAggregateQueryDefinition` in schemas.ts: adding the optional
// member to either v3 shape, or relaxing either `z.strictObject` to a loose
// object, turns both refusals below into silent acceptance.
(0, node_test_1.default)('a v3 document carrying legalEntityScope is rejected on both query branches', () => {
    const v3Aggregate = (0, v3_definition_js_1.v3AggregateModule)();
    const aggregate = (0, v4_definition_js_1.requireQuery)(v3Aggregate, v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    aggregate.parameters.push((0, v4_definition_js_1.parameterDefinition)(v4_definition_js_1.V4_SCOPE_IDS.aggregateScopeParameter, 30, index_js_1.LANGUAGE_VERSIONS.v3));
    aggregate.legalEntityScope = (0, v4_definition_js_1.legalEntityScope)('exactlyOne', v4_definition_js_1.V4_SCOPE_IDS.aggregateScopeParameter, index_js_1.LANGUAGE_VERSIONS.v3);
    strict_1.default.ok(diagnosticCodes(() => (0, index_js_1.normalizeApplicationPackage)(v3Aggregate)).includes('CANON_SCHEMA_INVALID'), 'v3 admitted the v4 aggregate operand');
    const v3Row = (0, v3_definition_js_1.v3AggregateModule)();
    const row = (0, v4_definition_js_1.requireQuery)(v3Row, v4_definition_js_1.V4_SCOPE_IDS.rowQuery);
    row.parameters = [
        (0, v4_definition_js_1.parameterDefinition)(v4_definition_js_1.V4_SCOPE_IDS.rowScopeParameter, 10, index_js_1.LANGUAGE_VERSIONS.v3),
    ];
    row.legalEntityScope = (0, v4_definition_js_1.legalEntityScope)('nonEmptySet', v4_definition_js_1.V4_SCOPE_IDS.rowScopeParameter, index_js_1.LANGUAGE_VERSIONS.v3);
    strict_1.default.ok(diagnosticCodes(() => (0, index_js_1.normalizeApplicationPackage)(v3Row)).includes('CANON_SCHEMA_INVALID'), 'v3 admitted the v4 row operand');
    // Negative control for the control: the identical documents at v4 normalize.
    // Without this, deleting the member from v4 entirely would leave both
    // refusals above green while the packet shipped nothing.
    strict_1.default.doesNotThrow(() => (0, index_js_1.normalizeApplicationPackage)((0, v4_definition_js_1.v4ScopedModule)()));
});
/**
 * REVIEW FINDING 1. The v3 family's node schemas admit `v3` and `v4`, so
 * version purity is not a schema property. Before this control the PUBLIC
 * authored parsers accepted a v3 package carrying a v4 node — a document every
 * prior reader rejected — and only `normalizeApplicationPackage` caught it.
 * Accepting it at the parser is retroactive widening even though
 * `legalEntityScope` itself stayed rejected.
 *
 * Victim: the `assertNodeVersionPurity` call in `parseAuthoredValue`
 * (normalize.ts). Deleting it makes the parse below succeed.
 */
(0, node_test_1.default)('the exported versioned schemas reject a v3 package carrying a v4 node', () => {
    // The EXPORTED SCHEMAS are public readers in their own right. Round 1 fixed
    // only the function parsers, which left this path open — every entry point
    // without its own guard was a hole, so purity now lives on the schema and
    // there is one authority instead of a guard per caller.
    const authored = (0, v3_definition_js_1.v3AggregateModule)();
    const cleanAuthored = structuredClone(authored);
    authored.queries[0].schemaVersion = index_js_1.LANGUAGE_VERSIONS.v4;
    strict_1.default.equal(index_js_1.VersionedAuthoredApplicationPackageSchema.safeParse(authored).success, false);
    strict_1.default.equal(index_js_1.VersionedAuthoredApplicationPackageSchema.safeParse(cleanAuthored).success, true);
    const normalized = (0, index_js_1.normalizeApplicationPackage)(cleanAuthored);
    const mixedNormalized = structuredClone(normalized);
    mixedNormalized.queries[0].schemaVersion = index_js_1.LANGUAGE_VERSIONS.v4;
    strict_1.default.equal(index_js_1.VersionedNormalizedApplicationPackageSchema.safeParse(mixedNormalized)
        .success, false);
    strict_1.default.equal(index_js_1.VersionedNormalizedApplicationPackageSchema.safeParse(normalized).success, true);
    // A whole v4 package is admitted, so the guard refuses MIXING, not v4.
    strict_1.default.equal(index_js_1.VersionedAuthoredApplicationPackageSchema.safeParse((0, v4_definition_js_1.v4ScopedModule)())
        .success, true);
});
(0, node_test_1.default)('the authored parsers reject a v3 package carrying a v4 node', () => {
    const mixed = (0, v3_definition_js_1.v3AggregateModule)();
    mixed.queries[0].schemaVersion = index_js_1.LANGUAGE_VERSIONS.v4;
    const wire = (0, index_js_1.canonicalize)(mixed);
    for (const parse of [
        index_js_1.parseAuthoredApplicationPackageJson,
        index_js_1.parseVersionedAuthoredApplicationPackageJson,
    ]) {
        strict_1.default.ok(diagnosticCodes(() => parse(wire)).includes('CANON_VERSION_MIXED'), parse.name);
    }
    // The unmixed document still parses, so the guard refuses mixing rather
    // than refusing v4.
    strict_1.default.doesNotThrow(() => (0, index_js_1.parseVersionedAuthoredApplicationPackageJson)((0, index_js_1.canonicalize)((0, v4_definition_js_1.v4ScopedModule)())));
});
// Victim: `v4NormalizedShape`/`v4AuthoredShape` in schemas.ts and the v4 entry
// in CANONICAL_LANGUAGE_PROFILES. Deleting either makes v4 unreadable and this
// normalization throws CANON_VERSION_UNSUPPORTED.
(0, node_test_1.default)('v4 normalizes, derives the operand parameter type, and round-trips', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, v4_definition_js_1.v4ScopedModule)());
    strict_1.default.equal(normalized.languageVersion, index_js_1.LANGUAGE_VERSIONS.v4);
    strict_1.default.equal(normalized.normalizationProfileVersion, 'northstar.normalization/v4');
    const queries = normalized.queries;
    const aggregate = queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    strict_1.default.equal(aggregate?.legalEntityScope?.cardinality, 'exactlyOne');
    const row = queries.find((query) => query.queryId === v4_definition_js_1.V4_SCOPE_IDS.rowQuery);
    strict_1.default.equal(row?.legalEntityScope?.cardinality, 'nonEmptySet');
    // The operand's type is derived, never authored: an author cannot assert a
    // second, disagreeing type for the same argument.
    const scopeParameter = row?.parameters?.find((parameter) => parameter.parameterId === v4_definition_js_1.V4_SCOPE_IDS.rowScopeParameter);
    strict_1.default.deepEqual(scopeParameter?.parameterType, {
        kind: 'legalEntityReferenceParameterType',
        schemaVersion: 'v4',
    });
    // Normalized authority equals the normalization of its authored projection.
    strict_1.default.equal((0, index_js_1.canonicalizeAndHash)((0, index_js_1.normalizeApplicationPackage)((0, v4_definition_js_1.v4ScopedModule)()))
        .contentHash, (0, index_js_1.canonicalizeAndHash)(normalized).contentHash);
});
// Victim: the scope-operand branch of `deriveQueryParameterTypes` in
// normalize.ts. Deleting the unresolved-operand push, or the conflict push,
// leaves a query whose declared operand names nothing or names two things.
(0, node_test_1.default)('v4 refuses an unresolved, conflicting, or unused scope operand', () => {
    const unresolved = (0, v4_definition_js_1.v4ScopedModule)();
    (0, v4_definition_js_1.requireQuery)(unresolved, v4_definition_js_1.V4_SCOPE_IDS.rowQuery).legalEntityScope =
        (0, v4_definition_js_1.legalEntityScope)('nonEmptySet', `${v4_definition_js_1.V4_SCOPE_IDS.rowScopeParameter}_absent`);
    strict_1.default.ok(diagnosticCodes(() => (0, index_js_1.normalizeApplicationPackage)(unresolved)).includes('CANON_QUERY_PARAMETER_UNRESOLVED'));
    // One parameter cannot be both the scope operand and a filter comparison
    // operand: the two positions imply different argument types.
    const conflicting = (0, v4_definition_js_1.v4ScopedModule)();
    const aggregate = (0, v4_definition_js_1.requireQuery)(conflicting, v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    aggregate.legalEntityScope = (0, v4_definition_js_1.legalEntityScope)('exactlyOne', v3_definition_js_1.V3_AGGREGATE_IDS.stockParameter);
    strict_1.default.ok(diagnosticCodes(() => (0, index_js_1.normalizeApplicationPackage)(conflicting)).includes('CANON_QUERY_LEGAL_ENTITY_SCOPE_PARAMETER_CONFLICT'));
    const unused = (0, v4_definition_js_1.v4ScopedModule)();
    delete (0, v4_definition_js_1.requireQuery)(unused, v4_definition_js_1.V4_SCOPE_IDS.rowQuery).legalEntityScope;
    strict_1.default.ok(diagnosticCodes(() => (0, index_js_1.normalizeApplicationPackage)(unused)).includes('CANON_QUERY_PARAMETER_UNUSED'));
});
// Victim: `legalEntityScopeCatalogEntry` and `queryParameterCatalogEntries` in
// projections.ts, and their two call sites in the version-aware decoration in
// compiler.ts. Deleting any of them compiles a query whose scope requirement is
// invisible to every reader of the catalog — which is exactly the state that
// made the read scope unreachable in the first place.
(0, node_test_1.default)('the compiled query catalog carries the operand on both branches', () => {
    const aggregate = catalogQuery((0, v4_definition_js_1.v4ScopedModule)(), v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    strict_1.default.deepEqual(aggregate.legalEntityScope, {
        cardinality: 'exactlyOne',
        kind: 'queryLegalEntityScope',
        operand: {
            kind: 'queryParameterReference',
            parameterId: v4_definition_js_1.V4_SCOPE_IDS.aggregateScopeParameter,
            schemaVersion: 'v4',
        },
        schemaVersion: 'v4',
    });
    const row = catalogQuery((0, v4_definition_js_1.v4ScopedModule)(), v4_definition_js_1.V4_SCOPE_IDS.rowQuery);
    strict_1.default.equal(row.legalEntityScope.cardinality, 'nonEmptySet');
    strict_1.default.deepEqual(row.parameters, [
        {
            orderKey: 10,
            parameterId: v4_definition_js_1.V4_SCOPE_IDS.rowScopeParameter,
            parameterType: {
                kind: 'legalEntityReferenceParameterType',
                schemaVersion: 'v4',
            },
        },
    ]);
    // Absent member means the query declares no operand. It never means "all",
    // and the compiler must not invent one.
    const unscoped = catalogQuery((0, v4_definition_js_1.v4UnscopedModule)(), v4_definition_js_1.V4_SCOPE_IDS.rowQuery);
    strict_1.default.equal(Object.hasOwn(unscoped, 'legalEntityScope'), false);
});
// Victim: the `cardinality === 'exactlyOne'` array branch and the
// `selection.length === 0` branch of evaluateLegalEntityScopeSelection in
// legal-entity-scope-kernel.ts. These are the two refusals the packet names.
(0, node_test_1.default)('exactlyOne refuses a set and nonEmptySet refuses an empty selection', () => {
    const evaluate = (cardinality, selection) => (0, index_js_1.evaluateLegalEntityScopeSelection)({
        cardinality,
        profileVersion: index_js_1.LEGAL_ENTITY_SCOPE_PROFILE_VERSION,
        selection,
    });
    strict_1.default.deepEqual(evaluate('exactlyOne', [ENTITY_A]), {
        kind: 'legalEntityScopeSelectionReceipt',
        outcome: 'rejected',
        reason: 'set-selection-for-exactly-one',
        schemaVersion: 'northstar.query-legal-entity-scope-kernel-receipt/v1',
    });
    strict_1.default.equal(rejectionReason(evaluate('nonEmptySet', [])), 'empty-selection');
    // Positive controls, so neither refusal above can pass by refusing
    // everything.
    const one = evaluate('exactlyOne', ENTITY_A);
    strict_1.default.equal(one.outcome, 'accepted');
    strict_1.default.deepEqual(one.outcome === 'accepted' ? one.members : null, [ENTITY_A]);
    const many = evaluate('nonEmptySet', [ENTITY_B, ENTITY_A]);
    strict_1.default.equal(many.outcome, 'accepted');
    strict_1.default.deepEqual(many.outcome === 'accepted' ? many.members : null, [
        ENTITY_A,
        ENTITY_B,
    ]);
    // Omission is a refusal, not "all" and not a narrower scope. This is the
    // false-zero path the whole operand exists to close.
    strict_1.default.equal(rejectionReason(evaluate('nonEmptySet', undefined)), 'selection-omitted');
    strict_1.default.equal(rejectionReason(evaluate('exactlyOne', null)), 'selection-omitted');
    // A scalar is not a one-member set, a duplicate is not collapsed, and a
    // non-canonical member is not repaired.
    for (const [cardinality, selection, reason] of [
        ['nonEmptySet', ENTITY_A, 'scalar-selection-for-non-empty-set'],
        ['nonEmptySet', [ENTITY_A, ENTITY_A], 'duplicate-member'],
        ['nonEmptySet', [ENTITY_A.toUpperCase()], 'invalid-member'],
        ['exactlyOne', 'not-a-uuid', 'invalid-member'],
        ['nonEmptySet', [ENTITY_A, 42], 'invalid-member'],
    ]) {
        strict_1.default.equal(rejectionReason(evaluate(cardinality, selection)), reason, `${cardinality} ${JSON.stringify(selection)}`);
    }
    // An unreadable request never yields an accepted receipt.
    strict_1.default.equal((0, index_js_1.evaluateLegalEntityScopeSelection)({
        cardinality: 'exactlyOne',
        profileVersion: 'northstar.query-legal-entity-scope-profile/v0',
        selection: ENTITY_A,
    }).outcome, 'rejected');
    strict_1.default.equal((0, index_js_1.evaluateLegalEntityScopeSelection)({
        cardinality: 'everyEntity',
        profileVersion: index_js_1.LEGAL_ENTITY_SCOPE_PROFILE_VERSION,
        selection: ENTITY_A,
    }).outcome, 'rejected');
});
// Victim: `ADOPTED_LANGUAGE_VERSION` and the DEFAULT_COMPILER_PROFILE key in
// compiler.ts:111. Pointing the default profile at the latest readable version
// instead migrates every package to v4 and moves every root.
(0, node_test_1.default)('cutting v4 leaves v3 output byte-identical', () => {
    // Observed directly, because test/compiler/helpers.ts derives its profile
    // from the package and would never notice this constant moving. The first
    // run of this control missed exactly that and passed while the default
    // profile pointed at v4.
    strict_1.default.equal(index_js_2.DEFAULT_COMPILER_PROFILE.languageVersion, index_js_1.ADOPTED_LANGUAGE_VERSION);
    strict_1.default.equal(index_js_2.DEFAULT_COMPILER_PROFILE.normalizationProfileVersion, index_js_1.ADOPTED_NORMALIZATION_PROFILE_VERSION);
    const v3 = normalizedBytesFor((0, v3_definition_js_1.v3AggregateModule)());
    // The unmodified default profile still compiles an ADOPTED-version package.
    // Using an unadopted-version module here would assert the opposite of this
    // control, so the fixture must FOLLOW adoption rather than name a version.
    //
    // It named `v4ScopedModule()`, which was the adopted-version fixture for
    // exactly one adoption cycle. `LANG-ADOPT-v5` moved adoption to v5 and this
    // arm went red as `failed` -- node-version purity refusing a v4 package under
    // a v5 profile -- while the v3 freeze it guards had not moved at all. That is
    // the `LANG-ADOPT` (v4) row's recorded latent firing: a fixture that passes
    // only because module and adopted version coincide.
    //
    // The precondition is named rather than assumed: this fixture carries a
    // legal-entity scope operand, which no version before v4 declares.
    strict_1.default.equal((0, index_js_1.languageHasLegalEntityQueryScope)(index_js_1.ADOPTED_LANGUAGE_VERSION), true);
    strict_1.default.equal((0, index_js_2.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: normalizedBytesFor((0, v4_definition_js_1.adoptedScopedModule)()),
        profile: { ...index_js_2.DEFAULT_COMPILER_PROFILE },
    }).status, 'compiled');
    // Frozen expected digest, measured on BOTH sides of the v4 adoption boundary
    // and found identical: pre-adoption main and this branch both produce
    // 921ee278... Comparing two fresh compiles to each other, as this control did
    // before, proves DETERMINISM, not identity with the pre-v4 output -- a
    // deterministic change to the v3 manifest would move both and stay green.
    // Re-derived by proj-disc-impl when compiler-semantic profile v1 was
    // adopted (ADR-0047). This pin guards the LANGUAGE axis, and the v3 language
    // output did not move: recompiling this fixture at an EXPLICIT
    // `northstar.compiler-semantic/v0-experimental` still produces 921ee278...,
    // the pre-adoption value. `compilerInput` spreads DEFAULT_COMPILER_PROFILE,
    // so the digest here now reflects the adopted profile.
    //
    // RE-DERIVED AGAIN by `profile-v2-adoption`, and the previous re-derivation's
    // own justification is now GATED rather than asserted in prose. The pin below
    // moved from aac9f52d... to e91ef814... The language axis did not move: the
    // v1 arm asserted immediately after this reproduces the PREVIOUS pin exactly,
    // so the only thing that changed is which profile `DEFAULT_COMPILER_PROFILE`
    // names. A comment claiming that could not fail; an assertion can.
    //
    // ONE CORRECTION TO THE PARAGRAPH ABOVE, measured rather than inherited:
    // proj-disc-impl recorded "exactly three keys move and all three are
    // profile-derived". That does NOT carry over to this adoption. FIVE top-level
    // release-manifest keys move v1 -> v2: `compilerSemanticProfileVersion`,
    // `semanticProfileDigest`, `cacheInputDigest` -- the three profile-derived
    // ones -- plus `projections` and `artifactClosure`. The two extra are correct
    // and are the point of the packet: v1 adoption added no projection payload,
    // whereas v2 has accumulated three real emissions (per-field kinds, the
    // disclosure tier, and relation targets), so projection content genuinely
    // changes. Do not copy the "three keys" claim forward again.
    const V3_RELEASE_MANIFEST_DIGEST_AT_V1 = 'aac9f52d2fe2fa592ec9df1a04f66d6d6ac4929f4b00ca047533bd7c9e5adce5';
    // RE-DERIVED by LIST-SEARCH-1, which adopted compiler-semantic v4: the pin
    // moved from e91ef814... (now the explicit-v2 arm below, executed) to
    // 9c46a692.... Only the adopted profile moved, not the v3 language output.
    const V3_RELEASE_MANIFEST_DIGEST_AT_V2 = 'e91ef8145f144601cf30ab8a3d810f78e22f00b3b2164a911279f40798d10f4e';
    const V3_RELEASE_MANIFEST_DIGEST = '9c46a6921a316bd4383fa25650fa3a17c8eb02dc0195c4be686a94ae833b5d0a';
    const before = (0, index_js_1.canonicalizeAndHash)((0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(v3)).bundle.releaseManifest).contentHash;
    const again = (0, index_js_1.canonicalizeAndHash)((0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(v3)).bundle.releaseManifest).contentHash;
    strict_1.default.equal(before, again);
    strict_1.default.equal(before, V3_RELEASE_MANIFEST_DIGEST);
    // The language-axis arm, committed by `profile-v2-adoption` so that the claim
    // "the v3 LANGUAGE output did not move across a profile adoption" is executed
    // rather than believed. Recompiling the identical v3 bytes at an explicit
    // compiler-semantic v1 must still produce the pre-adoption digest. If a future
    // packet changes v3 language lowering, this reds -- which is the whole purpose
    // of the pin and is exactly what re-deriving the constant above would
    // otherwise have silently discarded.
    const atV1 = (0, index_js_1.canonicalizeAndHash)((0, helpers_js_1.mustCompile)({
        ...(0, helpers_js_1.compilerInput)(v3),
        profile: {
            ...(0, helpers_js_1.compilerInput)(v3).profile,
            compilerSemanticProfileVersion: index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION,
        },
    }).bundle.releaseManifest).contentHash;
    strict_1.default.equal(atV1, V3_RELEASE_MANIFEST_DIGEST_AT_V1, 'the v3 language output must be unchanged by the compiler-semantic adoption');
    strict_1.default.notEqual(atV1, V3_RELEASE_MANIFEST_DIGEST, 'and the two profiles must actually differ, or the arm above is comparing a compile with itself');
    const atV2 = (0, index_js_1.canonicalizeAndHash)((0, helpers_js_1.mustCompile)({
        ...(0, helpers_js_1.compilerInput)(v3),
        profile: {
            ...(0, helpers_js_1.compilerInput)(v3).profile,
            compilerSemanticProfileVersion: index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION,
        },
    }).bundle.releaseManifest).contentHash;
    strict_1.default.equal(atV2, V3_RELEASE_MANIFEST_DIGEST_AT_V2, 'the v3 language output must be unchanged by the v4 adoption');
    const manifest = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(v3)).bundle.releaseManifest;
    strict_1.default.equal(manifest.languageVersion, index_js_1.LANGUAGE_VERSIONS.v3);
    strict_1.default.equal(manifest.normalizationProfileVersion, 'northstar.normalization/v3');
    // A v4 package stamps v4, so the manifest dispatch is version-derived rather
    // than a hardcoded v3 that happens to be right.
    const v4Manifest = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(normalizedBytesFor((0, v4_definition_js_1.v4ScopedModule)()))).bundle.releaseManifest;
    strict_1.default.equal(v4Manifest.languageVersion, index_js_1.LANGUAGE_VERSIONS.v4);
    strict_1.default.equal(v4Manifest.normalizationProfileVersion, 'northstar.normalization/v4');
    strict_1.default.notEqual(v4Manifest.languageVersion, manifest.languageVersion);
});
/**
 * The legal-entity reference parameter type is MINTED by normalization, not
 * authored, and `CANON_VERSION_MIXED` refuses any node whose version disagrees
 * with the package envelope. A literal version on that node therefore makes
 * every LATER language version unnormalizable the moment it carries a scope
 * operand -- silently, and only for that one shape.
 *
 * This control exists because three separate version predicates were exercised
 * by the v5 cut and none of them could see this: a v5 package WITHOUT
 * `legalEntityScope` normalizes perfectly. The shape has to be present for the
 * defect to exist, so the control carries it.
 *
 * It is written against `LATEST_LANGUAGE_VERSION` rather than a literal, so the
 * next cut inherits the coverage instead of re-opening the same hole.
 */
(0, node_test_1.default)('a scope operand derives its parameter type at the package version, not a pinned one', () => {
    const latest = index_js_1.LATEST_LANGUAGE_VERSION;
    const scoped = replaceLanguageVersion((0, v4_definition_js_1.v4ScopedModule)(), index_js_1.LANGUAGE_VERSIONS.v4, latest);
    scoped.normalizationProfileVersion = `northstar.normalization/${latest}`;
    // 1. It normalizes at all. Before the fix this threw CANON_VERSION_MIXED.
    const normalized = (0, index_js_1.normalizeApplicationPackage)(scoped);
    strict_1.default.equal(normalized.languageVersion, latest);
    // 2. The derived node carries the PACKAGE's version.
    const row = normalized.queries.find((query) => query.queryId === v4_definition_js_1.V4_SCOPE_IDS.rowQuery);
    const scopeParameter = row?.parameters?.find((parameter) => parameter.parameterId === v4_definition_js_1.V4_SCOPE_IDS.rowScopeParameter);
    strict_1.default.deepEqual(scopeParameter?.parameterType, {
        kind: 'legalEntityReferenceParameterType',
        schemaVersion: latest,
    });
    // 3. Authored projection and renormalization reproduce identical bytes, so
    // the derived node round-trips rather than merely parsing once.
    const projected = (0, index_js_1.canonicalAuthoredProjection)(normalized);
    strict_1.default.equal((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(projected)), (0, index_js_1.canonicalize)(normalized));
});
function replaceLanguageVersion(value, from, to) {
    if (typeof value === 'string')
        return value === from ? to : value;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceLanguageVersion(entry, from, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceLanguageVersion(entry, from, to),
        ]));
    }
    return value;
}
/**
 * The normalization control above stops at the canonical model. It cannot see
 * the four version literals that lived in the RUNTIME's reader, and those were
 * the dangerous half: a v5 scoped query normalized, compiled, and was then
 * refused by `registeredSemanticQueryFromPinnedView` as a malformed pinned
 * catalog -- an admitter literal failing closed three layers from its cause.
 *
 * So this one presents the COMPILED catalog to the real gateway reader. It is
 * the shape the earlier control could not reach, and it is why "we added a
 * control" was not the same as "the path is covered".
 */
(0, node_test_1.default)('a compiled v5 scoped query is admitted by the runtime catalog reader', () => {
    const latest = index_js_1.LATEST_LANGUAGE_VERSION;
    const scoped = replaceLanguageVersion((0, v4_definition_js_1.v4ScopedModule)(), index_js_1.LANGUAGE_VERSIONS.v4, latest);
    scoped.normalizationProfileVersion = `northstar.normalization/${latest}`;
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(normalizedBytesFor(scoped)));
    const catalog = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const view = {
        projections: {
            query: {
                familyId: 'northstar.compiler:projection-family.query-catalog',
                payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
                payload: catalog,
            },
        },
    };
    const registered = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, v4_definition_js_1.V4_SCOPE_IDS.rowQuery);
    strict_1.default.ok(registered, 'the runtime must admit a legal scoped query at the newest language version');
    strict_1.default.equal(registered.legalEntityScope?.cardinality, 'nonEmptySet');
});
