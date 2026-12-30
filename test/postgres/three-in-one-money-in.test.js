"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-523 (estimate 259 s)
/**
 * MONEY-TO-BANK-1, customers' money: the configured company takes two
 * payments, banks them in one deposit and undoes it; two people then bank
 * them at the same moment and one is told so; a refund leaves the account
 * the owner picks. Straight-to-bank payments: `owner-clicks-bank-receipt`.
 * All by clicking. At the end undeposited funds is zero and
 * the bank holds exactly what came in less what went out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const three_in_one_money_js_1 = require("../helpers/three-in-one-money.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)("customers' money reaches the bank in one deposit, is undone and banked again, and a refund leaves the picked account", async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, page, mark } = shop;
        await (0, three_in_one_js_1.setUpCompany)(shop, [], true);
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_money_js_1.invoice)(o, 'Invoice one', '35');
        await (0, three_in_one_money_js_1.invoice)(o, 'Invoice two', '40');
        const today = (0, owner_clicks_journey_js_1.companyToday)();
        for (const [name, amount, against] of [
            ['Cheque 1', '35', 'Invoice one · INV-000001 · CAD 35.00'],
            ['Cheque 2', '40', 'Invoice two · INV-000002 · CAD 40.00'],
        ]) {
            await (0, three_in_one_js_1.money)(o, 'Customer payments', {
                name,
                customer: 'Customer A',
                amount,
            });
            await (0, three_in_one_js_1.issue)(o);
            await (0, three_in_one_js_1.applyTo)(o, against, amount + '.00');
        }
        mark('two payments received');
        // The two cheques wait, and the books agree.
        const cheques = [
            `RCPT-000001 · ${today} · CAD 35.00`,
            `RCPT-000002 · ${today} · CAD 40.00`,
        ];
        const waits = {
            says: 'Waiting to be banked: 2 payments, CAD 75.00. Undeposited funds in the books is the same.',
            offers: cheques,
        };
        strict_1.default.deepEqual(await (0, three_in_one_money_js_1.depositPage)(o, page), waits);
        const reviewed = await (0, three_in_one_money_js_1.depositPayments)(o, cheques, '75');
        strict_1.default.equal(reviewed['Bank account code'], three_in_one_money_js_1.BANK);
        strict_1.default.equal(reviewed['Deposit total you expect'], 'CAD 75.00');
        strict_1.default.deepEqual(await (0, three_in_one_money_js_1.depositPage)(o, page), {
            says: 'No payment is waiting to be banked, and undeposited funds is zero.',
            offers: [],
        }, 'a banked payment is still offered');
        mark('banked');
        const undone = await (0, three_in_one_money_js_1.voidDeposit)(o, page);
        strict_1.default.match(undone['Deposit journal entry number'] ?? '', /CAD 75\.00 leaves 1010 Bank and returns to undeposited funds; its 2 payments can be banked again/u);
        strict_1.default.deepEqual(await (0, three_in_one_money_js_1.depositPage)(o, page), waits);
        // Two people banked them again at the same moment: both reviewed, both
        // confirm. One deposit stands, the other person is told in words.
        const [beside, second] = await shop.unwatched(async () => {
            const tab = await page.context().newPage();
            tab.setDefaultTimeout(15000);
            const person = (0, owner_clicks_js_1.ownerClicks)(tab, f.realm.erpOrigin, f.realm.identityOrigin);
            await person.visit(o.address());
            await person.watch();
            shop.joins(person);
            return [tab, person];
        });
        strict_1.default.deepEqual(await (0, three_in_one_money_js_1.depositPage)(second, beside), waits);
        const both = [o, second];
        for (const one of both)
            await (0, three_in_one_money_js_1.reviewDepositOf)(one, cheques, '75');
        await Promise.all(both.map((one) => one.press('Confirm Deposit receipts')));
        const told = await Promise.all(both.map((one) => one.text()));
        strict_1.default.equal(told.filter((one) => one.includes('Deposit receipts: done')).length, 1, told.join('\n---\n'));
        strict_1.default.match(told.find((one) => !one.includes('Deposit receipts: done')), /A chosen payment no longer waits to be banked: .* This deposit was not posted\. Choose again from what still waits\./u, 'the second person is not told in words');
        mark('undone and banked again');
        // The first sale falls through: its money goes back from the bank.
        await (0, three_in_one_js_1.ownList)(o, 'Customer payments');
        await o.open('Cheque 1');
        await o.press('Show applied amounts');
        await o.press('Release');
        await o.press('Confirm release of an applied amount');
        await (0, three_in_one_js_1.ownList)(o, 'Customer invoices');
        await o.open('Invoice one');
        await (0, three_in_one_js_1.move)(o, 'Void');
        await (0, three_in_one_js_1.money)(o, 'Customer refunds', {
            name: 'Refund 1',
            customer: 'Customer A',
            amount: '35',
        });
        await o.press('Issue');
        await page.getByLabel('Cheque 1 · RCPT-000001', { exact: true }).check();
        await o.press('Review');
        strict_1.default.deepEqual(await (0, three_in_one_money_js_1.pickAccount)(o, page, three_in_one_money_js_1.BANK), [
            [three_in_one_money_js_1.BANK, '', '35.00'],
            ['1100 Accounts receivable', '35.00', ''],
        ]);
        mark('refunded from the bank');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1010', 'Bank', '40.00', '0.00'],
            ['4000', 'Revenue', '0.00', '40.00'],
        ]);
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        strict_1.default.deepEqual(Object.fromEntries(Object.entries(net).filter(([, amount]) => amount !== '0')), { cash: '4000', revenue: '-4000' });
    });
});
