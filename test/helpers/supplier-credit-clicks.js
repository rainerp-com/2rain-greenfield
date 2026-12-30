"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withCreditShop = withCreditShop;
exports.setUpBooks = setUpBooks;
exports.newItem = newItem;
exports.newSupplier = newSupplier;
exports.move = move;
exports.buy = buy;
exports.bill = bill;
exports.sendBack = sendBack;
exports.draftCredit = draftCredit;
exports.stockOf = stockOf;
exports.trialBalance = trialBalance;
exports.creditsWaiting = creditsWaiting;
exports.takeAgain = takeAgain;
/**
 * SUPPLIER-CREDIT-1: one company on the finished design (`supplier-credit-design`),
 * and the clicks of its signed-in owner. Every press is made in a real browser
 * and found by the words a person reads; what the database holds is only read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_starter_js_1 = require("./owner-clicks-starter.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const staff_browser_fixture_js_1 = require("./staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const supplier_credit_design_js_1 = require("./supplier-credit-design.js");
const supplier_credit_world_js_1 = require("./supplier-credit-world.js");
/** The company, its owner signed in, no record in it yet. */
async function withCreditShop(t, run, 
/**
 * An earlier step, for the owner to click the next change on Customize. The
 * deployed drafting service knows the shipped release only, so the fixture
 * hosts the one save here, a recorded debt.
 */
upTo, 
/** BILL-FIRST-1: the same company on another finished design. */
initial = (0, supplier_credit_design_js_1.supplierCreditApplication)(upTo)) {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let recording = false;
    let owner;
    clock.mark('design compiled');
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            clock.mark('installed');
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (0, owner_clicks_js_1.ownerClicks)(page, f.realm.erpOrigin, f.realm.identityOrigin);
            owner = o;
            recording = true;
            await o.watch();
            await run({ f, o, page, mark: (phase) => clock.mark(phase) });
            o.assertClean('during the daily work');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
        }, {
            drafts: true,
            blank: true,
            ...(!upTo && { deployed: true }),
            debts,
            initial,
            onErpRequest: ({ method, path }) => {
                if (recording)
                    requests.push({ method, path });
            },
        });
    }
    catch (error) {
        if (error instanceof Error)
            error.message +=
                '\nphases so far: ' +
                    JSON.stringify(clock.seconds) +
                    '\nlast steps:\n' +
                    (owner?.trace().slice(-14).join('\n') ?? 'none') +
                    '\nproblems: ' +
                    JSON.stringify(owner?.problems().slice(-4));
        throw error;
    }
    t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
        ...(upTo && { fixtureHostsStaffDraftWriter: 1 }),
    });
}
/** The warehouse, the books and the stock accounts of these actions. */
async function setUpBooks(o, actions = [
    'Receive stock (Goods receipts)',
    `Send goods back (${supplier_credit_design_js_1.NAMES.sent})`,
    `Take goods in again (${supplier_credit_design_js_1.NAMES.again})`,
]) {
    await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
    for (const [values, chosen] of actions.map((one) => (0, owner_clicks_journey_js_1.stockAccounting)(one)))
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', values, chosen);
}
async function newItem(o, sku, name) {
    await o.sidebar('Items');
    await o.press('New');
    await o.fill('SKU', sku);
    await o.fill('Name', name);
    await o.fill('Base unit', 'EA');
    await o.fill('Inventory policy', 'Stocked');
    await o.press('Save');
    strict_1.default.equal(await o.heading(), 'Edit ' + name);
}
async function newSupplier(o, number, name) {
    await o.sidebar('Customers and suppliers');
    await o.press('New');
    await o.fill('Number', number);
    await o.fill('Name', name);
    await o.press('Save');
    strict_1.default.equal(await o.heading(), 'Edit ' + name);
}
/** One move of the record on screen, reviewed and confirmed. */
async function move(o, label) {
    await o.press(label);
    const review = await o.preview();
    await o.press('Confirm ' + label);
    strict_1.default.match(await o.text(), new RegExp(label + ' complete\\.', 'u'));
    return review;
}
/** Ordered and received at cost; the addresses of the order and the receipt. */
async function buy(o, lot) {
    const line = 'Goods of ' + lot.name;
    const search = lot.item.split(' ')[0];
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Purchase orders');
    await o.press('New');
    await o.fill('Name', lot.name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Supplier', 'Supplier', lot.supplier ?? 'Supplier A');
    await o.fill('Line 1 description', line);
    await o.fill('Line 1 ordered', lot.quantity);
    await o.fill('Line 1 unit', 'EA');
    await o.fill('Line 1 unit price', lot.cost);
    await o.fill('Line 1 amount', lot.amount);
    await o.choose('Line 1 product', search, lot.item);
    await o.press('Save draft');
    const order = o.address();
    await move(o, 'Open');
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Goods receipts');
    await o.press('New');
    await o.fill('Name', 'Delivery of ' + lot.name);
    await o.fill('Currency', 'CAD');
    await o.fill('Received at', 
    // Noon of the company's own day before.
    (0, supplier_credit_world_js_1.dayOf)(new Date(Date.now() - 86_400_000)) + 'T12:00');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Purchase order', 'Lot', lot.name);
    await o.fill('Line 1 description', line);
    await o.fill('Line 1 received', lot.quantity);
    await o.fill('Line 1 unit cost', lot.cost);
    await o.fill('Line 1 unit', 'EA');
    await o.choose('Line 1 product', search, lot.item);
    await o.choose('Line 1 stock location', 'North', 'North depot');
    await o.choose('Line 1 origin', 'Goods', (0, owner_clicks_js_1.lineOf)(line));
    await o.press('Save draft');
    const receipt = o.address();
    await move(o, 'Mark ready');
    await move(o, 'Receive stock');
    return { order, receipt };
}
/** The supplier's bill for a lot, issued; its address. */
async function bill(o, lot, figures) {
    const line = 'Goods of ' + lot.name;
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Supplier bills');
    await o.press('New');
    await o.fill('Name', 'Bill for ' + lot.name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Supplier', 'Supplier', lot.supplier ?? 'Supplier A');
    await o.fill('Line 1 description', line);
    await o.fill('Line 1 billed', figures.quantity);
    await o.fill('Line 1 unit', 'EA');
    await o.fill('Line 1 price', lot.cost);
    await o.fill('Line 1 amount', figures.amount);
    await o.choose('Line 1 request', 'Goods', (0, owner_clicks_js_1.lineOf)(line));
    await o.choose('Line 1 delivery', 'Goods', (0, owner_clicks_js_1.lineOf)(line));
    await o.choose('Line 1 product', lot.item.split(' ')[0], lot.item);
    await o.press('Save draft');
    const address = o.address();
    await move(o, 'Issue');
    return address;
}
/** Part of an arrival goes back, from the button on its page. */
async function sendBack(o, receipt, name, quantity) {
    await o.visit(receipt);
    await o.press('Send goods back');
    await o.press('Review Send goods back');
    await o.press('Confirm Send goods back');
    strict_1.default.match(await o.text(), /Send goods back: done/u);
    await (0, owner_clicks_starter_js_1.ownList)(o, supplier_credit_design_js_1.NAMES.sent);
    await o.openRow('Delivery of', 'Draft');
    await o.press('Edit');
    await o.fill('Name', name);
    await o.fill('Line 1 quantity', quantity);
    await o.press('Save draft');
    const address = o.address();
    await move(o, 'Mark ready');
    return { address, review: await move(o, 'Send goods back') };
}
/** The supplier's credit for goods of one return, saved as a draft. */
async function draftCredit(o, credit) {
    await (0, owner_clicks_starter_js_1.ownList)(o, supplier_credit_design_js_1.NAMES.credit);
    await o.press('New');
    await o.fill('Name', credit.name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Supplier', 'Supplier', credit.supplier ?? 'Supplier A');
    await o.choose('Goods sent back', credit.goods.split(' ')[0], credit.goods);
    await o.fill('Line 1 item', credit.name);
    await o.fill('Line 1 quantity', credit.quantity);
    await o.fill('Line 1 amount', credit.amount);
    await o.choose('Line 1 line sent back', 'Goods', (0, owner_clicks_js_1.lineOf)(credit.line));
    await o.press('Save draft');
    return o.address();
}
/** An item's row on "Stock by item" and "Inventory value". */
async function stockOf(o, item) {
    const row = async (name) => {
        await o.sidebar(name);
        const table = await o.table();
        const cells = table.rows.find((one) => one.includes(item));
        strict_1.default.ok(cells, name + ' does not show ' + item);
        return Object.fromEntries(table.columns.map((column, i) => [column, cells[i] ?? '']));
    };
    const stock = await row('Stock by item');
    const value = await row('Inventory value');
    return {
        onHand: stock['On hand'],
        onOrder: stock['On order'],
        value: value['Known value'],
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
/** The rows of "Returned, credit expected" on a page; none when it is absent. */
async function creditsWaiting(o, address) {
    await o.visit(address);
    return (await o.tables()).find((one) => one.caption?.startsWith('Goods the supplier billed that went back'))?.rows;
}
/** Goods of a billed return come in again, from the button on its page. */
async function takeAgain(o, sent, name, quantity) {
    await o.visit(sent);
    await o.press('Take goods in again');
    await o.press('Review Take goods in again');
    await o.press('Confirm Take goods in again');
    strict_1.default.match(await o.text(), /Take goods in again: done/u);
    await (0, owner_clicks_starter_js_1.ownList)(o, supplier_credit_design_js_1.NAMES.again);
    await o.openRow('Return', 'Draft');
    await o.press('Edit');
    await o.fill('Name', name);
    await o.fill('Line 1 quantity', quantity);
    await o.press('Save draft');
    await move(o, 'Mark ready');
    return move(o, 'Take goods in again');
}
