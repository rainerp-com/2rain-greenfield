/**
 * BLOCK-GAPS-1: a new block is finished only when it says how it goes with
 * every other block. The matrix is data (`test/helpers/block-pairs.ts`):
 * - a change kind of Customize, or an engine of the engines manifest, that no
 *   block names fails here;
 * - a block without an answer for every other block fails here;
 * - an answer whose code or test is gone fails here, so it is answered again.
 *
 * To add a kind to an existing block, name it there and read that block's
 * answers again. To add a block, add it and answer it for every other one.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { CUSTOMIZATION_PATCH_KINDS } from '../../packages/customization/src/index.js';
import {
  BLOCKS,
  CARRIER_KINDS,
  CAUSES,
  PAIRS,
  type Block,
  type Pair,
} from '../helpers/block-pairs.js';

const ANSWERS = ['together', 'refused', 'silent', 'breaks'];

interface Matrix {
  readonly blocks: Readonly<Record<string, Block>>;
  readonly carriers: readonly string[];
  readonly pairs: readonly (Omit<Pair, 'a' | 'b'> & {
    readonly a: string;
    readonly b: string;
  })[];
}

/** Names in `have` that are missing from, or twice in, `named`. */
function unclaimed(what: string, have: readonly string[], named: string[]) {
  return [
    ...have
      .filter((name) => !named.includes(name))
      .map((name) => `${what} ${name} belongs to no block`),
    ...[...new Set(named)]
      .filter((name) => !have.includes(name))
      .map((name) => `${what} ${name} is named by a block and does not exist`),
    ...[...new Set(named.filter((name, i) => named.indexOf(name) !== i))].map(
      (name) => `${what} ${name} belongs to two blocks`,
    ),
  ];
}

function problems(
  kinds: readonly string[],
  engines: readonly string[],
  { blocks, carriers, pairs }: Matrix,
): string[] {
  const ids = Object.keys(blocks);
  const answered = pairs.map(({ a, b }) => [a, b].sort().join(' + '));
  const wanted = ids.flatMap((a, i) =>
    ids.slice(i + 1).map((b) => [a, b].sort().join(' + ')),
  );
  return [
    ...unclaimed('change kind', kinds, [
      ...carriers,
      ...Object.values(blocks).flatMap((block) => block.kinds),
    ]),
    ...unclaimed(
      'engine',
      engines,
      Object.values(blocks).flatMap((block) => block.engines),
    ),
    ...wanted
      .filter((pair) => !answered.includes(pair))
      .map((pair) => `${pair} has no answer`),
    ...answered
      .filter((pair, i) => answered.indexOf(pair) !== i)
      .map((pair) => `${pair} is answered twice`),
    ...answered
      .filter((pair) => !wanted.includes(pair))
      .map((pair) => `${pair} is no pair of two blocks`),
    ...pairs
      .filter(({ answer, says }) => !ANSWERS.includes(answer) || !says.trim())
      .map(({ a, b }) => `${a} + ${b} has no answer in words`),
  ];
}

const engines = (
  JSON.parse(
    readFileSync('test/architecture/engines.manifest.json', 'utf8'),
  ) as {
    engines: { id: string }[];
  }
).engines.map(({ id }) => id);
const matrix: Matrix = {
  blocks: BLOCKS,
  carriers: CARRIER_KINDS,
  pairs: PAIRS,
};

test('every change kind and engine belongs to one block, and every pair of blocks has an answer', () => {
  assert.deepEqual(problems(CUSTOMIZATION_PATCH_KINDS, engines, matrix), []);
});

test('the code or test each answer names still says it', () => {
  // A word that stands in any file proves nothing.
  assert.deepEqual(
    PAIRS.filter(({ text }) => text.length < 14).map(
      ({ a, b, text }) => `${a} + ${b}: “${text}” is too short to prove it`,
    ),
    [],
  );
  const files = new Map<string, string>();
  const stale = PAIRS.filter(({ file, text }) => {
    if (!files.has(file))
      files.set(file, existsSync(file) ? readFileSync(file, 'utf8') : '');
    return !files.get(file)!.includes(text);
  });
  assert.deepEqual(
    stale.map(
      ({ a, b, file, text }) =>
        `${a} + ${b}: ${file} no longer holds “${text}”; answer this pair again`,
    ),
    [],
  );
});

test('every pair that is not together names one cause', () => {
  assert.deepEqual(
    Object.values(CAUSES)
      .flatMap(({ pairs }) => pairs as readonly string[])
      .sort(),
    PAIRS.filter(({ answer }) => answer !== 'together')
      .map(({ a, b }) => `${a}+${b}`)
      .sort(),
  );
});

test('a new kind, a new engine and a new block without answers each fail', () => {
  assert.deepEqual(
    problems([...CUSTOMIZATION_PATCH_KINDS, 'addTolls'], engines, matrix),
    ['change kind addTolls belongs to no block'],
  );
  assert.deepEqual(
    problems(CUSTOMIZATION_PATCH_KINDS, [...engines, 'tolls'], matrix),
    ['engine tolls belongs to no block'],
  );
  const tolls: Matrix = {
    ...matrix,
    blocks: {
      ...BLOCKS,
      tolls: { label: 'Tolls', kinds: ['addTolls'], engines: [] },
    },
  };
  const missing = problems(
    [...CUSTOMIZATION_PATCH_KINDS, 'addTolls'],
    engines,
    tolls,
  );
  assert.equal(missing.length, Object.keys(BLOCKS).length);
  assert.ok(missing.every((line) => /tolls.* has no answer$/u.test(line)));
  assert.deepEqual(
    problems(CUSTOMIZATION_PATCH_KINDS, engines, {
      ...matrix,
      pairs: PAIRS.slice(1),
    }),
    ['link + record has no answer'],
  );
});
