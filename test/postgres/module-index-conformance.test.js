"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-173 (estimate 26 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const plannerMilestones = [10, 100, 500, 1_000, 5_000, 10_000];
const targetRow = 7;
const demonstrateMissingIndex = process.env.PR6_DEMONSTRATE_MISSING_INDEX;
const demonstrateMissingFoldedIndex = process.env.PR6B_DEMONSTRATE_MISSING_INDEX;
const demonstrateMissingPrefixIndex = process.env.PR6D_DEMONSTRATE_MISSING_PREFIX_INDEX;
const demonstrateFoldConformance = process.env.PR6B_DEMONSTRATE_FOLD_CONFORMANCE;
if (demonstrateMissingIndex !== undefined &&
    demonstrateMissingIndex !== 'relation') {
    throw new Error(`unsupported PR6_DEMONSTRATE_MISSING_INDEX value: ${demonstrateMissingIndex}`);
}
if (demonstrateMissingFoldedIndex !== undefined &&
    demonstrateMissingFoldedIndex !== 'resolve') {
    throw new Error(`unsupported PR6B_DEMONSTRATE_MISSING_INDEX value: ${demonstrateMissingFoldedIndex}`);
}
if (demonstrateMissingPrefixIndex !== undefined &&
    demonstrateMissingPrefixIndex !== 'prefix') {
    throw new Error(`unsupported PR6D_DEMONSTRATE_MISSING_PREFIX_INDEX value: ${demonstrateMissingPrefixIndex}`);
}
if (demonstrateFoldConformance !== undefined &&
    !['row-drift', 'subject-absent', 'zero-visible-rows'].includes(demonstrateFoldConformance)) {
    throw new Error(`unsupported PR6B_DEMONSTRATE_FOLD_CONFORMANCE value: ${demonstrateFoldConformance}`);
}
(0, node_test_1.default)('EXPLAIN plan guard rejects sequential and wrong-index scans structurally', () => {
    strict_1.default.throws(() => assertRelationIndexPlan({ 'Node Type': 'Seq Scan', 'Relation Name': 'child' }, 'expected_relation_index'), /relation predicate used a sequential scan/);
    strict_1.default.throws(() => assertRelationIndexPlan({ 'Index Name': 'unrelated_primary_key', 'Node Type': 'Index Scan' }, 'expected_relation_index'), /did not use expected relation index expected_relation_index; used unrelated_primary_key/);
    strict_1.default.throws(() => inspectPlan({ 'Node Type': 'Future Scan' }), /unrecognized EXPLAIN node type: Future Scan/);
    strict_1.default.throws(() => assertFoldedIndexEvidence({
        indexScanDeltas: new Map([['expected_folded_index', 1n]]),
        root: {
            'Node Type': 'Bitmap Heap Scan',
            Plans: [
                {
                    'Index Name': 'expected_folded_index',
                    'Node Type': 'Bitmap Index Scan',
                },
            ],
            'Rows Removed by Filter': 3,
        },
    }, 'resolve', [{ indexNames: ['expected_folded_index'] }]), /resolve predicate removed 3 rows by post-filter across the plan tree while expecting index expected_folded_index/);
    strict_1.default.throws(() => assertFoldedIndexEvidence({
        indexScanDeltas: new Map([['expected_folded_index', 0n]]),
        root: { 'Node Type': 'Index Scan' },
    }, 'resolve', [{ indexNames: ['expected_folded_index'] }]), /resolve predicate did not increment expected index usage counter expected_folded_index; deltas expected_folded_index=0/);
    strict_1.default.throws(() => assertFoldedIndexEvidence({
        indexScanDeltas: new Map([
            ['expected_number_index', 1n],
            ['expected_name_index', 0n],
        ]),
        root: { 'Node Type': 'Index Scan' },
    }, 'prefix', [
        { indexNames: ['expected_number_index'] },
        { indexNames: ['expected_name_index'] },
    ]), /prefix predicate did not increment expected index usage counter expected_name_index/);
    strict_1.default.throws(() => inspectPlan({
        'Index Name': 'expected_folded_index',
        'Node Type': 'Index Scan',
        'Rows Removed by Filter': '3',
    }), /unrecognized EXPLAIN rows removed by filter: 3/);
    const substringTargets = {
        nameFoldedIndex: { physicalName: 'unexpected_name_folded' },
        numberUniqueIndexNames: ['expected_semantic', 'expected_case_folded'],
        party: { primaryKey: { physicalName: 'expected_primary' } },
    };
    strict_1.default.throws(() => assertSubstringBoundedEvidence({
        indexScanDeltas: new Map([['unrelated_index', 1n]]),
        root: {
            'Index Name': 'unrelated_index',
            'Node Type': 'Index Scan',
            'Rows Removed by Filter': 3,
        },
    }, substringTargets), /did not use exactly one tenant-bounding index/);
    strict_1.default.throws(() => assertSubstringBoundedEvidence({
        indexScanDeltas: new Map([
            ['expected_primary', 0n],
            ['expected_semantic', 0n],
            ['expected_case_folded', 0n],
        ]),
        root: {
            'Index Name': 'expected_case_folded',
            'Node Type': 'Index Scan',
            'Rows Removed by Filter': 3,
        },
    }, substringTargets), /expected_case_folded incremented 0 times; expected 1/);
    strict_1.default.throws(() => assertSubstringBoundedEvidence({
        indexScanDeltas: new Map([
            ['expected_semantic', 1n],
            ['expected_case_folded', 1n],
            ['expected_primary', 0n],
        ]),
        root: {
            'Index Name': 'expected_semantic',
            'Node Type': 'Index Scan',
            'Rows Removed by Filter': 3,
        },
    }, substringTargets), /expected_case_folded incremented 1 times; expected 0/);
    strict_1.default.throws(() => assertSubstringBoundedEvidence({
        indexScanDeltas: new Map([
            ['expected_primary', 1n],
            ['expected_semantic', 0n],
            ['expected_case_folded', 0n],
        ]),
        root: {
            'Index Name': 'expected_primary',
            'Node Type': 'Index Scan',
            'Rows Removed by Filter': 0,
        },
    }, substringTargets), /did not observe its expected bounded post-filter/);
    strict_1.default.equal((0, module_runtime_interpreter_js_1.foldedPrefixUpperBound)('\u{10ffff}'), null);
    strict_1.default.equal((0, module_runtime_interpreter_js_1.foldedPrefixUpperBound)(`a\u{10ffff}`), 'b');
    strict_1.default.equal((0, module_runtime_interpreter_js_1.foldedPrefixUpperBound)('\ud7ff'), '\ue000');
});
(0, node_test_1.default)('fold row conformance rejects absent subjects, zero-row evidence, and generated-value drift', () => {
    strict_1.default.throws(() => requireFoldSubjects([]), /fold row conformance observed zero folded columns/);
    strict_1.default.throws(() => assertFoldRowEvidence({ mismatches: '0', observedRows: '0' }, 'example.value_folded'), /fold row conformance observed zero visible rows/);
    strict_1.default.throws(() => assertFoldRowEvidence({ mismatches: '1', observedRows: '1' }, 'example.value_folded'), /fold row conformance observed generated-value drift/);
});
(0, node_test_1.default)('literal search semantics preserve ordinary results across substring and prefix modes', async (context) => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('module-search-literal-semantics', async (runtime) => {
        const targets = requiredTargets(runtime.storage);
        const rows = [
            {
                id: '40000000-0000-4000-8000-000000000001',
                name: '50% literal',
                number: 'LITERAL-0001',
            },
            {
                id: '40000000-0000-4000-8000-000000000002',
                name: '500 wildcard',
                number: 'LITERAL-0002',
            },
            {
                id: '40000000-0000-4000-8000-000000000003',
                name: 'a_b literal',
                number: 'LITERAL-0003',
            },
            {
                id: '40000000-0000-4000-8000-000000000004',
                name: 'axb wildcard',
                number: 'LITERAL-0004',
            },
            {
                id: '40000000-0000-4000-8000-000000000005',
                name: 'bang!mark literal',
                number: 'LITERAL-0005',
            },
            {
                id: '40000000-0000-4000-8000-000000000006',
                name: 'bangmark wildcard',
                number: 'LITERAL-0006',
            },
            {
                id: '40000000-0000-4000-8000-000000000007',
                name: 'Ordinary Alpha',
                number: 'LITERAL-0007',
            },
            {
                id: '40000000-0000-4000-8000-000000000008',
                name: 'Ordinary Beta',
                number: 'LITERAL-0008',
            },
            {
                id: '40000000-0000-4000-8000-000000000009',
                name: 'Middle ordinary token',
                number: 'LITERAL-0009',
            },
            {
                id: '40000000-0000-4000-8000-000000000010',
                name: 'Straße Alpha',
                number: 'LITERAL-0010',
            },
            {
                id: '40000000-0000-4000-8000-000000000011',
                name: 'STRASSE Beta',
                number: 'LITERAL-0011',
            },
            {
                id: '40000000-0000-4000-8000-000000000012',
                name: '\ud7ff boundary',
                number: 'LITERAL-0012',
            },
            {
                id: '40000000-0000-4000-8000-000000000013',
                name: '\ue000 boundary',
                number: 'LITERAL-0013',
            },
            {
                id: '40000000-0000-4000-8000-000000000014',
                name: '\u{10ffff}',
                number: 'LITERAL-0014',
            },
            {
                id: '40000000-0000-4000-8000-000000000015',
                name: '\u{10ffff} tail',
                number: 'LITERAL-0015',
            },
            {
                id: '40000000-0000-4000-8000-000000000016',
                name: '\u{10fffe} neighbor',
                number: 'LITERAL-0016',
            },
            {
                id: '40000000-0000-4000-8000-000000000017',
                name: 'slash\\mark literal',
                number: 'LITERAL-0017',
            },
            {
                id: '40000000-0000-4000-8000-000000000018',
                name: 'slashmark wildcard',
                number: 'LITERAL-0018',
            },
        ];
        await insertSearchRows(runtime.adminPool, targets, rows);
        const rowIds = new Set(rows.map((row) => row.id));
        for (const [term, expectedId, legacyIds] of [
            ['50%', rows[0].id, [rows[0].id, rows[1].id]],
            ['a_b', rows[2].id, [rows[2].id, rows[3].id]],
            ['slash\\mark', rows[16].id, [rows[17].id]],
        ]) {
            await context.test(`${term} is not a wildcard`, async () => {
                strict_1.default.deepEqual((await legacyUnescapedSubstring(runtime, targets, term))
                    .map((record) => record.recordId)
                    .filter((recordId) => rowIds.has(recordId)), legacyIds, `the pre-fix LIKE contract must demonstrate its wrong ${term} match`);
                for (const matchMode of ['substring', 'prefix']) {
                    const result = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { matchMode, text: term });
                    strict_1.default.deepEqual(result.records
                        .map((record) => record.recordId)
                        .filter((recordId) => rowIds.has(recordId)), [expectedId], `${matchMode}:${term}`);
                }
            });
        }
        await context.test('the escape character is literal', async () => {
            for (const matchMode of ['substring', 'prefix']) {
                const result = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { matchMode, text: 'bang!mark' });
                strict_1.default.deepEqual(result.records
                    .map((record) => record.recordId)
                    .filter((recordId) => rowIds.has(recordId)), [rows[4].id], matchMode);
            }
        });
        await context.test('C-collated bounds preserve pinned Unicode folding', async () => {
            for (const prefix of ['straße', '\ud7ff', '\u{10ffff}']) {
                const expected = rows
                    .filter((row) => (0, index_js_1.unicodeCaseFold)(row.name).startsWith((0, index_js_1.unicodeCaseFold)(prefix)))
                    .map((row) => row.id);
                const result = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { matchMode: 'prefix', text: prefix });
                strict_1.default.deepEqual(result.records
                    .map((record) => record.recordId)
                    .filter((recordId) => rowIds.has(recordId)), expected, prefix);
            }
        });
        await context.test('ordinary substring results are byte-identical', async () => {
            for (const term of ['ordinary', 'alpha', 'middle token']) {
                const before = (0, index_js_1.canonicalize)(await legacyUnescapedSubstring(runtime, targets, term));
                const after = (0, index_js_1.canonicalize)((await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { matchMode: 'substring', text: term })).records);
                strict_1.default.equal(after, before, term);
            }
        });
        await context.test('a missing search term fails before lowering zero terms', async () => {
            await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', {}), (error) => error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError &&
                error.code === 'MODULE_INPUT_MALFORMED' &&
                error.message === 'text must be non-blank');
            console.log('PR-6d search terms lowered: 0 (missing term rejected)');
        });
    });
});
(0, node_test_1.default)('forced-RLS relation, resolve, unique, and prefix predicates use their declared indexes', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('module-index-conformance', async (runtime) => {
        const targets = requiredTargets(runtime.storage);
        let priorRowCount = 0;
        const plannerFlipRows = {
            prefix: null,
            relation: null,
            resolve: null,
            unique: null,
        };
        for (const rowCount of plannerMilestones) {
            await seedRows(runtime.adminPool, targets, priorRowCount + 1, rowCount);
            priorRowCount = rowCount;
            await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(targets.party.physicalTableName)}`);
            await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(targets.role.physicalTableName)}`);
            const resolveEvidence = await explainFoldedPredicate(runtime, targets, 'resolve');
            const uniqueEvidence = await explainFoldedPredicate(runtime, targets, 'unique');
            const prefixEvidence = await explainFoldedPredicate(runtime, targets, 'prefix');
            if (process.env.PR6B_DEBUG_EVIDENCE === '1') {
                console.log(`PR-6b/PR-6d evidence rows=${String(rowCount)} resolve=${formatFoldedEvidence(resolveEvidence)} unique=${formatFoldedEvidence(uniqueEvidence)} prefix=${formatFoldedEvidence(prefixEvidence)}`);
            }
            const milestonePlans = {
                prefix: foldedEvidencePasses(prefixEvidence, foldedIndexRequirements(targets, 'prefix')),
                relation: planUsesIndex(await explainRelationPredicate(runtime, targets), [targets.relationIndex.physicalName]),
                resolve: foldedEvidencePasses(resolveEvidence, foldedIndexRequirements(targets, 'resolve')),
                unique: foldedEvidencePasses(uniqueEvidence, foldedIndexRequirements(targets, 'unique')),
            };
            for (const predicate of Object.keys(milestonePlans)) {
                if (milestonePlans[predicate]) {
                    plannerFlipRows[predicate] ??= rowCount;
                }
                else if (plannerFlipRows[predicate] !== null) {
                    strict_1.default.fail(`${predicate} predicate stopped using its declared index at ${rowCount} analyzed rows after first using it at ${String(plannerFlipRows[predicate])}`);
                }
            }
        }
        for (const [predicate, rowCount] of Object.entries(plannerFlipRows)) {
            strict_1.default.notEqual(rowCount, null, `${predicate} predicate did not use its declared index by ${priorRowCount} analyzed rows`);
            console.log(`${predicate === 'prefix' ? 'PR-6d' : 'PR-6b'} ${predicate} planner flip rows=${String(rowCount)}; analyzed rows=${priorRowCount}`);
        }
        if (demonstrateMissingIndex === 'relation') {
            await runtime.adminPool.query(`DROP INDEX north_star_module.${quoted(targets.relationIndex.physicalName)}`);
            await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(targets.role.physicalTableName)}`);
        }
        if (demonstrateMissingFoldedIndex === 'resolve') {
            await runtime.adminPool.query(`DROP INDEX north_star_module.${quoted(targets.nameFoldedIndex.physicalName)}`);
            await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(targets.party.physicalTableName)}`);
        }
        assertRelationIndexPlan(await explainRelationPredicate(runtime, targets), targets.relationIndex.physicalName);
        assertFoldedIndexEvidence(await explainFoldedPredicate(runtime, targets, 'resolve'), 'resolve', foldedIndexRequirements(targets, 'resolve'));
        assertFoldedIndexEvidence(await explainFoldedPredicate(runtime, targets, 'unique'), 'unique', foldedIndexRequirements(targets, 'unique'));
        const legacyPrefix = await explainLegacyPrefixPredicate(runtime, targets);
        let prefixEvidence = await explainFoldedPredicate(runtime, targets, 'prefix');
        console.log(`PR-6d prefix measurement rows=${String(priorRowCount)} legacy_like_ms=${formatMilliseconds(actualTotalTime(legacyPrefix))} range_ms=${formatMilliseconds(actualTotalTime(prefixEvidence.root))}`);
        const legacySubstring = await explainLegacyLikePredicate(runtime, targets, 'substring');
        const literalSubstring = await explainFoldedPredicate(runtime, targets, 'substring');
        assertSubstringBoundedEvidence(legacySubstring, targets);
        assertSubstringBoundedEvidence(literalSubstring, targets);
        strict_1.default.deepEqual(observedPlanShape(literalSubstring.root), observedPlanShape(legacySubstring.root), 'literal escaping changed the tenant-bounded substring plan shape');
        console.log(`PR-6d substring bounded rows=${String(priorRowCount)} removed_by_filter=${String(inspectPlan(literalSubstring.root).totalRowsRemovedByFilter)} tenant_index_deltas=${[targets.party.primaryKey.physicalName, ...targets.numberUniqueIndexNames].map((indexName) => `${indexName}:${String(literalSubstring.indexScanDeltas.get(indexName) ?? 'missing')}`).join(',')}`);
        if (demonstrateMissingPrefixIndex === 'prefix') {
            await runtime.adminPool.query(`DROP INDEX north_star_module.${quoted(targets.nameFoldedIndex.physicalName)}`);
            await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(targets.party.physicalTableName)}`);
            prefixEvidence = await explainFoldedPredicate(runtime, targets, 'prefix');
        }
        assertFoldedIndexEvidence(prefixEvidence, 'prefix', foldedIndexRequirements(targets, 'prefix'));
        await assertGeneratedFoldCatalog(runtime.adminPool, targets);
        if (demonstrateFoldConformance === 'row-drift') {
            await installIdentityFoldFunction(runtime.adminPool);
        }
        await assertGeneratedFoldRows(runtime.runtimePool, demonstrateFoldConformance === 'zero-visible-rows'
            ? runtime.contexts.b
            : runtime.contexts.a, targets, demonstrateFoldConformance === 'subject-absent' ? [] : undefined);
    });
});
function requiredTargets(storage) {
    const party = requiredEntity(storage, definition_js_1.PARTY_IDS.entityIds.party);
    const role = requiredEntity(storage, definition_js_1.PARTY_IDS.entityIds.role);
    const relation = storage.relations.find((candidate) => candidate.relationId === definition_js_1.PARTY_IDS.relationIds.roleParty);
    strict_1.default.ok(relation);
    const relationIndex = role.indexes.find((candidate) => candidate.indexKind === 'relation' &&
        candidate.columnNames.includes(relation.relationColumn.physicalName));
    strict_1.default.ok(relationIndex);
    const nameFoldedColumn = requiredFoldedColumn(party, definition_js_1.PARTY_IDS.fieldIds.name);
    const numberFoldedColumn = requiredFoldedColumn(party, definition_js_1.PARTY_IDS.fieldIds.number);
    const nameFoldedIndex = party.indexes.find((candidate) => candidate.indexKind === 'foldedAccess' &&
        candidate.columnNames.includes(nameFoldedColumn.physicalName));
    strict_1.default.ok(nameFoldedIndex);
    const unique = party.uniqueKeys.find((candidate) => candidate.columns.includes(numberFoldedColumn.sourceColumn));
    strict_1.default.ok(unique);
    const numberUniqueIndexes = party.indexes.filter((candidate) => candidate.indexKind === 'caseInsensitiveUnique' &&
        candidate.columnNames.includes(numberFoldedColumn.sourceColumn));
    strict_1.default.equal(numberUniqueIndexes.length, 1);
    return {
        nameFoldedColumn,
        nameFoldedIndex,
        nameColumn: requiredColumn(party, definition_js_1.PARTY_IDS.fieldIds.name),
        numberFoldedColumn,
        numberColumn: requiredColumn(party, definition_js_1.PARTY_IDS.fieldIds.number),
        numberUniqueIndexNames: [
            unique.physicalName,
            ...numberUniqueIndexes.map((index) => index.physicalName),
        ],
        party,
        relation,
        relationIndex,
        role,
        roleKindColumn: requiredColumn(role, definition_js_1.PARTY_IDS.fieldIds.roleKind),
        roleStatusColumn: requiredColumn(role, definition_js_1.PARTY_IDS.fieldIds.roleStatus),
    };
}
function foldedIndexRequirements(targets, predicate) {
    const name = {
        indexNames: [targets.nameFoldedIndex.physicalName],
    };
    const number = {
        indexNames: targets.numberUniqueIndexNames,
    };
    return predicate === 'prefix'
        ? [number, name]
        : predicate === 'resolve'
            ? [name]
            : [number];
}
function requiredFoldedColumn(entity, fieldId) {
    const column = entity.foldedColumns.find((candidate) => candidate.canonicalFieldId === fieldId);
    strict_1.default.ok(column);
    return column;
}
function requiredEntity(storage, entityId) {
    const entity = storage.entities.find((candidate) => candidate.entityId === entityId);
    strict_1.default.ok(entity);
    return entity;
}
function requiredColumn(entity, fieldId) {
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
    strict_1.default.ok(column);
    return column;
}
async function insertSearchRows(pool, targets, rows) {
    await pool.query(`INSERT INTO north_star_module.${quoted(targets.party.physicalTableName)} (
       tenant_id, environment_id, record_id,
       ${quoted(targets.numberColumn.physicalName)},
       ${quoted(targets.nameColumn.physicalName)}
     )
     SELECT $1::uuid, $2::uuid, input.record_id::uuid, input.number, input.name
       FROM jsonb_to_recordset($3::jsonb)
         AS input(record_id text, number text, name text)`, [
        runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId,
        runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId,
        JSON.stringify(rows.map((row) => ({
            name: row.name,
            number: row.number,
            record_id: row.id,
        }))),
    ]);
}
async function legacyUnescapedSubstring(runtime, targets, text) {
    const selectedColumns = [
        targets.party.recordIdentity.column,
        targets.party.optimisticRevision.column,
        targets.party.archive.archivedAtColumn,
        ...targets.party.columns.map((column) => column.physicalName),
    ];
    const foldedParameter = 'north_star_module.nsm_unicode_case_fold_v1($1::text)';
    const legacyPredicate = [targets.numberFoldedColumn, targets.nameFoldedColumn]
        .map((column) => `${quoted(column.physicalName)} LIKE ('%' || ${foldedParameter} || '%')`)
        .join(' OR ');
    return (0, request_context_js_1.withTrustedRequestTransaction)(runtime.runtimePool, runtime.contexts.a, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            const result = await client.query(`SELECT ${selectedColumns.map(quoted).join(', ')}
             FROM north_star_module.${quoted(targets.party.physicalTableName)}
            WHERE (${legacyPredicate})
              AND ${quoted(targets.party.archive.archivedAtColumn)} IS NULL
            ORDER BY ${quoted(targets.party.recordIdentity.column)}
            LIMIT 100`, [text]);
            return result.rows.map((row) => ({
                archived: row[targets.party.archive.archivedAtColumn] !== null,
                entityId: targets.party.entityId,
                recordId: String(row[targets.party.recordIdentity.column]),
                revision: Number(row[targets.party.optimisticRevision.column]),
                values: Object.fromEntries(targets.party.columns.map((column) => [
                    column.canonicalFieldId,
                    row[column.physicalName],
                ])),
            }));
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
}
async function seedRows(pool, targets, from, through) {
    const client = await pool.connect();
    try {
        await client.query(`INSERT INTO north_star_module.${quoted(targets.party.physicalTableName)} (
         tenant_id, environment_id, record_id,
         ${quoted(targets.numberColumn.physicalName)},
         ${quoted(targets.nameColumn.physicalName)}
       )
       SELECT $1::uuid, $2::uuid,
              ('10000000-0000-4000-8000-' || lpad(row_number::text, 12, '0'))::uuid,
              'PARTY-' || lpad(row_number::text, 8, '0'),
              'Ordinary party ' || row_number::text
         FROM generate_series($3::integer, $4::integer) AS row_number`, [
            runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId,
            runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId,
            from,
            through,
        ]);
        await client.query(`INSERT INTO north_star_module.${quoted(targets.role.physicalTableName)} (
         tenant_id, environment_id, record_id,
         ${quoted(targets.roleKindColumn.physicalName)},
         ${quoted(targets.roleStatusColumn.physicalName)},
         ${quoted(targets.relation.relationColumn.physicalName)}
       )
       SELECT $1::uuid, $2::uuid,
              ('20000000-0000-4000-8000-' || lpad(row_number::text, 12, '0'))::uuid,
              $5::text, $6::text,
              ('10000000-0000-4000-8000-' || lpad(row_number::text, 12, '0'))::uuid
         FROM generate_series($3::integer, $4::integer) AS row_number`, [
            runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId,
            runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId,
            from,
            through,
            `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
            `${definition_js_1.PARTY_IDS.namespace}:option.active`,
        ]);
    }
    finally {
        client.release();
    }
}
async function explainRelationPredicate(runtime, targets) {
    return (0, request_context_js_1.withTrustedRequestTransaction)(runtime.runtimePool, runtime.contexts.a, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            return await explain(client, `SELECT 1
             FROM north_star_module.${quoted(targets.role.physicalTableName)}
            WHERE ${quoted(targets.relation.relationColumn.physicalName)} = $1
              AND ${quoted(targets.role.archive.archivedAtColumn)} IS NULL
            LIMIT 1`, [`10000000-0000-4000-8000-${String(targetRow).padStart(12, '0')}`]);
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
}
async function explainFoldedPredicate(runtime, targets, predicate) {
    const columns = predicate === 'resolve'
        ? [targets.nameColumn]
        : predicate === 'unique'
            ? [targets.numberColumn]
            : [targets.numberColumn, targets.nameColumn];
    const match = (0, module_runtime_interpreter_js_1.buildFoldedMatchPredicate)(targets.party, columns, predicate === 'unique'
        ? 'PARTY-00000007'
        : predicate === 'prefix'
            ? 'Ordinary party 7000'
            : predicate === 'substring'
                ? 'party 9999'
                : 'Ordinary party 7', predicate === 'prefix'
        ? 'prefix'
        : predicate === 'substring'
            ? 'substring'
            : 'exact');
    // Mirror matchRecords/exactFoldedMatches: full selection, archive filter,
    // record-id ordering, runtime limit, and every selected searchable column.
    const values = [...match.values, 100];
    const selectedColumns = [
        targets.party.recordIdentity.column,
        targets.party.optimisticRevision.column,
        targets.party.archive.archivedAtColumn,
        ...targets.party.columns.map((column) => column.physicalName),
    ];
    const expectedIndexNames = predicate === 'substring'
        ? [
            targets.party.primaryKey.physicalName,
            targets.nameFoldedIndex.physicalName,
            ...targets.numberUniqueIndexNames,
        ]
        : foldedIndexRequirements(targets, predicate).flatMap((requirement) => requirement.indexNames);
    const before = await readIndexScanCounters(runtime.adminPool, expectedIndexNames);
    const root = await (0, request_context_js_1.withTrustedRequestTransaction)(runtime.runtimePool, runtime.contexts.a, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            const root = await explain(client, `SELECT ${selectedColumns.map(quoted).join(', ')}
             FROM north_star_module.${quoted(targets.party.physicalTableName)}
            WHERE ${match.sql}
              AND ${quoted(targets.party.archive.archivedAtColumn)} IS NULL
            ORDER BY ${quoted(targets.party.recordIdentity.column)}
            LIMIT $${String(values.length)}`, values);
            await client.query('SELECT pg_stat_force_next_flush()');
            return root;
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
    const after = await readIndexScanCounters(runtime.adminPool, expectedIndexNames);
    return {
        indexScanDeltas: new Map(expectedIndexNames.map((indexName) => {
            const beforeCount = before.get(indexName);
            const afterCount = after.get(indexName);
            return [
                indexName,
                beforeCount === undefined || afterCount === undefined
                    ? null
                    : afterCount - beforeCount,
            ];
        })),
        root,
    };
}
async function explainLegacyPrefixPredicate(runtime, targets) {
    return (await explainLegacyLikePredicate(runtime, targets, 'prefix')).root;
}
async function explainLegacyLikePredicate(runtime, targets, mode) {
    const selectedColumns = [
        targets.party.recordIdentity.column,
        targets.party.optimisticRevision.column,
        targets.party.archive.archivedAtColumn,
        ...targets.party.columns.map((column) => column.physicalName),
    ];
    const foldedParameter = 'north_star_module.nsm_unicode_case_fold_v1($1::text)';
    const legacyPredicate = [targets.numberFoldedColumn, targets.nameFoldedColumn]
        .map((column) => mode === 'prefix'
        ? `${quoted(column.physicalName)} LIKE (${foldedParameter} || '%')`
        : `${quoted(column.physicalName)} LIKE ('%' || ${foldedParameter} || '%')`)
        .join(' OR ');
    const expectedIndexNames = [
        targets.party.primaryKey.physicalName,
        targets.nameFoldedIndex.physicalName,
        ...targets.numberUniqueIndexNames,
    ];
    const before = await readIndexScanCounters(runtime.adminPool, expectedIndexNames);
    const root = await (0, request_context_js_1.withTrustedRequestTransaction)(runtime.runtimePool, runtime.contexts.a, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            const root = await explain(client, `SELECT ${selectedColumns.map(quoted).join(', ')}
             FROM north_star_module.${quoted(targets.party.physicalTableName)}
            WHERE (${legacyPredicate})
              AND ${quoted(targets.party.archive.archivedAtColumn)} IS NULL
            ORDER BY ${quoted(targets.party.recordIdentity.column)}
            LIMIT $2`, [mode === 'prefix' ? 'Ordinary party 7000' : 'party 9999', 100]);
            await client.query('SELECT pg_stat_force_next_flush()');
            return root;
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
    const after = await readIndexScanCounters(runtime.adminPool, expectedIndexNames);
    return {
        indexScanDeltas: new Map(expectedIndexNames.map((indexName) => {
            const beforeCount = before.get(indexName);
            const afterCount = after.get(indexName);
            return [
                indexName,
                beforeCount === undefined || afterCount === undefined
                    ? null
                    : afterCount - beforeCount,
            ];
        })),
        root,
    };
}
async function readIndexScanCounters(pool, indexNames) {
    const result = await pool.query(`SELECT indexrelname AS index_name, idx_scan::text AS scan_count
       FROM pg_stat_user_indexes
      WHERE schemaname = 'north_star_module'
        AND indexrelname = ANY($1::text[])`, [indexNames]);
    return new Map(result.rows.map((row) => [row.index_name, BigInt(row.scan_count)]));
}
async function assertGeneratedFoldCatalog(pool, targets) {
    for (const subject of requireFoldSubjects(foldedSubjects(targets))) {
        const catalog = await pool.query(`SELECT attribute.attgenerated AS generated_kind,
              collation_record.collname AS collation_name,
              pg_get_expr(definition.adbin, definition.adrelid, true) AS expression
         FROM pg_attribute AS attribute
         JOIN pg_class AS relation ON relation.oid = attribute.attrelid
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
         LEFT JOIN pg_attrdef AS definition
           ON definition.adrelid = attribute.attrelid
          AND definition.adnum = attribute.attnum
         LEFT JOIN pg_collation AS collation_record
           ON collation_record.oid = attribute.attcollation
        WHERE namespace.nspname = 'north_star_module'
          AND relation.relname = $1
          AND attribute.attname = $2
          AND attribute.attnum > 0
          AND NOT attribute.attisdropped`, [subject.expectation.tableName, subject.expectation.columnName]);
        strict_1.default.equal(catalog.rows.length, 1, `fold catalog conformance missing ${subject.expectation.tableName}.${subject.expectation.columnName}`);
        const observed = catalog.rows[0];
        strict_1.default.equal(observed.generated_kind, 's', `fold column is not GENERATED ALWAYS AS STORED: ${subject.expectation.tableName}.${subject.expectation.columnName}`);
        strict_1.default.equal(observed.collation_name, 'C', `fold column lost C collation: ${subject.expectation.tableName}.${subject.expectation.columnName}`);
        strict_1.default.equal(normalizeCatalogExpression(observed.expression), normalizeCatalogExpression(subject.expectation.expression), `fold generation expression changed: ${subject.expectation.tableName}.${subject.expectation.columnName}`);
    }
}
async function installIdentityFoldFunction(pool) {
    await pool.query(`CREATE OR REPLACE FUNCTION north_star_module.nsm_unicode_case_fold_v1(value text)
       RETURNS text
       LANGUAGE sql
       IMMUTABLE STRICT PARALLEL SAFE
       SET search_path = pg_catalog
       AS $case_fold$ SELECT value $case_fold$`);
}
function foldedSubjects(targets) {
    return [targets.party, targets.role].flatMap((entity) => entity.foldedColumns.map((foldedColumn) => {
        const source = entity.columns.find((column) => column.physicalName === foldedColumn.sourceColumn);
        strict_1.default.ok(source, `folded column ${foldedColumn.physicalName} lacks its declared source`);
        return {
            expectation: {
                columnName: foldedColumn.physicalName,
                expression: `${foldedColumn.foldFunction}(${foldedColumn.sourceColumn}${source.postgresqlType === 'text' ? '' : '::text'})`,
                tableName: entity.physicalTableName,
            },
            foldedColumn,
        };
    }));
}
function requireFoldSubjects(subjects) {
    strict_1.default.ok(subjects.length > 0, 'fold row conformance observed zero folded columns');
    return subjects;
}
async function assertGeneratedFoldRows(pool, context, targets, subjectOverride) {
    const subjects = requireFoldSubjects(subjectOverride ?? foldedSubjects(targets));
    const evidence = await (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            const results = [];
            for (const subject of subjects) {
                const result = await client.query(`SELECT count(*)::text AS observed_rows,
                    count(*) FILTER (
                      WHERE ${quoted(subject.foldedColumn.physicalName)} IS DISTINCT FROM
                            north_star_module.nsm_unicode_case_fold_v1(${quoted(subject.foldedColumn.sourceColumn)}::text)
                    )::text AS mismatches
               FROM north_star_module.${quoted(subject.expectation.tableName)}`);
                strict_1.default.equal(result.rows.length, 1, `fold row conformance returned no aggregate for ${subject.expectation.tableName}.${subject.expectation.columnName}`);
                results.push({
                    evidence: {
                        mismatches: result.rows[0].mismatches,
                        observedRows: result.rows[0].observed_rows,
                    },
                    subject: `${subject.expectation.tableName}.${subject.expectation.columnName}`,
                });
            }
            return results;
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
    for (const observed of evidence) {
        assertFoldRowEvidence(observed.evidence, observed.subject);
    }
}
function assertFoldRowEvidence(evidence, subject) {
    strict_1.default.match(evidence.observedRows, /^(?:0|[1-9][0-9]*)$/, `fold row conformance returned an invalid row count for ${subject}`);
    strict_1.default.match(evidence.mismatches, /^(?:0|[1-9][0-9]*)$/, `fold row conformance returned an invalid mismatch count for ${subject}`);
    strict_1.default.notEqual(evidence.observedRows, '0', `fold row conformance observed zero visible rows for ${subject}`);
    strict_1.default.equal(evidence.mismatches, '0', `fold row conformance observed generated-value drift for ${subject}`);
}
function normalizeCatalogExpression(value) {
    return value === null
        ? null
        : value.trim().replace(/\s+/g, ' ').replaceAll('"', '');
}
async function explain(client, sql, values) {
    const result = await client.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, [...values]);
    const envelope = result.rows[0]?.['QUERY PLAN'];
    if (!Array.isArray(envelope) || envelope.length !== 1) {
        throw new Error('unrecognized EXPLAIN JSON envelope');
    }
    const root = envelope[0];
    if (!isRecord(root) || !isRecord(root.Plan)) {
        throw new Error('unrecognized EXPLAIN JSON root');
    }
    return root.Plan;
}
const recognizedPlanNodeTypes = new Set([
    'BitmapAnd',
    'Bitmap Heap Scan',
    'Bitmap Index Scan',
    'BitmapOr',
    'Index Only Scan',
    'Index Scan',
    'Limit',
    'Seq Scan',
    'Sort',
]);
function inspectPlan(root) {
    const indexNames = new Set();
    let sequentialScan = false;
    let totalRowsRemovedByFilter = 0;
    const visit = (node) => {
        const nodeType = node['Node Type'];
        if (typeof nodeType !== 'string' ||
            !recognizedPlanNodeTypes.has(nodeType)) {
            throw new Error(`unrecognized EXPLAIN node type: ${String(nodeType)}`);
        }
        const rowsRemovedByFilter = node['Rows Removed by Filter'];
        if (rowsRemovedByFilter !== undefined &&
            (typeof rowsRemovedByFilter !== 'number' ||
                !Number.isFinite(rowsRemovedByFilter) ||
                rowsRemovedByFilter < 0)) {
            throw new Error(`unrecognized EXPLAIN rows removed by filter: ${String(rowsRemovedByFilter)}`);
        }
        totalRowsRemovedByFilter += rowsRemovedByFilter ?? 0;
        if (nodeType === 'Seq Scan')
            sequentialScan = true;
        if (node['Index Name'] !== undefined) {
            if (typeof node['Index Name'] !== 'string') {
                throw new Error(`unrecognized EXPLAIN index name: ${String(node['Index Name'])}`);
            }
            indexNames.add(node['Index Name']);
        }
        if (node.Plans !== undefined) {
            if (!Array.isArray(node.Plans) || !node.Plans.every(isRecord)) {
                throw new Error('unrecognized EXPLAIN child plan collection');
            }
            for (const child of node.Plans)
                visit(child);
        }
    };
    visit(root);
    return { indexNames, sequentialScan, totalRowsRemovedByFilter };
}
function observedPlanShape(root) {
    inspectPlan(root);
    const shape = (node) => ({
        indexName: typeof node['Index Name'] === 'string' ? node['Index Name'] : null,
        nodeType: node['Node Type'],
        plans: Array.isArray(node.Plans)
            ? node.Plans.map((child) => shape(child))
            : [],
    });
    return shape(root);
}
function planUsesIndex(root, expectedIndexNames) {
    const plan = inspectPlan(root);
    return expectedIndexNames.some((name) => plan.indexNames.has(name));
}
function foldedEvidencePasses(evidence, requirements) {
    const plan = inspectPlan(evidence.root);
    return (plan.totalRowsRemovedByFilter === 0 &&
        requirements.every((requirement) => requirement.indexNames.some((indexName) => (evidence.indexScanDeltas.get(indexName) ?? 0n) >= 1n)));
}
function assertRelationIndexPlan(root, expectedIndexName) {
    const plan = inspectPlan(root);
    strict_1.default.equal(plan.sequentialScan, false, 'relation predicate used a sequential scan');
    strict_1.default.ok(plan.indexNames.has(expectedIndexName), `relation predicate did not use expected relation index ${expectedIndexName}; used ${[...plan.indexNames].join(', ') || 'none'}`);
}
function assertFoldedIndexEvidence(evidence, predicate, requirements) {
    const plan = inspectPlan(evidence.root);
    const expectedIndexNames = requirements.flatMap((requirement) => requirement.indexNames);
    strict_1.default.equal(plan.totalRowsRemovedByFilter, 0, `${predicate} predicate removed ${String(plan.totalRowsRemovedByFilter)} rows by post-filter across the plan tree while expecting index ${expectedIndexNames.join(' or ')}`);
    for (const requirement of requirements) {
        const usedExpected = requirement.indexNames.filter((indexName) => (evidence.indexScanDeltas.get(indexName) ?? 0n) >= 1n);
        strict_1.default.ok(usedExpected.length > 0, `${predicate} predicate did not increment expected index usage counter ${requirement.indexNames.join(' or ')}; deltas ${requirement.indexNames
            .map((indexName) => `${indexName}=${String(evidence.indexScanDeltas.get(indexName) ?? 'missing')}`)
            .join(', ')}`);
    }
}
function assertSubstringBoundedEvidence(evidence, targets) {
    const plan = inspectPlan(evidence.root);
    const tenantBoundingIndexes = [
        targets.party.primaryKey.physicalName,
        ...targets.numberUniqueIndexNames,
    ];
    strict_1.default.equal(plan.sequentialScan, false, 'substring predicate escaped the tenant/environment index bound');
    const selectedTenantIndexes = tenantBoundingIndexes.filter((indexName) => plan.indexNames.has(indexName));
    strict_1.default.equal(selectedTenantIndexes.length, 1, `substring predicate did not use exactly one tenant-bounding index ${tenantBoundingIndexes.join(' or ')}; used ${[...plan.indexNames].join(', ') || 'none'}`);
    strict_1.default.deepEqual([...plan.indexNames].toSorted(), selectedTenantIndexes.toSorted(), 'substring predicate used an index outside the approved tenant bounds');
    for (const indexName of tenantBoundingIndexes) {
        const delta = evidence.indexScanDeltas.get(indexName);
        strict_1.default.equal(typeof delta, 'bigint', `substring predicate omitted scan-counter evidence for tenant-bounding index ${indexName}`);
        const expected = selectedTenantIndexes.includes(indexName) ? 1n : 0n;
        strict_1.default.equal(delta, expected, `${indexName} incremented ${String(delta)} times; expected ${String(expected)}`);
    }
    strict_1.default.ok(plan.totalRowsRemovedByFilter > 0, 'substring predicate did not observe its expected bounded post-filter');
    strict_1.default.equal(evidence.indexScanDeltas.get(targets.nameFoldedIndex.physicalName) ?? 0n, 0n, `unanchored substring unexpectedly used folded search index ${targets.nameFoldedIndex.physicalName}`);
}
function actualTotalTime(root) {
    const value = root['Actual Total Time'];
    if (typeof value !== 'number') {
        strict_1.default.fail('EXPLAIN omitted Actual Total Time');
    }
    strict_1.default.ok(Number.isFinite(value) && value >= 0, 'EXPLAIN time is invalid');
    return value;
}
function formatMilliseconds(value) {
    return value.toFixed(3);
}
function formatFoldedEvidence(evidence) {
    const plan = inspectPlan(evidence.root);
    return `filters=${String(plan.totalRowsRemovedByFilter)},deltas=${[
        ...evidence.indexScanDeltas,
    ]
        .map(([indexName, delta]) => `${indexName}:${String(delta)}`)
        .join('|')}`;
}
function quoted(identifier) {
    strict_1.default.match(identifier, /^[a-z_][a-z0-9_]*$/);
    return `"${identifier}"`;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
