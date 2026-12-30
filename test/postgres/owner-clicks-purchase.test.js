"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-72 (estimate 607 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const staff_record_pages_js_1 = require("../helpers/staff-record-pages.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
// OWNER-JOURNEYS-5, the purchase clicked by the owner alone. Two hosting
// steps come first (BATCH-250B, review R1): the hosting company installed
// the company and invited the owner. Changes that add storage are sent for
// review by default (STORAGE-ON-1; STAFF_ERP_DRAFTING is unset). The staff ERP and the identity service run as a
// deployment runs them, each its own `staff-main.ts` process with its own
// database login, beside the staff worker process; the test's listeners
// only forward requests. In one Chromium page the owner enrols, signs in,
// clicks the first warehouse, then designs each record type on Customize
// (Locations > NORTH > More > Customize): the source request with its
// supplier, lines, fields, product link and supply plan; the arrival against
// it with its priced receipt; the supplier bill; the payment applied to it.
// Each is saved, sent for review, found on Decisions by the words its row
// shows, approved by the owner as the only person who may approve (passkey,
// virtual authenticator; the own-approval sentences read word for word), and
// watched on Customize until its line says Live; the four approvals are then
// read in storage as the owner's own. Then the purchase as OWNER-JOURNEYS-4
// clicked it, on the record types the owner just built, with the same
// amounts and balances (the bill's product picked as a fast person picks).
// At the end the owner reads stock on hand and the trial balance on the
// product's pages; the database read agrees, and the stock's value is read
// in the database and on Inventory value. The page's request log
// matches the ERP listener's one for one for the whole journey; any console
// error, failed resource or error answer fails it.
(0, node_test_1.default)('an owner alone builds and runs a purchase by clicking', async (t) => {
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
            // Everything from the first click on is the owner's browser.
            requests.splice(0);
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            clock.mark('sign-in and warehouse');
            // The four designs, each clicked, sent, approved alone and live.
            for (const design of owner_clicks_purchase_designs_js_1.PURCHASE_DESIGNS) {
                const title = design.kind === 'record'
                    ? await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design)
                    : design.kind === 'bill'
                        ? await (0, owner_clicks_designs_js_1.clickBillDesign)(o, design)
                        : await (0, owner_clicks_designs_js_1.clickSettlementDesign)(o, design);
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, design.entry);
            }
            // BATCH-250B (review R3): read only, the designs' four approvals are
            // the owner's own, the owner being the only person on Staff.
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 4);
            clock.mark('designs');
            // The company page: books start, chart, one cash account, stock books.
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            strict_1.default.equal(await o.heading(), 'Default legal entity');
            const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            const retire = {
                'Account code': '1010',
                'Kind (a core role name, such as cash)': 'cash',
                Name: 'Bank',
                'Active (yes or no)': 'no',
                'Current name (empty for a new code)': 'Bank',
                'Currently active (yes or no; empty for a new code)': 'yes',
            };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put account', retire, retire);
            const [receiving, chosen] = (0, owner_clicks_journey_js_1.stockAccounting)('Receive stock (Arrivals)');
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', receiving, {
                ...chosen,
                'Inventory account code': '1200 · Inventory · Inventory asset',
                'Goods received not billed account code': '2400 · Accrued liabilities · Goods received not billed',
                'Cost of sales account code (only for an action that sells or issues stock)': 'Not used by this action',
            });
            clock.mark('company page');
            // A product and a supplier; a request for 5 at CAD 7, opened; an
            // arrival of 5 at CAD 4 against it, marked ready, then received.
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['S-01', 'Supplier A']]);
            // BATCH-250B (addendum 11): a second product whose name starts the
            // same, so a fast pick below has two records to choose from.
            await o.sidebar('Items');
            await o.press('New');
            await o.fill('SKU', 'PART-AX20');
            await o.fill('Name', 'Seal ring');
            await o.fill('Base unit', 'EA');
            await o.fill('Inventory policy', 'Stocked');
            await o.press('Save');
            strict_1.default.equal(await o.heading(), 'Edit Seal ring');
            const { arrival } = await (0, owner_clicks_journey_js_1.clickSupply)(o, {
                request: 'Request 1',
                line: 'First request line',
                quantity: '5',
                rate: '7',
                amount: '35',
                arrival: 'First delivery',
                cost: '4',
            });
            await o.press('Receive stock');
            const receipt = await o.preview();
            strict_1.default.equal(receipt.title, 'Confirm Receive stock');
            strict_1.default.match(receipt.summary, /Debit inventory and credit the accrued liability/u);
            (0, staff_record_pages_js_1.assertColumns)(receipt.columns, staff_record_pages_js_1.RECEIVE_PREVIEW_COLUMNS);
            // Five units at the arrival's CAD 4, not the request's CAD 7.
            (0, staff_record_pages_js_1.assertShownRows)(receipt.rows, [
                [
                    'Seal kit (PART-AX19)',
                    'North depot (NORTH)',
                    '5',
                    'EA',
                    'Request 1',
                    'CAD 4',
                    'complete',
                    'CAD 20.00',
                    '0/1',
                ],
            ], 'the receipt page did not show five units at the actual price');
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [], 'the preview moved stock');
            await o.press('Confirm Receive stock');
            strict_1.default.match(await o.text(), /Receive stock complete\./u);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), { accrued_liability: '-2000', inventory_asset: '2000' }, 'the receipt did not book CAD 20 of stock against received-not-billed');
            clock.mark('receive');
            // The supplier bill for the 5 received units, issued.
            const today = (0, owner_clicks_journey_js_1.companyToday)();
            await o.sidebar('Supplier bill');
            await o.press('New');
            await o.fill('Name', 'First batch');
            await o.fill('Currency', 'CAD');
            await o.fill('Document date', today);
            await o.choose('Supplier', 'Supplier', 'Supplier A');
            await o.fill('Line 1 description', 'Seal kits');
            await o.fill('Line 1 billed', '5');
            await o.fill('Line 1 unit', 'EA');
            await o.fill('Line 1 price', '4');
            await o.fill('Line 1 amount', '20');
            await o.choose('Line 1 request', 'First', (0, owner_clicks_js_1.lineOf)('First request line'));
            await o.choose('Line 1 delivery', 'First', (0, owner_clicks_js_1.lineOf)('First request line'));
            // As a fast person picks: typed and clicked without waiting for the
            // typed search to answer; the box and the saved bill hold Seal kit.
            await o.chooseFast('Line 1 product', 'Seal', 'Seal kit');
            await o.press('Save draft');
            strict_1.default.equal(await o.heading(), 'First batch');
            const savedBill = await o.text();
            strict_1.default.match(savedBill, /Seal kit/u, 'the bill line lost its product');
            strict_1.default.doesNotMatch(savedBill, /Seal ring/u, 'the fast pick took another product');
            const bill = o.record();
            await o.press('Issue');
            const billPreview = await o.preview();
            (0, staff_record_pages_js_1.assertColumns)(billPreview.columns, owner_clicks_journey_js_1.ISSUE_COLUMNS);
            strict_1.default.deepEqual([billPreview.summary, billPreview.rows], [
                'Total CAD 20.00. Account map 0.',
                [
                    [
                        '2400 Accrued liabilities',
                        'accrued liability',
                        '',
                        '20.00',
                        '',
                    ],
                    ['2000 Accounts payable', 'payable', '', '', '20.00'],
                ],
            ], 'the bill page did not move CAD 20 from received-not-billed to the payable');
            await o.press('Confirm Issue');
            strict_1.default.match(await o.text(), /Number SB-000001/u);
            clock.mark('bill');
            // Pay CAD 20, issue it and apply it to the bill.
            await o.sidebar('Outgoing funds');
            await o.press('New');
            await o.fill('Supplier', 'Supplier A');
            await o.fill('Name', 'Supplier A payment');
            await o.fill('Currency', 'CAD');
            await o.fill('Document date', today);
            await o.fill('Amount', '20');
            await o.press('Save');
            await o.open('Supplier A payment');
            const payment = o.record();
            await o.press('Issue');
            const paymentPreview = await o.preview();
            (0, staff_record_pages_js_1.assertColumns)(paymentPreview.columns, owner_clicks_journey_js_1.ISSUE_COLUMNS);
            strict_1.default.deepEqual([paymentPreview.summary, paymentPreview.rows], [
                'Total CAD 20.00. Account map 0.',
                [
                    ['1000 Cash on hand', 'cash', '', '', '20.00'],
                    ['2000 Accounts payable', 'payable', '', '20.00', ''],
                ],
            ], 'the payment page did not move CAD 20 from the payable to cash');
            await o.press('Confirm Issue');
            strict_1.default.match(await o.text(), /Number OUT-000001/u);
            await o.press('Show open balances');
            await o.fill('Document', 'First batch · SB-000001 · CAD 20.00');
            await o.fill('Amount to apply (CAD)', '20');
            await o.press('Review payment');
            const application = await o.preview();
            strict_1.default.deepEqual(application, {
                title: 'Confirm payment application',
                summary: 'Apply CAD 20 from OUT-000001 to First batch · SB-000001?',
                columns: ['Payment available', 'Document balance', 'Amount to apply'],
                rows: [['CAD 20.00', 'CAD 20.00', 'CAD 20']],
            });
            await o.press('Confirm payment application');
            strict_1.default.match(await o.text(), /Applied 20\.00 CAD Balance 0\.00 CAD/u);
            clock.mark('payment and application');
            // BATCH-250B: the owner reads the stock and the books on the
            // product's own pages, by clicking: 5 on hand, and a balanced trial
            // balance with CAD 20 of inventory paid from cash.
            const onScreen = await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit');
            t.diagnostic('books on screen: ' + JSON.stringify(onScreen));
            strict_1.default.equal(onScreen.stock?.['On hand'], '5', 'Stock by item');
            strict_1.default.equal(onScreen.value?.['On hand'], '5', 'Inventory value');
            // OWNER-DISTRIBUTION-1: with its cost, as the ledger has it.
            strict_1.default.equal(onScreen.value?.['Known value'], 'CAD 20.00');
            strict_1.default.deepEqual(onScreen.trial.map((table) => [table.caption, table.rows]), [
                [
                    'Account balances',
                    [
                        ['CAD', '1000', 'Cash on hand', 'asset', '0.00', '20.00'],
                        ['CAD', '1200', 'Inventory', 'asset', '20.00', '0.00'],
                    ],
                ],
                [
                    'Whole trial balance',
                    [['CAD', '20.00', '20.00', '0.00', 'Balanced']],
                ],
            ], 'the trial balance on the company page');
            clock.mark('books and stock on screen');
            // Stock, ledger and documents, with the exact amounts.
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [{ record: arrival, quantity: '5', value: '20' }], 'expected one receipt of 5 worth CAD 20');
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '0',
                cash: '-2000',
                inventory_asset: '2000',
                payable: '0',
            }, 'the purchase did not end with stock paid from cash');
            strict_1.default.deepEqual([
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_supplier_bill', bill),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_outgoing_funds', payment),
            ], [
                { state: 'settled', number: 'SB-000001', balance: '0' },
                { state: 'settled', number: 'OUT-000001', balance: '0' },
            ]);
            o.assertClean('during the purchase');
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
        // Ruling 8b: where a failed journey was, for a run no one can repeat.
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        t.diagnostic('last clicked steps:');
        for (const line of clicks?.trace() ?? [])
            t.diagnostic(line);
        t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
        if (error instanceof Error)
            error.message +=
                '\nphases so far: ' +
                    JSON.stringify(clock.seconds) +
                    '\nlast clicked steps:\n' +
                    (clicks?.trace() ?? []).join('\n');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
    // BATCH-250B (review R5): the slowest page loads, for the record.
    t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
    // OWNER-JOURNEYS-5: only the hosting company's two steps remain. The
    // draft writer the test hosted (fixtureHostsStaffDraftWriter), the posted
    // designs, the reviewer's stored id and the design chosen by stored id are
    // gone; any of them returning fails here.
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
