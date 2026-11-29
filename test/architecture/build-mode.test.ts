import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

import {
  BUILD_MODE_SWITCHES as TOOLING_SWITCHES,
  buildModeSwitch as toolingSwitch,
} from '../../packages/dev-tooling/src/build-mode.js';
import {
  BUILD_MODE_SWITCHES,
  buildModeSwitch,
  type BuildModeSwitchName,
} from '../../scripts/build-mode.mjs';
import {
  deriveLanguageCoverageDecisionId,
  evaluateLanguageCoverage,
  type LanguageCoverageDecision,
  type LanguageCoverageLedger,
} from '../helpers/language-conformance-ledger.js';
import {
  regenerateCoverageDecisions,
  type CoverageDecisionsDocument,
} from '../helpers/language-coverage-regenerate.js';
import {
  expectedMigrationNames,
  pinnedMigrationNames,
} from '../helpers/migration-list.js';
import {
  applyCoverageDigests,
  composeCoverageDecisions,
  deriveCoverageDecisions,
  extractCoverageDigests,
  readReviewedCoverageDecisions,
  type ReviewedCoverageDecisions,
} from '../helpers/language-coverage-decisions.js';
import { recordClaimExitCode } from './record-claim-fidelity.js';

function withTree<T>(files: Record<string, string>, run: (root: string) => T) {
  const root = mkdtempSync(join(tmpdir(), 'build-mode-'));
  try {
    for (const [path, body] of Object.entries(files)) {
      writeFileSync(join(root, path), body);
    }
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const config = (enabled: boolean, switches: Record<string, boolean>) =>
  JSON.stringify({ enabled, switches, version: 1 });

test('BUILD-MODE-1: the env can only force strict', () => {
  assert.deepEqual([...TOOLING_SWITCHES], [...BUILD_MODE_SWITCHES]);
  const off = { NORTH_STAR_BUILD_MODE: 'off' };
  for (const name of BUILD_MODE_SWITCHES) {
    assert.equal(buildModeSwitch(name, { env: off }), false, name);
    assert.equal(toolingSwitch(name, { env: off }), false, name);
  }
});

test('BUILD-MODE-1: both readers agree; a missing file, enabled=false or a false switch is strict', () => {
  const cases: [Record<string, string>, boolean][] = [
    [{}, false],
    [{ 'build-mode.json': config(true, { trainCapLifted: true }) }, true],
    [{ 'build-mode.json': config(false, { trainCapLifted: true }) }, false],
    [{ 'build-mode.json': config(true, { trainCapLifted: false }) }, false],
    [{ 'build-mode.json': config(true, {}) }, false],
  ];
  for (const [files, expected] of cases) {
    withTree(files, (root) => {
      for (const name of BUILD_MODE_SWITCHES) {
        const want = expected && name === 'trainCapLifted';
        assert.equal(buildModeSwitch(name, { env: {}, root }), want);
        assert.equal(toolingSwitch(name, { env: {}, root }), want);
      }
    });
  }
  for (const body of [
    '{"enabled":true,"switches":{"trainCapLiftd":true},"version":1}',
    '{"enabled":"yes","switches":{},"version":1}',
    '{"enabled":true,"switches":{},"version":2}',
  ]) {
    withTree({ 'build-mode.json': body }, (root) => {
      assert.throws(() => buildModeSwitch('trainCapLifted', { env: {}, root }));
      assert.throws(() => toolingSwitch('trainCapLifted', { env: {}, root }));
    });
  }
  assert.throws(() =>
    buildModeSwitch('everything' as BuildModeSwitchName, { env: {} }),
  );
});

test('BUILD-MODE-1 migrationListByGlob: build mode derives the list from disk; strict returns the pin', () => {
  const onDisk = readdirSync(resolve('db/migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  assert.deepEqual(expectedMigrationNames({ buildMode: true }), onDisk);
  const pinned = pinnedMigrationNames();
  assert.deepEqual(expectedMigrationNames({ buildMode: false }), pinned);

  withTree({}, (directory) => {
    const write = (...names: string[]) => {
      for (const name of readdirSync(directory)) rmSync(join(directory, name));
      for (const name of names) writeFileSync(join(directory, name), '');
    };
    const pin = ['0001_a.sql', '0002_b.sql'];
    // A new migration needs no edit in build mode...
    write('0001_a.sql', '0002_b.sql', '0003_c.sql');
    assert.deepEqual(
      expectedMigrationNames({ buildMode: true, directory, pinned: pin }),
      ['0001_a.sql', '0002_b.sql', '0003_c.sql'],
    );
    // ...and still forces the pin edit in strict mode (the old behaviour).
    assert.notDeepEqual(
      expectedMigrationNames({ buildMode: false, directory, pinned: pin }),
      readdirSync(directory).sort(),
    );
    // Append-only and contiguous hold in build mode.
    write('0001_a.sql', '0002_renamed.sql', '0003_c.sql');
    assert.throws(
      () => expectedMigrationNames({ buildMode: true, directory, pinned: pin }),
      /append-only: pinned 0002_b\.sql is now 0002_renamed\.sql/u,
    );
    write('0001_a.sql', '0003_c.sql');
    assert.throws(
      () => expectedMigrationNames({ buildMode: true, directory, pinned: [] }),
      /must be contiguous/u,
    );
    write('0001_a.sql', '0002_b.sql', '0002_x.sql');
    assert.throws(
      () => expectedMigrationNames({ buildMode: true, directory, pinned: pin }),
      /must be contiguous/u,
    );
    write('0001_a.sql');
    assert.throws(
      () => expectedMigrationNames({ buildMode: true, directory, pinned: pin }),
      /append-only: pinned 0002_b\.sql is missing/u,
    );
  });
});

test('BUILD-MODE-1 recordChecksReportOnly: findings exit 0 in build mode and 1 strict', () => {
  const finding = { findings: [{}] } as unknown as Parameters<
    typeof recordClaimExitCode
  >[0];
  assert.equal(recordClaimExitCode(finding, true), 0);
  assert.equal(recordClaimExitCode(finding, false), 1);
  assert.equal(recordClaimExitCode({ findings: [] }, false), 0);
});

// A synthetic ledger the real evaluator accepts with decisions alone.
function ledger(
  digest: string,
  axes: { axis: string; values: string[] }[],
): LanguageCoverageLedger {
  const full = axes.map(({ axis, values }) => ({
    axis,
    specification: 'authoredLanguage' as const,
    values,
  }));
  return {
    axes: full,
    digest,
    obligations: full
      .flatMap((axis) =>
        axis.values.map((value) => ({
          axis: axis.axis,
          id: `authoredLanguage:${axis.axis}=${JSON.stringify(value)}`,
          specification: 'authoredLanguage' as const,
          value,
        })),
      )
      .sort((left, right) => (left.id < right.id ? -1 : 1)),
    roots: {
      authoredLanguage: {
        exportName: 'VersionedAuthoredApplicationPackage',
        sourcePath: 'packages/canonical-model/src/schemas.ts',
      },
      loweredStorage: {
        exportName: 'StorageTargetPayloadV1',
        sourcePath: 'packages/compiler/src/storage.ts',
      },
    },
    version: 'northstar.language-coverage-ledger/v1',
  };
}

function evaluate(
  document: CoverageDecisionsDocument,
  current: LanguageCoverageLedger,
  observed: ReadonlySet<string>,
) {
  return evaluateLanguageCoverage({
    acceptedButUnhonoredObligationIds: new Set(),
    creditedProducerFiles: new Set(),
    decisionObservedObligationIds: observed,
    decisions: document.decisions,
    ledger: current,
    observedObligationIds: observed,
    receiptClaims: [],
    receipts: [],
    runId: 'fixture',
  });
}

test('BUILD-MODE-1 languageCoverageDigestRegeneration: a new value is regenerated, a new kind is refused', () => {
  const before = ledger('digest-1', [
    { axis: '$.relations[].kind', values: ['a', 'b'] },
    { axis: '$.fields[].type', values: ['text'] },
  ]);
  const placeholder = (
    name: string,
    category: LanguageCoverageDecision['category'],
  ): LanguageCoverageDecision => ({
    acceptedButUnhonoredSetDigest: 'x',
    category,
    decisionId: `${name}@x`,
    ledgerDigest: 'x',
    obligationSetDigest: 'x',
    rationale: `reviewed rationale for ${name}`,
    revisitCondition: `revisit ${name}`,
  });
  const seed: CoverageDecisionsDocument = {
    acceptedButUnhonoredObligationIds: [],
    decisions: [
      placeholder('relations', 'observedRelationScope'),
      placeholder('outside', 'observedOutsideRelationScope'),
      placeholder('unobserved', 'unobserved'),
    ],
    ledgerDigest: 'x',
    obligationKinds: [
      'authoredLanguage:$.fields[].type',
      'authoredLanguage:$.relations[].kind',
    ],
    observationSnapshot: {} as CoverageDecisionsDocument['observationSnapshot'],
    version: 'northstar.language-coverage-decisions/v1',
  };
  const observedBefore = new Set([
    'authoredLanguage:$.relations[].kind="a"',
    'authoredLanguage:$.fields[].type="text"',
  ]);
  const first = regenerateCoverageDecisions(seed, before, observedBefore);
  assert.ok(first.ok);
  evaluate(first.document, before, observedBefore);

  // A new VALUE on an existing axis, newly observed: the old document is stale
  // to the real evaluator, the regenerated one passes, rationale untouched.
  const after = ledger('digest-2', [
    { axis: '$.relations[].kind', values: ['a', 'b', 'c'] },
    { axis: '$.fields[].type', values: ['text'] },
  ]);
  const observedAfter = new Set([
    ...observedBefore,
    'authoredLanguage:$.relations[].kind="c"',
  ]);
  assert.throws(
    () => evaluate(first.document, after, observedAfter),
    /LANGUAGE_COVERAGE_STALE_DECISION/u,
  );
  const second = regenerateCoverageDecisions(
    first.document,
    after,
    observedAfter,
  );
  assert.ok(second.ok);
  assert.equal(second.changed, true);
  evaluate(second.document, after, observedAfter);
  for (const [index, decision] of second.document.decisions.entries()) {
    const original: LanguageCoverageDecision = first.document.decisions[index]!;
    assert.equal(decision.rationale, original.rationale);
    assert.equal(decision.revisitCondition, original.revisitCondition);
    assert.equal(decision.category, original.category);
    const name = decision.decisionId.slice(
      0,
      decision.decisionId.lastIndexOf('@'),
    );
    assert.equal(name, original.decisionId.split('@')[0]);
    const { decisionId, ...body } = decision;
    assert.equal(decisionId, deriveLanguageCoverageDecisionId(name, body));
  }
  // Already current: nothing to rewrite.
  const third = regenerateCoverageDecisions(
    second.document,
    after,
    observedAfter,
  );
  assert.ok(third.ok);
  assert.equal(third.changed, false);

  // A NEW KIND (axis) is refused, naming it.
  const newKind = ledger('digest-3', [
    { axis: '$.relations[].kind', values: ['a', 'b', 'c'] },
    { axis: '$.fields[].type', values: ['text'] },
    { axis: '$.fields[].unit', values: ['kg'] },
  ]);
  const refused = regenerateCoverageDecisions(
    second.document,
    newKind,
    observedAfter,
  );
  assert.equal(refused.ok, false);
  assert.deepEqual(!refused.ok && refused.newKinds, [
    'authoredLanguage:$.fields[].unit',
  ]);
  // A document with no reviewed kinds list cannot be regenerated at all.
  const { obligationKinds: _dropped, ...unlisted } = second.document;
  void _dropped;
  assert.equal(
    regenerateCoverageDecisions(unlisted, after, observedAfter).ok,
    false,
  );
});

test('HOT-FILES-1: packet coverage files compose onto the reviewed base without editing it', () => {
  const current = ledger('digest-1', [
    { axis: '$.relations[].kind', values: ['a', 'b'] },
    { axis: '$.fields[].type', values: ['text'] },
    { axis: '$.fields[].unit', values: ['kg'] },
  ]);
  const base: ReviewedCoverageDecisions = {
    acceptedButUnhonoredObligationIds: [],
    decisions: [
      {
        category: 'observedRelationScope',
        decisionName: 'relations',
        rationale: 'Base relations.',
        revisitCondition: 'revisit relations',
      },
      {
        category: 'observedOutsideRelationScope',
        decisionName: 'outside',
        rationale: 'Base outside.',
        revisitCondition: 'revisit outside',
      },
      {
        category: 'unobserved',
        decisionName: 'unobserved',
        rationale: 'Base unobserved.',
        revisitCondition: 'revisit unobserved',
      },
    ],
    obligationKinds: [
      'authoredLanguage:$.fields[].type',
      'authoredLanguage:$.relations[].kind',
    ],
    version: 'northstar.language-coverage-decisions/v1',
  };
  const observed = new Set(['authoredLanguage:$.relations[].kind="a"']);
  // The new kind is refused until a reviewed list names it.
  assert.equal(deriveCoverageDecisions(base, current, observed).ok, false);
  // Two packets, each its own file: both reviewed the same kind, each adds a
  // sentence. Order is the file-name order; the base text is kept verbatim.
  const composed = composeCoverageDecisions(base, [
    {
      packet: 'A-PACKET',
      obligationKinds: ['authoredLanguage:$.fields[].unit'],
      rationale: { unobserved: 'A adds the unit axis.' },
    },
    {
      packet: 'B-PACKET',
      obligationKinds: ['authoredLanguage:$.fields[].unit'],
      rationale: {
        unobserved: 'B also reviewed it.',
        observedRelationScope: 'B on relations.',
      },
    },
  ]);
  assert.deepEqual(
    composed.decisions.map(({ rationale }) => rationale),
    [
      'Base relations. B on relations.',
      'Base outside.',
      'Base unobserved. A adds the unit axis. B also reviewed it.',
    ],
  );
  assert.deepEqual(composed.obligationKinds, [
    'authoredLanguage:$.fields[].type',
    'authoredLanguage:$.fields[].unit',
    'authoredLanguage:$.relations[].kind',
  ]);
  const derived = deriveCoverageDecisions(composed, current, observed);
  assert.ok(derived.ok);
  // The generated part round-trips: strict mode reads exactly what build
  // mode derives, so a committed digests file is the same evaluator document.
  assert.deepEqual(
    applyCoverageDigests(composed, extractCoverageDigests(derived.document)),
    derived.document,
  );
  // The derived document is what the real evaluator accepts; a sentence
  // added later moves the decision identity, which the evaluator refuses
  // against the old digests.
  evaluate(derived.document, current, observed);
  const later = composeCoverageDecisions(composed, [
    { packet: 'C', rationale: { unobserved: 'C later.' } },
  ]);
  assert.throws(
    () =>
      evaluate(
        applyCoverageDigests(later, extractCoverageDigests(derived.document)),
        current,
        observed,
      ),
    /LANGUAGE_COVERAGE_STALE_DECISION_IDENTITY/u,
  );
});

test('HOT-FILES-1: a malformed packet file or a base carrying a digest is refused by name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hot-files-coverage-'));
  try {
    const packets = join(dir, 'decisions');
    mkdirSync(packets);
    const basePath = join(dir, 'base.json');
    const base = {
      acceptedButUnhonoredObligationIds: [],
      decisions: (
        [
          'observedRelationScope',
          'observedOutsideRelationScope',
          'unobserved',
        ] as const
      ).map((category) => ({
        category,
        decisionName: category,
        rationale: 'r',
        revisitCondition: 'c',
      })),
      obligationKinds: [],
      version: 'northstar.language-coverage-decisions/v1',
    };
    const read = () =>
      readReviewedCoverageDecisions(dir, {
        base: 'base.json',
        digests: 'digests.json',
        packets: 'decisions',
      });
    writeFileSync(basePath, JSON.stringify(base));
    assert.equal(read().decisions.length, 3);
    writeFileSync(join(packets, 'X.json'), JSON.stringify({ packet: 'Y' }));
    assert.throws(
      read,
      /LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: decisions\/X\.json/u,
    );
    writeFileSync(
      join(packets, 'X.json'),
      JSON.stringify({ packet: 'X', rationale: { nonsense: 'x' } }),
    );
    assert.throws(read, /rationale\.nonsense/u);
    writeFileSync(
      join(packets, 'X.json'),
      JSON.stringify({ packet: 'X', ledgerDigest: 'x' }),
    );
    assert.throws(read, /unknown ledgerDigest/u);
    rmSync(join(packets, 'X.json'));
    writeFileSync(basePath, JSON.stringify({ ...base, ledgerDigest: 'x' }));
    assert.throws(read, /LANGUAGE_COVERAGE_BASE_CARRIES_DIGEST/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
