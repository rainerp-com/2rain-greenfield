"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-805 (estimate 150 s)
/**
 * APPROVED-AMOUNT-1 on the purchase order the application once had, whose
 * total the server works out: closed short it stays inside what was approved,
 * and nothing else moves it. It goes with the code that still knows that order.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const approved_amount_design_js_1 = require("../helpers/approved-amount-design.js");
const approved_amount_world_js_1 = require("../helpers/approved-amount-world.js");
const ITEM = '71000000-0000-4000-8000-000000000011';
(0, node_test_1.default)('the approved total of an order of the application’s own', { timeout: 1_200_000 }, async (t) => {
    await (0, approved_amount_world_js_1.withApprovedAmounts)('approved-amount-order', async (company) => {
        const { at, press, approve, world } = company;
        /** An order of one line, approved and released. */
        const released = async (quantity, price) => {
            const made = await world.create(approved_amount_design_js_1.PO, {
                supplier_party_id: '71000000-0000-4000-8000-000000000001',
                order_date: '2026-01-01T00:00:00.000Z',
                expected_date: null,
                currency: 'CAD',
                supplier_reference: 'Offer 12',
                notes: null,
            });
            const line = await world.create(`${approved_amount_design_js_1.PO}_line`, {
                line_number: '1',
                item_id: ITEM,
                ordered_quantity: quantity,
                unit_price: price,
            }, { order: made.recordId });
            await approve(`${approved_amount_design_js_1.PO}_release`, approved_amount_design_js_1.PO, made.recordId);
            return { order: made.recordId, line: line.recordId };
        };
        const amend = (line, quantity) => press(`${approved_amount_design_js_1.PO}_line_apply_amendment`, `${approved_amount_design_js_1.PO}_line`, line, {
            ordered_quantity: quantity,
        });
        const deliver = (order) => press(`custom_${approved_amount_design_js_1.PO}_order_generate`, approved_amount_design_js_1.PO, order);
        const changedSince = async (order) => (await company.history(approved_amount_design_js_1.PO, order)).find((one) => one.amountNow)
            ?.amountNow?.amount;
        await t.test('an order closed short, 900.00 to 540.00, is inside what was approved', async () => {
            const { order, line } = await released('10', '90');
            await company.receive(order, line, ITEM, '6');
            strict_1.default.equal(await company.closeRest(line), 'succeeded');
            strict_1.default.equal(Number(await at(`${approved_amount_design_js_1.PO}_line`, line, 'ordered_quantity')), 6);
            strict_1.default.equal(await changedSince(order), undefined, 'APPROVED-AMOUNT-1 closed short: the page asks for an approval of 540.00 again');
            strict_1.default.equal(await deliver(order), 'succeeded', 'APPROVED-AMOUNT-1 closed short: 540.00 of an approved 900.00 could not be used');
            // The approval stands: 8 is another amount, 10 is what was approved.
            strict_1.default.match(await amend(line, '8'), new RegExp(`^${approved_amount_design_js_1.KEPT}`, 'u'), 'APPROVED-AMOUNT-1 after closing: 720.00 was saved on an approval of 900.00');
            strict_1.default.equal(await amend(line, '10'), 'succeeded');
        });
        await t.test('an order at 900.01, or at 540.00 in another currency, is not', async () => {
            const over = await released('1', '900');
            strict_1.default.equal(await deliver(over.order), 'succeeded');
            await company.before(`${approved_amount_design_js_1.PO}_line`, over.line, 'unit_price', '900.01');
            strict_1.default.equal(Number(await changedSince(over.order)), 900.01);
            strict_1.default.match(await deliver(over.order), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 900\\.00 by Lea Lead, now 900\\.01\\. Nothing was made`, 'u'), 'APPROVED-AMOUNT-1 bound: 900.01 passed for an approved 900.00');
            const abroad = await released('1', '900');
            await company.before(`${approved_amount_design_js_1.PO}_line`, abroad.line, 'unit_price', '540');
            strict_1.default.equal(await deliver(abroad.order), 'succeeded');
            await company.before(approved_amount_design_js_1.PO, abroad.order, 'currency', 'USD');
            strict_1.default.match(await deliver(abroad.order), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 900\\.00`, 'u'), 'APPROVED-AMOUNT-1 currency: 540.00 USD passed for an approved 900.00 CAD');
        });
        await t.test('a released purchase order: whoever may amend a line does not move its total', async () => {
            const { order, line } = await released('1', '900');
            strict_1.default.match(await amend(line, '2'), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 900\\.00 by Lea Lead\\. No action of this record takes the approval back, so its amount stays\\.`, 'u'), 'APPROVED-AMOUNT-1 order: 900.00 became 1,800.00 by an amendment');
            strict_1.default.equal(Number(await at(`${approved_amount_design_js_1.PO}_line`, line, 'ordered_quantity')), 1);
            strict_1.default.equal(await deliver(order), 'succeeded');
        });
    });
});
