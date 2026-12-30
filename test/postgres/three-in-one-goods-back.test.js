"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-376 (estimate 318 s)
/**
 * THREE-IN-ONE-1, goods back: in its own copy of the configured company, a
 * shipment that was invoiced and paid comes back whole, at the cost it left
 * at, and its money goes back. The owner presses every step.
 */
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_distribution_js_1 = require("../helpers/owner-clicks-distribution.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ITEM = 'Seal kit';
(0, node_test_1.default)('a shipment comes back at what it left at and its money goes back', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, page, mark } = shop;
        await (0, three_in_one_js_1.setUpCompany)(shop, ['sale', 'saleBack']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: ITEM });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_js_1.buy)(o, { name: 'Lot 1', item: ITEM, quantity: '9', cost: '2.5' });
        const order = await (0, three_in_one_js_1.sell)(o, {
            name: 'Order 1',
            item: ITEM,
            quantity: '7',
            price: '5',
        });
        const slip = await (0, three_in_one_js_1.shipWhole)(o, order);
        // A dearer lot after it: the average cost is no longer 2.50.
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 2',
            item: ITEM,
            quantity: '2',
            cost: '3.1',
            receivedAt: () => (0, owner_clicks_distribution_js_1.minuteAfter)(Date.now()),
        });
        // Typed: "Bill lines" names neither the invoice nor its line, and a credit
        // is pointed at both by name (gap found by BATCH-256).
        const invoice = await (0, three_in_one_js_1.billShipment)(o, 'Order 1, whole', '35', 'Kits of Order 1');
        const payment = await (0, three_in_one_js_1.money)(o, 'Customer payments', {
            name: 'Transfer 1',
            customer: 'Customer A',
            amount: '35',
        });
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, `Order 1, whole · ${invoice.number} · CAD 35.00`, '35.00');
        mark('bought, shipped, billed and paid');
        await (0, three_in_one_js_1.takeBack)(o, slip, 'CAD 17.50');
        // Gap D4: what came back counts as owed to the customer again until a
        // person closes the order.
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, ITEM)).owed, '7');
        await o.visit(order);
        await (0, three_in_one_js_1.move)(o, 'Close');
        // CREDIT-PART-1: the invoice line is credited, not the payment undone and
        // the invoice voided (`three-in-one-together` still does that). The invoice
        // is paid, so the credit is the customer's, and it is paid back from it.
        // PLACE FOR RETURN-PART-1 slice 3: a confirmed return offers this credit
        // with its lines and amounts filled in; here they are typed.
        await (0, three_in_one_js_1.ownList)(o, 'Credit notes');
        await o.press('New');
        await o.fill('Name', 'Kits back');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.choose('Invoice', 'whole', 'Order 1, whole');
        await o.fill('Line 1 item', ITEM);
        await o.fill('Line 1 amount', '35');
        await o.choose('Line 1 invoice line', 'Kits', (0, owner_clicks_js_1.lineOf)('Kits of Order 1'));
        await o.press('Save draft');
        const credit = o.record();
        strict_1.default.deepEqual((await (0, three_in_one_js_1.issue)(o)).rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
            ['1100 Accounts receivable', '', '35.00'],
            ['4000 Revenue', '35.00', ''],
        ], 'the credit does not reverse the accounts of the invoice');
        const refund = await (0, three_in_one_js_1.money)(o, 'Credit refunds', {
            name: 'Refund 1',
            customer: 'Customer A',
            amount: '35',
        });
        await (0, three_in_one_js_1.issueFrom)(o, page, 'Kits back · CN-000001');
        mark('returned and refunded');
        // 11 on hand: 9 at 2.50 and 2 at 3.10.
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, ITEM), {
            onHand: '11',
            owed: '0',
            value: 'CAD 28.70',
        });
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1010', 'Bank', '0.00', '35.00'],
            ['1050', 'Undeposited funds', '35.00', '0.00'],
            ['1200', 'Inventory', '28.70', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '28.70'],
        ]);
        strict_1.default.deepEqual((await (0, owner_clicks_journey_js_1.stockMovements)(f)).map((one) => [one.quantity, one.value]), [
            ['9', '22.5'],
            ['-7', '-17.5'],
            ['2', '6.2'],
            ['7', '17.5'],
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-2870',
            cash: '-3500',
            cost_of_sales: '0',
            inventory_asset: '2870',
            receivable: '0',
            revenue: '0',
            undeposited_funds: '3500',
        });
        strict_1.default.deepEqual([
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.invoice, invoice.record),
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.payment, payment),
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.credit, credit),
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.creditRefund, refund),
        ], [
            { state: 'settled', number: 'INV-000001', balance: '0' },
            { state: 'settled', number: 'RCPT-000001', balance: '0' },
            { state: 'settled', number: 'CN-000001', balance: '0' },
            { state: 'settled', number: 'CRF-000001', balance: '0' },
        ]);
        mark('books and stock agree');
    });
});
