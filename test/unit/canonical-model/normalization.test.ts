import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { getEncoding } from 'js-tiktoken';

import {
  CanonicalModelError,
  LANGUAGE_VERSION,
  LANGUAGE_VERSIONS,
  ADOPTED_LANGUAGE_VERSION,
  ADOPTED_NORMALIZATION_PROFILE_VERSION,
  LATEST_LANGUAGE_VERSION,
  LATEST_NORMALIZATION_PROFILE_VERSION,
  languageHasLegalEntityQueryScope,
  languageHasMaterializedStateFields,
  languageHasV3Features,
  NORMALIZATION_PROFILE_VERSION,
  NORMALIZATION_PROFILE_VERSIONS,
  VersionedAuthoredApplicationPackageSchema,
  VersionedCanonicalScalarSchema,
  VersionedPredicateExpressionSchema,
  SUPPORTED_LANGUAGE_VERSIONS,
  SUPPORTED_NORMALIZATION_PROFILE_VERSIONS,
  canonicalAuthoredProjection,
  canonicalize,
  canonicalizeAndHash,
  normalizeApplicationPackage,
  parseAuthoredApplicationPackageJson,
  parseVersionedAuthoredApplicationPackageJson,
  type V3AuthoredApplicationPackage,
} from '../../../packages/canonical-model/src/index.js';
import { languageUsesModuleProjectionShape } from '../../../packages/compiler/src/index.js';
import {
  V3_AGGREGATE_IDS,
  v3AggregateModule,
} from '../../compiler/v3-definition.js';

const fixturePath =
  'test/fixtures/canonical-model/representative.authored.json';

test('normalization laws converge sparse, explicit, reordered, and canonical-authored forms', () => {
  const authored = parseAuthoredApplicationPackageJson(
    readFileSync(fixturePath),
  );
  const normalized = normalizeApplicationPackage(authored);
  const normalizedAgain = normalizeApplicationPackage(normalized);
  const canonicalAuthored = canonicalAuthoredProjection(normalized);
  const projectedAgain = normalizeApplicationPackage(canonicalAuthored);

  const reordered = structuredClone(authored);
  reordered.entities.reverse();
  reordered.fields.reverse();
  reordered.permissions.reverse();
  reordered.storageMappings.reverse();
  reordered.capabilityRequirements.reverse();
  reordered.capabilityRequirements.forEach((capability) =>
    capability.requiredProjections.reverse(),
  );
  const reorderedAgain = normalizeApplicationPackage(reordered);

  const expected = canonicalize(normalized);
  assert.equal(canonicalize(normalizedAgain), expected);
  assert.equal(canonicalize(projectedAgain), expected);
  assert.equal(canonicalize(reorderedAgain), expected);
  assert.equal(normalized.fields[0]?.lifecycle, 'active');
  assert.equal(normalized.fields[0]?.presence, 'optional');
});

test('representative normalized package has the pinned content hash', () => {
  const normalized = normalizeApplicationPackage(
    parseAuthoredApplicationPackageJson(readFileSync(fixturePath)),
  );
  const expectedHash = readFileSync(
    'test/fixtures/canonical-model/representative.normalized.golden.sha256',
    'utf8',
  ).trim();
  assert.equal(canonicalizeAndHash(normalized).contentHash, expectedHash);
});

test('v0, v1, and v2 readers retain their exact normalized bytes', () => {
  const authored = parseAuthoredApplicationPackageJson(
    readFileSync(fixturePath),
  );
  const expected = new Map([
    [
      'v0-experimental',
      {
        digest:
          '00444e2e40aedea745ea23cc89ac5f2f01f9234dcae2473481b39134f3f036ba',
        profile: 'northstar.normalization/v0-experimental',
      },
    ],
    [
      'v1',
      {
        digest:
          '7126210813d43a1b8097f8500c8d3ece3ef5966dfdbe27bbfe988f035bcd0231',
        profile: 'northstar.normalization/v1',
      },
    ],
    [
      'v2',
      {
        digest:
          '538ed9deca0fed3f2c2340ce05ce65213fbacb02f153544b1d58cc9844d5048a',
        profile: 'northstar.normalization/v2',
      },
    ],
  ]);

  for (const [languageVersion, receipt] of expected) {
    const candidate = replaceVersion(
      authored,
      'v3',
      languageVersion,
    ) as typeof authored;
    delete (candidate as { impactAnalyses?: [] }).impactAnalyses;
    candidate.normalizationProfileVersion = receipt.profile as never;
    assert.equal(
      canonicalizeAndHash(normalizeApplicationPackage(candidate)).contentHash,
      receipt.digest,
      languageVersion,
    );
  }
});

