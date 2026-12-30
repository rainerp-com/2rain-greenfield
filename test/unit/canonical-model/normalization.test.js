"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const js_tiktoken_1 = require("js-tiktoken");
const index_js_1 = require("../../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../../packages/compiler/src/index.js");
const v3_definition_js_1 = require("../../compiler/v3-definition.js");
const fixturePath = 'test/fixtures/canonical-model/representative.authored.json';
(0, node_test_1.default)('normalization laws converge sparse, explicit, reordered, and canonical-authored forms', () => {
    const authored = (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(fixturePath));
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    const normalizedAgain = (0, index_js_1.normalizeApplicationPackage)(normalized);
    const canonicalAuthored = (0, index_js_1.canonicalAuthoredProjection)(normalized);
    const projectedAgain = (0, index_js_1.normalizeApplicationPackage)(canonicalAuthored);
    const reordered = structuredClone(authored);
    reordered.entities.reverse();
    reordered.fields.reverse();
    reordered.permissions.reverse();
    reordered.storageMappings.reverse();
    reordered.capabilityRequirements.reverse();
    reordered.capabilityRequirements.forEach((capability) => capability.requiredProjections.reverse());
    const reorderedAgain = (0, index_js_1.normalizeApplicationPackage)(reordered);
    const expected = (0, index_js_1.canonicalize)(normalized);
    strict_1.default.equal((0, index_js_1.canonicalize)(normalizedAgain), expected);
    strict_1.default.equal((0, index_js_1.canonicalize)(projectedAgain), expected);
    strict_1.default.equal((0, index_js_1.canonicalize)(reorderedAgain), expected);
    strict_1.default.equal(normalized.fields[0]?.lifecycle, 'active');
    strict_1.default.equal(normalized.fields[0]?.presence, 'optional');
});
(0, node_test_1.default)('representative normalized package has the pinned content hash', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(fixturePath)));
    const expectedHash = (0, node_fs_1.readFileSync)('test/fixtures/canonical-model/representative.normalized.golden.sha256', 'utf8').trim();
    strict_1.default.equal((0, index_js_1.canonicalizeAndHash)(normalized).contentHash, expectedHash);
});
(0, node_test_1.default)('v0, v1, and v2 readers retain their exact normalized bytes', () => {
    const authored = (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(fixturePath));
    const expected = new Map([
        [
            'v0-experimental',
            {
                digest: '00444e2e40aedea745ea23cc89ac5f2f01f9234dcae2473481b39134f3f036ba',
                profile: 'northstar.normalization/v0-experimental',
            },
        ],
        [
            'v1',
            {
                digest: '7126210813d43a1b8097f8500c8d3ece3ef5966dfdbe27bbfe988f035bcd0231',
                profile: 'northstar.normalization/v1',
            },
        ],
        [
            'v2',
            {
                digest: '538ed9deca0fed3f2c2340ce05ce65213fbacb02f153544b1d58cc9844d5048a',
                profile: 'northstar.normalization/v2',
            },
        ],
    ]);
    for (const [languageVersion, receipt] of expected) {
        const candidate = replaceVersion(authored, 'v3', languageVersion);
        delete candidate.impactAnalyses;
        candidate.normalizationProfileVersion = receipt.profile;
        strict_1.default.equal((0, index_js_1.canonicalizeAndHash)((0, index_js_1.normalizeApplicationPackage)(candidate)).contentHash, receipt.digest, languageVersion);
    }
});
(0, node_test_1.default)('v3 and v4 select their profiles, reject mixed nodes, and leave adoption explicit', () => {
    strict_1.default.equal(index_js_1.LANGUAGE_VERSION, index_js_1.LANGUAGE_VERSIONS.v2);
    strict_1.default.equal(index_js_1.NORMALIZATION_PROFILE_VERSION, index_js_1.NORMALIZATION_PROFILE_VERSIONS.v2);
    // Newest-readable and compiled-at are deliberately apart while a version is
    // cut and unadopted, and EQUAL between an adoption and the next cut. Both
    // states are normal; neither is a collapse. LANG-ADOPT adopted v4 and they
    // were briefly equal; `5g3-sm-impl` cut v5 for ADR-0050's materialized state
    // field without adopting it, which put them apart; `LANG-ADOPT-v5` adopted
    // it, which puts them together again. This pair is the adoption ratchet: it
    // must fail loudly on every cut and every adoption, so the artifact churn is
    // absorbed deliberately rather than discovered. UPDATE it to the true new
    // values; never relax it to a relation between the two constants, because
    // "LATEST is at or after ADOPTED" holds in both states and observes neither.
    strict_1.default.equal(index_js_1.LATEST_LANGUAGE_VERSION, index_js_1.LANGUAGE_VERSIONS.v6);
    strict_1.default.equal(index_js_1.LATEST_NORMALIZATION_PROFILE_VERSION, index_js_1.NORMALIZATION_PROFILE_VERSIONS.v6);
    strict_1.default.equal(index_js_1.ADOPTED_LANGUAGE_VERSION, index_js_1.LANGUAGE_VERSIONS.v6);
    strict_1.default.equal(index_js_1.ADOPTED_NORMALIZATION_PROFILE_VERSION, index_js_1.NORMALIZATION_PROFILE_VERSIONS.v6);
    strict_1.default.deepEqual(index_js_1.SUPPORTED_LANGUAGE_VERSIONS, [
        index_js_1.LANGUAGE_VERSIONS.experimentalV0,
        index_js_1.LANGUAGE_VERSIONS.v1,
        index_js_1.LANGUAGE_VERSIONS.v2,
        index_js_1.LANGUAGE_VERSIONS.v3,
        index_js_1.LANGUAGE_VERSIONS.v4,
        index_js_1.LANGUAGE_VERSIONS.v5,
        index_js_1.LANGUAGE_VERSIONS.v6,
    ]);
    strict_1.default.deepEqual(index_js_1.SUPPORTED_NORMALIZATION_PROFILE_VERSIONS, [
        index_js_1.NORMALIZATION_PROFILE_VERSIONS.experimentalV0,
        index_js_1.NORMALIZATION_PROFILE_VERSIONS.v1,
        index_js_1.NORMALIZATION_PROFILE_VERSIONS.v2,
        index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3,
        index_js_1.NORMALIZATION_PROFILE_VERSIONS.v4,
        index_js_1.NORMALIZATION_PROFILE_VERSIONS.v5,
        index_js_1.NORMALIZATION_PROFILE_VERSIONS.v6,
    ]);
    // Feature levels are cumulative in both directions that matter: a later
    // version answers yes to every earlier question, and the version below the
    // one that introduced a feature answers no. Each predicate is asserted at
    // its introducing version, at the version above it, and at the version
    // below -- the third is what fails when a cut drops a released rule.
    strict_1.default.equal((0, index_js_1.languageHasV3Features)(index_js_1.LANGUAGE_VERSIONS.v3), true);
    strict_1.default.equal((0, index_js_1.languageHasV3Features)(index_js_1.LANGUAGE_VERSIONS.v4), true);
    strict_1.default.equal((0, index_js_1.languageHasV3Features)(index_js_1.LANGUAGE_VERSIONS.v5), true);
    strict_1.default.equal((0, index_js_1.languageHasV3Features)(index_js_1.LANGUAGE_VERSION), false);
    strict_1.default.equal((0, index_js_1.languageHasLegalEntityQueryScope)(index_js_1.LANGUAGE_VERSIONS.v4), true);
    strict_1.default.equal((0, index_js_1.languageHasLegalEntityQueryScope)(index_js_1.LANGUAGE_VERSIONS.v5), true);
    strict_1.default.equal((0, index_js_1.languageHasLegalEntityQueryScope)(index_js_1.LANGUAGE_VERSIONS.v3), false);
    // v5's own feature predicate. `5g3-sm-impl` added it and no test read it:
    // its only readers were four production call sites, so the version this
    // packet adopts had its distinguishing predicate unasserted.
    strict_1.default.equal((0, index_js_1.languageHasMaterializedStateFields)(index_js_1.LANGUAGE_VERSIONS.v5), true);
    strict_1.default.equal((0, index_js_1.languageHasMaterializedStateFields)(index_js_1.LANGUAGE_VERSIONS.v4), false);
    strict_1.default.equal((0, index_js_1.languageHasMaterializedStateFields)(index_js_1.LANGUAGE_VERSIONS.v3), false);
    // The adopted version answers yes, which is the fact the rest of this packet
    // depends on and the one a future adoption must re-observe.
    strict_1.default.equal((0, index_js_1.languageHasMaterializedStateFields)(index_js_1.ADOPTED_LANGUAGE_VERSION), true);
    // THE MODULE-PROJECTION MEMBERSHIP, which no authored package can reach.
    //
    // `languageUsesModuleProjectionShape` decides three things for a package
    // revision: whether the reporting family is REQUIRED, whether the
    // reporting-entity invariant is checked, and whether lowered physical
    // mappings are validated. Every one is a self-check over the compiler's own
    // output, and the compiler satisfies all three by construction.
    //
    // Measured: `LANG-ADOPT-v5` removed v5 from that list and ran the FULL
    // matrix — unit, compiler, performance, integration, agent, architecture,
    // contracts, postgres, locale, browser, and both closing gates. It stayed
    // GREEN at 589 assertions, byte-identical to the unmutated run. A v5 package
    // was silently exempted from physical-mapping validation and nothing in the
    // repository noticed.
    //
    // The specimen review asked for -- a v5 package with an invalid physical
    // mapping, otherwise valid -- is NOT constructible: physical names are
    // fixed-length hashes, so neither `COMPILER_PHYSICAL_NAME_COLLISION` nor
    // `COMPILER_PHYSICAL_NAME_TOO_LONG` can be produced from authored input.
    // A disabled safety net is invisible unless you also introduce the fault it
    // catches. So the witness is the membership, asserted here.
    strict_1.default.equal((0, index_js_2.languageUsesModuleProjectionShape)(index_js_1.ADOPTED_LANGUAGE_VERSION), true);
    // Derived across the whole supported list rather than spot-checked, so the
    // NEXT cut inherits the assertion instead of needing one. The boundary is
    // v2: v0-experimental and v1 predate the module projection shape.
    const moduleShapeIntroducedAt = index_js_1.SUPPORTED_LANGUAGE_VERSIONS.indexOf(index_js_1.LANGUAGE_VERSION);
    strict_1.default.ok(moduleShapeIntroducedAt > 0);
    for (const [index, supported] of index_js_1.SUPPORTED_LANGUAGE_VERSIONS.entries()) {
        strict_1.default.equal((0, index_js_2.languageUsesModuleProjectionShape)(supported), index >= moduleShapeIntroducedAt, `${supported} must ${index >= moduleShapeIntroducedAt ? 'carry' : 'not carry'} the module projection shape`);
    }
    // THE SUCCESSOR ARM, which no ordinary call can reach today.
    //
    // `5g3-sm-impl` rewrote this predicate from an exact `featureLevel === 'v5'`
    // to the ORDERED "at or after the introducing version", so a v6 cut inherits
    // the rule with nothing to remember. `LANG-ADOPT-v5`'s deletion table then
    // narrowed `candidate >= introducedAt` back to `=== introducedAt` -- exactly
    // the defect that rewrite fixed -- and NOTHING RED, across `test:unit` and the
    // full compiler suite. It could not: v5 is the last supported version, so the
    // two forms agree on every value that exists, and the three assertions above
    // agree with them. The packet recorded that as a structural survivor.
    //
    // REVIEW CORRECTED THAT. Unreachable by an ordinary call is not the same as
    // unobservable: the exported predicate's free bindings can be supplied. This
    // evaluates THE REAL FUNCTION -- its own emitted body, not a shadow copy of
    // the rule and not an assertion about its source tokens -- against a
    // synthetic supported list that HAS a successor.
    const underBindings = (supported, versions) => 
    // The subject IS the production body. Re-implementing the rule here would
    // be the shadow predicate this control exists to avoid, and asserting on
    // the source tokens would pin the spelling rather than the behaviour.
    new Function('SUPPORTED_LANGUAGE_VERSIONS', 'LANGUAGE_VERSIONS', `return (${index_js_1.languageHasMaterializedStateFields.toString()});`)(supported, versions);
    // Faithfulness first: under the REAL bindings the harness must answer exactly
    // as the export does. Without this the assertions below could be measuring a
    // body that no longer resembles what ships.
    const faithful = underBindings(index_js_1.SUPPORTED_LANGUAGE_VERSIONS, index_js_1.LANGUAGE_VERSIONS);
    for (const supported of index_js_1.SUPPORTED_LANGUAGE_VERSIONS) {
        strict_1.default.equal(faithful(supported), (0, index_js_1.languageHasMaterializedStateFields)(supported), `harness disagrees with the export at ${supported}`);
    }
    // Now the same body against a list with a version ABOVE the introducing one.
    const withSuccessor = underBindings([index_js_1.LANGUAGE_VERSIONS.v4, index_js_1.LANGUAGE_VERSIONS.v5, 'v6'], { ...index_js_1.LANGUAGE_VERSIONS });
    strict_1.default.equal(withSuccessor(index_js_1.LANGUAGE_VERSIONS.v4), false);
    strict_1.default.equal(withSuccessor(index_js_1.LANGUAGE_VERSIONS.v5), true);
    // THIS is the arm that dies when the ordering test is narrowed to equality,
    // and the only one that can. It is the whole reason the rewrite happened.
    strict_1.default.equal(withSuccessor('v6'), true, 'a version after the introducing one must inherit the rule; narrowing "at or after" to "exactly" reds here and nowhere else');
    const authored = (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(fixturePath));
    const v3 = replaceVersion(authored, 'v0-experimental', 'v3');
    v3.impactAnalyses = [];
    v3.normalizationProfileVersion = index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3;
    const normalized = (0, index_js_1.normalizeApplicationPackage)(v3);
    strict_1.default.equal(normalized.languageVersion, index_js_1.LANGUAGE_VERSIONS.v3);
    strict_1.default.equal(normalized.normalizationProfileVersion, index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3);
    strict_1.default.equal((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)((0, index_js_1.canonicalAuthoredProjection)(normalized))), (0, index_js_1.canonicalize)(normalized));
    const mixed = structuredClone(v3);
    mixed.fields[0].schemaVersion = index_js_1.LANGUAGE_VERSION;
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(mixed), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((diagnostic) => diagnostic.code === 'CANON_VERSION_MIXED'));
    // The append-only control, re-observed at every cut: every binding that
    // existed before holds its exact prior literal, and the new version is the
    // ONLY addition. Renaming or retargeting a released version fails here.
    // `5g3-sm-impl` appended v5 for ADR-0050's materialized state field.
    strict_1.default.deepEqual(index_js_1.LANGUAGE_VERSIONS, {
        experimentalV0: 'v0-experimental',
        v1: 'v1',
        v2: 'v2',
        v3: 'v3',
        v4: 'v4',
        v5: 'v5',
        v6: 'v6',
    });
    strict_1.default.deepEqual(index_js_1.NORMALIZATION_PROFILE_VERSIONS, {
        experimentalV0: 'northstar.normalization/v0-experimental',
        v1: 'northstar.normalization/v1',
        v2: 'northstar.normalization/v2',
        v3: 'northstar.normalization/v3',
        v4: 'northstar.normalization/v4',
        v5: 'northstar.normalization/v5',
        v6: 'northstar.normalization/v6',
    });
});
(0, node_test_1.default)('v3 gates aggregate nodes, typed parameters, signed decimals, and the D2 reservation', () => {
    const authored = (0, index_js_1.parseVersionedAuthoredApplicationPackageJson)((0, index_js_1.canonicalize)(index_js_1.VersionedAuthoredApplicationPackageSchema.parse((0, v3_definition_js_1.v3AggregateModule)())));
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal(normalized.languageVersion, index_js_1.LANGUAGE_VERSIONS.v3);
    strict_1.default.deepEqual(normalized.impactAnalyses, []);
    const aggregate = normalized.queries.find((query) => query.queryType === 'aggregate');
    strict_1.default.ok(aggregate && aggregate.queryType === 'aggregate');
    strict_1.default.equal('selections' in aggregate, false);
    strict_1.default.deepEqual(aggregate.aggregate.resultType, {
        kind: 'exactDecimalAggregateResultType',
        precision: 38,
        scale: 2,
        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
    });
    strict_1.default.deepEqual(aggregate.parameters.map((parameter) => ({
        kind: parameter.parameterType.kind,
        parameterId: parameter.parameterId,
    })), [
        {
            kind: 'textFieldType',
            parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.stockParameter,
        },
        {
            kind: 'dateTimeFieldType',
            parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.atTimeParameter,
        },
    ]);
    strict_1.default.equal((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)((0, index_js_1.canonicalAuthoredProjection)(normalized))), (0, index_js_1.canonicalize)(normalized));
    for (const operator of ['greaterThanOrEqual', 'lessThanOrEqual']) {
        strict_1.default.equal(index_js_1.VersionedPredicateExpressionSchema.safeParse({
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v3',
                targetId: 'northstar.example:field.value',
            },
            kind: 'fieldComparisonPredicate',
            operator,
            schemaVersion: 'v3',
            value: {
                kind: 'exactDecimalValue',
                schemaVersion: 'v3',
                value: '1',
            },
        }).success, true, operator);
        strict_1.default.equal(index_js_1.VersionedPredicateExpressionSchema.safeParse({
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v2',
                targetId: 'northstar.example:field.value',
            },
            kind: 'fieldComparisonPredicate',
            operator,
            schemaVersion: 'v2',
            value: {
                kind: 'exactDecimalValue',
                schemaVersion: 'v2',
                value: '1',
            },
        }).success, false, operator);
    }
    strict_1.default.equal(index_js_1.VersionedCanonicalScalarSchema.safeParse({
        kind: 'exactDecimalValue',
        schemaVersion: 'v3',
        value: '-0.25',
    }).success, true);
    strict_1.default.equal(index_js_1.VersionedCanonicalScalarSchema.safeParse({
        kind: 'exactDecimalValue',
        schemaVersion: 'v2',
        value: '-0.25',
    }).success, false);
    strict_1.default.equal(index_js_1.VersionedCanonicalScalarSchema.safeParse({
        kind: 'exactDecimalValue',
        schemaVersion: 'v3',
        value: '-0',
    }).success, false);
    const defaulted = (0, v3_definition_js_1.v3AggregateModule)();
    const amount = defaulted.fields.find((field) => field.fieldId === 'northstar.modulefixture:field.master_amount');
    amount.defaultSemantics = 'declaredDefault';
    amount.defaultValue = {
        kind: 'exactDecimalValue',
        schemaVersion: 'v3',
        value: '-0.25',
    };
    const normalizedDefault = (0, index_js_1.normalizeApplicationPackage)(defaulted);
    strict_1.default.deepEqual(normalizedDefault.fields.find((field) => field.fieldId === 'northstar.modulefixture:field.master_amount')?.defaultValue, amount.defaultValue);
});
(0, node_test_1.default)('legacy envelopes reject every v3-only collection and query spelling', () => {
    const current = (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(fixturePath));
    const legacy = replaceVersion(current, 'v3', 'v2');
    delete legacy.impactAnalyses;
    legacy.normalizationProfileVersion = 'northstar.normalization/v2';
    const withImpact = {
        ...legacy,
        impactAnalyses: [],
    };
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(withImpact), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((diagnostic) => diagnostic.code === 'CANON_SCHEMA_INVALID'));
    const withAggregate = structuredClone(legacy);
    withAggregate.queries[0] = {
        ...withAggregate.queries[0],
        aggregate: {
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v2',
                targetId: 'northstar.inventory:field.item_quantity',
            },
            kind: 'queryAggregateSelection',
            operator: 'sum',
            schemaVersion: 'v2',
            selectionId: 'northstar.inventory:selection.item_quantity_sum',
        },
        parameters: [],
        queryType: 'aggregate',
        tier: 'q1',
    };
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(withAggregate), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((diagnostic) => diagnostic.code === 'CANON_SCHEMA_INVALID'));
});
(0, node_test_1.default)('canonical byte and domain-separated hash vectors are stable', () => {
    const vector = {
        z: 0,
        array: [{ kind: 'x', value: '-12.34' }, true, null],
        a: 'é',
    };
    const expectedHex = (0, node_fs_1.readFileSync)('test/fixtures/canonical-model/canonical-profile.golden.bytes', 'utf8').trim();
    const expectedHash = (0, node_fs_1.readFileSync)('test/fixtures/canonical-model/canonical-profile.golden.sha256', 'utf8').trim();
    const result = (0, index_js_1.canonicalizeAndHash)(vector);
    strict_1.default.equal(Buffer.from(result.bytes).toString('hex'), expectedHex);
    strict_1.default.equal(result.contentHash, expectedHash);
    strict_1.default.notEqual((0, index_js_1.canonicalize)({ value: 'é' }), (0, index_js_1.canonicalize)({ value: 'é' }));
});
(0, node_test_1.default)('explicit sibling order and equivalent UTC datetime spellings normalize canonically', () => {
    const authored = (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(fixturePath));
    authored.entities[0].orderKey = 20;
    authored.entities[1].orderKey = 10;
    const ordered = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.deepEqual(ordered.entities.map((entity) => entity.entityId), [
        'northstar.inventory:entity.item_alias',
        'northstar.inventory:entity.item',
    ]);
    const withDateTime = (value, timezoneSemantics = 'utcInstant') => {
        const candidate = (0, index_js_1.parseAuthoredApplicationPackageJson)((0, node_fs_1.readFileSync)(fixturePath));
        const dateTimeField = candidate.fields.find((field) => field.fieldId === 'northstar.inventory:field.item_counted_at');
        strict_1.default.equal(dateTimeField.fieldType.kind, 'dateTimeFieldType');
        if (dateTimeField.fieldType.kind === 'dateTimeFieldType') {
            dateTimeField.fieldType.timezoneSemantics = timezoneSemantics;
        }
        candidate.queries[0].filter = {
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v3',
                targetId: 'northstar.inventory:field.item_counted_at',
            },
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion: 'v3',
            value: {
                kind: 'dateTimeValue',
                schemaVersion: 'v3',
                value,
            },
        };
        return (0, index_js_1.normalizeApplicationPackage)(candidate);
    };
    const zulu = withDateTime('2026-07-21T12:00:00Z');
    const zeroOffset = withDateTime('2026-07-21T12:00:00+00:00');
    strict_1.default.equal((0, index_js_1.canonicalize)(zulu), (0, index_js_1.canonicalize)(zeroOffset));
    strict_1.default.equal(zulu.queries[0].filter.value.value, '2026-07-21T12:00:00.000Z');
    const offsetZulu = withDateTime('2026-07-21T12:00:00Z', 'offsetDateTime');
    const explicitOffset = withDateTime('2026-07-21T12:00:00+00:00', 'offsetDateTime');
    strict_1.default.equal((0, index_js_1.canonicalize)(offsetZulu), (0, index_js_1.canonicalize)(explicitOffset));
    strict_1.default.equal(offsetZulu.queries[0].filter.value.value, '2026-07-21T12:00:00.000+00:00');
});
(0, node_test_1.default)('fresh pinned-Node processes ignore timezone and locale inputs', () => {
    const script = [
        "import {readFileSync} from 'node:fs';",
        "import {canonicalizeAndHash,normalizeApplicationPackage,parseAuthoredApplicationPackageJson} from './packages/canonical-model/src/index.ts';",
        "const authored=parseAuthoredApplicationPackageJson(readFileSync('./test/fixtures/canonical-model/representative.authored.json'));",
        "authored.queries[0].filter={field:{kind:'fieldReference',schemaVersion:'v3',targetId:'northstar.inventory:field.item_counted_at'},kind:'fieldComparisonPredicate',operator:'equals',schemaVersion:'v3',value:{kind:'dateTimeValue',schemaVersion:'v3',value:'2026-07-21T23:30:00-07:00'}};",
        'const result=canonicalizeAndHash(normalizeApplicationPackage(authored));',
        'process.stdout.write(`${result.contentHash}:${result.bytes.length}`);',
    ].join('');
    const run = (timezone, locale) => {
        const result = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
            cwd: process.cwd(),
            encoding: 'utf8',
            env: { ...process.env, LANG: locale, LC_ALL: locale, TZ: timezone },
        });
        strict_1.default.equal(result.status, 0, result.stderr);
        return result.stdout;
    };
    strict_1.default.equal(run('UTC', 'C'), run('Pacific/Auckland', 'C.UTF-8'));
});
(0, node_test_1.default)('representative token counts are pinned telemetry, not a correctness gate', () => {
    const authoredText = (0, node_fs_1.readFileSync)(fixturePath, 'utf8');
    const normalizedText = (0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)((0, index_js_1.parseAuthoredApplicationPackageJson)(authoredText)));
    const tokenizer = (0, js_tiktoken_1.getEncoding)('cl100k_base');
    const telemetry = {
        tokenizer: 'js-tiktoken@1.0.21/cl100k_base',
        authoredTokens: tokenizer.encode(authoredText).length,
        normalizedTokens: tokenizer.encode(normalizedText).length,
    };
    strict_1.default.deepEqual(telemetry, {
        tokenizer: 'js-tiktoken@1.0.21/cl100k_base',
        authoredTokens: 3_651,
        normalizedTokens: 2_567,
    });
});
function replaceVersion(value, from, to) {
    if (typeof value === 'string')
        return value === from ? to : value;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceVersion(entry, from, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceVersion(entry, from, to),
        ]));
    }
    return value;
}
(0, node_test_1.default)('COMPILE-PERF-1: canonicalize prints and refuses exactly as the one-pass builder did', () => {
    const code = (value) => {
        try {
            (0, index_js_1.canonicalize)(value);
            return 'printed';
        }
        catch (error) {
            strict_1.default.ok(error instanceof index_js_1.CanonicalModelError);
            return error.diagnostics.map((d) => `${d.code} ${d.path}`).join();
        }
    };
    // Key order is code-unit order, not the integer-first order an ordinary
    // object enumerates in, and `__proto__` is a plain key.
    const indexKeys = JSON.parse('{"b":1,"10":2,"9":3,"a":[true,null,"x"]}');
    strict_1.default.equal((0, index_js_1.canonicalize)(indexKeys), '{"10":2,"9":3,"a":[true,null,"x"],"b":1}');
    const proto = JSON.parse('{"z":0,"__proto__":{"y":"\\u00e9"},"A":-5}');
    strict_1.default.equal((0, index_js_1.canonicalize)(proto), '{"A":-5,"__proto__":{"y":"é"},"z":0}');
    strict_1.default.equal((0, index_js_1.canonicalize)({ q: 'a"b\\c\n\u0001 ', '\u{1f600}': '\u{1f600}' }), '{"q":"a\\"b\\\\c\\n\\u0001 ","\u{1f600}":"\u{1f600}"}');
    strict_1.default.equal((0, index_js_1.canonicalize)(Object.create(null)), '{}');
    // Every refusal is the builder's, first in printing order.
    strict_1.default.equal(code({ a: '\ud800' }), 'CANON_UNICODE_LONE_SURROGATE $');
    strict_1.default.equal(code([1, -0]), 'CANON_NUMBER_NOT_SAFE_INTEGER $');
    strict_1.default.equal(code({ a: 1.5 }), 'CANON_NUMBER_NOT_SAFE_INTEGER $');
    strict_1.default.equal(code({ a: undefined }), 'CANON_VALUE_UNSUPPORTED $');
    strict_1.default.equal(code([1, undefined, 2]), 'CANON_VALUE_UNSUPPORTED $');
    // A hole was printed as nothing (the builder's `map` skipped it); kept.
    // eslint-disable-next-line no-sparse-arrays
    strict_1.default.equal((0, index_js_1.canonicalize)([1, , [, 'x']]), '[1,,[,"x"]]');
    strict_1.default.equal(code({ a: new Uint8Array(1) }), 'CANON_VALUE_UNSUPPORTED $');
    strict_1.default.equal(code({ a: new Date(0) }), 'CANON_VALUE_UNSUPPORTED $');
    strict_1.default.equal(code({ b: '\udc00', a: 2 ** 53 }), 'CANON_NUMBER_NOT_SAFE_INTEGER $');
});
(0, node_test_1.default)('COMPILE-PERF-2: the lazy canonical copy prints what a full sorted copy prints', () => {
    // A full sorted copy printed by `JSON.stringify`: the composition before
    // COMPILE-PERF-2 for every value the fast path takes.
    const sortedCopy = (value) => Array.isArray(value)
        ? value.map(sortedCopy)
        : value !== null && typeof value === 'object'
            ? Object.fromEntries(Object.keys(value)
                .sort()
                .map((key) => [
                key,
                sortedCopy(value[key]),
            ]))
            : value;
    const reference = (value) => JSON.stringify(sortedCopy(value));
    // Already ordered, so returned as is; ordered with an unordered child; an
    // unordered parent of an ordered child; frozen and null-prototype objects.
    const nested = {
        a: { c: 1, b: [{ z: 1, y: 2 }] },
        b: Object.freeze({ a: 1 }),
    };
    strict_1.default.equal((0, index_js_1.canonicalize)(nested), '{"a":{"b":[{"y":2,"z":1}],"c":1},"b":{"a":1}}');
    const bare = Object.assign(Object.create(null), {
        b: 1,
        a: { d: 1, c: 2 },
    });
    strict_1.default.equal((0, index_js_1.canonicalize)(bare), '{"a":{"c":2,"d":1},"b":1}');
    strict_1.default.equal((0, index_js_1.canonicalize)(Object.freeze([{ b: 1, a: 2 }, 'x'])), '[{"a":2,"b":1},"x"]');
    // An array of another kind prints as its copy, never through its own toJSON.
    class Listing extends Array {
        toJSON() {
            return 'not canonical';
        }
    }
    const listing = Listing.from([1, { b: 2, a: 1 }]);
    strict_1.default.equal((0, index_js_1.canonicalize)(listing), '[1,{"a":1,"b":2}]');
    strict_1.default.equal((0, index_js_1.canonicalize)(Listing.from([1, 2])), '[1,2]');
    // A deterministic differential over shapes whose keys arrive sorted,
    // reversed and shuffled, with shared subtrees.
    let seed = 7;
    const next = () => {
        seed = (seed * 1103515245 + 12345) % 2 ** 31;
        return seed;
    };
    const keys = ['a', 'b', 'c', 'kind', 'schemaVersion', 'Z', 'é', '_x'];
    const make = (depth) => {
        const pick = next() % (depth > 3 ? 4 : 7);
        if (pick === 0)
            return next() % 1000;
        if (pick === 1)
            return `s${String(next() % 50)}`;
        if (pick === 2)
            return next() % 2 === 0;
        if (pick === 3)
            return null;
        if (pick === 4)
            return Array.from({ length: next() % 4 }, () => make(depth + 1));
        const chosen = keys.filter(() => next() % 2 === 0);
        const order = next() % 3;
        const ordered = order === 0
            ? [...chosen].sort()
            : order === 1
                ? [...chosen].sort().reverse()
                : chosen;
        const object = {};
        for (const key of ordered)
            object[key] = make(depth + 1);
        return object;
    };
    for (let index = 0; index < 20_000; index += 1) {
        const value = make(0);
        strict_1.default.equal((0, index_js_1.canonicalize)(value), reference(value), JSON.stringify(value));
    }
});
