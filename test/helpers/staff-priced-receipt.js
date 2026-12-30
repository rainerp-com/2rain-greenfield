"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.staffStockCommands = staffStockCommands;
exports.staffPricedReceipt = staffPricedReceipt;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
async function staffStockCommands(f, handle) {
    const ns = 'northstar.app:';
    const { entry, operationGateway, operationMediation, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
    const invoke = async (local, input) => {
        const operationId = ns + 'operation.' + local;
        const result = await entry.run({}, (view) => {
            const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === operationId);
            strict_1.default.ok(operation, 'missing buying operation ' + local);
            return operationGateway.invoke(view, {
                operationId,
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                input,
                confirmationGrant: operation.confirmation === 'humanRequired'
                    ? operationMediation.issueConfirmationGrant(view, operationId, input)
                    : null,
            }, operationMediation.issueInvocation(view, 'UI'));
        });
        strict_1.default.equal(result.outcome, 'succeeded', local + ' ' + JSON.stringify(result));
    };
    const create = async (local, values, relations = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const qualify = (kind, fields) => Object.fromEntries(Object.entries(fields).map(([name, value]) => [
            ns + kind + '.' + local + '_' + name,
            value,
        ]));
        await invoke(local + '_create', {
            recordId,
            ...(['party', 'party_role', 'item'].includes(local)
                ? {}
                : { legalEntityId: f.company }),
            values: qualify('field', values),
            relations: qualify('relation', relations),
        });
        return recordId;
    };
    const confirm = async (local, action, recordId) => {
        const result = await entry.run({}, (view) => queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: ns + 'query.' + local + '_get',
            arguments: {
                recordId,
                [ns + 'parameter.' + local + '_get_legal_entity_scope']: f.company,
            },
        }));
        const record = result.records[0];
        strict_1.default.ok(record && record.recordId === recordId, 'missing ' + local);
        await invoke(local + '_' + action, {
            recordId,
            expectedRevision: record.revision,
        });
    };
    return { create, invoke, confirm };
}
// The owner uses the supplied buying operations on the activated release.
// The inspection connection only observes the resulting physical movement.
async function staffPricedReceipt(f, handle, item) {
    const ns = 'northstar.app:';
    const { create, confirm } = await staffStockCommands(f, handle);
    const supplier = await create('party', {
        number: 'S-01',
        name: 'Supplier A',
    });
    await create('party_role', {
        kind: ns + 'option.supplier',
        status: ns + 'option.active',
    }, { party: supplier });
    const quantity = '10';
    const rate = '2.5';
    const order = await create('purchase_order', {
        supplier_party_id: supplier,
        order_date: new Date().toISOString(),
        currency: 'CAD',
        receiving_location_id: f.locationId,
    });
    const orderLine = await create('purchase_order_line', {
        line_number: '1',
        item_id: item,
        ordered_quantity: quantity,
        unit_price: rate,
    }, { order });
    await confirm('purchase_order', 'release', order);
    const receipt = await create('goods_receipt', {
        state: ns + 'option.goods_receipt_state_draft',
        kind: ns + 'option.goods_receipt_kind_initial',
        effective_at: new Date().toISOString(),
        location_id: f.locationId,
        reason_code: 'RECEIVE',
        reason_narrative: 'Received in full at the agreed price',
    }, { order });
    const line = await create('goods_receipt_line', {
        line_number: '1',
        item_id: item,
        quantity,
        unit_id: 'EA',
        cost_status: ns + 'option.goods_receipt_line_cost_status_known',
        unit_cost: rate,
        currency: 'CAD',
    }, { receipt, order_line: orderLine });
    await confirm('goods_receipt', 'post', receipt);
    const column = (local) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.inventory_movement_' + local);
    const table = (0, storage_js_1.physicalNameFor)('table', ns + 'entity.inventory_movement');
    const movement = await f.pool.query(`SELECT record_id FROM north_star_module.${table}
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
        AND ${column('source_type')}='goodsReceipt' AND ${column('source_id')}=$4
        AND ${column('source_line')}=$5 AND ${column('item_id')}=$6
        AND ${column('location_id')}=$7 AND ${column('quantity_delta')}=10`, [
        f.realm.tenantId,
        f.realm.environmentId,
        f.company,
        receipt,
        line,
        item,
        f.locationId,
    ]);
    strict_1.default.equal(movement.rowCount, 1, 'expected one receipt movement of ten units');
    return movement.rows[0].record_id;
}
