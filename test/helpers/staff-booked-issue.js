"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.staffBookedIssue = staffBookedIssue;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
async function staffBookedIssue(f, handle, item, recordId, stock, books, split, 
// UI-GAPS-1: how the review names the item, location and demand record.
names = {
    item: 'Seal kit (PART-AX19)',
    location: 'North depot (NORTH)',
    record: 'Order 1',
}) {
    const { entry, operationGateway, operationMediation } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
    const invoke = async (request) => {
        const result = await entry.run({}, (view) => operationGateway.invoke(view, request, operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(result.outcome, 'succeeded', request.operationId + ' ' + JSON.stringify(result));
        return result;
    };
    const scope = [
        f.realm.tenantId,
        f.realm.environmentId,
        f.company,
        item,
        f.locationId,
    ];
    const table = (0, storage_js_1.physicalNameFor)('table', 'northstar.app:entity.posted_stock_balance');
    const field = (suffix) => (0, storage_js_1.physicalNameFor)('column', 'northstar.app:field.posted_stock_balance_' + suffix);
    const onHand = async (expected) => {
        const balance = await f.pool.query(`SELECT trim_scale(${field('posted_quantity')})::text AS quantity
       FROM north_star_module.${table}
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
         AND ${field('item_id')}=$4 AND ${field('location_id')}=$5`, scope);
        strict_1.default.deepEqual(balance.rows, [{ quantity: expected }], 'unexpected physical stock for the published plan');
    };
    // Put back names the confirmed slip, never a caller-provided quantity.
    const take = () => ({
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: stock.takeOperationId,
        input: { recordId },
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
    });
    const post = async (quantity, onHandBefore, original) => {
        const issue = !original;
        const stage = issue ? 'issue' : 'return';
        const draftRequest = original
            ? {
                ...take(),
                operationId: stock.putBackOperationId,
                input: { recordId: original.slip },
            }
            : take();
        const draft = await invoke(draftRequest);
        const slip = draft.readBack?.recordId;
        strict_1.default.ok(slip, 'the signed-in user could not open the prepared ' + stage);
        if (split && issue) {
            strict_1.default.equal((await invoke(draftRequest)).readBack?.recordId, slip, 'retry prepared a different batch');
            await strict_1.default.rejects(invoke(take()), {
                code: 'LINE_STOCK_DRAFT_REFUSED',
                message: /is waiting/u,
            });
            const lines = (0, storage_js_1.physicalNameFor)('table', stock.slipLineEntityId);
            const link = (name) => (0, storage_js_1.physicalNameFor)('column', name + '/target-record-id');
            const parent = link(stock.slipLineEntityId.replace(':entity.', ':relation.') + '_parent');
            const origin = await f.pool.query(`SELECT ${link(split.sourceLink)} AS original FROM north_star_module.${lines}
         WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND ${parent}=$4`, [...scope.slice(0, 3), slip]);
            strict_1.default.deepEqual(origin.rows, [{ original: split.lineId }], 'the batch must refer to its own order line');
        }
        const operationId = issue
            ? stock.issueOperationId
            : stock.returnOperationId;
        const prepare = () => entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, slip, f.company));
        if (!split) {
            await strict_1.default.rejects(prepare, { code: 'INVENTORY_STOCK_ACTION_NOT_ENABLED' }, 'publication alone enabled a journal');
            await books.enable(operationId);
        }
        const { review, grant } = await prepare();
        if (split && issue)
            strict_1.default.equal(review.rows[0]?.[2], String(quantity), quantity === 4
                ? 'the first issue must stop at the configured batch size'
                : 'the second issue must take only the outstanding quantity');
        const cents = quantity * 250;
        strict_1.default.deepEqual(review.rows, [
            [
                names.item,
                names.location,
                String(quantity),
                'EA',
                names.record,
                'complete',
                'CAD ' + (issue ? '-' : '') + (cents / 100).toFixed(2),
                '0/1',
            ],
        ], 'the signed-in review omitted the priced line or its demand record');
        strict_1.default.match(review.summary, issue
            ? /Debit cost of sales and credit inventory/u
            : /Restore inventory and reverse the original cost of sales/u, 'the signed-in review omitted the journal direction');
        await onHand(String(onHandBefore));
        await split?.check(0, onHandBefore - 4, onHandBefore);
        const request = {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            confirmationGrant: grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        };
        const posted = await invoke(request);
        strict_1.default.ok(posted.trust?.invocationId);
        strict_1.default.deepEqual((await invoke(request)).trust, posted.trust, 'retry created a second stock transaction');
        const delta = issue ? -quantity : quantity;
        const after = onHandBefore + delta;
        await onHand(String(after));
        await split?.check(0, after - 4, after);
        const movement = await f.pool.query(`SELECT movement_id FROM platform.inventory_movement_facts
       WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND item_id=$4 AND location_id=$5
         AND source_record_id=$6 AND cost_object_record_id=$7 AND operation_id=$8 AND quantity_delta=$9`, [...scope, slip, recordId, operationId, String(delta)]);
        strict_1.default.equal(movement.rowCount, 1, 'expected one movement linked to the published plan');
        const id = movement.rows[0].movement_id;
        await books.check(stage, id, split
            ? {
                amount: String(cents),
                balance: String(after * 250),
                ...(original ? { reverses: original.movement } : {}),
            }
            : undefined);
        return { slip, movement: id };
    };
    if (!split) {
        const full = await post(6, 10);
        await post(6, 4, full);
        return;
    }
    const first = await post(4, 10);
    await split.afterFirst();
    await split.check(0, 2, 6);
    const second = await post(2, 6);
    strict_1.default.notEqual(first.slip, second.slip);
    await strict_1.default.rejects(invoke(take()), {
        code: 'LINE_STOCK_DRAFT_REFUSED',
        message: 'Nothing on this record is left to take from stock.',
    }, 'a third batch would over-issue this order');
    await onHand('4');
    // Reverse the earlier issue first so a mirror cannot simply choose the latest.
    await post(4, 4, first);
    await post(2, 8, second);
}
