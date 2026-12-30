"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-180 (estimate 25 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/domain/src/platform/index.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const numeric_party_definition_js_1 = require("../fixtures/g2/saved-filter/numeric-party-definition.js");
const runtime_harness_js_2 = require("../fixtures/g2/saved-filter/runtime-harness.js");
const numericRecords = [
    ['e1100000-0000-4000-8000-000000000001', '9'],
    ['e1100000-0000-4000-8000-000000000002', '10'],
    ['e1100000-0000-4000-8000-000000000003', '-3'],
    ['e1100000-0000-4000-8000-000000000004', '-10'],
];
(0, node_test_1.default)('numeric List sorting uses physical numeric order rather than display text', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('g2-p5b-numeric-sort', async (runtime) => {
        for (const [index, [recordId, numericValue],] of numericRecords.entries()) {
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId,
                values: {
                    [numeric_party_definition_js_1.NUMERIC_SORT_FIELD_ID]: numericValue,
                    [definition_js_1.PARTY_IDS.fieldIds.name]: `Numeric ${String(index + 1)}`,
                    [definition_js_1.PARTY_IDS.fieldIds.number]: `N-${String(index + 1)}`,
                },
            });
        }
        const entity = runtime.storage.entities.find((candidate) => candidate.entityId === definition_js_1.PARTY_IDS.entityIds.party);
        const column = entity?.columns.find((candidate) => candidate.canonicalFieldId === numeric_party_definition_js_1.NUMERIC_SORT_FIELD_ID);
        strict_1.default.ok(entity);
        strict_1.default.ok(column);
        const legacy = await runtime.adminPool.query(`SELECT "${column.physicalName}"::text AS value
           FROM north_star_module."${entity.physicalTableName}"
          WHERE tenant_id = $1 AND environment_id = $2
          ORDER BY "${column.physicalName}"::text ASC`, [runtime.contexts.a.tenantId, runtime.contexts.a.environmentId]);
        const expected = ['-10', '-3', '9', '10'];
        strict_1.default.deepEqual(legacy.rows.map((row) => row.value), ['-10', '-3', '10', '9']);
        strict_1.default.throws(() => strict_1.default.deepEqual(legacy.rows.map((row) => row.value), expected));
        const result = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_list', listArguments(numeric_party_definition_js_1.NUMERIC_SORT_FIELD_ID));
        strict_1.default.deepEqual(result.records.map((record) => record.values[numeric_party_definition_js_1.NUMERIC_SORT_FIELD_ID]), expected);
    }, (0, numeric_party_definition_js_1.numericPartyModuleDefinition)());
});
(0, node_test_1.default)('saved-filter package fails closed when real verification reaches unsupported declared queries', async () => {
    const observed = await (0, runtime_harness_js_2.observeSavedFilterAdmissionRefusal)('g2-p5b-saved-filter-verification-refusal');
    strict_1.default.ok(observed.scenarioKinds.includes('resolverAuthority'));
    strict_1.default.ok(observed.scenarioKinds.includes('searchableExclusion'));
    strict_1.default.equal(observed.searchWitnessCount, 1, 'saved-filter search returns the record created through its real operation path by matching name');
    strict_1.default.equal(observed.executionErrorCode, 'VERIFICATION_RESOLVER_POSITIVE_FAILED', observed.executionErrorMessage);
    strict_1.default.equal(observed.evidenceCount, 0);
    strict_1.default.equal(observed.admissionErrorCode, 'VERIFICATION_EVIDENCE_NOT_FOUND');
    strict_1.default.equal(observed.admissionCount, 0);
});
function listArguments(sortFieldId) {
    return {
        includeArchived: false,
        list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            relationLabels: [],
            schemaVersion: 'northstar.shared-list-query/v1',
            search: '',
            sort: [{ direction: 'ascending', fieldId: sortFieldId }],
        },
    };
}
(0, node_test_1.default)('the saved-filter adapter refuses rule-bearing mutations before writing', async () => {
    const fieldId = index_js_1.PLATFORM_IDS.fieldIds.name;
    const { rule } = (0, validation_draft_js_1.literalValidationDraft)({
        entityId: index_js_1.PLATFORM_IDS.entityId,
        label: 'Saved filter',
        operationIds: [
            index_js_1.PLATFORM_IDS.operationIds.create,
            index_js_1.PLATFORM_IDS.operationIds.update,
        ],
        fields: [{ fieldId, label: 'Name', valueType: { kind: 'text' } }],
    }, {
        fieldId,
        check: 'maximumLength',
        limit: '20',
        message: 'Use at most 20 characters.',
    });
    const observed = await (0, runtime_harness_js_2.observeSavedFilterAdmissionRefusal)('guarded-saved-filter', { ...(0, index_js_1.platformModuleDefinition)(), formulaRules: [rule] });
    strict_1.default.equal(observed.executionErrorCode, 'SAVED_FILTER_VALIDATION_UNSUPPORTED', observed.executionErrorMessage);
    strict_1.default.equal(observed.searchWitnessCount, 0);
    strict_1.default.equal(observed.evidenceCount, 0);
});
