import assert from 'node:assert/strict';
import test from 'node:test';

import {
  orAsAnd,
  withoutLastWord,
} from '../../packages/canonical-model/src/words-at-end.js';
import { offeredWords } from '../../packages/customization/src/report-revision.js';

// CHECKS-0101: names and sentences are read in the time of their length, with
// the results that the patterns before them gave.

const LIST = /list$/iu;
const PAGE = /(?:detail|form|list)$/iu;
const nothing = { fields: [], links: [], measures: [] };

function* inputs(alphabet: readonly string[], count: number, seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state >>> 8;
  };
  yield '';
  for (let index = 0; index < count; index += 1) {
    let text = '';
    for (let left = next() % 9; left > 0; left -= 1)
      text += alphabet[next() % alphabet.length];
    yield text;
  }
}

test('a name loses its last word as the patterns before took it', () => {
  const alphabet = ['list', 'List', 'FORM', 'detail', 'li\u017ft'].concat(
    [' ', '  ', '\t', '\n', '\u00a0', '\ufeff'],
    ['a', '-', 'é', '😀', 's'],
  );
  let shorter = 0;
  for (const name of inputs(alphabet, 40_000, 7)) {
    const list = name.replace(/\s+list$/iu, '');
    const page = name.replace(/\s+(?:detail|form|list)$/iu, '');
    assert.equal(withoutLastWord(name, LIST), list, JSON.stringify(name));
    assert.equal(withoutLastWord(name, PAGE), page, JSON.stringify(name));
    if (page !== name) shorter += 1;
  }
  assert.ok(shorter > 1_000, String(shorter));
});

test('the last “or” of a list becomes “and” as the pattern before made it', () => {
  const alphabet = [' or ', 'or', ' ', ', ', ',', 'Start', '\n', '$1', '😀'];
  let changed = 0;
  for (const list of inputs(alphabet, 40_000, 11)) {
    const before = list.replace(/ or ([^,]*)$/u, ' and $1');
    assert.equal(orAsAnd(list), before, JSON.stringify(list));
    if (before !== list) changed += 1;
  }
  assert.ok(changed > 1_000, String(changed));
});

test('a path of IDs before a sentence is found as the pattern before found it', () => {
  const alphabet = ['a.b:c', 'x:y_z', 'a:b.', 'a', ':', '.', 'A'].concat([
    ' › ',
    ' › ',
    ' ›',
    '› ',
    ' ',
    ' has no total',
    '\n',
    '\u2028',
    '😀',
  ]);
  let found = 0;
  for (const problem of inputs(alphabet, 60_000, 13)) {
    const [, path = '', rest = ''] =
      /^((?:[a-z][a-z0-9.]*:[a-z][a-z0-9._-]*(?: › |(?= |$)))+)(.*)$/u.exec(
        problem,
      ) ?? [];
    const field = {
      label: 'Total',
      operand: { fieldId: path },
    } as unknown as Parameters<typeof offeredWords>[0]['fields'][number];
    assert.equal(
      offeredWords({ ...nothing, fields: [field] }, problem),
      !path
        ? problem
        : rest
          ? `“Total”${rest}`
          : '“Total” cannot be used here the way it was chosen. Choose another use of it, or leave it out.',
      JSON.stringify(problem),
    );
    if (path) found += 1;
  }
  assert.ok(found > 1_000, String(found));
});

test('a very long text is read at once', () => {
  // The patterns before took from seconds to a minute for each of these.
  const long = 200_000;
  const start = performance.now();
  const spaces = `a${' '.repeat(long)}b`;
  assert.equal(withoutLastWord(spaces, LIST), spaces);
  assert.equal(withoutLastWord(spaces, PAGE), spaces);
  assert.equal(withoutLastWord(`a${' '.repeat(long)}list`, PAGE), 'a');
  const ors = `${' or '.repeat(long / 4)},`;
  assert.equal(orAsAnd(ors), ors);
  const path = `${'a:b › '.repeat(long / 6)}\n`;
  assert.equal(offeredWords(nothing, path), path);
  const took = performance.now() - start;
  assert.ok(took < 5_000, `${took.toFixed(0)} ms`);
});
