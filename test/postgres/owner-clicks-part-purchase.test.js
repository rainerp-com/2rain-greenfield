"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-7 (estimate 956 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_distribution_js_1 = require("../helpers/owner-clicks-distribution.js");
const owner_clicks_part_purchase_js_1 = require("../helpers/owner-clicks-part-purchase.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
// OWNER-PURCHASE-2: an order that arrives in two parts at two prices, clicked
// by the owner alone from a blank company, under OWNER-JOURNEYS-5's rules
// (the same two hosting debts; the page's request log against the ERP
// listener's, one for one). 10 ordered, 4 received, the stock page shows the
// 6 still to come, the rest arrives at another price; the bill for each
// arrival is read against it before issue (more billed than arrived, another
// price, an arrival already billed), corrected or refused; one bill
// is paid in two parts; the supplier's credit is used on the other. At the
// end stock value, payable and trial balance agree with the stored rows.
// Goods sent back to a supplier are not clicked: no step does it at the cost
// they came in at (listed gap in the record).
(0, node_test_1.default)('an owner alone buys an order that arrives in parts, bills and pays it and uses a credit by clicking', async (t) => {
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
            for (const design of [
                ...owner_clicks_purchase_designs_js_1.PURCHASE_DESIGNS,
                owner_clicks_part_purchase_js_1.OTHER_BILL_DESIGN,
                owner_clicks_part_purchase_js_1.CREDIT_DESIGN,
            ]) {
                const title = !('kind' in design)
                    ? await (0, owner_clicks_part_purchase_js_1.clickCreditDesign)(o)
                    : design.kind === 'record'
                        ? await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design)
                        : design.kind === 'bill'
                            ? await (0, owner_clicks_designs_js_1.clickBillDesign)(o, design)
                            : await (0, owner_clicks_designs_js_1.clickSettlementDesign)(o, design);
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, design.entry);
            }
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 6);
            clock.mark('designs');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            const unused = {
                'Account code': '1010',
                'Kind (a core role name, such as cash)': 'cash',
                Name: 'Bank',
                'Active (yes or no)': 'no',
                'Current name (empty for a new code)': 'Bank',
                'Currently active (yes or no; empty for a new code)': 'yes',
            };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put account', unused, unused);
            const [receiving, chosen] = (0, owner_clicks_journey_js_1.stockAccounting)('Receive stock (Arrivals)');
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', receiving, chosen);
            clock.mark('company page');
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['S-01', 'Supplier A']]);
            // What the owner reads on the two stock pages after each arrival.
            const shows = async (expected, when) => {
                const stock = await (0, owner_clicks_distribution_js_1.stockPage)(o, 'Stock by item');
                const value = await (0, owner_clicks_distribution_js_1.stockPage)(o, 'Inventory value');
                strict_1.default.deepEqual({
                    onHand: stock['On hand'],
                    toCome: stock['On order'],
                    valued: value['On hand'],
                    value: value['Known value'],
                    average: value['Average cost'],
                    unvalued: value['Unvalued quantity'],
                }, { ...expected, valued: expected.onHand, unvalued: '0' }, 'the stock pages ' + when);
            };
            const received = (quantity, cost, value) => [
                [
                    'Seal kit (PART-AX19)',
                    'North depot (NORTH)',
                    quantity,
                    'EA',
                    'Order 1',
                    cost,
                    'complete',
                    value,
                    '0/1',
                ],
            ];
            // 10 ordered at CAD 2.50; 4 arrive at that price.
            const orderLine = 'Kits ordered';
            await (0, owner_clicks_part_purchase_js_1.clickPurchaseOrder)(o, {
                name: 'Order 1',
                line: orderLine,
                quantity: '10',
                rate: '2.5',
                amount: '25',
            });
            const first = await (0, owner_clicks_part_purchase_js_1.receivePart)(o, {
                name: 'Truck 1',
                line: 'First four',
                order: 'Order 1',
                orderLine,
                quantity: '4',
                cost: '2.5',
            });
            strict_1.default.deepEqual(first.rows, received('4', 'CAD 2.5', 'CAD 10.00'));
            await shows({ onHand: '4', toCome: '6', value: 'CAD 10.00', average: 'CAD 2.5' }, 'after the first arrival, with 6 still to come');
            // The other 6 arrive at CAD 3.25.
            const rest = await (0, owner_clicks_part_purchase_js_1.receivePart)(o, {
                name: 'Truck 2',
                line: 'Last six',
                order: 'Order 1',
                orderLine,
                quantity: '6',
                cost: '3.25',
            });
            strict_1.default.deepEqual(rest.rows, received('6', 'CAD 3.25', 'CAD 19.50'));
            await shows({
                onHand: '10',
                toCome: '0',
                value: 'CAD 29.50',
                average: 'CAD 2.95',
            }, 'after the rest arrived at another price');
            clock.mark('two arrivals');
            // The supplier bills 5 at CAD 3 for the 4 received at CAD 2.50: the
            // draft's page says both differences before anything is issued.
            const bill = await (0, owner_clicks_part_purchase_js_1.draftBill)(o, 'Bill 1', orderLine, {
                billed: '5',
                price: '3',
                amount: '15',
                delivery: 'First four',
            });
            strict_1.default.match(bill.page, /The charge is CAD 0\.5 higher per unit than the receipt\. Visible charge lines total 5 EA for this receipt line, 1 EA above its saved quantity\./u, 'a bill for more than arrived says nothing before it is issued');
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                accrued_liability: '-2950',
                inventory_asset: '2950',
            });
            const corrected = await (0, owner_clicks_part_purchase_js_1.correctBill)(o, {
                billed: '4',
                price: '2.5',
                amount: '10',
            });
            strict_1.default.match(corrected, /Compare saved prices/u);
            strict_1.default.doesNotMatch(corrected, /higher|above|Already billed/u);
            const billed = (amount) => [
                ['2400 Accrued liabilities', 'accrued liability', '', amount, ''],
                ['2000 Accounts payable', 'payable', '', '', amount],
            ];
            strict_1.default.deepEqual(await (0, owner_clicks_part_purchase_js_1.issueOpen)(o), billed('10.00'));
            // The same arrival drafted again: its page names the bill that has
            // it. Issue is pressed all the same, and is refused.
            const again = await (0, owner_clicks_part_purchase_js_1.draftBill)(o, 'Bill 1 again', orderLine, {
                billed: '4',
                price: '2.5',
                amount: '10',
                delivery: 'First four',
            });
            strict_1.default.match(again.page, /Already billed on SB-000001: 4 EA of this receipt line\. 0 EA left to bill\./u, 'the same arrival can be billed twice without a word');
            const owed = await (0, from_blank_journey_js_1.netByRole)(f);
            strict_1.default.equal(owed.payable, '-1000');
            const refusal = await o.pressRefused('Issue');
            strict_1.default.match(refusal, /Bill remains a draft .*Nothing was posted\. A bill can be issued only for all of an arrival that is not billed yet, at the quantity and price received, with the same supplier, order line, unit and currency\./u, 'the second bill for the same arrival is refused without the reason');
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), owed, 'the refused second bill changed the books');
            await o.press('Back to the bill');
            strict_1.default.equal(await o.heading(), 'Bill 1 again');
            // Another type of bill for the same arrival counts it too.
            const other = await (0, owner_clicks_part_purchase_js_1.draftBill)(o, 'Later bill 1', orderLine, { billed: '2', price: '2.5', amount: '5', delivery: 'First four' }, 'Later bill');
            strict_1.default.match(other.page, /Already billed on SB-000001: 4 EA of this receipt line\. 0 EA left to bill\./u, 'a bill of another type hides that this arrival is billed');
            strict_1.default.doesNotMatch(other.page, /unbilled|Not counted|not counted/u);
            const second = await (0, owner_clicks_part_purchase_js_1.draftBill)(o, 'Bill 2', orderLine, {
                billed: '6',
                price: '3.25',
                amount: '19.5',
                delivery: 'Last six',
            });
            strict_1.default.match(second.page, /The receipt is CAD 0\.75 higher per unit than the original request\./u, 'the page does not say the goods cost more than was ordered');
            strict_1.default.doesNotMatch(second.page, /Already billed|above/u);
            strict_1.default.deepEqual(await (0, owner_clicks_part_purchase_js_1.issueOpen)(o), billed('19.50'));
            clock.mark('two bills');
            // Bill 2 is paid in part, then the rest.
            const part = await (0, owner_clicks_part_purchase_js_1.paySupplier)(o, 'Payment 1', '12');
            strict_1.default.deepEqual(await (0, owner_clicks_part_purchase_js_1.useOnBill)(o, 'Bill 2 · SB-000002 · CAD 19.50', '12'), [['CAD 12.00', 'CAD 19.50', 'CAD 12']]);
            const last = await (0, owner_clicks_part_purchase_js_1.paySupplier)(o, 'Payment 2', '7.5');
            strict_1.default.deepEqual(await (0, owner_clicks_part_purchase_js_1.useOnBill)(o, 'Bill 2 · SB-000002 · CAD 7.50', '7.5'), [['CAD 7.50', 'CAD 7.50', 'CAD 7.5']]);
            clock.mark('two payments');
            // Goods cannot go back at the cost they came in at (listed gap): a
            // received arrival offers no such step, so no stock moves here.
            await o.sidebar('Arrivals');
            await o.open('Truck 1');
            const offered = await page.locator('main button').allInnerTexts();
            strict_1.default.doesNotMatch(offered.join('|'), /return|put back|send back/iu);
            // What the supplier takes off is a credit used on the open bill.
            const credit = await (0, owner_clicks_part_purchase_js_1.supplierCredit)(o, 'Credit 1', 'Off for two damaged kits', '5');
            strict_1.default.deepEqual(credit.rows, [
                ['6000 Operating expenses', 'expense', '', '', '5.00'],
                ['2000 Accounts payable', 'payable', '', '5.00', ''],
            ]);
            strict_1.default.deepEqual(await (0, owner_clicks_part_purchase_js_1.useOnBill)(o, 'Bill 1 · SB-000001 · CAD 10.00', '5'), [['CAD 5.00', 'CAD 10.00', 'CAD 5']]);
            clock.mark('credit');
            // The books and the stock on the product's pages, then as stored.
            const onScreen = await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit');
            const accounts = onScreen.trial.find((table) => table.caption === 'Account balances').rows;
            strict_1.default.deepEqual(accounts.map((row) => row.slice(1)), [
                ['1000', 'Cash on hand', 'asset', '0.00', '19.50'],
                ['1200', 'Inventory', 'asset', '29.50', '0.00'],
                ['2000', 'Accounts payable', 'liability', '0.00', '5.00'],
                ['6000', 'Operating expenses', 'expense', '0.00', '5.00'],
            ], 'the trial balance on the company page');
            const inventory = accounts.find((row) => row[1] === '1200');
            strict_1.default.equal(onScreen.value?.['Known value'], 'CAD ' + inventory[4], 'the inventory value page and the ledger disagree');
            strict_1.default.equal(onScreen.stock?.['On hand'], '10');
            clock.mark('books and stock on screen');
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [
                { record: first.record, quantity: '4', value: '10' },
                { record: rest.record, quantity: '6', value: '19.5' },
            ], 'expected two receipts, each at its own cost, and no other movement');
            const net = await (0, from_blank_journey_js_1.netByRole)(f);
            strict_1.default.deepEqual(net, {
                accrued_liability: '0',
                cash: '-1950',
                expense: '-500',
                inventory_asset: '2950',
                payable: '-500',
            });
            const documents = [
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_supplier_bill', bill.record),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_supplier_bill', again.record),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_later_bill', other.record),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_supplier_bill', second.record),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_outgoing_funds', part),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_outgoing_funds', last),
                await (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_supplier_credit', credit.record),
            ];
            strict_1.default.deepEqual(documents, [
                { state: 'partially_settled', number: 'SB-000001', balance: '5' },
                { state: 'draft', number: null, balance: null },
                { state: 'draft', number: null, balance: null },
                { state: 'settled', number: 'SB-000002', balance: '0' },
                { state: 'settled', number: 'OUT-000001', balance: '0' },
                { state: 'settled', number: 'OUT-000002', balance: '0' },
                { state: 'settled', number: 'SC-000001', balance: '0' },
            ]);
            o.assertClean('while the order arrived in parts');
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
