"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-548 (estimate 233 s)
/**
 * RETURN-CREDIT-1, clicked by the signed-in owner alone: 7 are sold at 36.00
 * each and billed, 2 come back, and the button on the return makes the credit
 * note, filled in: 2 for 72.00. Nothing is credited until the owner issues it.
 * Then the customer owes 252.00 - 72.00 = 180.00, on the page and in the books.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_starter_js_1 = require("../helpers/owner-clicks-starter.js");
const put_back_clicks_js_1 = require("../helpers/put-back-clicks.js");
const ITEM = 'Seal kit';
const LABEL = 'Draft a credit for what came back';
(0, node_test_1.default)('sell 7, bill, 2 come back, draft the credit, issue it: the customer owes the right amount', async (t) => {
    await (0, put_back_clicks_js_1.withPutBackShop)(t, async ({ f, o, mark }) => {
        await (0, put_back_clicks_js_1.setUpCompany)(o);
        await (0, put_back_clicks_js_1.newItem)(o, 'PART-AX19', ITEM);
        await (0, put_back_clicks_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, put_back_clicks_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, put_back_clicks_js_1.buy)(o, { name: 'Lot 1', item: ITEM, quantity: '7', cost: '10' });
        const order = await (0, put_back_clicks_js_1.sell)(o, {
            name: 'Order 1',
            item: ITEM,
            quantity: '7',
            price: '36',
        });
        const { slip } = await (0, put_back_clicks_js_1.ship)(o, order, 'Order 1');
        await o.visit(order);
        strict_1.default.ok(!(await o.text()).includes(LABEL), 'a credit is offered before anything came back');
        await o.press('Bill lines');
        await o.press('Review Bill lines');
        await o.press('Confirm Bill lines');
        await (0, put_back_clicks_js_1.issueDraftInvoice)(o);
        mark('sold, shipped and billed');
        await (0, put_back_clicks_js_1.putBack)(o, slip, {
            [`Line 1 · ${ITEM} · 7 EA still out`]: '2',
            'Send them again?': 'No, they are no longer owed',
        });
        // The confirmed return is on screen; its page has the button.
        const back = o.address();
        strict_1.default.match(await o.text(), /Credit for what came back.*Nothing is credited until a person issues it\..*This covers everything that came back of Order 1\./u);
        mark('two came back');
        await o.press(LABEL);
        await o.press('Review ' + LABEL);
        const reviewed = await o.text();
        strict_1.default.match(reviewed, /Confirm makes one draft credit note, for INV-0*1\. Nothing is issued, refunded or used\./u);
        strict_1.default.match(reviewed, /2 EA of Seal kit came back/u);
        strict_1.default.match(reviewed, /CAD 72\.00/u);
        const before = await (0, from_blank_journey_js_1.netByRole)(f);
        await o.press('Confirm ' + LABEL);
        strict_1.default.match(await o.text(), /Made a draft credit note for INV-0*1 \(CAD 72\.00\)\. Read it, then issue it\./u);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), before, 'the draft posted something');
        mark('drafted');
        // Asked again, the page names the open draft and has no button.
        for (const page of [back, order]) {
            await o.visit(page);
            const text = await o.text();
            strict_1.default.match(text, /INV-0*1 has an open draft credit already: “Goods back on Order 1”/u);
            strict_1.default.ok(!text.includes('makes the credit note as a draft'));
        }
        await (0, owner_clicks_starter_js_1.ownList)(o, put_back_clicks_js_1.CREDIT_NOTES);
        await o.openRow('Goods back on Order 1', 'Draft');
        await (0, put_back_clicks_js_1.move)(o, 'Issue');
        await o.visit(order);
        strict_1.default.match(await o.text(), /Line 1: 2 of 2 that came back are on a credit note already\./u);
        mark('issued');
        strict_1.default.deepEqual(await (0, put_back_clicks_js_1.trialBalance)(o), [
            ['1100', 'Accounts receivable', '180.00', '0.00'],
            ['1200', 'Inventory', '20.00', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '70.00'],
            ['4000', 'Revenue', '0.00', '180.00'],
            ['5000', 'Cost of sales', '50.00', '0.00'],
        ]);
        await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer invoices');
        await o.openRow('Customer A', 'Partially settled');
        strict_1.default.match(await o.text(), /180\.00/u);
        mark('the customer owes 180.00');
    }, { credit: true });
});
