import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeSearchText,
  optimalStringAlignmentDistance,
  parseSearchText,
  searchKeyExpressionSql,
  searchKeySegmentTag,
  searchVocabularyDeletes,
  searchVocabularySegments,
  searchVocabularyWords,
} from '../../packages/canonical-model/src/search-key.js';
import { lookupSearchCorrections } from '../../packages/postgres-provider/src/search-vocabulary.js';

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
    recordReference: false,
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
      canonicalFieldId: 'a:field.thing_party',
      groupId: 'g2',
      recordReference: true,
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
    {
      // A Customize field labelled "Tax ID": its id ends in `_id`, but no
      // relation names it, so it is searched (D3).
      ...base,
      canonicalFieldId: 'a:field.custom_thing_tax_id',
      groupId: 'g6',
      orderKey: 6000,
      physicalName: 'nsm_c_6',
    },
  ]);
  assert.deepEqual(
    segments.map((segment) => segment.sourceColumn),
    ['nsm_c_1', 'nsm_c_6'],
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
    recordReference: false,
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

test('the key only grows: a cut or retired segment stays, a now-confidential one stays withheld', async () => {
  const { growSearchSegments } =
    await import('../../packages/compiler/src/search-profile.js');
  const segment = (column: string) => ({
    canonicalFieldId: `a:field.${column}`,
    role: 'text' as const,
    sourceColumn: column,
    tag: column,
  });
  const grown = growSearchSegments(
    [segment('nsm_c_b'), segment('nsm_c_d'), segment('nsm_c_s')],
    [segment('nsm_c_a'), segment('nsm_c_b')],
    new Set(['nsm_c_s']),
  );
  assert.deepEqual(
    grown.map((value) => [value.sourceColumn, value.withheld ?? false]),
    [
      ['nsm_c_a', false],
      ['nsm_c_b', false],
      ['nsm_c_d', false],
      ['nsm_c_s', true],
    ],
  );
});

test('the tokenizer: literal expectations, not the module under test as its own oracle', async () => {
  const { parseSearchText } =
    await import('../../packages/canonical-model/src/search-key.js');
  const cases: ReadonlyArray<readonly [string, string, readonly string[]]> = [
    ['SO-000001', 'so000001', ['so000001']],
    ['so 000001', 'so000001', ['so', '000001']],
    ['Ab.123', 'ab123', ['ab123']],
    ['+1 (555) 010-2030', '15550102030', ['555', '0102030']],
    ['Müller  GmbH', 'mullergmbh', ['muller', 'gmbh']],
    ['a b', 'ab', []],
    ['---', '', []],
  ];
  for (const [text, compact, tokens] of cases) {
    const parsed = parseSearchText(text);
    assert.equal(parsed.compact, compact, text);
    assert.deepEqual([...parsed.tokens], tokens, text);
  }
});

test("no regression against today's search: what the key does not cover keeps today's fold", async () => {
  const { keyReads, searchKeyServesText, withinSearchKeyCut } =
    await import('../../packages/postgres-provider/src/search-key-predicate.js');
  const key = {
    physicalName: 'nsm_c_key',
    segments: [
      { role: 'display' as const, sourceColumn: 'nsm_c_name', tag: 'ab' },
      {
        role: 'text' as const,
        sourceColumn: 'nsm_c_secret',
        tag: 'cd',
        withheld: true as const,
      },
    ],
  };
  // A segmented column reads through the key; a withheld segment, a column
  // the 12-cap cut, and a money, date, boolean or reference column (none has
  // a segment) keep today's fold.
  assert.equal(keyReads(key, 'nsm_c_name'), true);
  assert.equal(keyReads(key, 'nsm_c_secret'), false);
  assert.equal(keyReads(key, 'nsm_c_cut_by_cap'), false);
  assert.equal(keyReads(key, 'nsm_c_total'), false);
  // A column that can hold more than the 500-character cut also keeps it.
  assert.equal(withinSearchKeyCut('varchar(240)'), true);
  assert.equal(withinSearchKeyCut('varchar(500)'), true);
  assert.equal(withinSearchKeyCut('varchar(1000)'), false);
  assert.equal(withinSearchKeyCut('text'), false);
  assert.equal(withinSearchKeyCut('numeric'), true);
  // One- and two-character searches keep today's fold: `42` finds SO-000042.
  assert.equal(searchKeyServesText('42'), false);
  assert.equal(searchKeyServesText('a-b'), false);
  assert.equal(searchKeyServesText('SO-'), false);
  assert.equal(searchKeyServesText('so0'), true);
});

test('the rebuild DROP is visible to the destructive-statement check and admitted only by its own name (D4)', async () => {
  const { renderedStorageStatements } =
    await import('../../packages/postgres-provider/src/module-storage-materializer.js');
  const { validateStorageRendererStatements } =
    await import('../../packages/compiler/src/index.js');
  const element = {
    kind: 'addColumn',
    physicalObjectName: 'nsm_c_key',
  } as never;
  const target = {
    entities: [
      {
        searchKey: { physicalName: 'nsm_c_key', segments: [] },
      },
    ],
  } as never;
  const rendered = renderedStorageStatements(target, [element]);
  assert.deepEqual(
    rendered.map((statement) => statement.kind),
    ['dropDerivedSearchKeyColumn', 'addColumn'],
  );
  assert.deepEqual(validateStorageRendererStatements(rendered), []);
  // Any other drop is still refused.
  assert.equal(
    validateStorageRendererStatements([{ kind: 'dropBusinessObject' }]).length,
    1,
  );
  // An ordinary column add renders no drop.
  assert.deepEqual(
    renderedStorageStatements({ entities: [] } as never, [
      { kind: 'addColumn', physicalObjectName: 'nsm_c_other' } as never,
    ]).map((statement) => statement.kind),
    ['addColumn'],
  );
});

test("the kernel's written families are one declaration, read by the kernel and by the key exclusion", async () => {
  const {
    POSTING_KERNEL_DOCUMENT_FAMILIES,
    POSTING_KERNEL_LEDGER_FAMILIES,
    POSTING_KERNEL_WRITTEN_FAMILIES,
    STOCK_MOVEMENT_FAMILY,
  } =
    await import('../../packages/canonical-model/src/inventory-document-posting.js');
  assert.deepEqual(POSTING_KERNEL_WRITTEN_FAMILIES, [
    ...POSTING_KERNEL_DOCUMENT_FAMILIES,
    ...POSTING_KERNEL_LEDGER_FAMILIES,
  ]);
  assert.ok(POSTING_KERNEL_LEDGER_FAMILIES.includes(STOCK_MOVEMENT_FAMILY));
  const { readFileSync } = await import('node:fs');
  const kernel = readFileSync(
    'packages/postgres-provider/src/inventory-posting-service.ts',
    'utf8',
  );
  assert.match(kernel, /POSTING_KERNEL_DOCUMENT_FAMILIES\.some\(/u);
  const storage = readFileSync('packages/compiler/src/storage.ts', 'utf8');
  assert.match(storage, /POSTING_KERNEL_WRITTEN_FAMILIES\.includes\(/u);
});

test('vocabulary words split where the key removes characters: 3-32 code points, no digits (T1)', () => {
  assert.deepEqual(searchVocabularyWords('Forklift Hire Ltd'), [
    'forklift',
    'hire',
    'ltd',
  ]);
  assert.deepEqual(searchVocabularyWords('Müller-Schmidt GmbH'), [
    'muller',
    'schmidt',
    'gmbh',
  ]);
  assert.deepEqual(searchVocabularyWords('SO-000123 ab Zebra42 Иванов'), [
    'иванов',
  ]);
  assert.deepEqual(searchVocabularyWords('a'.repeat(33)), []);
});

test('deletions and the optimal-string-alignment distance (T1)', () => {
  assert.deepEqual(searchVocabularyDeletes('hire').sort(), [
    'hie',
    'hir',
    'hire',
    'hre',
    'ire',
  ]);
  assert.deepEqual(searchVocabularyDeletes('noon').sort(), [
    'non',
    'noo',
    'noon',
    'oon',
  ]);
  for (const [left, right, distance] of [
    ['forklfit', 'forklift', 1],
    ['jonh', 'john', 1],
    ['smiht', 'smith', 1],
    ['иванв', 'иванов', 1],
    ['gray', 'gary', 1],
    ['abc', 'cab', 2],
    ['same', 'same', 0],
  ] as const)
    assert.equal(
      optimalStringAlignmentDistance(left, right),
      distance,
      `${left}/${right}`,
    );
});

test('v1 vocabulary segments: the display field and name, city and address fields; never notes or withheld (T1)', () => {
  const segment = (
    id: string,
    role: 'display' | 'identifier' | 'text',
    withheld?: true,
  ) => ({
    canonicalFieldId: `northstar.app:field.${id}`,
    role,
    sourceColumn: `c_${id}`,
    tag: searchKeySegmentTag(`c_${id}`),
    ...(withheld ? { withheld } : {}),
  });
  const kept = searchVocabularySegments([
    segment('party_number', 'display'),
    segment('party_name', 'identifier'),
    segment('party_contact_summary', 'text'),
    segment('party_address_street', 'text'),
    segment('party_address_city', 'text'),
    segment('party_address_line2', 'text'),
    segment('party_address_postal_code', 'text'),
    segment('sales_order_notes', 'text'),
    segment('custom_item_description', 'display'),
    segment('custom_item_owner_name', 'text', true),
  ]).map((value) => value.canonicalFieldId.split('.').at(-1));
  assert.deepEqual(kept.sort(), [
    'custom_item_description',
    'party_address_city',
    'party_address_line2',
    'party_address_street',
    'party_name',
    'party_number',
  ]);
});

test("the lookup: one edit, the user's own word untouched, ranked by rows, 3 per token and 4 per search (T1)", async () => {
  const vocabulary = new Map([
    ['forklift', 9],
    ['forklifts', 2],
    ['smith', 5],
    ['sith', 1],
    ['smyth', 3],
    ['smitt', 2],
    ['smit', 4],
    ['john', 7],
  ]);
  const statements: string[] = [];
  const client = {
    query: async <R extends object>(text: string, values?: unknown[]) => {
      statements.push(text);
      const deletes = new Set(values?.[0] as string[]);
      const rows = [...vocabulary]
        .filter(([word]) =>
          searchVocabularyDeletes(word).some((del) => deletes.has(del)),
        )
        .map(([word, n]) => ({ n, word }));
      return { rows: rows as unknown as R[] };
    },
  };
  const branches = [
    { companyIds: ['a'], entity: 'party', tags: ['t'] },
    { companyIds: [], entity: 'item', tags: [] },
  ];
  const result = await lookupSearchCorrections(client, branches, [
    'smiht',
    'forklfit',
    'smith',
    'jonh',
    'so12',
    'ab',
  ]);
  assert.equal(statements.length, 1, 'one statement');
  assert.ok(
    !statements[0]!.includes('UNION ALL'),
    'a branch with no tags is no branch',
  );
  // `smith` is a vocabulary word (not corrected); `smiht` keeps two of its
  // three candidates because the search budget is four.
  assert.deepEqual(result, [
    { candidates: ['smith', 'smit'], token: 'smiht' },
    { candidates: ['forklift'], token: 'forklfit' },
    { candidates: ['john'], token: 'jonh' },
  ]);
  const smiht = await lookupSearchCorrections(client, branches, ['smiht']);
  assert.deepEqual(smiht, [
    { candidates: ['smith', 'smit', 'smitt'], token: 'smiht' },
  ]);
  assert.deepEqual(
    await lookupSearchCorrections(client, branches, [
      'smiht',
      'forklfit',
      'jonh',
    ]),
    [
      { candidates: ['smith', 'smit'], token: 'smiht' },
      { candidates: ['forklift'], token: 'forklfit' },
      { candidates: ['john'], token: 'jonh' },
    ],
  );
});
