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
  assert.equal(parseSearchText(`x${tag}y`).compact, 'xy');
  assert.match(tag, /^[-]{2}$/u);
});

test('parseSearchText keeps tokens of two or more characters and the compact text', () => {
  const parsed = parseSearchText('John  O-Smith, 5');
  assert.equal(parsed.compact, 'johnosmith5');
  assert.deepEqual(parsed.tokens, ['john', 'osmith']);
  assert.deepEqual(parseSearchText('SO-000001').tokens, ['so000001']);
  assert.deepEqual(parseSearchText('AB-123').tokens, ['ab123']);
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
  assert.match(
    sql,
    /nullif\(north_star_module\.nsm_search_key_v1\(left\("nsm_c_a"::text, 500\)\), ''\)/u,
  );
});

test("a field holding another record's id, and a confidential field, never enter a profile (C1)", async () => {
  const { deriveSearchSegments } =
    await import('../../packages/compiler/src/search-profile.js');
  const base = {
    classification: 'internal',
    identifier: false,
    kind: 'textFieldType',
    lifecycle: 'active',
  };
  const segments = deriveSearchSegments([
    {
      ...base,
      canonicalFieldId: 'a:field.thing_name',
      groupId: 'g1',
      orderKey: 1000,
      physicalName: 'nsm_c_1',
    },
    {
      ...base,
      canonicalFieldId: 'a:field.thing_party_id',
      groupId: 'g2',
      orderKey: 2000,
      physicalName: 'nsm_c_2',
    },
    {
      ...base,
      canonicalFieldId: 'a:field.thing_secret',
      classification: 'confidential',
      groupId: 'g3',
      orderKey: 3000,
      physicalName: 'nsm_c_3',
    },
    {
      ...base,
      canonicalFieldId: 'a:field.thing_old',
      lifecycle: 'retired',
      groupId: 'g4',
      orderKey: 4000,
      physicalName: 'nsm_c_4',
    },
    {
      ...base,
      canonicalFieldId: 'a:field.thing_total',
      kind: 'moneyFieldType',
      groupId: 'g5',
      orderKey: 5000,
      physicalName: 'nsm_c_5',
    },
  ]);
  assert.deepEqual(
    segments.map((segment) => segment.sourceColumn),
    ['nsm_c_1'],
  );
  assert.equal(segments[0]!.role, 'display');
});

test('the profile keeps at most twelve fields, display and identifiers first, an address counting once', async () => {
  const { deriveSearchSegments } =
    await import('../../packages/compiler/src/search-profile.js');
  const base = {
    classification: 'internal',
    kind: 'textFieldType',
    lifecycle: 'active',
  };
  const fields = Array.from({ length: 20 }, (_, index) => ({
    ...base,
    canonicalFieldId: `a:field.f_${String(index)}`,
    groupId: `g${String(index)}`,
    identifier: index === 19,
    orderKey: 1000 + index,
    physicalName: `nsm_c_${String(index).padStart(2, '0')}`,
  }));
  const kept = deriveSearchSegments(fields).map(
    (segment) => segment.sourceColumn,
  );
  assert.equal(kept.length, 12);
  assert.ok(kept.includes('nsm_c_19'), 'an identifier survives the cut');
  assert.ok(kept.includes('nsm_c_00'), 'the display field survives the cut');
  assert.ok(!kept.includes('nsm_c_18'));
});
