"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-191 (estimate 11 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const parentIds = Array.from({ length: 6 }, (_, index) => `a1000000-0000-4000-8000-00000000000${String(index + 1)}`);
const roleIds = Array.from({ length: 6 }, (_, index) => `b1000000-0000-4000-8000-00000000000${String(index + 1)}`);
const unselectedSourceSentinel = 'source-only-sentinel';
(0, node_test_1.default)('shared list SQL searches authorized display values before stable covered paging', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('g2-p5a-list-behavior', async (runtime) => {
        for (const [index, parentId] of parentIds.entries()) {
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId: parentId,
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: index === 5
                        ? unselectedSourceSentinel
                        : `not-visible-${String(index + 1)}`,
                    [definition_js_1.PARTY_IDS.fieldIds.name]: index === 4 ? 'Page Three Needle' : `Relation ${String(index + 1)}`,
                    [definition_js_1.PARTY_IDS.fieldIds.number]: `P-LIST-${String(index + 1)}`,
                },
            });
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                recordId: roleIds[index],
                relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: parentId },
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.customer`,
                    [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                },
            });
        }
        const pageOne = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({ pageSize: 2 }));
        strict_1.default.deepEqual(pageOne.records.map((record) => record.recordId), roleIds.slice(0, 2));
        strict_1.default.equal(pageOne.listCoverage?.totalCount, 6);
        strict_1.default.equal(pageOne.listCoverage?.returnedCount, 2);
        strict_1.default.equal(pageOne.listCoverage?.hasMore, true);
        strict_1.default.equal(pageOne.listCoverage?.projectedSearchValueCount, 0);
        strict_1.default.ok(pageOne.listCoverage?.nextCursor);
        strict_1.default.equal(pageOne.records.some((record) => record.relationLabels?.[definition_js_1.PARTY_IDS.relationIds.roleParty]?.label ===
            'Page Three Needle'), false, 'the naive filter-after-page implementation has no match on page one');
        const pageTwo = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({
            cursor: pageOne.listCoverage.nextCursor,
            pageSize: 2,
        }));
        const pageThree = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({
            cursor: pageTwo.listCoverage.nextCursor,
            pageSize: 2,
        }));
        const pagedIds = [
            ...pageOne.records,
            ...pageTwo.records,
            ...pageThree.records,
        ].map((record) => record.recordId);
        strict_1.default.deepEqual(pagedIds, roleIds);
        strict_1.default.equal(new Set(pagedIds).size, roleIds.length);
        strict_1.default.equal(pageThree.listCoverage?.hasMore, false);
        strict_1.default.equal(pageThree.listCoverage?.nextCursor, null);
        const relationSearch = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({ pageSize: 2, search: 'Page Three Needle' }));
        strict_1.default.deepEqual(relationSearch.records.map((record) => record.recordId), [roleIds[4]]);
        strict_1.default.equal(relationSearch.listCoverage?.pageOffset, 0);
        strict_1.default.equal(relationSearch.listCoverage?.totalCount, 1);
        strict_1.default.equal(relationSearch.listCoverage?.projectedSearchValueCount, 3);
        strict_1.default.equal(relationSearch.records[0]?.relationLabels?.[definition_js_1.PARTY_IDS.relationIds.roleParty]?.label, 'Page Three Needle');
        const formattedSearch = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({ pageSize: 2, search: 'Customer' }));
        strict_1.default.equal(formattedSearch.listCoverage?.totalCount, 6);
        strict_1.default.equal(formattedSearch.records[0]?.displayValues?.[definition_js_1.PARTY_IDS.fieldIds.roleKind], 'Customer');
        const visibleUnindexedSearch = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_list', listArguments({
            includeRelationLabel: false,
            pageSize: 2,
            search: 'not-visible-3',
            sortFieldId: definition_js_1.PARTY_IDS.fieldIds.name,
        }));
        strict_1.default.deepEqual(visibleUnindexedSearch.records.map((record) => record.recordId), [parentIds[2]]);
        const viewWithoutContactSummary = await issueListViewWithoutField(runtime, 'party_list', definition_js_1.PARTY_IDS.fieldIds.contactSummary);
        const hiddenSourceField = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, viewWithoutContactSummary, 'party_list', listArguments({
            includeRelationLabel: false,
            pageSize: 2,
            search: unselectedSourceSentinel,
            sortFieldId: definition_js_1.PARTY_IDS.fieldIds.name,
        }));
        strict_1.default.equal(hiddenSourceField.listCoverage?.totalCount, 0);
        strict_1.default.deepEqual(hiddenSourceField.records, []);
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_update', {
            expectedRevision: 1,
            patch: {
                [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: 'sentinel moved',
                [definition_js_1.PARTY_IDS.fieldIds.name]: unselectedSourceSentinel,
            },
            recordId: parentIds[5],
        });
        const selectedSourceField = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, viewWithoutContactSummary, 'party_list', listArguments({
            includeRelationLabel: false,
            pageSize: 2,
            search: unselectedSourceSentinel,
            sortFieldId: definition_js_1.PARTY_IDS.fieldIds.name,
        }));
        strict_1.default.deepEqual(selectedSourceField.records.map((record) => record.recordId), [parentIds[5]]);
        strict_1.default.equal(selectedSourceField.listCoverage?.totalCount, 1);
        const unrequestedTargetField = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({ pageSize: 2, search: 'not-visible-3' }));
        strict_1.default.equal(unrequestedTargetField.listCoverage?.totalCount, 0);
        strict_1.default.deepEqual(unrequestedTargetField.records, []);
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_archive', {
            expectedRevision: 1,
            recordId: roleIds[0],
        });
        const activeOnly = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({ pageSize: 100 }));
        strict_1.default.equal(activeOnly.listCoverage?.totalCount, 5);
        strict_1.default.equal(activeOnly.records.some((record) => record.recordId === roleIds[0]), false);
        const withArchived = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({ includeArchived: true, pageSize: 100 }));
        strict_1.default.equal(withArchived.listCoverage?.totalCount, 6);
        strict_1.default.equal(withArchived.records.find((record) => record.recordId === roleIds[0])
            ?.archived, true);
        const clamped = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({ includeArchived: true, pageSize: 500 }));
        strict_1.default.equal(clamped.listCoverage?.requestedPageSize, 500);
        strict_1.default.equal(clamped.listCoverage?.effectivePageSize, 100);
        strict_1.default.equal(clamped.listCoverage?.truncatedByMaximum, true);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', listArguments({
            cursor: pageOne.listCoverage.nextCursor,
            pageSize: 2,
            search: 'changed binding',
        })), (error) => {
            strict_1.default.ok(error instanceof index_js_1.SharedListContractError);
            strict_1.default.equal(error.code, 'LIST_CURSOR_INVALID');
            return true;
        });
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', {
            ...listArguments({
                pageSize: 2,
                sortFieldId: definition_js_1.PARTY_IDS.fieldIds.name,
            }),
        }), (error) => {
            strict_1.default.ok(error instanceof index_js_1.SharedListContractError);
            strict_1.default.equal(error.code, 'LIST_FIELD_NOT_AUTHORIZED');
            strict_1.default.equal(error.subjectId, definition_js_1.PARTY_IDS.fieldIds.name);
            return true;
        });
    });
});
async function issueListViewWithoutField(runtime, localQueryId, fieldId) {
    const source = runtime.views.a;
    const payload = source.projections.query.payload;
    strict_1.default.ok(isRecord(payload));
    strict_1.default.ok(Array.isArray(payload.queries));
    let matchedQueries = 0;
    let removedSelections = 0;
    const queries = payload.queries.map((query) => {
        strict_1.default.ok(isRecord(query));
        if (query.queryId !== `${definition_js_1.PARTY_IDS.namespace}:query.${localQueryId}`) {
            return query;
        }
        matchedQueries += 1;
        strict_1.default.ok(Array.isArray(query.selections));
        return {
            ...query,
            selections: query.selections.filter((selection) => {
                strict_1.default.ok(isRecord(selection));
                const keep = selection.fieldId !== fieldId;
                if (!keep)
                    removedSelections += 1;
                return keep;
            }),
        };
    });
    strict_1.default.equal(matchedQueries, 1);
    strict_1.default.equal(removedSelections, 1);
    const projections = {
        ...source.projections,
        query: {
            ...source.projections.query,
            payload: { ...payload, queries },
        },
    };
    const policy = {
        async authorize() {
            return {
                decision: 'ALLOW',
                decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
                policyVersion: source.entryPolicyVersion,
            };
        },
        async readCurrentVersion() {
            return { policyVersion: source.entryPolicyVersion };
        },
    };
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        environmentId: source.environmentId,
        principalId: source.principalId,
        tenantId: source.tenantId,
    })), {
        async load() {
            return {
                environmentId: source.environmentId,
                pointer: source.pointer,
                projections,
                release: source.release,
                tenantId: source.tenantId,
            };
        },
    }, policy);
    return entry.run({}, (view) => view);
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function listArguments(input) {
    return {
        includeArchived: input.includeArchived ?? false,
        list: {
            cursor: input.cursor ?? null,
            matchMode: 'substring',
            pageSize: input.pageSize,
            relationLabels: input.includeRelationLabel === false
                ? []
                : [
                    {
                        fieldId: definition_js_1.PARTY_IDS.fieldIds.name,
                        queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_list`,
                        relationId: definition_js_1.PARTY_IDS.relationIds.roleParty,
                    },
                ],
            schemaVersion: 'northstar.shared-list-query/v1',
            search: input.search ?? '',
            sort: [
                {
                    direction: 'ascending',
                    fieldId: input.sortFieldId ?? definition_js_1.PARTY_IDS.fieldIds.roleKind,
                },
            ],
        },
    };
}
