import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BOOKING_FULFILMENT_READER,
  BOOKING_OPERATION_READER,
} from '../../packages/canonical-model/src/booking.js';
import {
  CROSS_FIELD_VALIDATION_OPERATION_READER,
  LITERAL_VALIDATION_OPERATION_READER,
} from '../../packages/canonical-model/src/formula-validation-reader.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/normalize.js';
import {
  declaredIn,
  FORMULA_PROJECTION_RUNGS,
  OPERATION_READER_MAXIMUM,
  QUERY_READER_MAXIMUM,
  READER_FLOOR_BOTTOM_RULES,
  READER_FLOOR_RULES,
  readerFeaturesCatalogMatches,
  readerFloor,
  readerFloorOf,
  readerFloorRefused,
  type ReaderFloorRule,
  type ReaderRuleHolds,
} from '../../packages/canonical-model/src/reader-rungs.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  frozenCompilerRefuses,
  frozenEmittedOperationFloor,
  frozenEmittedQueryFloor,
  frozenRegistrationRefuses,
  frozenRuntimeView,
  type OperationFlags,
  type QueryFlags,
  RULE_FLAG,
  sitePredicates,
} from '../helpers/reader-floor-oracles.js';
import { readerFloorFixtures } from '../helpers/reader-floor-fixtures.js';

/**
 * NUMBER-FREE-1 amendment 2: the registry reproduces the hand ladders it
 * replaced. (b) every combination of the operation and query feature flags
 * against the frozen ladders (test/helpers/reader-floor-oracles.ts), for the
 * emitted floor and for each checker at every floor value; (c) on every
 * committed fixture, each site's own presence calls return the registry
 * predicate's boolean and the registry floor is the compiled one.
 */
type Flags = OperationFlags & QueryFlags;

const NO_QUERY: QueryFlags = {
  displays: false,
  rollups: false,
  derivedTotals: false,
  readModels: false,
  listSums: false,
  usage: false,
  availability: false,
  optionalDependencies: false,
  v3: true,
};
const NO_OPERATION: OperationFlags = {
  chained: false,
  openItemPostings: false,
  documentTaxes: false,
  lineTransitions: false,
  documentPosting: false,
  openItems: false,
  lineTotals: false,
  templates: false,
  bookingFloor: 0,
  formulaFloor: 0,
  roleNarrowings: false,
};

function* booleans<K extends string>(
  keys: readonly K[],
): Generator<Record<K, boolean>> {
  for (let mask = 0; mask < 2 ** keys.length; mask += 1)
    yield Object.fromEntries(
      keys.map((key, bit) => [key, Boolean(mask & (1 << bit))]),
    ) as Record<K, boolean>;
}

function* operationCombinations(): Generator<OperationFlags> {
  for (const bits of booleans([
    'chained',
    'openItemPostings',
    'documentTaxes',
    'lineTransitions',
    'documentPosting',
    'openItems',
    'lineTotals',
    'templates',
    'roleNarrowings',
  ] as const))
    for (const bookingFloor of [
      0,
      BOOKING_OPERATION_READER,
      BOOKING_FULFILMENT_READER,
    ])
      for (const formulaFloor of [
        0,
        LITERAL_VALIDATION_OPERATION_READER,
        CROSS_FIELD_VALIDATION_OPERATION_READER,
      ])
        yield { ...bits, bookingFloor, formulaFloor };
}

/** Every query combination the schema admits (see the filter's comment). */
function* queryCombinations(): Generator<QueryFlags> {
  for (const flags of booleans([
    'displays',
    'rollups',
    'derivedTotals',
    'readModels',
    'listSums',
    'usage',
    'availability',
    'optionalDependencies',
    'v3',
  ] as const)) {
    // A derived total reads a total (bindLineTotals refuses one that does
    // not); booking reads and optional dependencies live in a read model; read
    // models and list sums exist only in v6 queries (schemas.ts).
    if (flags.derivedTotals && !flags.rollups) continue;
    if (
      (flags.usage || flags.availability || flags.optionalDependencies) &&
      !flags.readModels
    )
      continue;
    if ((flags.readModels || flags.listSums) && !flags.v3) continue;
    yield flags;
  }
}

const holds =
  (flags: Flags): ReaderRuleHolds =>
  (rule: ReaderFloorRule) =>
    RULE_FLAG[rule.name]!(flags);

test('every registered and bottom rule maps to one site flag', () => {
  for (const family of ['operation', 'query'] as const)
    for (const rule of [
      ...READER_FLOOR_RULES[family],
      ...READER_FLOOR_BOTTOM_RULES[family],
    ])
      assert.ok(RULE_FLAG[rule.name], rule.name);
  for (const name of FORMULA_PROJECTION_RUNGS)
    assert.ok(
      [...READER_FLOOR_RULES.operation, ...READER_FLOOR_RULES.query].some(
        (rule) => rule.name === name,
      ),
      name,
    );
});