test('v3 and v4 select their profiles, reject mixed nodes, and leave adoption explicit', () => {
  assert.equal(LANGUAGE_VERSION, LANGUAGE_VERSIONS.v2);
  assert.equal(
    NORMALIZATION_PROFILE_VERSION,
    NORMALIZATION_PROFILE_VERSIONS.v2,
  );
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
  assert.equal(LATEST_LANGUAGE_VERSION, LANGUAGE_VERSIONS.v6);
  assert.equal(
    LATEST_NORMALIZATION_PROFILE_VERSION,
    NORMALIZATION_PROFILE_VERSIONS.v6,
  );
  assert.equal(ADOPTED_LANGUAGE_VERSION, LANGUAGE_VERSIONS.v6);
  assert.equal(
    ADOPTED_NORMALIZATION_PROFILE_VERSION,
    NORMALIZATION_PROFILE_VERSIONS.v6,
  );
  assert.deepEqual(SUPPORTED_LANGUAGE_VERSIONS, [
    LANGUAGE_VERSIONS.experimentalV0,
    LANGUAGE_VERSIONS.v1,
    LANGUAGE_VERSIONS.v2,
    LANGUAGE_VERSIONS.v3,
    LANGUAGE_VERSIONS.v4,
    LANGUAGE_VERSIONS.v5,
    LANGUAGE_VERSIONS.v6,
  ]);
  assert.deepEqual(SUPPORTED_NORMALIZATION_PROFILE_VERSIONS, [
    NORMALIZATION_PROFILE_VERSIONS.experimentalV0,
    NORMALIZATION_PROFILE_VERSIONS.v1,
    NORMALIZATION_PROFILE_VERSIONS.v2,
    NORMALIZATION_PROFILE_VERSIONS.v3,
    NORMALIZATION_PROFILE_VERSIONS.v4,
    NORMALIZATION_PROFILE_VERSIONS.v5,
    NORMALIZATION_PROFILE_VERSIONS.v6,
  ]);
  // Feature levels are cumulative in both directions that matter: a later
  // version answers yes to every earlier question, and the version below the
  // one that introduced a feature answers no. Each predicate is asserted at
  // its introducing version, at the version above it, and at the version
  // below -- the third is what fails when a cut drops a released rule.
  assert.equal(languageHasV3Features(LANGUAGE_VERSIONS.v3), true);
  assert.equal(languageHasV3Features(LANGUAGE_VERSIONS.v4), true);
  assert.equal(languageHasV3Features(LANGUAGE_VERSIONS.v5), true);
  assert.equal(languageHasV3Features(LANGUAGE_VERSION), false);
  assert.equal(languageHasLegalEntityQueryScope(LANGUAGE_VERSIONS.v4), true);
  assert.equal(languageHasLegalEntityQueryScope(LANGUAGE_VERSIONS.v5), true);
  assert.equal(languageHasLegalEntityQueryScope(LANGUAGE_VERSIONS.v3), false);
  // v5's own feature predicate. `5g3-sm-impl` added it and no test read it:
  // its only readers were four production call sites, so the version this
  // packet adopts had its distinguishing predicate unasserted.
  assert.equal(languageHasMaterializedStateFields(LANGUAGE_VERSIONS.v5), true);
  assert.equal(languageHasMaterializedStateFields(LANGUAGE_VERSIONS.v4), false);
  assert.equal(languageHasMaterializedStateFields(LANGUAGE_VERSIONS.v3), false);
  // The adopted version answers yes, which is the fact the rest of this packet
  // depends on and the one a future adoption must re-observe.
  assert.equal(
    languageHasMaterializedStateFields(ADOPTED_LANGUAGE_VERSION),
    true,
  );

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
  assert.equal(
    languageUsesModuleProjectionShape(ADOPTED_LANGUAGE_VERSION),
    true,
  );
  // Derived across the whole supported list rather than spot-checked, so the
  // NEXT cut inherits the assertion instead of needing one. The boundary is
  // v2: v0-experimental and v1 predate the module projection shape.
  const moduleShapeIntroducedAt =
    SUPPORTED_LANGUAGE_VERSIONS.indexOf(LANGUAGE_VERSION);
  assert.ok(moduleShapeIntroducedAt > 0);
  for (const [index, supported] of SUPPORTED_LANGUAGE_VERSIONS.entries()) {
    assert.equal(
      languageUsesModuleProjectionShape(supported),
      index >= moduleShapeIntroducedAt,
      `${supported} must ${index >= moduleShapeIntroducedAt ? 'carry' : 'not carry'} the module projection shape`,
    );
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
  const underBindings = (
    supported: readonly string[],
    versions: Record<string, string>,
  ): ((languageVersion: string) => boolean) =>
    // The subject IS the production body. Re-implementing the rule here would
    // be the shadow predicate this control exists to avoid, and asserting on
    // the source tokens would pin the spelling rather than the behaviour.
    new Function(
      'SUPPORTED_LANGUAGE_VERSIONS',
      'LANGUAGE_VERSIONS',
      `return (${languageHasMaterializedStateFields.toString()});`,
    )(supported, versions) as (languageVersion: string) => boolean;

  // Faithfulness first: under the REAL bindings the harness must answer exactly
  // as the export does. Without this the assertions below could be measuring a
  // body that no longer resembles what ships.
  const faithful = underBindings(
    SUPPORTED_LANGUAGE_VERSIONS,
    LANGUAGE_VERSIONS,
  );
  for (const supported of SUPPORTED_LANGUAGE_VERSIONS) {
    assert.equal(
      faithful(supported),
      languageHasMaterializedStateFields(supported),
      `harness disagrees with the export at ${supported}`,
    );
  }

  // Now the same body against a list with a version ABOVE the introducing one.
  const withSuccessor = underBindings(
    [LANGUAGE_VERSIONS.v4, LANGUAGE_VERSIONS.v5, 'v6'],
    { ...LANGUAGE_VERSIONS },
  );
  assert.equal(withSuccessor(LANGUAGE_VERSIONS.v4), false);
  assert.equal(withSuccessor(LANGUAGE_VERSIONS.v5), true);
  // THIS is the arm that dies when the ordering test is narrowed to equality,
  // and the only one that can. It is the whole reason the rewrite happened.
  assert.equal(
    withSuccessor('v6'),
    true,
    'a version after the introducing one must inherit the rule; narrowing "at or after" to "exactly" reds here and nowhere else',
  );

  const authored = parseAuthoredApplicationPackageJson(
    readFileSync(fixturePath),
  );
  const v3 = replaceVersion(
    authored,
    'v0-experimental',
    'v3',
  ) as typeof authored & { impactAnalyses: [] };
  v3.impactAnalyses = [];
  v3.normalizationProfileVersion = NORMALIZATION_PROFILE_VERSIONS.v3;
  const normalized = normalizeApplicationPackage(v3);
  assert.equal(normalized.languageVersion, LANGUAGE_VERSIONS.v3);
  assert.equal(
    normalized.normalizationProfileVersion,
    NORMALIZATION_PROFILE_VERSIONS.v3,
  );
  assert.equal(
    canonicalize(
      normalizeApplicationPackage(canonicalAuthoredProjection(normalized)),
    ),
    canonicalize(normalized),
  );

  const mixed = structuredClone(v3);
  mixed.fields[0]!.schemaVersion = LANGUAGE_VERSION;
  assert.throws(
    () => normalizeApplicationPackage(mixed),
    (error: unknown) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some(
        (diagnostic) => diagnostic.code === 'CANON_VERSION_MIXED',
      ),
  );

  // The append-only control, re-observed at every cut: every binding that
  // existed before holds its exact prior literal, and the new version is the
  // ONLY addition. Renaming or retargeting a released version fails here.
  // `5g3-sm-impl` appended v5 for ADR-0050's materialized state field.
  assert.deepEqual(LANGUAGE_VERSIONS, {
    experimentalV0: 'v0-experimental',
    v1: 'v1',
    v2: 'v2',
    v3: 'v3',
    v4: 'v4',
    v5: 'v5',
    v6: 'v6',
  });
  assert.deepEqual(NORMALIZATION_PROFILE_VERSIONS, {
    experimentalV0: 'northstar.normalization/v0-experimental',
    v1: 'northstar.normalization/v1',
    v2: 'northstar.normalization/v2',
    v3: 'northstar.normalization/v3',
    v4: 'northstar.normalization/v4',
    v5: 'northstar.normalization/v5',
    v6: 'northstar.normalization/v6',
  });
});

test('v3 gates aggregate nodes, typed parameters, signed decimals, and the D2 reservation', () => {
  const authored = parseVersionedAuthoredApplicationPackageJson(
    canonicalize(
      VersionedAuthoredApplicationPackageSchema.parse(v3AggregateModule()),
    ),
  );
  const normalized = normalizeApplicationPackage(
    authored as V3AuthoredApplicationPackage,
  );
  assert.equal(normalized.languageVersion, LANGUAGE_VERSIONS.v3);
  assert.deepEqual(normalized.impactAnalyses, []);
  const aggregate = normalized.queries.find(
    (query) => query.queryType === 'aggregate',
  );
  assert.ok(aggregate && aggregate.queryType === 'aggregate');
  assert.equal('selections' in aggregate, false);
  assert.deepEqual(aggregate.aggregate.resultType, {
    kind: 'exactDecimalAggregateResultType',
    precision: 38,
    scale: 2,
    schemaVersion: LANGUAGE_VERSIONS.v3,
  });
  assert.deepEqual(
    aggregate.parameters.map((parameter) => ({
      kind: parameter.parameterType.kind,
      parameterId: parameter.parameterId,
    })),
    [
      {
        kind: 'textFieldType',
        parameterId: V3_AGGREGATE_IDS.stockParameter,
      },
      {
        kind: 'dateTimeFieldType',
        parameterId: V3_AGGREGATE_IDS.atTimeParameter,
      },
    ],
  );
  assert.equal(
    canonicalize(
      normalizeApplicationPackage(canonicalAuthoredProjection(normalized)),
    ),
    canonicalize(normalized),
  );

  for (const operator of ['greaterThanOrEqual', 'lessThanOrEqual'] as const) {
    assert.equal(
      VersionedPredicateExpressionSchema.safeParse({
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
      }).success,
      true,
      operator,
    );
    assert.equal(
      VersionedPredicateExpressionSchema.safeParse({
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
      }).success,
      false,
      operator,
    );
  }
  assert.equal(
    VersionedCanonicalScalarSchema.safeParse({
      kind: 'exactDecimalValue',
      schemaVersion: 'v3',
      value: '-0.25',
    }).success,
    true,
  );
  assert.equal(
    VersionedCanonicalScalarSchema.safeParse({
      kind: 'exactDecimalValue',
      schemaVersion: 'v2',
      value: '-0.25',
    }).success,
    false,
  );
  assert.equal(
    VersionedCanonicalScalarSchema.safeParse({
      kind: 'exactDecimalValue',
      schemaVersion: 'v3',
      value: '-0',
    }).success,
    false,
  );

  const defaulted = v3AggregateModule() as {
    fields: Array<Record<string, unknown>>;
  };
  const amount = defaulted.fields.find(
    (field) => field.fieldId === 'northstar.modulefixture:field.master_amount',
  )!;
  amount.defaultSemantics = 'declaredDefault';
  amount.defaultValue = {
    kind: 'exactDecimalValue',
    schemaVersion: 'v3',
    value: '-0.25',
  };
  const normalizedDefault = normalizeApplicationPackage(defaulted);
  assert.deepEqual(
    normalizedDefault.fields.find(
      (field) =>
        field.fieldId === 'northstar.modulefixture:field.master_amount',
    )?.defaultValue,
    amount.defaultValue,
  );
});

test('legacy envelopes reject every v3-only collection and query spelling', () => {
  const current = parseAuthoredApplicationPackageJson(
    readFileSync(fixturePath),
  );
  const legacy = replaceVersion(current, 'v3', 'v2') as typeof current;
  delete (legacy as { impactAnalyses?: [] }).impactAnalyses;
  legacy.normalizationProfileVersion = 'northstar.normalization/v2';
  const withImpact = {
    ...legacy,
    impactAnalyses: [],
  };
  assert.throws(
    () => normalizeApplicationPackage(withImpact),
    (error: unknown) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some(
        (diagnostic) => diagnostic.code === 'CANON_SCHEMA_INVALID',
      ),
  );

  const withAggregate = structuredClone(legacy) as unknown as {
    queries: Array<Record<string, unknown>>;
  };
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
  assert.throws(
    () => normalizeApplicationPackage(withAggregate),
    (error: unknown) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some(
        (diagnostic) => diagnostic.code === 'CANON_SCHEMA_INVALID',
      ),
  );
});

test('canonical byte and domain-separated hash vectors are stable', () => {
  const vector = {
    z: 0,
    array: [{ kind: 'x', value: '-12.34' }, true, null],
    a: 'é',
  };
  const expectedHex = readFileSync(
    'test/fixtures/canonical-model/canonical-profile.golden.bytes',
    'utf8',
  ).trim();
  const expectedHash = readFileSync(
    'test/fixtures/canonical-model/canonical-profile.golden.sha256',
    'utf8',
  ).trim();
  const result = canonicalizeAndHash(vector);
  assert.equal(Buffer.from(result.bytes).toString('hex'), expectedHex);
  assert.equal(result.contentHash, expectedHash);
  assert.notEqual(canonicalize({ value: 'é' }), canonicalize({ value: 'é' }));
});

test('explicit sibling order and equivalent UTC datetime spellings normalize canonically', () => {
  const authored = parseAuthoredApplicationPackageJson(
    readFileSync(fixturePath),
  );
  authored.entities[0]!.orderKey = 20;
  authored.entities[1]!.orderKey = 10;
  const ordered = normalizeApplicationPackage(authored);
  assert.deepEqual(
    ordered.entities.map((entity) => entity.entityId),
    [
      'northstar.inventory:entity.item_alias',
      'northstar.inventory:entity.item',
    ],
  );

  const withDateTime = (
    value: string,
    timezoneSemantics: 'utcInstant' | 'offsetDateTime' = 'utcInstant',
  ) => {
    const candidate = parseAuthoredApplicationPackageJson(
      readFileSync(fixturePath),
    );
    const dateTimeField = candidate.fields.find(
      (field) => field.fieldId === 'northstar.inventory:field.item_counted_at',
    )!;
    assert.equal(dateTimeField.fieldType.kind, 'dateTimeFieldType');
    if (dateTimeField.fieldType.kind === 'dateTimeFieldType') {
      dateTimeField.fieldType.timezoneSemantics = timezoneSemantics;
    }
    candidate.queries[0]!.filter = {
      field: {
        kind: 'fieldReference',
        schemaVersion: 'v3',
        targetId: 'northstar.inventory:field.item_counted_at' as never,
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
    return normalizeApplicationPackage(candidate);
  };
  const zulu = withDateTime('2026-07-21T12:00:00Z');
  const zeroOffset = withDateTime('2026-07-21T12:00:00+00:00');
  assert.equal(canonicalize(zulu), canonicalize(zeroOffset));
  assert.equal(
    (zulu.queries[0]!.filter as { value: { value: string } }).value.value,
    '2026-07-21T12:00:00.000Z',
  );

  const offsetZulu = withDateTime('2026-07-21T12:00:00Z', 'offsetDateTime');
  const explicitOffset = withDateTime(
    '2026-07-21T12:00:00+00:00',
    'offsetDateTime',
  );
  assert.equal(canonicalize(offsetZulu), canonicalize(explicitOffset));
  assert.equal(
    (offsetZulu.queries[0]!.filter as { value: { value: string } }).value.value,
    '2026-07-21T12:00:00.000+00:00',
  );
});

test('fresh pinned-Node processes ignore timezone and locale inputs', () => {
  const script = [
    "import {readFileSync} from 'node:fs';",
    "import {canonicalizeAndHash,normalizeApplicationPackage,parseAuthoredApplicationPackageJson} from './packages/canonical-model/src/index.ts';",
    "const authored=parseAuthoredApplicationPackageJson(readFileSync('./test/fixtures/canonical-model/representative.authored.json'));",
    "authored.queries[0].filter={field:{kind:'fieldReference',schemaVersion:'v3',targetId:'northstar.inventory:field.item_counted_at'},kind:'fieldComparisonPredicate',operator:'equals',schemaVersion:'v3',value:{kind:'dateTimeValue',schemaVersion:'v3',value:'2026-07-21T23:30:00-07:00'}};",
    'const result=canonicalizeAndHash(normalizeApplicationPackage(authored));',
    'process.stdout.write(`${result.contentHash}:${result.bytes.length}`);',
  ].join('');
  const run = (timezone: string, locale: string): string => {
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', script],
      {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: { ...process.env, LANG: locale, LC_ALL: locale, TZ: timezone },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  assert.equal(run('UTC', 'C'), run('Pacific/Auckland', 'C.UTF-8'));
});

test('representative token counts are pinned telemetry, not a correctness gate', () => {
  const authoredText = readFileSync(fixturePath, 'utf8');
  const normalizedText = canonicalize(
    normalizeApplicationPackage(
      parseAuthoredApplicationPackageJson(authoredText),
    ),
  );
  const tokenizer = getEncoding('cl100k_base');
  const telemetry = {
    tokenizer: 'js-tiktoken@1.0.21/cl100k_base',
    authoredTokens: tokenizer.encode(authoredText).length,
    normalizedTokens: tokenizer.encode(normalizedText).length,
  };
  assert.deepEqual(telemetry, {
    tokenizer: 'js-tiktoken@1.0.21/cl100k_base',
    authoredTokens: 3_651,
    normalizedTokens: 2_567,
  });
});

function replaceVersion(value: unknown, from: string, to: string): unknown {
  if (typeof value === 'string') return value === from ? to : value;
  if (Array.isArray(value)) {
    return value.map((entry) => replaceVersion(entry, from, to));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        replaceVersion(entry, from, to),
      ]),
    );
  }
  return value;
}

test('COMPILE-PERF-1: canonicalize prints and refuses exactly as the one-pass builder did', () => {
  const code = (value: unknown) => {
    try {
      canonicalize(value);
      return 'printed';
    } catch (error) {
      assert.ok(error instanceof CanonicalModelError);
      return error.diagnostics.map((d) => `${d.code} ${d.path}`).join();
    }
  };
  // Key order is code-unit order, not the integer-first order an ordinary
  // object enumerates in, and `__proto__` is a plain key.
  const indexKeys = JSON.parse('{"b":1,"10":2,"9":3,"a":[true,null,"x"]}');
  assert.equal(
    canonicalize(indexKeys),
    '{"10":2,"9":3,"a":[true,null,"x"],"b":1}',
  );
  const proto = JSON.parse('{"z":0,"__proto__":{"y":"\\u00e9"},"A":-5}');
  assert.equal(canonicalize(proto), '{"A":-5,"__proto__":{"y":"é"},"z":0}');
  assert.equal(
    canonicalize({ q: 'a"b\\c\n\u0001 ', '\u{1f600}': '\u{1f600}' }),
    '{"q":"a\\"b\\\\c\\n\\u0001 ","\u{1f600}":"\u{1f600}"}',
  );
  assert.equal(canonicalize(Object.create(null)), '{}');
  // Every refusal is the builder's, first in printing order.
  assert.equal(code({ a: '\ud800' }), 'CANON_UNICODE_LONE_SURROGATE $');
  assert.equal(code([1, -0]), 'CANON_NUMBER_NOT_SAFE_INTEGER $');
  assert.equal(code({ a: 1.5 }), 'CANON_NUMBER_NOT_SAFE_INTEGER $');
  assert.equal(code({ a: undefined }), 'CANON_VALUE_UNSUPPORTED $');
  assert.equal(code([1, undefined, 2]), 'CANON_VALUE_UNSUPPORTED $');
  // A hole was printed as nothing (the builder's `map` skipped it); kept.
  // eslint-disable-next-line no-sparse-arrays
  assert.equal(canonicalize([1, , [, 'x']]), '[1,,[,"x"]]');
  assert.equal(code({ a: new Uint8Array(1) }), 'CANON_VALUE_UNSUPPORTED $');
  assert.equal(code({ a: new Date(0) }), 'CANON_VALUE_UNSUPPORTED $');
  assert.equal(
    code({ b: '\udc00', a: 2 ** 53 }),
    'CANON_NUMBER_NOT_SAFE_INTEGER $',
  );
});

test('COMPILE-PERF-2: the lazy canonical copy prints what a full sorted copy prints', () => {
  // A full sorted copy printed by `JSON.stringify`: the composition before
  // COMPILE-PERF-2 for every value the fast path takes.
  const sortedCopy = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sortedCopy)
      : value !== null && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [
                key,
                sortedCopy((value as Record<string, unknown>)[key]),
              ]),
          )
        : value;
  const reference = (value: unknown) => JSON.stringify(sortedCopy(value));
  // Already ordered, so returned as is; ordered with an unordered child; an
  // unordered parent of an ordered child; frozen and null-prototype objects.
  const nested = {
    a: { c: 1, b: [{ z: 1, y: 2 }] },
    b: Object.freeze({ a: 1 }),
  };
  assert.equal(
    canonicalize(nested),
    '{"a":{"b":[{"y":2,"z":1}],"c":1},"b":{"a":1}}',
  );
  const bare = Object.assign(Object.create(null) as object, {
    b: 1,
    a: { d: 1, c: 2 },
  });
  assert.equal(canonicalize(bare), '{"a":{"c":2,"d":1},"b":1}');
  assert.equal(
    canonicalize(Object.freeze([{ b: 1, a: 2 }, 'x'])),
    '[{"a":2,"b":1},"x"]',
  );
  // An array of another kind prints as its copy, never through its own toJSON.
  class Listing extends Array<unknown> {
    toJSON() {
      return 'not canonical';
    }
  }
  const listing = Listing.from([1, { b: 2, a: 1 }]);
  assert.equal(canonicalize(listing), '[1,{"a":1,"b":2}]');
  assert.equal(canonicalize(Listing.from([1, 2])), '[1,2]');
  // A deterministic differential over shapes whose keys arrive sorted,
  // reversed and shuffled, with shared subtrees.
  let seed = 7;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed;
  };
  const keys = ['a', 'b', 'c', 'kind', 'schemaVersion', 'Z', 'é', '_x'];
  const make = (depth: number): unknown => {
    const pick = next() % (depth > 3 ? 4 : 7);
    if (pick === 0) return next() % 1000;
    if (pick === 1) return `s${String(next() % 50)}`;
    if (pick === 2) return next() % 2 === 0;
    if (pick === 3) return null;
    if (pick === 4)
      return Array.from({ length: next() % 4 }, () => make(depth + 1));
    const chosen = keys.filter(() => next() % 2 === 0);
    const order = next() % 3;
    const ordered =
      order === 0
        ? [...chosen].sort()
        : order === 1
          ? [...chosen].sort().reverse()
          : chosen;
    const object: Record<string, unknown> = {};
    for (const key of ordered) object[key] = make(depth + 1);
    return object;
  };
  for (let index = 0; index < 20_000; index += 1) {
    const value = make(0);
    assert.equal(canonicalize(value), reference(value), JSON.stringify(value));
  }
});
