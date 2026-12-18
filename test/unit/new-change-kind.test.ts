/**
 * CHANGE-KIND-SCAFFOLD-1: scripts/new-change-kind.mjs still finds every
 * insertion anchor (a dry run writes nothing), names a kind consistently,
 * and refuses a name that is not a change kind.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
// @ts-expect-error -- a plain ES module script without type declarations.
import { names } from '../../scripts/new-change-kind.mjs';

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
  assert.equal(edits.length, 8, result.stdout);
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
