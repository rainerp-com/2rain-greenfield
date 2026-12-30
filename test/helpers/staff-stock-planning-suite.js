"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stockAccessReader = stockAccessReader;
/**
 * CI-SPEED-1: the shared world of ../postgres/staff-stock-planning.test.ts's parts,
 * moved here unchanged when the file was split by top-level test
 * (scripts/split-test-file.mjs). Importing it registers the suite's hooks.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/observability/src/index.js");
const index_js_2 = require("../../packages/platform-runtime/src/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_2 = require("../../packages/postgres-provider/src/request-context.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const published_stock_access_read_js_1 = require("../../packages/postgres-provider/src/published-stock-access-read.js");
// The staff document gateways composed as `staffDocumentGateway` composes
// them, keeping the serving release's current-policy evaluator. The stock
// access read takes each view from the same signed-in entry.
async function stockAccessReader(f, handle) {
    strict_1.default.ok(f.review);
    const pool = f.review.runtime;
    const { tenantId, environmentId } = f.realm;
    const service = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        tenantId,
        environmentId,
        principalId: index_js_2.SYSTEM_EXECUTION_PRINCIPAL.principalId,
    })).enter({});
    const pointer = await (0, serving_gateways_js_1.readVerifiedServing)(pool, service);
    strict_1.default.ok(pointer);
    const serving = await (0, serving_gateways_js_1.loadServingRelease)(pool, service, pointer.releaseId);
    const { policy, operationGateway } = (0, serving_gateways_js_1.composeServingGateways)(pool, pool, service, serving, new index_js_1.ObservabilityMetrics(), {
        approvalPool: f.review.approvals,
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_2.staffRequestEntry)(pool, () => ({
        tenantId,
        environmentId,
        digest: (0, staff_protocol_js_1.digest)(handle),
        foreground: false,
    })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(pool), policy);
    return {
        servingReleaseId: serving.releaseId,
        // A fresh signed-in view per read: a view issued before a policy change
        // is stale by design.
        read: (operationId, legalEntityId) => entry.run({}, (view) => (0, published_stock_access_read_js_1.readPublishedStockAccess)({ pool, currentPolicy: policy, operations: operationGateway }, view, operationId, legalEntityId)),
    };
}
