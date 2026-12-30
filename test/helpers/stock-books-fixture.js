"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stockReceipts = stockReceipts;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
/** Purchase orders and confirmed goods receipts in a stock-document world (INV-BOOKS-RECEIVE). */
function stockReceipts(w, supplier) {
    const { world, ns, item, location, runtime, manager } = w;
    const postOperation = `${ns}operation.goods_receipt_post`;
    const createIn = async (company, local, values, relations = {}) => {
        const result = await world.invoke(local + '_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [`${ns}field.${local}_${k}`, v])),
            relations: Object.fromEntries(Object.entries(relations).map(([k, v]) => [
                `${ns}relation.${local}_${k}`,
                v,
            ])),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    const header = (company, order, kind, effectiveAt, supersedes) => createIn(company, 'goods_receipt', {
        state: `${ns}option.goods_receipt_state_draft`,
        kind: `${ns}option.goods_receipt_kind_${kind}`,
        effective_at: effectiveAt,
        location_id: location,
        reason_code: kind === 'initial' ? 'RECEIVE' : 'REVERSE',
        reason_narrative: 'Stock into the books',
    }, supersedes ? { order, supersedes } : { order });
    const receiptLine = (company, receipt, orderLine, index, line, reversal) => createIn(company, 'goods_receipt_line', {
        line_number: String(index + 1),
        item_id: item,
        quantity: line.quantity,
        unit_id: 'EA',
        cost_status: `${ns}option.goods_receipt_line_cost_status_${line.unitCost === null ? 'absent' : 'known'}`,
        unit_cost: line.unitCost,
        currency: line.unitCost === null ? null : (line.currency ?? 'CAD'),
        reversal_of_movement_id: reversal,
        ...(line.number !== undefined && { tracking_number: line.number }),
    }, { receipt, order_line: orderLine });
    /** A released order and a draft receipt, one order line per receipt line. */
    const draft = async (lines, company, effectiveAt = new Date().toISOString()) => {
        const order = await createIn(company, 'purchase_order', {
            supplier_party_id: supplier,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
            freight_amount: '0',
            other_fee_amount: '0',
        });
        const orderLines = [];
        for (const [index, line] of lines.entries())
            orderLines.push((await createIn(company, 'purchase_order_line', {
                line_number: String(index + 1),
                item_id: item,
                ordered_quantity: line.quantity,
                unit_price: '1',
            }, { order: order.recordId })).recordId);
        const released = await world.invoke('purchase_order_release', {
            recordId: order.recordId,
            expectedRevision: order.revision,
        });
        strict_1.default.equal(released.outcome, 'succeeded', JSON.stringify(released));
        const receipt = await header(company, order.recordId, 'initial', effectiveAt);
        const receiptLines = [];
        for (const [index, line] of lines.entries())
            receiptLines.push((await receiptLine(company, receipt.recordId, orderLines[index], index, line, null)).recordId);
        return {
            receiptLines,
            order: order.recordId,
            receipt: receipt.recordId,
            orderLines,
            input: { recordId: receipt.recordId, expectedRevision: receipt.revision },
        };
    };
    /** A draft reversal of chosen original movements at chosen (negative) quantities. */
    const reversal = async (original, lines, company, kind = 'reversal', effectiveAt = new Date().toISOString()) => {
        const receipt = await header(company, original.order, kind, effectiveAt, original.receipt);
        for (const [index, line] of lines.entries())
            await receiptLine(company, receipt.recordId, original.orderLines[line.orderLine], index, { quantity: line.quantity, unitCost: null }, line.movement);
        return { recordId: receipt.recordId, expectedRevision: receipt.revision };
    };
    /** A draft return to the supplier of chosen original movements, at their
     * cost. The quantity is what goes back; the line states it as a minus. */
    const supplierReturn = async (original, lines, company, effectiveAt = new Date().toISOString()) => {
        const receipt = await header(company, original.order, 'supplier_return', effectiveAt, original.receipt);
        for (const [index, line] of lines.entries())
            await receiptLine(company, receipt.recordId, original.orderLines[line.orderLine], index, { ...line, quantity: `-${line.quantity}` }, line.movement);
        return { recordId: receipt.recordId, expectedRevision: receipt.revision };
    };
    const submit = (input, key = (0, node_crypto_1.randomUUID)()) => world.invoke('goods_receipt_post', input, { idempotencyKey: key });
    /** One confirmation token, issued once, for a person who sends it more than once. */
    const confirm = (input) => runtime.entry.run(manager, (view) => runtime.operationMediation.issueConfirmationGrant(view, postOperation, input));
    const submitConfirmed = (input, grant, key = (0, node_crypto_1.randomUUID)()) => runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: postOperation,
        input,
        idempotencyKey: key,
        confirmationGrant: grant,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    /** A draft line's cost, edited before posting (a line edit leaves the header revision). */
    const editLineCost = async (line, unitCost) => {
        const edited = await world.invoke('goods_receipt_line_update', {
            recordId: line,
            expectedRevision: 1,
            patch: { [`${ns}field.goods_receipt_line_unit_cost`]: unitCost },
        });
        strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
    };
    /** Draft, confirm and post; the posting result. */
    const receive = async (lines, company, effectiveAt) => {
        const drafted = await draft(lines, company, effectiveAt);
        const result = await submit(drafted.input);
        return { ...drafted, result };
    };
    return {
        draft,
        reversal,
        supplierReturn,
        submit,
        receive,
        confirm,
        submitConfirmed,
        editLineCost,
    };
}
