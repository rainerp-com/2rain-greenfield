"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * AI-RELY-1 slice 1, gate (c): every registered-capability operation of the
 * checked-in release is one the assistant can plan. A capability step reads
 * its child collections through `capabilityChildren`, which throws for an
 * operation it does not list (AI-REVIEW R4), so an operation the table lacks
 * would fail only when a person asks for it. This fails first, naming it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const capability_children_js_1 = require("../../packages/domain/src/app/capability-children.js");
const catalog_js_1 = require("../../packages/operations-agent/src/catalog.js");
const risk_js_1 = require("../../packages/operations-agent/src/risk.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const compiled_view_js_1 = require("./compiled-view.js");
(0, node_test_1.default)('(c) every capability operation of the release can be planned', () => {
    const catalog = (0, catalog_js_1.pinnedCatalog)((0, compiled_view_js_1.compiledAppView)());
    const capabilities = catalog.operations.filter((operation) => (0, catalog_js_1.effectKind)(operation) === 'registeredCapabilityEffect');
    strict_1.default.ok(capabilities.length > 0, 'the release declares capabilities');
    const queries = new Set(catalog.queries.map((q) => (0, catalog_js_1.localName)(q.queryId)));
    const unplannable = [];
    const unreadable = [];
    for (const operation of capabilities) {
        const name = (0, catalog_js_1.localName)(operation.operationId);
        let reads;
        try {
            reads = (0, capability_children_js_1.capabilityChildren)(name);
        }
        catch {
            unplannable.push(name);
            continue;
        }
        for (const read of reads)
            if (!queries.has(read.query))
                unreadable.push(`${name} -> ${read.query}`);
    }
    strict_1.default.deepEqual(unplannable, [], 'capabilities the planner cannot plan');
    strict_1.default.deepEqual(unreadable, [], 'child reads the release does not offer');
});
/** What the assistant of the application as it ships changes without a yes. */
(0, node_test_1.default)('the compiled catalog auto-run snapshot covers every O0 update field', () => {
    const first = (0, immediate_edits_js_1.firstPartyImmediateEdits)();
    const view = (0, compiled_view_js_1.compiledAppView)();
    const catalog = (0, catalog_js_1.pinnedCatalog)(view);
    const eligible = [];
    for (const operation of (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload)) {
        if (operation.tier !== 'o0' ||
            operation.effect.kind !== 'updateRecordEffect')
            continue;
        const contract = operation.inputContract;
        const fields = new Set([
            ...contract.writableFieldIds,
            ...contract.fields.filter((f) => f.writable).map((f) => f.fieldId),
        ]);
        for (const field of fields) {
            if ((0, risk_js_1.operationRisk)(catalog, operation, [field], first).riskClass ===
                'reversible')
                eligible.push(`${operation.operationId} -> ${field}`);
        }
    }
    strict_1.default.deepEqual(eligible.sort(), [
        'northstar.app:operation.item_update -> northstar.app:field.item_description',
        'northstar.app:operation.item_update -> northstar.app:field.item_name',
        'northstar.app:operation.legal_entity_update -> northstar.app:field.legal_entity_name',
        'northstar.app:operation.location_update -> northstar.app:field.location_name',
        'northstar.app:operation.party_update -> northstar.app:field.party_contact_summary',
        'northstar.app:operation.party_update -> northstar.app:field.party_name',
        'northstar.app:operation.party_update -> northstar.app:field.party_payment_terms',
        'northstar.app:operation.stock_count_line_update -> northstar.app:field.stock_count_line_counted_quantity',
        'northstar.app:operation.tax_code_update -> northstar.app:field.tax_code_name',
    ]);
});
