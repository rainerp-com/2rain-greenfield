"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-505 (estimate 217 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// BILL-LINES-STAGE-1, clicked by the owner alone from a blank company: on
// Customize the owner ticks "Open" and "Closed" under "Billed in these
// stages", saves, approves and sees it live. Then a draft order says that it
// is not billed yet, an open one is billed, and an order cancelled with a line
// not billed says before Confirm what is not billed and afterwards that
// nothing more is. The hosting steps are those of owner-clicks-sale.
const ORDERS = {
    name: 'Orders',
    title: 'Orders and Order bill: new record types and 13 more changes',
    header: { type: 'Party', name: 'Customer' },
    lines: 'Entries',
    value: 'Requested',
    valueType: 'Decimal (up to 20 whole digits and 9 decimal places)',
    columns: [['Charge', owner_clicks_purchase_designs_js_1.MONEY_FORMAT]],
    line: { type: 'Item', name: 'Product' },
    stock: 'Plan outgoing stock · Take on confirmation',
    invoice: {
        name: 'Order bill',
        amount: 'Charge',
        prefix: 'OB',
        stages: ['Open', 'Closed'],
    },
};
const BILLED_IN = 'bill it once it is Open or Closed. Press “Open” first.';
(0, node_test_1.default)('an owner chooses the stages an order is billed in, and a cancelled order is not billed', { timeout: 900_000 }, async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let clicks;
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            requests.splice(0);
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            const title = await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, ORDERS);
            await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
            // The approver reads the stages before the passkey.
            await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true, [
                /“Bill lines” on “Orders” \(when it is “Open” and “Closed”\)/u,
            ]);
            await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, 'Orders');
            clock.mark('design');
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['C-01', 'Customer A']]);
            const order = async (name, charge) => {
                await o.sidebar('Orders');
                await o.press('New');
                await o.fill('Name', name);
                await o.fill('Currency', 'CAD');
                await o.choose('Location', 'North', 'North depot');
                await o.choose('Customer', 'Customer', 'Customer A');
                await o.fill('Line 1 description', 'Pieces');
                await o.fill('Line 1 requested', '2');
                await o.fill('Line 1 charge', charge);
                await o.choose('Line 1 product', 'Seal', 'Seal kit');
                await o.press('Save draft');
                strict_1.default.equal(await o.heading(), name);
                strict_1.default.ok((await o.text()).includes(`This Orders is Draft; ${BILLED_IN}`), 'a draft order does not say when it is billed');
                await o.press('Open');
                await o.press('Confirm Open');
                strict_1.default.doesNotMatch(await o.text(), /bill it once|billed/u);
            };
            await order('Order 1', '20');
            await o.press('Bill lines');
            await o.press('Review Bill lines');
            strict_1.default.doesNotMatch(await o.text(), /bill it once/u);
            await o.press('Confirm Bill lines');
            strict_1.default.match(await o.text(), /Bill lines: done/u);
            await order('Order 2', '45');
            await o.press('Cancel');
            strict_1.default.match(await o.text(), /Not billed yet: CAD 45\.00 before tax\. After this “Bill lines” bills nothing more for this record\. Press “Bill lines” and issue the invoice first if something is still owed\. You can still confirm\./u, 'cancelling does not say what is not billed yet');
            await o.press('Confirm Cancel');
            strict_1.default.match(await o.text(), /This Orders is Cancelled: nothing more is billed\. To bill what is still owed, type an invoice for its customer by hand\./u, 'the page of a cancelled order does not say it');
            await o.press('Bill lines');
            await o.press('Review Bill lines');
            strict_1.default.match(await o.text(), /is Cancelled: nothing more is billed\./u);
            await o.sidebar('Order bill');
            // One bill in all: Order 1's. The cancelled order made none.
            strict_1.default.match(await o.text(), /\b1 matching record\b/u);
            await o.openRow('Customer A', 'Draft');
            strict_1.default.match(await o.text(), /20\.00 CAD/u);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {});
            clock.mark('orders');
            o.assertClean('during the orders');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            onErpRequest: ({ method, path }) => {
                requests.push({ method, path });
            },
        });
    }
    catch (error) {
        t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
        if (error instanceof Error)
            error.message +=
                '\nlast clicked steps:\n' + (clicks?.trace() ?? []).join('\n');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
});