test('the emitted operation floor equals the frozen ladder for every feature combination', () => {
  let count = 0;
  for (const operation of operationCombinations()) {
    const flags = { ...operation, ...NO_QUERY };
    assert.equal(
      readerFloorOf('operation', holds(flags)),
      frozenEmittedOperationFloor(flags),
      JSON.stringify(operation),
    );
    count += 1;
  }
  assert.equal(count, 2 ** 9 * 3 * 3);
});

test('the emitted query floor equals the frozen two-stage emitter for every admitted combination', () => {
  let count = 0;
  for (const query of queryCombinations()) {
    const flags = { ...NO_OPERATION, ...query };
    assert.equal(
      readerFloorOf('query', holds(flags)),
      frozenEmittedQueryFloor(flags),
      JSON.stringify(query),
    );
    count += 1;
  }
  assert.equal(count, 114);
});

test('each checker refuses exactly what its frozen ladder refused, at every floor', () => {
  const floors = (maximum: number) =>
    Array.from({ length: maximum + 3 }, (_, floor) => floor);
  let count = 0;
  const check = (flags: Flags, family: 'operation' | 'query') => {
    const operationHolds = holds(flags);
    for (const floor of floors(
      family === 'operation' ? OPERATION_READER_MAXIMUM : QUERY_READER_MAXIMUM,
    )) {
      // The other family sits at its own exact floor, so it never refuses.
      const operationFloor =
        family === 'operation'
          ? floor
          : frozenEmittedOperationFloor(flags as OperationFlags);
      const queryFloor =
        family === 'query' ? floor : frozenEmittedQueryFloor(flags);
      const compiler =
        readerFloorRefused('operation', operationHolds, operationFloor, {
          bottom: 'unchecked',
        }) ||
        readerFloorRefused('query', operationHolds, queryFloor, {
          bottom: 'unchecked',
        });
      assert.equal(
        compiler,
        frozenCompilerRefuses(flags, operationFloor, queryFloor),
        `compiler ${family} ${String(floor)} ${JSON.stringify(flags)}`,
      );
      const registration =
        readerFloorRefused('operation', operationHolds, operationFloor, {
          bottom: 'belowLowestRung',
        }) ||
        readerFloorRefused('query', operationHolds, queryFloor, {
          bottom: 'belowLowestRung',
        });
      assert.equal(
        registration,
        frozenRegistrationRefuses(flags, operationFloor, queryFloor),
        `registration ${family} ${String(floor)} ${JSON.stringify(flags)}`,
      );
      const view = frozenRuntimeView(flags, operationFloor, queryFloor);
      const options = {
        without: FORMULA_PROJECTION_RUNGS,
        bottom: 'belowLowestRung',
      } as const;
      assert.equal(
        readerFloorRefused(
          'operation',
          operationHolds,
          operationFloor,
          options,
        ),
        view.operationRefused,
        `view operation ${String(floor)} ${JSON.stringify(flags)}`,
      );
      assert.equal(
        readerFloorRefused('query', operationHolds, queryFloor, options),
        view.queryRefused,
        `view query ${String(floor)} ${JSON.stringify(flags)}`,
      );
      count += 1;
    }
  };
  for (const operation of operationCombinations())
    check({ ...operation, ...NO_QUERY }, 'operation');
  for (const query of queryCombinations())
    check({ ...NO_OPERATION, ...query }, 'query');
  assert.ok(count > 4608 * 10);
});

test('the runtime view feature lists derive from the registry for every combination the binders admit', () => {
  let count = 0;
  for (const operation of operationCombinations()) {
    // Document tax and an open-item posting are declared on an open item
    // (bindDocumentTaxes, bindOpenItems), and a derived chain is a derived
    // value (bindLineTotals): the binders refuse every other combination.
    if (
      (operation.documentTaxes || operation.openItemPostings) &&
      !operation.openItems
    )
      continue;
    if (operation.chained && !operation.lineTotals) continue;
    for (const query of [NO_QUERY, { ...NO_QUERY, usage: true }]) {
      const flags = { ...operation, ...query };
      const frozen = frozenRuntimeView(flags, 0, 0);
      const features = READER_FLOOR_RULES.operation.filter(
        (rule) =>
          !FORMULA_PROJECTION_RUNGS.has(rule.name) && holds(flags)(rule),
      );
      assert.equal(
        features.some(
          ({ name }) => name !== 'LINE_TRANSITION_OPERATION_READER',
        ),
        frozen.consumesRulesOther,
      );
      assert.equal(
        features.length > 0 || flags.usage || flags.rollups,
        frozen.aboveRuleRungs,
      );
      assert.equal(features.length === 0, frozen.noOperationFeature);
      count += 1;
    }
  }
  assert.ok(count > 1000);
});

