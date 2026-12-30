"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-59 (estimate 650 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_deposit_js_1 = require("../helpers/owner-clicks-deposit.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
// OWNER-DEPOSIT-1: the owner alone, from a blank company, clicks the design
// of an order type with a customer invoice, a customer receipt, a hold of
// that receipt's money for an order, and a refund of it. Then CAD 300 comes
// in, all of it is held for one order, given back, CAD 80.05 pays an invoice
// and CAD 219.95 is returned. The hosting steps before the first click, the
// honesty rules and the request log are those of owner-clicks-sale.
(0, node_test_1.default)("an owner alone holds a customer's money for a record, gives it back and uses it by clicking", async (t) => {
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
            // Four designs, each clicked, sent, approved alone and live.
            const goLive = async (title, entry) => {
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, entry);
            };
            const [ordered, arrivals, order, receipt] = owner_clicks_purchase_designs_js_1.SALE_DESIGNS;
            strict_1.default.ok(ordered?.kind === 'record' && arrivals?.kind === 'record');
            strict_1.default.ok(order?.kind === 'record' && receipt?.kind === 'settlement');
            for (const design of [ordered, arrivals])
                await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design), design.entry);
            await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, order), order.entry);
            await goLive(await (0, owner_clicks_designs_js_1.clickSettlementDesign)(o, receipt), receipt.entry);
            for (const design of [owner_clicks_deposit_js_1.HOLD_DESIGN, owner_clicks_deposit_js_1.REFUND_DESIGN])
                await goLive(await (0, owner_clicks_deposit_js_1.clickCreditUseDesign)(o, design), design.entry);
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 6);
            clock.mark('designs');
            // The books. The starter chart has two cash accounts; a refund needs
            // one, so the owner switches off the one they do not use.
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            const unused = {
                'Account code': '1000',
                'Kind (a core role name, such as cash)': 'cash',
                Name: 'Cash on hand',
                'Active (yes or no)': 'no',
                'Current name (empty for a new code)': 'Cash on hand',
                'Currently active (yes or no; empty for a new code)': 'yes',
            };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put account', unused, unused);
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['C-01', 'Customer A']]);
            // The order the money is held for, saved and opened.
            await o.sidebar('Dispatch orders');
            await o.press('New');
            await o.fill('Name', 'Order 1');
            await o.fill('Currency', 'CAD');
            await o.choose('Location', 'North', 'North depot');
            await o.choose('Customer', 'Customer', 'Customer A');
            await o.fill('Line 1 description', 'Six pieces');
            await o.fill('Line 1 requested', '6');
            await o.fill('Line 1 quote', '1.23');
            await o.fill('Line 1 charge', '80.05');
            await o.fill('Line 1 batch size', '8');
            await o.choose('Line 1 product', 'Seal', 'Seal kit');
            await o.press('Save draft');
            strict_1.default.equal(await o.heading(), 'Order 1');
            await o.press('Open');
            await o.press('Confirm Open');
            clock.mark('books and order');
            // ---- CAD 300 comes in and is held for the order.
            const money = await (0, owner_clicks_deposit_js_1.clickMoney)(o, 'Customer receipt', 'Money received', '300');
            await o.press('Issue');
            await (0, owner_clicks_deposit_js_1.confirmIssue)(o);
            const credit = 'Money received · RC-000001';
            const RECEIVED = [['1050', 'Undeposited funds', '300.00', '0.00']];
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), [
                ...RECEIVED,
                ['1100', 'Accounts receivable', '0.00', '300.00'],
            ]);
            const hold = await (0, owner_clicks_deposit_js_1.clickMoney)(o, 'Held money', 'Held for order 1', '300', 'Order 1');
            await (0, owner_clicks_deposit_js_1.chooseCredit)(o, page, credit);
            const taken = await (0, owner_clicks_deposit_js_1.confirmIssue)(o);
            strict_1.default.deepEqual((0, owner_clicks_deposit_js_1.legs)(taken), [
                ['1100 Accounts receivable', '300.00', ''],
                ['2500 Other current liabilities', '', '300.00'],
            ], 'the review did not book held money as owed back');
            // The page and the books say the same amount.
            const HELD = [
                ...RECEIVED,
                ['2500', 'Other current liabilities', '0.00', '300.00'],
            ];
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), HELD, 'the held money is not owed back in the books');
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.heldOnOrder)(o, 'Order 1'), {
                held: 'CAD 300.00',
                unvoided: undefined,
                none: false,
                rows: [['HM-000001', 'CAD 300.00', 'Held']],
            }, 'the order does not show the money it holds');
            // Cancel warns, and is still only a warning; the owner goes back.
            await o.press('Cancel');
            strict_1.default.match(await page.locator('main [data-held-money]').innerText(), /^Still booked as held for this record and owed back: CAD 300\.00\. /u, 'cancelling did not warn about the money it holds');
            await o.press('Back to record');
            clock.mark('received and held');
            // ---- While held it is neither held again nor paid out.
            const twice = await (0, owner_clicks_deposit_js_1.clickMoney)(o, 'Held money', 'Held twice', '300', 'Order 1');
            await (0, owner_clicks_deposit_js_1.creditRefused)(o, page, credit, 'the same receipt was held twice');
            const early = await (0, owner_clicks_deposit_js_1.clickMoney)(o, 'Customer refund', 'Returned too early', '219.95');
            await (0, owner_clicks_deposit_js_1.creditRefused)(o, page, credit, 'money still held was offered for a refund');
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), HELD, 'a refusal posted');
            clock.mark('refusals');
            // ---- Release on the receipt, then void the hold.
            await o.sidebar('Customer receipt');
            await o.open('Money received');
            await o.press('Show held amounts');
            await o.press('Release');
            const release = await o.preview();
            strict_1.default.deepEqual([release.summary, release.rows], [
                'Release CAD 300.00 applied from RC-000001 to HM-000001?',
                [['HM-000001', 'CAD 300.00']],
            ]);
            await o.press('Confirm release of an applied amount');
            // Between the two confirmations the page and the books agree.
            const between = await (0, owner_clicks_deposit_js_1.heldOnOrder)(o, 'Order 1');
            strict_1.default.equal(between.unvoided, 'CAD 300.00', 'released money not yet voided is not named');
            strict_1.default.equal(between.held, undefined);
            strict_1.default.deepEqual(between.rows, [
                ['HM-000001', 'CAD 300.00', 'Released, not voided yet'],
            ]);
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), HELD);
            await o.sidebar('Held money');
            await o.open('Held for order 1');
            await o.pressVoid('Entered by mistake');
            await o.press('Confirm Void');
            strict_1.default.match(await o.text(), /Void complete\./u);
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.heldOnOrder)(o, 'Order 1'), {
                held: undefined,
                unvoided: undefined,
                none: true,
                rows: [
                    [
                        'HM-000001',
                        'CAD 300.00',
                        'Given back to the customer’s credit',
                    ],
                ],
            }, 'the order still shows money after the hold was voided');
            clock.mark('released and voided');
            // ---- CAD 80.05 pays an invoice, the rest goes back.
            await o.sidebar('Customer bill');
            await o.press('New');
            await o.fill('Name', 'Charge');
            await o.fill('Currency', 'CAD');
            await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
            await o.choose('Customer', 'Customer', 'Customer A');
            await o.fill('Line 1 item', 'Six pieces');
            await o.fill('Line 1 amount', '80.05');
            await o.press('Save draft');
            const invoice = o.record();
            await o.press('Issue');
            await (0, owner_clicks_deposit_js_1.confirmIssue)(o);
            await o.sidebar('Customer receipt');
            await o.open('Money received');
            await o.press('Show open balances');
            await o.fill('Document', 'Charge · CB-000001 · CAD 80.05');
            await o.fill('Amount to apply (CAD)', '80.05');
            await o.press('Review payment');
            strict_1.default.deepEqual((await o.preview()).rows, [
                ['CAD 300.00', 'CAD 80.05', 'CAD 80.05'],
            ]);
            await o.press('Confirm payment application');
            strict_1.default.match(await o.text(), /Applied 80\.05 CAD Balance 219\.95 CAD/u);
            // The refund drafted while the money was held can go out now.
            await o.sidebar('Customer refund');
            await o.open('Returned too early');
            await (0, owner_clicks_deposit_js_1.chooseCredit)(o, page, credit);
            const paid = await (0, owner_clicks_deposit_js_1.confirmIssue)(o);
            strict_1.default.deepEqual((0, owner_clicks_deposit_js_1.legs)(paid), [
                ['1010 Bank', '', '219.95'],
                ['1100 Accounts receivable', '219.95', ''],
            ], 'the refund did not pay out the rest');
            // Nothing is held any more, so closing the order says nothing.
            await o.sidebar('Dispatch orders');
            await o.open('Order 1');
            await o.press('Close');
            await o.preview();
            strict_1.default.equal(await page.locator('main [data-held-money]').count(), 0);
            await o.press('Confirm Close');
            clock.mark('invoice, refund and close');
            // ---- Zero, on the pages first.
            await o.sidebar('Customer receipt');
            await o.open('Money received');
            strict_1.default.match(await o.text(), /Applied 300\.00 CAD Balance 0\.00 CAD/u, 'the receipt has money left over');
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), [
                ['1010', 'Bank', '0.00', '219.95'],
                ['1050', 'Undeposited funds', '300.00', '0.00'],
                ['4000', 'Revenue', '0.00', '80.05'],
            ], 'receivable and held money are not back at zero');
            // Then the database: the same, and the refused drafts never issued.
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                cash: '-21995',
                other_current_liability: '0',
                receivable: '0',
                revenue: '-8005',
                undeposited_funds: '30000',
            });
            const document = (type, id) => (0, owner_clicks_journey_js_1.clickedDocument)(f, 'custom_' + type, id);
            strict_1.default.deepEqual([
                await document('customer_receipt', money),
                await document('customer_bill', invoice),
                await document('customer_refund', early),
                await document('held_money', hold),
                (await document('held_money', twice)).state,
            ], [
                { state: 'settled', number: 'RC-000001', balance: '0' },
                { state: 'settled', number: 'CB-000001', balance: '0' },
                { state: 'settled', number: 'RF-000001', balance: '0' },
                { state: 'void', number: 'HM-000001', balance: '0' },
                'draft',
            ]);
            o.assertClean('while money was held, given back and used');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
            const size = await f.pool.query(`SELECT (pg_database_size(current_database())/1048576)::int AS mb,
                  (SELECT sum(size)/1048576 FROM pg_ls_waldir())::int AS wal`);
            t.diagnostic('database MB: ' + JSON.stringify(size.rows[0]));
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
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        for (const line of clicks?.trace() ?? [])
            t.diagnostic(line);
        t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
    t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
