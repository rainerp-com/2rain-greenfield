import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import type ts from 'typescript';

import {
  deriveLanguageCoverageLedger,
  languageCoverageRootTypes,
  observeLanguageCoverage,
  type LanguageCoverageLedger,
} from '../helpers/language-conformance-ledger.js';
import { readReviewedCoverageDecisions } from '../helpers/language-coverage-decisions.js';
import { languageCoverageObligationKinds } from '../helpers/language-coverage-regenerate.js';
import {
  referenceClosedAxes,
  someMemberReachesItself,
} from '../helpers/language-coverage-reference-walk.js';
import {
  stableStringify,
  walkClosedAxes,
  type LanguageCoverageAxis,
  type LanguageSpecification,
} from '../helpers/language-coverage-walk.js';

/**
 * COVERAGE-RECURSION-1: the language-coverage walk is finite and exact for a
 * recursive definition, and identical to the walk it replaces everywhere
 * else. The rule is stated at `walkClosedAxes`.
 */

const FIXTURE_ROOT = 'test/fixtures/language-coverage-recursion';
const SPECIFICATIONS: readonly LanguageSpecification[] = [
  'authoredLanguage',
  'loweredStorage',
];

function obligationIds(
  specification: LanguageSpecification,
  axes: readonly LanguageCoverageAxis[],
): string[] {
  return axes
    .flatMap((axis) =>
      axis.values.map(
        (value) => `${specification}:${axis.axis}=${stableStringify(value)}`,
      ),
    )
    .sort();
}

function underAny(prefixes: readonly string[]) {
  return (axis: string) =>
    prefixes.some(
      (prefix) =>
        axis === prefix ||
        axis.startsWith(`${prefix}.`) ||
        axis.startsWith(`${prefix}[`),
    );
}

/**
 * The obligations outside every recursive definition, derived by the new
 * walk and by the reference (pre-packet) walk with those definitions pruned.
 */
function outsideRecursion(root: string) {
  const { checker, roots } = languageCoverageRootTypes(resolve(root));
  return SPECIFICATIONS.map((specification) => {
    const walked = walkClosedAxes(checker, roots[specification], specification);
    const targets = [
      ...new Set(walked.recursion.map((position) => position.targetAxis)),
    ];
    const recursive = underAny(targets);
    // The types the reference walk finds where it is pruned, by axis.
    const prunedTypes = new Map<string, ts.Type[]>();
    const reference = referenceClosedAxes(
      checker,
      roots[specification],
      specification,
      recursive,
      (axis, type) => {
        prunedTypes.set(axis, [...(prunedTypes.get(axis) ?? []), type]);
      },
    ).filter((axis) => !recursive(axis.axis));
    return {
      // Each region pruned from the comparison (an outermost recursive
      // definition) must be a real cycle by a test that shares nothing with
      // the new walk's re-entry rule.
      falselyRecursive: targets.filter(
        (target) =>
          !targets.some(
            (outer) => outer !== target && underAny([outer])(target),
          ) &&
          !(prunedTypes.get(target) ?? []).some((type) =>
            someMemberReachesItself(checker, type),
          ),
      ),
      reference: obligationIds(specification, reference),
      specification,
      walked: obligationIds(
        specification,
        walked.axes.filter((axis) => !recursive(axis.axis)),
      ),
    };
  });
}

const digest = (ids: readonly string[]) =>
  createHash('sha256').update(JSON.stringify(ids)).digest('hex');

test('outside every recursive definition the walk derives exactly the reference walk', () => {
  // Measured on the parent of the UNIVERSAL-CALCULATIONS-1 merge (0d8bf627e),
  // where the reference walk still finishes unpruned: 3,651 authored and 269
  // lowered obligations, identical sets (see the packet record). Here the
  // same comparison runs on the current language every time.
  for (const {
    falselyRecursive,
    reference,
    specification,
    walked,
  } of outsideRecursion('.')) {
    assert.ok(walked.length > 0, `${specification}: nothing outside recursion`);
    assert.deepEqual(
      falselyRecursive,
      [],
      `${specification}: credited as recursive without a cycle`,
    );
    assert.equal(
      digest(walked),
      digest(reference),
      `${specification}: the non-recursive obligation set moved: ${JSON.stringify(
        {
          added: walked.filter((id) => !reference.includes(id)).slice(0, 5),
          dropped: reference.filter((id) => !walked.includes(id)).slice(0, 5),
        },
      )}`,
    );
  }
});

function fixtureLedger(): LanguageCoverageLedger {
  return deriveLanguageCoverageLedger(resolve(FIXTURE_ROOT));
}

