"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.legs = exports.REFUND_DESIGN = exports.HOLD_DESIGN = void 0;
exports.clickCreditUseDesign = clickCreditUseDesign;
exports.clickMoney = clickMoney;
exports.confirmIssue = confirmIssue;
exports.chooseCredit = chooseCredit;
exports.creditRefused = creditRefused;
exports.heldOnOrder = heldOnOrder;
exports.trialBalance = trialBalance;
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
exports.HOLD_DESIGN = {
    entry: 'Held money',
    title: 'Held money and Hold allocation: new record types and 8 more changes',
    application: 'Hold allocation',
    prefix: 'HM',
    use: 'Hold it for a Dispatch orders (owed back, not income)',
};
exports.REFUND_DESIGN = {
    entry: 'Customer refund',
    title: 'Customer refund and Refund application: new record types and 7 more changes',
    application: 'Refund application',
    prefix: 'RF',
    use: 'Pay it back in cash',
};
async function clickCreditUseDesign(o, design) {
    await (0, owner_clicks_designs_js_1.openBuilder)(o);
    const form = () => o.form('Preview refund');
    await o.reveal('New customer refund');
    await o.fill('Refund record name', design.entry, form());
    await o.fill('Customer credit', 'Customer receipt · Party', form());
    await o.fill('What to do with the credit', design.use, form());
    await o.fill('Refund number prefix', design.prefix, form());
    await o.fill('Refund application record name', design.application, form());
    await o.press('Preview refund');
    return (0, owner_clicks_designs_js_1.saveAndSend)(o, design.entry, design.title);
}
/** Money in, held or out: the ordinary form of its type, saved and opened. */
async function clickMoney(o, entry, name, amount, heldFor) {
    await o.sidebar(entry);
    await o.press('New');
    await o.fill('Customer', 'Customer A');
    if (heldFor)
        await o.fill('Held for', heldFor);
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.fill('Amount', amount);
    await o.press('Save');
    await o.open(name);
    return o.record();
}
/** Issue of the document on screen: what its review showed. */
async function confirmIssue(o) {
    const reviewed = await o.preview();
    await o.press('Confirm Issue');
    strict_1.default.match(await o.text(), /Issue complete\./u);
    return reviewed;
}
/** A posting review's rows in account order: account, debit, credit. */
const legs = ({ rows }) => rows
    .map((row) => [row[0], row.at(-2), row.at(-1)])
    .sort(([a], [b]) => String(a).localeCompare(String(b)));
exports.legs = legs;
/** Issue of a hold or a refund, up to its review: pick the receipt. */
async function chooseCredit(o, page, receipt) {
    await o.press('Issue');
    await page.getByLabel(receipt, { exact: true }).check();
    await o.press('Review');
}
/** The same, for a credit that cannot pay it: the page says so, no review. */
async function creditRefused(o, page, receipt, what) {
    await chooseCredit(o, page, receipt);
    const shown = await o.text();
    strict_1.default.match(shown, /That credit cannot pay this in full now\. Choose another\./u, what);
    strict_1.default.equal(await page.locator('main[data-confirmation-step="preview"]').count(), 0, what);
    await o.press('Back to record');
}
/** The Held money section of the order: its sentence and its rows. */
async function heldOnOrder(o, order) {
    await o.sidebar('Dispatch orders');
    await o.open(order);
    const shown = await o.text();
    return {
        /** "CAD 300.00", or none. */
        held: / (CAD [0-9.]+) still held for this record and owed back\./u.exec(shown)?.[1],
        /** Released from its hold, which is not voided yet. */
        unvoided: /(CAD [0-9.]+) was released but is still booked as held\./u.exec(shown)?.[1],
        none: shown.includes('Nothing is held for this record now.'),
        rows: shown.includes('Held money')
            ? (await o.table('Held money')).rows
            : [],
    };
}
/** The company's trial balance page: code, name, debit and credit. */
async function trialBalance(o) {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    await o.open('Trial balance');
    const [accounts, whole] = await o.tables();
    strict_1.default.equal(accounts?.caption, 'Account balances');
    strict_1.default.equal(whole?.rows[0]?.at(-1), 'Balanced');
    return accounts.rows.map(([, code, name, , debit, credit]) => [
        code,
        name,
        debit,
        credit,
    ]);
}
