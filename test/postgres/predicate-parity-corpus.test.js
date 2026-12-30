"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-188 (estimate 11 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/domain/src/party/index.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const q1_predicate_corpus_js_1 = require("../helpers/q1-predicate-corpus.js");
const perturbTotalization = process.env.Q1P2_PERTURB_TOTALIZATION === 'absent_not_less_decimal_zero';
const demonstrateSelfConfirmation = process.env.Q1P2_DEMONSTRATE_SELF_CONFIRMATION === '1';
(0, node_test_1.default)('committed Q1 parity cases agree through independent IR and PostgreSQL executions', async () => {
    const corpus = (0, q1_predicate_corpus_js_1.loadPredicateParityCorpus)();
    const definition = corpusPartyDefinition(corpus.cases);
    let modelFetchCount = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
        modelFetchCount += 1;
        throw new Error('network/model access is forbidden during corpus replay');
    };
    try {
        await (0, runtime_harness_js_1.withRealPartyRuntime)('q1-p2-predicate-parity', async (runtime) => {
            const party = runtime.storage.entities.find((entity) => entity.entityId === definition_js_1.PARTY_IDS.entityIds.party);
            strict_1.default.ok(party);
            const decimalColumn = requiredColumn(party, q1_predicate_corpus_js_1.Q1_CORPUS_FIELD_IDS.exactDecimal);
            for (const [index, row] of corpus.rows.entries()) {
                try {
                    await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                        recordId: row.recordId,
                        values: {
                            [definition_js_1.PARTY_IDS.fieldIds.name]: row.label,
                            [definition_js_1.PARTY_IDS.fieldIds.number]: `Q1P2-${String(index + 1).padStart(3, '0')}`,
                            ...row.values,
                        },
                    });
                }
                catch (error) {
                    throw new Error(`failed to create parity row ${row.label}`, {
                        cause: error,
                    });
                }
            }
            await runtime.runtimePool.query('SELECT pg_stat_force_next_flush()');
            const scansBefore = await readTableScanCount(runtime.adminPool, party.physicalTableName);
            let irExecutionCount = 0;
            const firstPass = new Map();
            for (let replay = 0; replay < 2; replay += 1) {
                for (const candidate of corpus.cases) {
                    const irIds = corpus.rows
                        .filter((row) => {
                        irExecutionCount += 1;
                        return (0, q1_predicate_corpus_js_1.evaluatePredicateCase)(candidate, row);
                    })
                        .map((row) => row.recordId)
                        .sort();
                    let postgresIds;
                    if (demonstrateSelfConfirmation) {
                        postgresIds = [...irIds];
                    }
                    else if (perturbTotalization &&
                        candidate.caseId === 'absent_not_less_decimal_zero') {
                        postgresIds = await rawNotLessThanZero(runtime.runtimePool, runtime.contexts.a, party, decimalColumn.physicalName, corpus.rows.map((row) => row.recordId));
                    }
                    else {
                        const result = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, `party_q1p2_${candidate.caseId}`, { limit: 100 });
                        postgresIds = result.records
                            .map((record) => record.recordId)
                            .filter((recordId) => corpus.rows.some((row) => row.recordId === recordId))
                            .sort();
                    }
                    strict_1.default.deepEqual(postgresIds, irIds, `Q1-P2 parity case ${candidate.caseId} replay ${String(replay + 1)}`);
                    if (replay === 0) {
                        firstPass.set(candidate.caseId, Object.freeze([...postgresIds]));
                    }
                    else {
                        strict_1.default.deepEqual(postgresIds, firstPass.get(candidate.caseId), `Q1-P2 deterministic replay ${candidate.caseId}`);
                    }
                }
            }
            await runtime.runtimePool.query('SELECT pg_stat_force_next_flush()');
            const postgresScanCount = (await readTableScanCount(runtime.adminPool, party.physicalTableName)) - scansBefore;
            strict_1.default.ok(postgresScanCount >= BigInt(corpus.cases.length * 2), `every corpus verdict must be backed by an observed PostgreSQL table scan; observed ${String(postgresScanCount)}`);
            strict_1.default.equal(irExecutionCount, corpus.cases.length * corpus.rows.length * 2);
            const absentId = corpus.rows[0].recordId;
            const totalizedIds = firstPass.get('absent_not_less_decimal_zero');
            strict_1.default.ok(totalizedIds);
            const rawIds = await rawNotLessThanZero(runtime.runtimePool, runtime.contexts.a, party, decimalColumn.physicalName, corpus.rows.map((row) => row.recordId));
            strict_1.default.equal(rawIds.includes(absentId), false);
            strict_1.default.equal(totalizedIds.includes(absentId), true);
            strict_1.default.notDeepEqual(rawIds, totalizedIds);
            strict_1.default.equal(modelFetchCount, 0);
            console.log(`Q1-P2 corpus cases=${String(corpus.cases.length)} rows=${String(corpus.rows.length)} ir=${String(irExecutionCount)} postgres_scans=${String(postgresScanCount)} axes=${[...new Set(corpus.cases.map((candidate) => candidate.axis))].sort().join(',')} raw_absent=${String(rawIds.includes(absentId))} total_absent=${String(totalizedIds.includes(absentId))} model_fetches=${String(modelFetchCount)}`);
        }, definition);
    }
    finally {
        globalThis.fetch = originalFetch;
    }
});
async function readTableScanCount(pool, tableName) {
    const result = await pool.query(`SELECT (seq_scan + idx_scan)::text AS scan_count
       FROM pg_stat_user_tables
      WHERE schemaname = 'north_star_module'
        AND relname = $1`, [tableName]);
    strict_1.default.equal(result.rowCount, 1);
    return BigInt(result.rows[0].scan_count);
}
function corpusPartyDefinition(cases) {
    const definition = structuredClone((0, index_js_1.partyModuleDefinition)());
    const schemaVersion = definition.languageVersion;
    const contact = definition.fields.find((field) => field.fieldId === definition_js_1.PARTY_IDS.fieldIds.contactSummary);
    strict_1.default.ok(contact);
    contact.collation = 'binary';
    definition.fields.push({
        classification: 'internal',
        collation: 'unicodeCaseInsensitive',
        defaultSemantics: 'nullable',
        entity: reference(definition_js_1.PARTY_IDS.entityIds.party, schemaVersion),
        fieldId: q1_predicate_corpus_js_1.Q1_CORPUS_FIELD_IDS.foldedText,
        fieldType: {
            kind: 'textFieldType',
            maximumLength: 500,
            schemaVersion,
        },
        kind: 'fieldDefinition',
        label: 'Parity folded text',
        orderKey: 40,
        presence: 'optional',
        reportable: true,
        schemaVersion,
        searchable: false,
    });
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference(definition_js_1.PARTY_IDS.entityIds.party, schemaVersion),
        fieldId: q1_predicate_corpus_js_1.Q1_CORPUS_FIELD_IDS.exactDecimal,
        fieldType: {
            kind: 'exactDecimalFieldType',
            precision: 20,
            representation: 'canonicalString',
            scale: 6,
            schemaVersion,
        },
        kind: 'fieldDefinition',
        label: 'Parity exact decimal',
        orderKey: 50,
        presence: 'optional',
        reportable: true,
        schemaVersion,
        searchable: false,
    });
    const template = definition.queries.find((query) => query.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_list`);
    strict_1.default.ok(template);
    for (const candidate of cases) {
        const query = structuredClone(template);
        query.queryId = `${definition_js_1.PARTY_IDS.namespace}:query.party_q1p2_${candidate.caseId}`;
        query.tier = 'q1';
        // Version-from-artifact: the corpus is DATA describing predicate parity,
        // authored once at whatever version was current. Re-version its nodes to the
        // definition they are spliced into, so adoption does not churn a data
        // fixture and a v3-authored predicate never lands inside a v4 package.
        query.filter = reversionNodes(candidate.predicate, schemaVersion);
        query.selections = query.selections.map((selection, index) => ({
            ...selection,
            selectionId: `${definition_js_1.PARTY_IDS.namespace}:selection.party_q1p2_${candidate.caseId}_${String(index + 1)}`,
        }));
        definition.queries.push(query);
    }
    return definition;
}
async function rawNotLessThanZero(pool, context, entity, decimalColumn, recordIds) {
    return (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            const result = await client.query(`SELECT ${quoted(entity.recordIdentity.column)} AS record_id
           FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE ${quoted(entity.archive.archivedAtColumn)} IS NULL
            AND ${quoted(entity.recordIdentity.column)} = ANY($1::uuid[])
            AND NOT (${quoted(decimalColumn)} < 0::numeric)
          ORDER BY ${quoted(entity.recordIdentity.column)}`, [recordIds]);
            return result.rows.map((row) => row.record_id);
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
}
function requiredColumn(entity, fieldId) {
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
    strict_1.default.ok(column);
    return column;
}
function reference(targetId, schemaVersion) {
    return { kind: 'entityReference', schemaVersion, targetId };
}
function quoted(identifier) {
    return `"${identifier.replaceAll('"', '""')}"`;
}
function reversionNodes(value, schemaVersion) {
    if (Array.isArray(value)) {
        return value.map((entry) => reversionNodes(entry, schemaVersion));
    }
    if (typeof value !== 'object' || value === null)
        return value;
    const record = value;
    return Object.fromEntries(Object.entries(record).map(([key, entry]) => [
        key,
        key === 'schemaVersion' && typeof entry === 'string'
            ? schemaVersion
            : reversionNodes(entry, schemaVersion),
    ]));
}
