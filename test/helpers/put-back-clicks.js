"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CREDIT_NOTES = exports.ORDER = void 0;
exports.withPutBackShop = withPutBackShop;
exports.setUpCompany = setUpCompany;
exports.newHeldBackPlace = newHeldBackPlace;
exports.newItem = newItem;
exports.newParty = newParty;
exports.move = move;
exports.task = task;
exports.buy = buy;
exports.sell = sell;
exports.ship = ship;
exports.putBack = putBack;
exports.issueDraftInvoice = issueDraftInvoice;
exports.stockOf = stockOf;
exports.trialBalance = trialBalance;
/**
 * RETURN-PART-2: one company on the shipped starter (purchase orders, goods
 * receipts, sales orders with their invoice), whose sales orders let part of a
 * slip come back, installed as the deployment's own application; and the clicks
 * its signed-in owner makes. Every press is made in a real browser and found by
 * the words a person reads (`owner-clicks.ts`). What the database holds is only
 * read. JOIN: `three-in-one.ts` (THREE-IN-ONE-1) has the same small steps; one
 * of the two sets goes when both are on one branch.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/domain/src/starters/index.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const combined_business_js_1 = require("./combined-business.js");
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_starter_js_1 = require("./owner-clicks-starter.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const staff_browser_fixture_js_1 = require("./staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const NS = 'northstar.app';
exports.ORDER = `${NS}:entity.custom_sales_orders`;
exports.CREDIT_NOTES = 'Customer credits';
/** The starter, step by step, then "Part of a slip can come back"; with
 * `credit`, a credit note by invoice line and its filled-in draft too. */
