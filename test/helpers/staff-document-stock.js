"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.staffDocumentGateway = staffDocumentGateway;
exports.mergeRead = mergeRead;
exports.issueFromStaffDocument = issueFromStaffDocument;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/observability/src/index.js");
const index_js_2 = require("../../packages/platform-runtime/src/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_2 = require("../../packages/postgres-provider/src/request-context.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const from_blank_debts_js_1 = require("./from-blank-debts.js");
async function staffDocumentGateway(f, handle, queryPolicyNarrowing) {
    return (0, from_blank_debts_js_1.serviceSendsOwnerCommand)(f.debts, () => ownerGateway(f, handle, queryPolicyNarrowing));
}
async function ownerGateway(f, handle, queryPolicyNarrowing) {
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
    const { policy, operationGateway, operationMediation, queryGateway, recordMerges, } = (0, serving_gateways_js_1.composeServingGateways)(pool, pool, service, serving, new index_js_1.ObservabilityMetrics(), {
        approvalPool: f.review.approvals,
        ...(queryPolicyNarrowing ? { queryPolicyNarrowing } : {}),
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
        entry,
        operationMediation,
        operationGateway,
        queryGateway,
        recordMerges,
    };
}
/** MERGE-RECORDS-1: what the engine behind "Merge duplicate" reads before the
 * yes, as this signed-in person. A store that is signed in to cannot place that
 * button yet. */
async function mergeRead(f, handle, pair) {
    const { entry, recordMerges } = await staffDocumentGateway(f, handle);
    return entry.run({}, (view) => recordMerges.preview(view, pair));
}
// Exercise the activated release through the same staff entry and gateways as
// the two TLS hosts. The test submits the review grant on behalf of the user.
// Only reads of stored effects below use the fixture's inspection connection.
async function issueFromStaffDocument(f, handle, recordId, item, stock, withCost, returnLinks, planning) {
    const { tenantId, environmentId } = f.realm;
    const { entry, operationMediation, operationGateway } = await staffDocumentGateway(f, handle);
    let issuedRows;
    const invoke = async (operationId, input, confirm, idempotencyKey = (0, node_crypto_1.randomUUID)()) => {
        const reviewed = typeof confirm === 'string'
            ? await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, confirm, f.company))
            : null;
        if (operationId === stock.issueOperationId && reviewed)
            issuedRows = reviewed.review.rows.map((row) => row.slice(0, 5));
        if (operationId === stock.returnOperationId) {
            strict_1.default.ok(reviewed);
            const rows = reviewed.review.rows.map((row) => row.slice(0, 5));
            strict_1.default.deepEqual(rows, issuedRows, 'return review did not mirror the issued line');
            strict_1.default.deepEqual(rows.map((row) => row.slice(2, 4)), [['17', 'EA']], 'return review did not mirror the issued quantity');
            // UI-GAPS-1: item, location and record are named, never shown by id.
            for (const cell of [rows[0][0], rows[0][1], rows[0][4]])
                strict_1.default.ok(![item, f.locationId, recordId].includes(cell) &&
                    !/^[0-9a-f]{8}-[0-9a-f]{4}-/u.test(cell), `the review showed an id: ${String(cell)}`);
        }
        if (operationId === stock.issueOperationId ||
            operationId === stock.returnOperationId) {
            strict_1.default.ok(reviewed);
            strict_1.default.equal(reviewed.review.columns.includes('Frozen value'), withCost, 'review columns did not match stock costing');
            if (withCost) {
                strict_1.default.equal(reviewed.review.rows.length, 1);
                // The setup adjustment carries no purchase price. Show the uncovered
                // portion to the reviewer instead of fabricating an amount.
                strict_1.default.ok(reviewed.review.columns.includes('Uncovered quantity'));
                strict_1.default.ok(reviewed.review.rows[0]?.includes('Unstated'), 'unfunded opening balance was assigned a price');
            }
        }
        const result = await entry.run({}, (view) => operationGateway.invoke(view, {
            operationId,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            input: reviewed?.review.input ?? input,
            idempotencyKey,
            // The opening adjustment may use the ordinary confirmation flow.
            // A stock slip always needs a grant for its exact reviewed image.
            confirmationGrant: confirm === true
                ? operationMediation.issueConfirmationGrant(view, operationId, input)
                : (reviewed?.grant ?? null),
        }, operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(result.outcome, 'succeeded', operationId + ' ' + JSON.stringify(result));
        return result;
    };
    const ns = 'northstar.app:';
    const opening = (0, node_crypto_1.randomUUID)();
    const effective = new Date().toISOString();
    const create = (kind, id, values, relations = {}) => invoke(ns + 'operation.' + kind + '_create', {
        recordId: id,
        legalEntityId: f.company,
        values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
            ns + 'field.' + kind + '_' + name,
            value,
        ])),
        relations,
    });
    await create('inventory_transaction', opening, {
        actor_id: 'fixture',
        effective_at: effective,
        recorded_at: effective,
        reason_code: 'SETUP',
        reason_narrative: 'Opening balance',
        source_id: opening,
        source_type: 'inventoryTransaction',
        state: ns + 'option.inventory_transaction_state_draft',
        type: ns + 'option.inventory_transaction_type_adjustment',
    });
    await create('inventory_transaction_line', (0, node_crypto_1.randomUUID)(), {
        item_id: item,
        to_location_id: f.locationId,
        line_number: '1',
        quantity: '20',
        unit_id: 'EA',
    }, { [ns + 'relation.inventory_transaction_line_transaction']: opening });
    const post = ns + 'operation.inventory_transaction_post';
    const reviewOpening = await entry.run({}, async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, post));
    await invoke(post, { recordId: opening, expectedRevision: 1 }, reviewOpening ? opening : true);
    const scope = [tenantId, environmentId, f.company];
    const table = (entity) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', entity);
    const balance = (column) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.posted_stock_balance_' + column);
    const onHand = async () => {
        const result = await f.pool.query(`SELECT trim_scale(${balance('posted_quantity')})::text AS quantity
 FROM ${table(ns + 'entity.posted_stock_balance')} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND ${balance('item_id')}=$4 AND ${balance('location_id')}=$5`, [...scope, item, f.locationId]);
        strict_1.default.equal(result.rowCount, 1, 'missing or duplicate balance for the chosen material at the chosen location');
        return result.rows[0].quantity;
    };
    strict_1.default.equal(await onHand(), '20', 'the opening stock was not posted');
    await invoke(stock.takeOperationId, { recordId });
    const slips = await f.pool.query(`SELECT record_id FROM ${table(stock.slipEntityId)}
 WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3`, scope);
    strict_1.default.equal(slips.rowCount, 1, 'the work log did not prepare one stock slip');
    strict_1.default.equal(await onHand(), '20', 'preparing the slip took stock before confirmation');
    await planning?.prepared();
    const slip = slips.rows[0].record_id;
    await invoke(stock.issueOperationId, { recordId: slip }, slip);
    strict_1.default.equal(await onHand(), '3', 'confirmed issue did not take the 17 units selected in the signed-in document');
    const movement = (column) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.inventory_movement_' + column);
    const movements = async () => (await f.pool.query(`SELECT trim_scale(${movement('quantity_delta')})::text AS delta
     FROM ${table(ns + 'entity.inventory_movement')}
    WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
      AND ${movement('item_id')}=$4 AND ${movement('location_id')}=$5
    ORDER BY ${movement('quantity_delta')}`, [...scope, item, f.locationId])).rows.map((row) => row.delta);
    strict_1.default.deepEqual(await movements(), ['-17', '20'], 'the two stock movements must reconcile to the stored balance');
    await planning?.issued();
    // Use the selected issue alone. Quantities, the original host and the
    // company must all come from the approved operation and stored records.
    const putBack = (key = (0, node_crypto_1.randomUUID)()) => invoke(stock.putBackOperationId, { recordId: slip }, undefined, key);
    const key = (0, node_crypto_1.randomUUID)();
    const prepared = await putBack(key);
    const back = prepared.readBack?.recordId;
    strict_1.default.ok(back, 'the prepared return did not open its own record');
    strict_1.default.ok(prepared.trust);
    const retried = await putBack(key);
    strict_1.default.equal(retried.readBack?.recordId, back, 'retry opened a different return');
    strict_1.default.equal(retried.trust?.invocationId, prepared.trust.invocationId, 'retry recorded a second return draft');
    await strict_1.default.rejects(putBack(), { code: 'LINE_STOCK_DRAFT_REFUSED' }, 'drafted another return while one was waiting');
    const link = (id) => (0, storage_js_1.physicalNameFor)('column', id + '/target-record-id');
    const state = (0, storage_js_1.physicalNameFor)('column', stock.returnEntityId.replace(':entity.', ':derived_state_field.machine.'));
    const checkReturn = async (status) => {
        const rows = await f.pool.query(`SELECT record_id, ${state} AS state, ${link(returnLinks.host)} AS host, ${link(returnLinks.slip)} AS original
      FROM ${table(stock.returnEntityId)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3`, scope);
        strict_1.default.deepEqual(rows.rows, [
            {
                record_id: back,
                state: stock.returnEntityId.replace(':entity.', ':state.') + '_' + status,
                host: recordId,
                original: slip,
            },
        ], 'expected exactly one linked ' + status + ' return');
    };
    await checkReturn('ready');
    strict_1.default.equal(await onHand(), '3', 'return draft changed stock before confirmation');
    strict_1.default.deepEqual(await movements(), ['-17', '20'], 'return draft posted a movement');
    await planning?.returnReady();
    await invoke(stock.returnOperationId, { recordId: back }, back);
    await strict_1.default.rejects(putBack(), { code: 'LINE_STOCK_DRAFT_REFUSED' }, 'drafted another return for a returned slip');
    await checkReturn('returned');
    strict_1.default.equal(await onHand(), '20', 'confirmed return did not restore the opening balance');
    strict_1.default.deepEqual(await movements(), ['-17', '17', '20'], 'issue and return must net to zero beside the opening movement');
    const reversal = await f.pool.query(`SELECT i.quantity_delta=-17 AND r.quantity_delta=17 AND
            (i.item_id,i.location_id,i.base_unit_id,i.cost_object_entity_id,i.cost_object_record_id) =
            (r.item_id,r.location_id,r.base_unit_id,r.cost_object_entity_id,r.cost_object_record_id) AS mirrored
       FROM platform.inventory_movement_facts r JOIN platform.inventory_movement_facts i
         ON (i.tenant_id,i.environment_id,i.company_id,i.movement_id)=
            (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.company_id=$3
        AND r.effect='return' AND i.effect='issue' AND r.source_record_id=$4 AND i.source_record_id=$5`, [...scope, back, slip]);
    strict_1.default.deepEqual(reversal.rows, [{ mirrored: true }], 'return did not reverse the original movement');
}
