"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-309 (estimate 359 s)
/**
 * THREE-IN-ONE-1, distribution: a copy of the configured company (sales,
 * repair and rental in one application, owner-built record types only) buys
 * at cost, ships an order in two parts, invoices each and is paid for one.
 * The owner presses every step on the signed-in staff pages. At the end the
 * pages, the ledger and the stored movements agree to the cent. Goods coming
 * back are in `three-in-one-goods-back`.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const line_account_beside_js_1 = require("../helpers/line-account-beside.js");
const owner_clicks_distribution_js_1 = require("../helpers/owner-clicks-distribution.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ITEM = 'Seal kit';
(0, node_test_1.default)('one configured company buys, ships in parts, invoices and collects', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        await (0, three_in_one_js_1.setUpCompany)(shop, ['sale']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: ITEM });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        mark('company, item and parties');
        // Seven at CAD 2.50; ten are ordered.
        const first = await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: ITEM,
            quantity: '7',
            cost: '2.5',
        });
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, ITEM), {
            onHand: '7',
            owed: '0',
            value: 'CAD 17.50',
        });
        await (0, three_in_one_js_1.ownList)(o, 'Sales orders');
        await o.press('New');
        await o.fill('Name', 'Order 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 description', 'Seal kits');
        await o.fill('Line 1 ordered', '10');
        await o.fill('Line 1 unit price', '5');
        await o.fill('Line 1 amount', '50');
        await o.choose('Line 1 product', 'Seal', ITEM);
        await o.press('Save draft');
        await (0, three_in_one_js_1.move)(o, 'Open');
        const orderId = o.record();
        // QUANTITY-1: the page a person reads beside the line's one account.
        const beside = async (bill) => {
            const [account] = await (0, line_account_beside_js_1.accountsInCompany)(f, `northstar.app:entity.${three_in_one_setup_js_1.TYPES.order}`, orderId);
            await (0, three_in_one_js_1.ownList)(o, 'Sales orders');
            await o.open('Order 1');
            const [row] = (await o.table('Order lines taken and still owed')).rows;
            strict_1.default.deepEqual(row.slice(2), [
                account.asked.quantity,
                account.taken.quantity,
                account.putBack.quantity,
                account.toTake.quantity,
            ]);
            // A typed bill names no line; one "Bill lines" made bills it whole.
            strict_1.default.equal(account.toBill.quantity, bill);
            strict_1.default.equal(account.billed.quantity === null && account.billed.why, bill === null ? 'billedWhole' : false);
        };
        await beside('0');
        mark('bought and ordered');
        // Ship the seven that are there, then the rest from a dearer lot.
        const part = await ship(shop, '7', 'CAD -17.50');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, ITEM), {
            onHand: '0',
            owed: '3',
            value: '0.00',
        });
        const { record: billOne } = await (0, three_in_one_js_1.billShipment)(o, 'Order 1, first shipment', '35', ITEM + ' to be returned');
        await beside('7');
        const shippedAt = Date.now();
        const second = await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 2',
            item: ITEM,
            quantity: '5',
            cost: '3.1',
            receivedAt: () => (0, owner_clicks_distribution_js_1.minuteAfter)(shippedAt),
        });
        const rest = await ship(shop, '3', 'CAD -9.30');
        const { record: billTwo } = await (0, three_in_one_js_1.billShipment)(o, 'Order 1, second shipment', '15', ITEM);
        await beside('10');
        mark('shipped in two parts and invoiced');
        const payment = await (0, three_in_one_js_1.money)(o, 'Customer payments', {
            name: 'Transfer 1',
            customer: 'Customer A',
            amount: '35',
        });
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, 'Order 1, first shipment · INV-000001 · CAD 35.00', '35.00');
        mark('paid');
        // The books: 2 on hand at 3.10; one invoice of 15 is unpaid.
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, ITEM), {
            onHand: '2',
            owed: '0',
            value: 'CAD 6.20',
        });
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1050', 'Undeposited funds', '35.00', '0.00'],
            ['1100', 'Accounts receivable', '15.00', '0.00'],
            ['1200', 'Inventory', '6.20', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '33.00'],
            ['4000', 'Revenue', '0.00', '50.00'],
            ['5000', 'Cost of sales', '26.80', '0.00'],
        ]);
        strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [
            { record: first, quantity: '7', value: '17.5' },
            { record: part, quantity: '-7', value: '-17.5' },
            { record: second, quantity: '5', value: '15.5' },
            { record: rest, quantity: '-3', value: '-9.3' },
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-3300',
            cost_of_sales: '2680',
            inventory_asset: '620',
            receivable: '1500',
            revenue: '-5000',
            undeposited_funds: '3500',
        });
        strict_1.default.deepEqual([
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.invoice, billOne),
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.invoice, billTwo),
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.payment, payment),
        ], [
            { state: 'settled', number: 'INV-000001', balance: '0' },
            { state: 'open', number: 'INV-000002', balance: '15' },
            { state: 'settled', number: 'RCPT-000001', balance: '0' },
        ]);
        mark('books and stock agree');
        // Gap D3: a typed invoice is not tied to its shipment, so "Bill lines"
        // still drafts the whole order again: CAD 50 on top of the CAD 50 billed.
        // BILL-TAKEN-1 changes this; then this block says what happens instead.
        await (0, three_in_one_js_1.ownList)(o, 'Sales orders');
        await o.open('Order 1');
        await (0, three_in_one_js_1.task)(o, 'Bill lines');
        const again = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        strict_1.default.equal(again.rows[0].at(-2), '50.00');
        strict_1.default.equal((await (0, from_blank_journey_js_1.netByRole)(f)).revenue, '-10000');
        await beside(null);
        mark('billed twice');
    });
});
/** A slip for `quantity` of what the order still needs, then confirmed. */
async function ship({ o }, quantity, value) {
    await (0, three_in_one_js_1.ownList)(o, 'Sales orders');
    await o.open('Order 1');
    const left = (await o.table('Order lines taken and still owed')).rows[0].at(-1);
    await (0, three_in_one_js_1.task)(o, 'Take order lines from stock', {
        [`Line 1 · ${ITEM} · ${left} EA left to take`]: quantity,
    });
    await o.openRow('Order 1/', 'Ready');
    const slip = o.record();
    await o.press('Take from stock');
    const [row] = (await o.preview()).rows;
    strict_1.default.deepEqual([row?.[2], row?.at(-2)], [quantity, value]);
    await o.press('Confirm Take from stock');
    strict_1.default.match(await o.text(), /Take from stock complete\./u);
    return slip;
}