function application(credit) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const applier = (0, index_js_1.createChainApplier)();
    const live = new Map();
    const patches = [];
    let authored = base;
    const add = (name, change) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(change);
        strict_1.default.ok(parsed.status === 'parsed', name + JSON.stringify(parsed));
        const attempt = (patch) => {
            const result = (0, index_js_1.applyCustomizationPatches)(base, [...patches, patch], undefined, true, undefined, applier);
            strict_1.default.ok(result.status === 'applied', name + JSON.stringify(result).slice(0, 600));
            return result.authored;
        };
        const recorded = (0, index_js_1.preparePatchForRecording)(parsed.patch);
        const members = recorded.kind === 'changeSet' ? recorded.patches : [recorded];
        // As Save does: a posting is pinned to the application it was reviewed on.
        const patch = members.some((m) => m.kind === 'declareOpenItemPosting')
            ? (0, index_js_1.pinCompiledPostings)(recorded, (0, index_js_2.normalizeApplicationPackage)(structuredClone(attempt(recorded))))
            : recorded;
        strict_1.default.ok(patch, name + ': posting not pinned');
        authored = attempt(patch);
        patches.push(patch);
    };
    for (const step of (0, index_js_1.builderStarter)(index_js_3.DISTRIBUTION_STARTER).steps) {
        const choice = (0, index_js_1.starterChoices)(NS, step, (0, index_js_1.starterNames)(step), live);
        strict_1.default.ok(choice, step.id);
        const { document, charge, receipt } = choice;
        const change = receipt
            ? (0, index_js_1.draftSettlement)(authored, choice.label, receipt)
            : charge
                ? (0, index_js_1.draftReceiptPayable)(authored, choice.label, {
                    ...charge,
                    prefix: charge.prefix,
                    product: charge.product,
                })
                : (0, index_js_1.draftLinkedDocument)(authored, `${NS}:entity.location`, choice.label, choice.fieldType, document);
        live.set(step.id, (0, index_js_1.createdRecordTypes)(NS, change).map((one) => one.entityId));
        add(step.name, change);
    }
    add('Part of a slip can come back', (0, index_js_1.draftRecordAdditions)(authored, exports.ORDER, { partReturns: true }));
    if (credit) {
        add(exports.CREDIT_NOTES, (0, index_js_1.draftSettlement)(authored, exports.CREDIT_NOTES, {
            target: `${NS}:entity.custom_customer_invoices`,
            applicationLabel: 'Credit used',
            prefix: 'CN',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }));
        add('A credit for what came back', (0, index_js_1.draftRecordAdditions)(authored, exports.ORDER, { returnCredit: true }));
    }
    authored.package = base.package;
    return { authored, compiled: (0, combined_business_js_1.installableRelease)(patches) };
}
/** The company, its owner signed in, no record in it yet. */
async function withPutBackShop(t, run, options = {}) {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let recording = false;
    let owner;
    const initial = application(options.credit === true);
    clock.mark('configuration compiled');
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
            await run({ f, o, mark: (phase) => clock.mark(phase) });
            o.assertClean('during the daily work');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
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
                    (owner?.trace().slice(-14).join('\n') ?? 'none');
        throw error;
    }
    t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
}
/** The warehouse, the books and the stock accounts of the three actions. */
async function setUpCompany(o) {
    await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
    for (const [values, chosen] of [
        (0, owner_clicks_journey_js_1.stockAccounting)('Receive stock (Goods receipts)'),
        (0, owner_clicks_journey_js_1.stockAccounting)('Take from stock (Sales orders order lines slip)', '5000'),
        (0, owner_clicks_journey_js_1.stockAccounting)('Put back in stock (Sales orders order lines return)', '5000'),
    ])
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', values, chosen);
}
/** A place of the company's own whose stock is not offered. */
async function newHeldBackPlace(o, name) {
    await o.sidebar('Locations');
    await o.press('New');
    const code = name.toUpperCase().replaceAll(' ', '-');
    await o.fill('Code', code);
    await o.fill('Name', name);
    await o.fill('Type', 'Warehouse');
    await o.press('Save');
    await o.sidebar('Locations');
    await o.open(code);
    await o.taskWindow('Change status', {
        'Inventory status': 'Damaged',
        Reason: 'Goods that came back in bad condition',
    });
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
async function newParty(o, number, name) {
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
    await o.press('Confirm ' + label);
    strict_1.default.match(await o.text(), new RegExp(label + ' complete\\.', 'u'));
}
/** A task on the record's page: filled, reviewed, confirmed; what it said. */
async function task(o, label, fields = {}) {
    await o.press(label);
    for (const [name, value] of Object.entries(fields))
        await o.fill(name, value);
    await o.press('Review ' + label);
    const reviewed = await o.text();
    await o.press('Confirm ' + label);
    strict_1.default.match(await o.text(), new RegExp(label + ': done', 'u'));
    await o.press('Back to order');
    return reviewed;
}
/** Bought and received at cost: a purchase order, then its goods receipt. */
async function buy(o, lot) {
    const line = 'Goods of ' + lot.name;
    const search = lot.item.split(' ')[0];
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Purchase orders');
    await o.press('New');
    await o.fill('Name', lot.name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Supplier', 'Supplier', 'Supplier A');
    await o.fill('Line 1 description', line);
    await o.fill('Line 1 ordered', lot.quantity);
    await o.fill('Line 1 unit', 'EA');
    await o.fill('Line 1 unit price', lot.cost);
    await o.fill('Line 1 amount', (Number(lot.quantity) * Number(lot.cost)).toFixed(2));
    await o.choose('Line 1 product', search, lot.item);
    await o.press('Save draft');
    await move(o, 'Open');
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Goods receipts');
    await o.press('New');
    await o.fill('Name', 'Delivery of ' + lot.name);
    await o.fill('Currency', 'CAD');
    await o.fill('Received at', new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) + 'T12:00');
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
    await move(o, 'Mark ready');
    await move(o, 'Receive stock');
}
/** An open sales order of one line for Customer A; its address. */
async function sell(o, sale) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Sales orders');
    await o.press('New');
    await o.fill('Name', sale.name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 description', 'Goods of ' + sale.name);
    await o.fill('Line 1 ordered', sale.quantity);
    await o.fill('Line 1 unit price', sale.price);
    await o.fill('Line 1 amount', String(Number(sale.quantity) * Number(sale.price)));
    await o.choose('Line 1 product', sale.item.split(' ')[0], sale.item);
    await o.press('Save draft');
    const address = o.address();
    await move(o, 'Open');
    return address;
}
/** What is still owed leaves on one slip; its address and its review. */
async function ship(o, sale, name) {
    await o.visit(sale);
    await task(o, 'Take order lines from stock');
    await o.openRow(name + '/', 'Ready');
    const slip = o.address();
    await o.press('Take from stock');
    const { rows } = await o.preview();
    await o.press('Confirm Take from stock');
    strict_1.default.match(await o.text(), /Take from stock complete\./u);
    return { slip, rows };
}
/** Part of a slip comes back: asked, reviewed and confirmed. */
async function putBack(o, slip, fields) {
    await o.visit(slip);
    const asked = await task(o, 'Put back', fields);
    await o.openRow(' return ', 'Ready');
    await o.press('Put back in stock');
    const said = await o.text();
    const { rows } = await o.preview();
    await o.press('Confirm Put back in stock');
    strict_1.default.match(await o.text(), /Put back in stock complete\./u);
    return { asked, said, rows };
}
/** The customer's draft invoice, dated and issued. */
async function issueDraftInvoice(o) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer invoices');
    await o.openRow('Customer A', 'Draft');
    await o.press('Edit');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.press('Save draft');
    await move(o, 'Issue');
}
/** An item's row on "Stock by item" and "Inventory value", by column words. */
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
        owed: stock.Committed,
        available: stock.Available,
        value: value['Known value'],
    };
}
/** The company's trial balance page: account, name, debit and credit. */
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
