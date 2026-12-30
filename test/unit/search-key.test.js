"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const search_key_js_1 = require("../../packages/canonical-model/src/search-key.js");
(0, node_test_1.default)('nsm_search_key_v1 reference: separators, case and accents are the same text', () => {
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
    ]) {
        strict_1.default.equal((0, search_key_js_1.normalizeSearchText)(input), expected, input);
    }
});
(0, node_test_1.default)('Greek letters are kept, not stripped', () => {
    strict_1.default.ok((0, search_key_js_1.normalizeSearchText)('Ελλάδα 1').endsWith('1'));
    strict_1.default.ok((0, search_key_js_1.normalizeSearchText)('Ελλάδα').length >= 5);
});
(0, node_test_1.default)('private-use code points never survive normalisation, so a token cannot match a segment tag', () => {
    const tag = (0, search_key_js_1.searchKeySegmentTag)('nsm_c_example');
    strict_1.default.equal((0, search_key_js_1.normalizeSearchText)(`a${tag}b`), 'ab');
    strict_1.default.equal((0, search_key_js_1.parseSearchText)(`x${tag}y`).compact, 'xy');
    strict_1.default.match(tag, /^[-]{2}$/u);
});
(0, node_test_1.default)('parseSearchText keeps tokens of two or more characters and the compact text', () => {
    const parsed = (0, search_key_js_1.parseSearchText)('John  O-Smith, 5');
    strict_1.default.equal(parsed.compact, 'johnosmith5');
    strict_1.default.deepEqual(parsed.tokens, ['john', 'osmith']);
    strict_1.default.deepEqual((0, search_key_js_1.parseSearchText)('SO-000001').tokens, ['so000001']);
    strict_1.default.deepEqual((0, search_key_js_1.parseSearchText)('AB-123').tokens, ['ab123']);
});
(0, node_test_1.default)('the key expression omits empty segments and orders by physical column', () => {
    const sql = (0, search_key_js_1.searchKeyExpressionSql)([
        { sourceColumn: 'nsm_c_b', tag: 'BB' },
        { sourceColumn: 'nsm_c_a', tag: 'AA' },
    ], (id) => `"${id}"`);
    strict_1.default.ok(sql.indexOf('nsm_c_a') < sql.indexOf('nsm_c_b'));
    strict_1.default.match(sql, /nullif\(north_star_module\.nsm_search_key_v1\(left\("nsm_c_a"::text, 500\)\), ''\)/u);
});
(0, node_test_1.default)("a field holding another record's id, and a confidential field, never enter a profile (C1)", async () => {
    const { deriveSearchSegments } = await import('../../packages/compiler/src/search-profile.js');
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
    strict_1.default.deepEqual(segments.map((segment) => segment.sourceColumn), ['nsm_c_1', 'nsm_c_6']);
    strict_1.default.equal(segments[0].role, 'display');
});
(0, node_test_1.default)('the profile keeps at most twelve fields, display and identifiers first, an address counting once', async () => {
    const { deriveSearchSegments } = await import('../../packages/compiler/src/search-profile.js');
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
    const kept = deriveSearchSegments(fields).map((segment) => segment.sourceColumn);
    strict_1.default.equal(kept.length, 12);
    strict_1.default.ok(kept.includes('nsm_c_19'), 'an identifier survives the cut');
    strict_1.default.ok(kept.includes('nsm_c_00'), 'the display field survives the cut');
    strict_1.default.ok(!kept.includes('nsm_c_18'));
});
(0, node_test_1.default)('the key only grows: a cut or retired segment stays, a now-confidential one stays withheld', async () => {
    const { growSearchSegments } = await import('../../packages/compiler/src/search-profile.js');
    const segment = (column) => ({
        canonicalFieldId: `a:field.${column}`,
        role: 'text',
        sourceColumn: column,
        tag: column,
    });
    const grown = growSearchSegments([segment('nsm_c_b'), segment('nsm_c_d'), segment('nsm_c_s')], [segment('nsm_c_a'), segment('nsm_c_b')], new Set(['nsm_c_s']));
    strict_1.default.deepEqual(grown.map((value) => [value.sourceColumn, value.withheld ?? false]), [
        ['nsm_c_a', false],
        ['nsm_c_b', false],
        ['nsm_c_d', false],
        ['nsm_c_s', true],
    ]);
});
(0, node_test_1.default)('the tokenizer: literal expectations, not the module under test as its own oracle', async () => {
    const { parseSearchText } = await import('../../packages/canonical-model/src/search-key.js');
    const cases = [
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
        strict_1.default.equal(parsed.compact, compact, text);
        strict_1.default.deepEqual([...parsed.tokens], tokens, text);
    }
});
(0, node_test_1.default)("no regression against today's search: what the key does not cover keeps today's fold", async () => {
    const { keyReads, searchKeyServesText, withinSearchKeyCut } = await import('../../packages/postgres-provider/src/search-key-predicate.js');
    const key = {
        physicalName: 'nsm_c_key',
        segments: [
            { role: 'display', sourceColumn: 'nsm_c_name', tag: 'ab' },
            {
                role: 'text',
                sourceColumn: 'nsm_c_secret',
                tag: 'cd',
                withheld: true,
            },
        ],
    };
    // A segmented column reads through the key; a withheld segment, a column
    // the 12-cap cut, and a money, date, boolean or reference column (none has
    // a segment) keep today's fold.
    strict_1.default.equal(keyReads(key, 'nsm_c_name'), true);
    strict_1.default.equal(keyReads(key, 'nsm_c_secret'), false);
    strict_1.default.equal(keyReads(key, 'nsm_c_cut_by_cap'), false);
    strict_1.default.equal(keyReads(key, 'nsm_c_total'), false);
    // A column that can hold more than the 500-character cut also keeps it.
    strict_1.default.equal(withinSearchKeyCut('varchar(240)'), true);
    strict_1.default.equal(withinSearchKeyCut('varchar(500)'), true);
    strict_1.default.equal(withinSearchKeyCut('varchar(1000)'), false);
    strict_1.default.equal(withinSearchKeyCut('text'), false);
    strict_1.default.equal(withinSearchKeyCut('numeric'), true);
    // One- and two-character searches keep today's fold: `42` finds SO-000042.
    strict_1.default.equal(searchKeyServesText('42'), false);
    strict_1.default.equal(searchKeyServesText('a-b'), false);
    strict_1.default.equal(searchKeyServesText('SO-'), false);
    strict_1.default.equal(searchKeyServesText('so0'), true);
});
(0, node_test_1.default)('the rebuild DROP is visible to the destructive-statement check and admitted only by its own name (D4)', async () => {
    const { renderedStorageStatements } = await import('../../packages/postgres-provider/src/module-storage-materializer.js');
    const { validateStorageRendererStatements } = await import('../../packages/compiler/src/index.js');
    const element = {
        kind: 'addColumn',
        physicalObjectName: 'nsm_c_key',
    };
    const target = {
        entities: [
            {
                searchKey: { physicalName: 'nsm_c_key', segments: [] },
            },
        ],
    };
    const rendered = renderedStorageStatements(target, [element]);
    strict_1.default.deepEqual(rendered.map((statement) => statement.kind), ['dropDerivedSearchKeyColumn', 'addColumn']);
    strict_1.default.deepEqual(validateStorageRendererStatements(rendered), []);
    // Any other drop is still refused.
    strict_1.default.equal(validateStorageRendererStatements([{ kind: 'dropBusinessObject' }]).length, 1);
    // An ordinary column add renders no drop.
    strict_1.default.deepEqual(renderedStorageStatements({ entities: [] }, [
        { kind: 'addColumn', physicalObjectName: 'nsm_c_other' },
    ]).map((statement) => statement.kind), ['addColumn']);
});
(0, node_test_1.default)("the kernel's written families are one declaration, read by the kernel and by the key exclusion", async () => {
    const { POSTING_KERNEL_DOCUMENT_FAMILIES, POSTING_KERNEL_LEDGER_FAMILIES, POSTING_KERNEL_WRITTEN_FAMILIES, STOCK_MOVEMENT_FAMILY, } = await import('../../packages/canonical-model/src/inventory-document-posting.js');
    strict_1.default.deepEqual(POSTING_KERNEL_WRITTEN_FAMILIES, [
        ...POSTING_KERNEL_DOCUMENT_FAMILIES,
        ...POSTING_KERNEL_LEDGER_FAMILIES,
    ]);
    strict_1.default.ok(POSTING_KERNEL_LEDGER_FAMILIES.includes(STOCK_MOVEMENT_FAMILY));
    const { readFileSync } = await import('node:fs');
    const kernel = readFileSync('packages/postgres-provider/src/inventory-posting-service.ts', 'utf8');
    strict_1.default.match(kernel, /POSTING_KERNEL_DOCUMENT_FAMILIES\.some\(/u);
    const storage = readFileSync('packages/compiler/src/storage.ts', 'utf8');
    strict_1.default.match(storage, /POSTING_KERNEL_WRITTEN_FAMILIES\.includes\(/u);
});
