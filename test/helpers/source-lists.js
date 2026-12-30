"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.assistantReads = exports.readyList = void 0;
exports.readSourceView = readSourceView;
/**
 * SMART-LIST-1: lists over an engine's source as tests make and read them: made
 * from the ready-made design of the source, read as the page reads them, with
 * the page's own arguments, words and rights.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const engine_list_js_1 = require("../../apps/web/src/engine-list.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
/** What a press on “Draft …” in Customize proposes for a source of the design. */
const readyList = (sourceId, at = 0) => (authored) => {
    const found = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(structuredClone(authored))).lists.find(({ surfaceId }) => surfaceId === sourceId);
    const ready = found?.ofSource?.ready?.[at];
    strict_1.default.ok(ready, `Customize offers no ready list over ${sourceId}`);
    // A set holds two changes or more; one stands by itself, as the form sends it.
    return ready.patches.length === 1
        ? ready.patches[0]
        : { kind: 'changeSet', patches: ready.patches };
};
exports.readyList = readyList;
/** One view of a list over a source, as this person reads it. */
async function readSourceView(gateway, view, surfaceId, viewLabel, company, pageSize = 100, 
/** The words somebody typed into its search. */
typed = '') {
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((one) => one.surfaceId === surfaceId);
    strict_1.default.ok(surface?.list, `no list ${surfaceId}`);
    const binding = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
    const url = new URL('http://list.local/');
    const chosen = surface.list.views.find(({ label }) => label === viewLabel);
    strict_1.default.ok(chosen, `no view ${viewLabel}`);
    url.searchParams.set('view', chosen.viewId);
    if (typed)
        url.searchParams.set('q', typed);
    const list = { ...surface.list, pageSize };
    const { records, listCoverage } = await gateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: binding.query.queryId,
        arguments: (0, list_declaration_js_1.declaredListArguments)(list, (0, list_declaration_js_1.readDeclaredListState)(list, url), {
            mode: 'page',
            now: new Date(),
            // The count on every tab, as the page asks for them with its rows.
            viewCounts: list.views.map(({ viewId, conditions }) => ({
                viewId,
                filters: [],
                ...(conditions && { conditions }),
            })),
            queryId: binding.query.queryId,
            scopeArguments: {
                [binding.query.legalEntityScope.operand.parameterId]: company,
            },
        }),
    });
    const source = (0, engine_list_js_1.sourceOfList)(view, surface.list);
    return {
        total: listCoverage.totalCount,
        partly: listCoverage.partly === true,
        reaches: listCoverage.reaches,
        totals: listCoverage.totals ?? [],
        rows: (0, engine_list_js_1.engineRowsWritten)(source.columns, records, listCoverage.on).map((record) => {
            const of = (0, engine_list_js_1.standsForRecord)(source, record);
            return {
                rowId: record.recordId,
                entityId: of?.entityId,
                recordId: of?.recordId,
                values: record.values,
                text: record.displayValues ?? {},
            };
        }),
    };
}
/** BATCH-283 point 47: what the assistant is told when it reads a type's list,
 * as this person: by a Today card, or by a view. */
const assistantReads = (runtime, actor, company, queryId, ask) => new session_js_1.OperationsAgentSession({
    immediateEdits: [],
    runtime,
    personHeaders: { cookie: `northstar-demo-actor=${actor}` },
    companyId: company,
    approve: () => Promise.resolve(false),
}).call('erp_query', { queryId, arguments: ask });
exports.assistantReads = assistantReads;
