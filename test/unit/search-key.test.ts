import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeSearchText,
  parseSearchText,
  searchKeyExpressionSql,
  searchKeySegmentTag,
} from '../../packages/canonical-model/src/search-key.js';

test('nsm_search_key_v1 reference: separators, case and accents are the same text', () => {
  for (const [input, expected] of [
    ['AB-123', 'ab123'],
    ['ab 123', 'ab123'],
    ['Ab.123', 'ab123'],
    ['Müller-Schmidt', 'mullerschmidt'],
    ['+1 (555) 010-2030', '15550102030'],
    ['5550102030', '5550102030'],
    ['Straße', 'strasse'],
    ['Ørsted Åse', 'orstedase'],
    ['Москва', 'москва'],
    ['東京 都', '東京都'],
    ['---', ''],
    ['', ''],
  ] as const) {
    assert.equal(normalizeSearchText(input), expected, input);
  }
});

test('Greek letters are kept, not stripped', () => {
  assert.ok(normalizeSearchText('Ελλάδα 1').endsWith('1'));
  assert.ok(normalizeSearchText('Ελλάδα').length >= 5);
});

test('private-use code points never survive normalisation, so a token cannot match a segment tag', () => {
  const tag = searchKeySegmentTag('nsm_c_example');
  assert.equal(normalizeSearchText(`a${tag}b`), 'ab');
  assert.deepEqual(parseSearchText(`x${tag}y`).tokens, []);
  assert.match(tag, /^[-]{2}$/u);
});

test('parseSearchText keeps tokens of two or more characters and the compact text', () => {
  const parsed = parseSearchText('John  O-Smith, 5');
  assert.equal(parsed.compact, 'johnosmith5');
  assert.deepEqual(parsed.tokens, ['john', 'smith']);
});

test('the key expression omits empty segments and orders by physical column', () => {
  const sql = searchKeyExpressionSql(
    [
      { sourceColumn: 'nsm_c_b', tag: 'BB' },
      { sourceColumn: 'nsm_c_a', tag: 'AA' },
    ],
    (id) => `"${id}"`,
  );
  assert.ok(sql.indexOf('nsm_c_a') < sql.indexOf('nsm_c_b'));
  assert.match(sql, /nullif\(north_star_module\.nsm_search_key_v1\(left\("nsm_c_a"::text, 500\)\), ''\)/u);
});
