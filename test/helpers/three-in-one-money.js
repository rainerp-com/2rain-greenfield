"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CASH_ON_HAND = exports.BANK = void 0;
exports.pickAccount = pickAccount;
exports.depositPage = depositPage;
exports.reviewDepositOf = reviewDepositOf;
exports.depositPayments = depositPayments;
exports.voidDeposit = voidDeposit;
exports.applyMore = applyMore;
exports.invoice = invoice;
/**
 * MONEY-TO-BANK-1: the clicks of money in the configured company, with both
 * cash accounts of the starter chart in use, so a person has to say which one
 * money leaves or enters.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const three_in_one_js_1 = require("./three-in-one.js");
exports.BANK = '1010 Bank';
exports.CASH_ON_HAND = '1000 Cash on hand';
/** The page after Issue asks for the account; pick one, then the review. */
async function pickAccount(o, page, account) {
    strict_1.default.match(await o.text(), /This company has more than one cash account\./u, 'the money moved without asking which account');
    strict_1.default.deepEqual((await page.locator('.choice-list label').allInnerTexts()).map((one) => one.trim()), [exports.CASH_ON_HAND, exports.BANK]);
    strict_1.default.equal(await page.locator('.choice-list input:checked').count(), 0, 'an account was chosen for the person');
    await page.getByLabel(account, { exact: true }).check();
    await o.press('Review');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    strict_1.default.match(await o.text(), /Issue complete\./u);
    return rows.map((row) => [row[0], row.at(-2), row.at(-1)]);
}
async function openCompany(o) {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
}
/** The deposit form: what it says waits, and each payment it offers. */
async function depositPage(o, page) {
    await openCompany(o);
    await o.press('Deposit receipts');
    await o.heading();
    return {
        says: (await page.locator('[data-task-offers-note]').innerText()).trim(),
        offers: (await page.locator('[data-task-offers] label').allInnerTexts()).map((one) => one.trim()),
    };
}
/** Tick, choose the account, type the slip's total and review. */
async function reviewDepositOf(o, payments, total) {
    for (const payment of payments)
        await o.tick(payment);
    await o.fill('Deposit date (YYYY-MM-DD)', (0, owner_clicks_journey_js_1.companyToday)());
    await o.fill('Bank account code', exports.BANK);
    await o.fill('Deposit total you expect', total);
    await o.press('Review Deposit receipts');
    return o.reviewed();
}
/** The same, confirmed. */
async function depositPayments(o, payments, total) {
    const reviewed = await reviewDepositOf(o, payments, total);
    await o.press('Confirm Deposit receipts');
    strict_1.default.match(await o.text(), /Deposit receipts: done/u);
    return reviewed;
}
/** Undo the one deposit that starts with `entry`, from the list offered. */
async function voidDeposit(o, page) {
    await openCompany(o);
    await o.press('Void deposit');
    await o.heading();
    const offered = (await page
        .locator('select')
        .filter({ hasText: 'Entry' })
        .locator('option')
        .allInnerTexts()).slice(1);
    strict_1.default.equal(offered.length, 1, 'one deposit can be undone');
    await o.fill('Deposit journal entry number', offered[0].trim());
    await o.fill('Void date (YYYY-MM-DD, on or after the deposit)', (0, owner_clicks_journey_js_1.companyToday)());
    await o.fill('Reason', 'Wrong slip');
    await o.press('Review Void deposit');
    const reviewed = await o.reviewed();
    await o.press('Confirm Void deposit');
    strict_1.default.match(await o.text(), /Void deposit: done/u);
    return reviewed;
}
/** Use a payment on one more bill; the page then shows all of it in use. */
async function applyMore(o, document, amount, appliedInAll) {
    await o.press('Show open balances');
    await o.fill('Document', document);
    await o.fill('Amount to apply (CAD)', amount);
    await o.press('Review payment');
    await o.press('Confirm payment application');
    strict_1.default.ok((await o.text()).includes(`Applied ${appliedInAll} CAD`));
}
/** A one-line customer invoice for Customer A, issued. */
async function invoice(o, name, amount) {
    await (0, three_in_one_js_1.ownList)(o, 'Customer invoices');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 item', 'Service');
    await o.fill('Line 1 amount', amount);
    await o.press('Save draft');
    await (0, three_in_one_js_1.issue)(o);
}
