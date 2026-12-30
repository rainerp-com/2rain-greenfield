"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-126 (estimate 510 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_contract_js_1 = require("../helpers/owner-clicks-contract.js");
const owner_clicks_deposit_js_1 = require("../helpers/owner-clicks-deposit.js");
// BOOKED-STAGES-1, the deposit: money held for a contracted record is said on
// it and before it is closed, and once released it is the customer's credit
// again, by the owner alone in a blank company. The receipt's form needs an
// invoice type, which the day price makes. That such a credit pays an invoice
// and the rest is paid back is owner-clicks-deposit.test.ts. What is done by a
// fixture: test/helpers/owner-clicks-contract.ts.
(0, node_test_1.default)('an owner alone holds a deposit for a contracted record and releases it before closing', owner_clicks_contract_js_1.JOURNEY_LIMIT, async (t) => {
    await (0, owner_clicks_contract_js_1.visitCompany)(t, {
        designs: [
            owner_clicks_contract_js_1.VISIT_MONEY_DESIGN,
            owner_clicks_contract_js_1.VISIT_DAILY_RULE,
            owner_clicks_contract_js_1.RECEIPT_DESIGN,
            { ...owner_clicks_deposit_js_1.HOLD_DESIGN, ...owner_clicks_contract_js_1.VISIT_HOLD },
        ],
    }, async ({ f, o, page, mark }) => {
        await (0, owner_clicks_contract_js_1.clickBooks)(o);
        await (0, owner_clicks_contract_js_1.clickCustomer)(o);
        const { approve, open } = (0, owner_clicks_contract_js_1.visitClicks)(o);
        await (0, owner_clicks_contract_js_1.clickQuote)(o);
        await approve('Alone here; price checked');
        await (0, owner_clicks_contract_js_1.clickMove)(o, 'Contract');
        mark('books and one contracted record');
        // ---- The deposit comes in and is held for the visit.
        const money = await (0, owner_clicks_deposit_js_1.clickMoney)(o, 'Customer receipt', 'Money received', '300');
        await o.press('Issue');
        await (0, owner_clicks_deposit_js_1.confirmIssue)(o);
        const credit = 'Money received · RC-000001';
        const hold = await (0, owner_clicks_deposit_js_1.clickMoney)(o, 'Held money', 'Held for the visit', '300', owner_clicks_contract_js_1.VISIT);
        await (0, owner_clicks_deposit_js_1.chooseCredit)(o, page, credit);
        await (0, owner_clicks_deposit_js_1.confirmIssue)(o);
        const RECEIVED = ['1050', 'Undeposited funds', '300.00', '0.00'];
        strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), [
            RECEIVED,
            ['2500', 'Other current liabilities', '0.00', '300.00'],
        ]);
        await open();
        strict_1.default.match(await o.text(), /CAD 300\.00 still held for this record and owed back\./u);
        await o.press('Close');
        strict_1.default.match(await o.text(), /Still booked as held for this record and owed back: CAD 300\.00\./u, 'closing does not say what is still held');
        mark('deposit held');
        // ---- Released and its hold voided: the customer's own credit again.
        await o.home();
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show held amounts');
        await o.press('Release');
        await o.press('Confirm release of an applied amount');
        await o.sidebar('Held money');
        await o.open('Held for the visit');
        await o.pressVoid('Entered by mistake');
        await o.press('Confirm Void');
        strict_1.default.match(await o.text(), /Void complete\./u, 'the deposit is still on the books: its hold was not voided');
        await open();
        strict_1.default.match(await o.text(), /Nothing is held for this record now\./u, 'the visit still shows a deposit');
        await (0, owner_clicks_contract_js_1.clickMove)(o, 'Close');
        mark('deposit released, closed');
        // ---- The books on the page (it says "Balanced"), then storage.
        strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), [RECEIVED, ['1100', 'Accounts receivable', '0.00', '300.00']], 'the deposit is still on the books');
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            other_current_liability: '0',
            receivable: '-30000',
            undeposited_funds: '30000',
        });
        strict_1.default.deepEqual([
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_customer_receipt', money),
            await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_held_money', hold),
        ], [
            { state: 'open', number: 'RC-000001', balance: '300' },
            { state: 'void', number: 'HM-000001', balance: '0' },
        ]);
    });
});
