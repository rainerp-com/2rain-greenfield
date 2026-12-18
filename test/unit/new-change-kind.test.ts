/**
 * CHANGE-KIND-SCAFFOLD-1: scripts/new-change-kind.mjs still finds every
 * insertion anchor (a dry run writes nothing), names a kind consistently,
 * refuses a name that is not a change kind, and decides nothing a gate
 * checks: it writes no eval-case exception, no repairable expectation and
 * no "AI may repair" default, and its scaffold is unfinished by the
 * descriptor gate's own test.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
// @ts-expect-error -- a plain ES module script without type declarations.
import * as generator from '../../scripts/new-change-kind.mjs';

const { descriptorFile, insertions, names, nextSteps } = generator as {
  descriptorFile: (n: unknown) => string;
  insertions: (n: unknown, packet: string) => unknown[];
  names: (kind: string, title?: string) => Record<string, string>;
  nextSteps: (n: unknown) => string;
};

const run = (...args: string[]) =>
  spawnSync(process.execPath, ['scripts/new-change-kind.mjs', ...args], {
    encoding: 'utf8',
  });

test('a dry run finds every insertion anchor and writes nothing', () => {
  const result = run(
    'declareExampleThing',
    '--title',
    'Example thing',
    '--dry-run',
  );
  assert.equal(result.status, 0, result.stderr);
  const creates = result.stdout.match(/^ {2}create /gmu) ?? [];
  const edits = result.stdout.match(/^ {2}edit {3}/gmu) ?? [];
  assert.equal(creates.length, 4, result.stdout);
  assert.equal(edits.length, 6, result.stdout);
  assert.match(result.stdout, /CUSTOMIZE_EXAMPLE_THING_INVALID/u);
  const status = spawnSync('git', ['status', '--porcelain', '--', '.'], {
    encoding: 'utf8',
  }).stdout;
  assert.doesNotMatch(status, /example-thing/u);
});

test('a kind is named consistently', () => {
  assert.deepEqual(names('declareRecordTag', 'Record tag'), {
    kind: 'declareRecordTag',
    pascal: 'RecordTag',
    camel: 'recordTag',
    slug: 'declare-record-tag',
    title: 'Record tag',
    code: 'CUSTOMIZE_RECORD_TAG_INVALID',
    descriptor: 'recordTagKind',
    targetKey: 'recordTagOffers',
  });
});

test('a name that is not a change kind is refused', () => {
  const result = run('recordTag', '--dry-run');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /add<Thing> or declare<Thing>/u);
});

/** The only files the generator may edit: type authority and coverage rows. */
const MAY_EDIT = new Set([
  'packages/customization/src/change-kinds/index.ts',
  'packages/customization/src/patch.ts',
  'packages/customization/src/apply/shared.ts',
  'packages/customization/src/targets.ts',
  'test/unit/customization-upgrade.test.ts',
  'docs/execution/audits/AI-COVERAGE.md',
]);

test('the generator writes no gate waiver: no eval-case exception, no repairable expectation', () => {
  const n = names('declareRecordTag', 'Record tag');
  const steps = insertions(n, 'DECLARE-RECORD-TAG-1') as {
    file: string;
    text: string | null;
    replace?: string;
  }[];
  const edited = [...new Set(steps.map((step) => step.file))];
  assert.deepEqual(
    edited.filter((file) => !MAY_EDIT.has(file)),
    [],
    'the generator edits a gate (an eval-case exception or EXPECTED_REPAIRABLE is a decision a person makes)',
  );
  for (const step of steps)
    assert.doesNotMatch(
      `${step.text ?? ''}${step.replace ?? ''}`,
      /EVAL_CASE_EXCEPTIONS|since: '|CUSTOMIZE_RECORD_TAG_INVALID: (true|false)/u,
    );
  const next = nextSteps(n);
  assert.match(next, /EXPECTED_REPAIRABLE/u);
  assert.match(next, /EVAL_CASE_EXCEPTIONS/u);
});

test('the scaffold does not let the AI drafter repair by default', () => {
  const text = descriptorFile(names('declareRecordTag', 'Record tag'));
  assert.match(text, /\n {4}repairable: false,\n/u);
  assert.doesNotMatch(text, /repairable: true/u);
});

test('the scaffold is unfinished by the descriptor gate until a person finishes it', () => {
  const text = descriptorFile(names('declareRecordTag', 'Record tag'));
  assert.match(text, /apply: unfinishedApply\(/u);
  assert.match(text, /guidance:\s+'TODO: /u);
  assert.match(text, /TODO: state every refusal apply produces\./u);
});
