"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-492 (estimate 270 s)
/**
 * RETURN-PART-2, clicked by the signed-in owner alone: 7 are shipped and
 * billed; 2 come back to the shelf and are not sent again, 1 goes to a place
 * whose stock is not offered and is sent again from the shelf. Each part comes
 * back at the cost it went out at, not at the average of that day; the pages
 * say what is out, back and owed, and that nothing was credited; the value and
 * the books agree to the cent.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const put_back_clicks_js_1 = require("../helpers/put-back-clicks.js");
const ITEM = 'Seal kit';
const AGAIN = 'Send them again?';
const PLACE = 'Not to be offered again? Put them in (empty: back where they were taken from)';
(0, node_test_1.default)('ship 7: 2 come back to the shelf, 1 is set aside and sent again, and the books agree', async (t) => {
    await (0, put_back_clicks_js_1.withPutBackShop)(t, async ({ f, o, mark }) => {
        await (0, put_back_clicks_js_1.setUpCompany)(o);
        await (0, put_back_clicks_js_1.newHeldBackPlace)(o, 'Damaged bay');
        await (0, put_back_clicks_js_1.newItem)(o, 'PART-AX19', ITEM);
        await (0, put_back_clicks_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, put_back_clicks_js_1.newParty)(o, 'C-01', 'Customer A');
        // 9 for 30.00: a cost no cent divides.
        await (0, put_back_clicks_js_1.buy)(o, { name: 'Lot 1', item: ITEM, quantity: '9', cost: '3.3333' });
        mark('bought');
        const order = await (0, put_back_clicks_js_1.sell)(o, {
            name: 'Order 1',
            item: ITEM,
            quantity: '7',
            price: '5',
        });
        const { slip } = await (0, put_back_clicks_js_1.ship)(o, order, 'Order 1');
        await o.visit(order);
        await (0, put_back_clicks_js_1.task)(o, 'Bill lines');
        await (0, put_back_clicks_js_1.issueDraftInvoice)(o);
        mark('shipped and billed');
        const box = (left) => `Line 1 · ${ITEM} · ${left} EA still out`;
        // More than is out is refused in words, on the page that asks.
        await o.visit(slip);
        await o.press('Put back');
        await o.fill(box('7'), '8');
        await o.fill(AGAIN, 'No, they are no longer owed');
        await o.press('Review Put back');
        strict_1.default.match(await o.text(), /Only 7 is still out, not 8\./u);
        const shelf = await (0, put_back_clicks_js_1.putBack)(o, slip, {
            [box('7')]: '2',
            [AGAIN]: 'No, they are no longer owed',
        });
        strict_1.default.match(shelf.said, /Restore 2 of 7 and reverse CAD 6\.67 .*They are not sent again: they are no longer owed\. Nothing is credited: if they were billed, credit the customer separately\. “Bill lines” still bills each line as ordered, whatever came back\./u);
        const aside = await (0, put_back_clicks_js_1.putBack)(o, slip, {
            [box('5')]: '1',
            [AGAIN]: 'Yes, they are still owed',
            [PLACE]: 'Damaged bay',
        });
        strict_1.default.match(aside.said, /They go to Damaged bay[^,]*, whose stock is not offered\. They are owed again until they are sent\./u);
        mark('two came back, one set aside');
        await o.visit(slip);
        strict_1.default.deepEqual((await o.table('Taken with this slip and still out')).rows, [[`Line 1 · ${ITEM}`, 'EA', '7', '3', '2', '4']]);
        await o.visit(order);
        strict_1.default.deepEqual((await o.table('Order lines taken and still owed')).rows, [
            [`Line 1 · ${ITEM}`, 'EA', '7', '7', '3', '2', '1'],
        ]);
        strict_1.default.match(await o.text(), /Line 1 is on a bill, and goods of it came back\. Nothing was credited: credit the customer separately\./u);
        // 2 never left, 2 came back; the damaged one is on hand and not offered.
        const before = await (0, put_back_clicks_js_1.stockOf)(o, ITEM);
        strict_1.default.deepEqual([before.onHand, before.owed, before.available], ['5', '1', '4'], 'damaged goods are offered for sale, or the order owes too much');
        const again = await (0, put_back_clicks_js_1.ship)(o, order, 'Order 1');
        strict_1.default.equal(again.rows.length, 1);
        strict_1.default.equal(again.rows[0]?.[2], '1', 'not exactly the one sent again');
        await o.visit(order);
        strict_1.default.deepEqual((await o.table('Order lines taken and still owed')).rows, [
            [`Line 1 · ${ITEM}`, 'EA', '7', '8', '3', '2', '0'],
        ]);
        mark('one sent again');
        // 9 in for 30.00, 7 out at 23.33, 2 and 1 back at 6.67 and 3.33, 1 out.
        strict_1.default.deepEqual(await (0, put_back_clicks_js_1.stockOf)(o, ITEM), {
            onHand: '4',
            owed: '0',
            available: '3',
            value: 'CAD 13.34',
        });
        strict_1.default.deepEqual(await (0, put_back_clicks_js_1.trialBalance)(o), [
            ['1100', 'Accounts receivable', '35.00', '0.00'],
            ['1200', 'Inventory', '13.34', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '30.00'],
            ['4000', 'Revenue', '0.00', '35.00'],
            ['5000', 'Cost of sales', '16.66', '0.00'],
        ]);
        strict_1.default.deepEqual((await (0, owner_clicks_journey_js_1.stockMovements)(f)).map((m) => [m.quantity, m.value]), [
            ['9', '30'],
            ['-7', '-23.33'],
            ['2', '6.67'],
            ['1', '3.33'],
            ['-1', '-3.33'],
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-3000',
            cost_of_sales: '1666',
            inventory_asset: '1334',
            receivable: '3500',
            revenue: '-3500',
        });
        // JOIN (CREDIT-PART-1): the order page offers its credit note here, filled
        // with the invoice, its line and the 2 that came back for good.
        mark('books and stock agree');
        // An order that is not billed yet: the page says what "Bill lines" does.
        const unbilled = await (0, put_back_clicks_js_1.sell)(o, {
            name: 'Order 2',
            item: ITEM,
            quantity: '1',
            price: '5',
        });
        const second = await (0, put_back_clicks_js_1.ship)(o, unbilled, 'Order 2');
        const kept = await (0, put_back_clicks_js_1.putBack)(o, second.slip, {
            [box('1')]: '1',
            [AGAIN]: 'No, they are no longer owed',
        });
        strict_1.default.match(kept.said, /“Bill lines” still bills each line as ordered/u);
        await o.visit(unbilled);
        strict_1.default.match(await o.text(), /“Bill lines” still bills each line as ordered, whatever came back\. If less is to be billed, change the line before billing, or credit the rest afterwards\./u, 'the page is silent about goods that came back and will be billed');
        mark('an order not billed yet');
    });
});