test('a recursive language owes each term kind once per position, and every position is decided', () => {
  const ledger = fixtureLedger();
  const decided = (
    JSON.parse(
      readFileSync(resolve(FIXTURE_ROOT, 'decided-obligations.json'), 'utf8'),
    ) as { obligations: string[] }
  ).obligations;
  const derived = ledger.obligations.map((obligation) => obligation.id);
  assert.deepEqual(
    {
      undecided: derived.filter((id) => !decided.includes(id)),
      vanished: decided.filter((id) => !derived.includes(id)),
    },
    { undecided: [], vanished: [] },
    'the fixture language owes an obligation no decision names, or a decided one vanished',
  );
  assert.equal(new Set(derived).size, derived.length);
  // Root position, every parent kind and slot, the optional slot, the
  // mutually recursive condition, and its own self-recursion.
  for (const axis of [
    '$.calculations[].expression.kind',
    '$.calculations[].expression.$operandOf(add).left.$term',
    '$.calculations[].expression.$operandOf(round).operand.$term',
    '$.calculations[].expression.$operandOf(conditional).fallback.$term',
    '$.calculations[].expression.when.kind',
    '$.calculations[].expression.when.$operandOf(compare).right.$term',
    '$.calculations[].expression.when.$operandOf(any).terms[].$term',
  ]) {
    assert.ok(
      ledger.axes.some((entry) => entry.axis === axis),
      `missing position ${axis}`,
    );
  }
});

test('a union whose member holds a sibling member is not recursion: walked as before', () => {
  for (const {
    falselyRecursive,
    reference,
    specification,
    walked,
  } of outsideRecursion(FIXTURE_ROOT)) {
    assert.deepEqual(falselyRecursive, [], specification);
    assert.deepEqual(walked, reference, specification);
  }
  const ledger = fixtureLedger();
  assert.ok(
    ledger.axes.some((axis) => axis.axis === '$.shapes[].inner.target'),
    'the sibling slot was credited as recursion instead of walked',
  );
  assert.ok(
    !(ledger.recursion ?? []).some((position) =>
      position.axis.startsWith('$.shapes'),
    ),
  );
});

test('observation reads a recursive term at every depth through its positions', () => {
  const ledger = fixtureLedger();
  const literal = (value: string) => ({ kind: 'literal', value });
  const deep = {
    calculations: [
      {
        expression: {
          kind: 'round',
          rounding: 'floor',
          operand: {
            kind: 'add',
            left: literal('1'),
            right: {
              kind: 'conditional',
              when: {
                kind: 'all',
                terms: [
                  {
                    kind: 'compare',
                    operator: 'lessThan',
                    left: literal('1'),
                    right: {
                      kind: 'round',
                      rounding: 'halfEven',
                      operand: literal('2'),
                    },
                  },
                ],
              },
              then: literal('3'),
              else: literal('4'),
            },
          },
        },
      },
    ],
    mode: 'draft',
    shapes: [],
  };
  const observed = observeLanguageCoverage(ledger, {
    applicationPackages: [deep],
    storageTargets: [{ archiveBehavior: 'restrict' }],
  });
  const at = (axis: string, value: string) =>
    `authoredLanguage:$.calculations[].expression${axis}=${JSON.stringify(value)}`;
  for (const id of [
    at('.kind', 'round'),
    at('.$operandOf(round).operand.$term', 'add'),
    at('.$operandOf(add).right.$term', 'conditional'),
    at('.when.$operandOf(all).terms[].$term', 'compare'),
    at('.when.$operandOf(compare).right.$term', 'round'),
    // A natural axis below the definition reads its nested instances too:
    // the halfEven rounding stands three levels down.
    at('.rounding', 'halfEven'),
    at('.when.operator', 'lessThan'),
  ]) {
    assert.ok(observed.has(id), `not observed: ${id}`);
  }
  for (const id of [
    at('.$operandOf(add).left.$term', 'add'),
    at('.when.$operandOf(any).terms[].$term', 'compare'),
    at('.$operandOf(conditional).fallback.$term', 'literal'),
  ]) {
    assert.ok(!observed.has(id), `observed without an instance: ${id}`);
  }
});

test('every obligation kind the language derives is named by a reviewed decision', () => {
  const ledger = deriveLanguageCoverageLedger(resolve('.'));
  const reviewed = new Set(
    readReviewedCoverageDecisions(resolve('.')).obligationKinds,
  );
  const undecided = languageCoverageObligationKinds(ledger).filter(
    (kind) => !reviewed.has(kind),
  );
  assert.deepEqual(
    undecided,
    [],
    `obligation kinds no decision names: ${undecided.join(', ')}`,
  );
  assert.ok(
    (ledger.recursion ?? []).length > 0,
    'the language has recursive definitions',
  );
});