test('on every committed fixture each site reads the registry predicate, and the registry floor is the compiled one', () => {
  const fixtures = readerFloorFixtures();
  assert.ok(fixtures.length >= 13, String(fixtures.length));
  const seen = new Set<string>();
  for (const fixture of fixtures) {
    const result = fixture.compile();
    assert.ok(
      result.status === 'compiled',
      `${fixture.label}: ${JSON.stringify(result.diagnostics)}`,
    );
    const definition = parseNormalizedApplicationPackageJson(
      fixture.desiredState,
    );
    const decode = (hash: string) =>
      JSON.parse(
        new TextDecoder().decode(
          result.bundle.artifacts.find((a) => a.contentHash === hash)!
            .canonicalBytes,
        ),
      ) as Record<string, unknown>;
    const catalog = (familyId: string) => {
      const reference = result.bundle.releaseManifest.projections.find(
        (entry) => entry.familyId === familyId,
      )!;
      const manifest = decode(reference.artifactRoot);
      const chunks =
        (manifest.chunks as { contentHash: string }[] | undefined) ?? [];
      const parts = chunks.length
        ? chunks.map((c) => decode(c.contentHash))
        : [manifest];
      return {
        floor: reference.requiredRuntimeCapability.minimumVersion,
        payload: {
          operations: parts.flatMap(
            (part) => (part.operations as never[]) ?? [],
          ),
          queries: parts.flatMap((part) => (part.queries as never[]) ?? []),
        },
      };
    };
    const operation = catalog(PROJECTION_FAMILY_IDS.operationCatalog);
    const query = catalog(PROJECTION_FAMILY_IDS.queryCatalog);
    assert.equal(
      readerFloor('operation', definition),
      operation.floor,
      fixture.label,
    );
    assert.equal(readerFloor('query', definition), query.floor, fixture.label);
    assert.ok(
      readerFeaturesCatalogMatches(definition, {
        operation: operation.payload,
        query: query.payload,
      }),
      fixture.label,
    );
    const sites = sitePredicates({
      definition,
      desiredState: fixture.desiredState,
      operationCatalog: operation.payload,
      queryCatalog: query.payload,
    });
    for (const family of ['operation', 'query'] as const)
      for (const rule of [
        ...READER_FLOOR_RULES[family],
        ...READER_FLOOR_BOTTOM_RULES[family],
      ]) {
        const now = rule.present(definition);
        if (now) seen.add(rule.name);
        for (const [site, flags] of Object.entries(sites)) {
          // Registration and the view never read the bottom rungs, and the
          // view reads the validation-rule and display rungs from the
          // formula/rule projection.
          if (
            site !== 'projections' &&
            site !== 'compiler' &&
            READER_FLOOR_BOTTOM_RULES[family].includes(rule)
          )
            continue;
          if (site === 'view' && FORMULA_PROJECTION_RUNGS.has(rule.name))
            continue;
          assert.equal(
            RULE_FLAG[rule.name]!(flags),
            now,
            `${fixture.label}: ${site} ${rule.name}`,
          );
        }
      }
    // The stored floors pass every frozen checker, and every new one.
    const declared = declaredIn(definition);
    assert.equal(
      frozenCompilerRefuses(sites.compiler, operation.floor, query.floor),
      false,
    );
    assert.equal(
      frozenRegistrationRefuses(
        sites.registration,
        operation.floor,
        query.floor,
      ),
      false,
    );
    assert.equal(
      readerFloorRefused('operation', declared, operation.floor, {
        bottom: 'belowLowestRung',
      }),
      false,
    );
  }
  // The fixtures exercise these features (booking's live in the PostgreSQL
  // booking suites and in the combinations above).
  for (const name of [
    'CALCULATED_DISPLAY_QUERY_READER',
    'CROSS_FIELD_VALIDATION_OPERATION_READER',
    'DERIVED_CHAIN_OPERATION_READER',
    'DERIVED_TOTAL_QUERY_READER',
    'DOCUMENT_POSTING_OPERATION_READER',
    'DOCUMENT_TAX_OPERATION_READER',
    'LINE_TOTALS_OPERATION_READER',
    'LITERAL_VALIDATION_OPERATION_READER',
    'OPEN_ITEM_OPERATION_READER',
    'OPEN_ITEM_POSTING_READER',
    'OPTIONAL_DEPENDENCY_QUERY_READER',
    'ROLLUP_QUERY_READER',
  ])
    assert.ok(seen.has(name), name);
});
