"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-342 (estimate 339 s)
/**
 * MONEY-TO-BANK-1, money that needs no trip to the bank. The owner alone,
 * from a blank company, clicks an order type with a customer invoice and a
 * payment type for it that "Goes straight to the bank account"; sends each
 * for review, approves it and sees it live. One customer then pays that way:
 * the money is in the account the owner picks and never waits for a deposit.
 * The hosting steps, the honesty rules and the request log are those of
 * owner-clicks-deposit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_deposit_js_1 = require("../helpers/owner-clicks-deposit.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const three_in_one_money_js_1 = require("../helpers/three-in-one-money.js");
(0, node_test_1.default)('a payment type made in Customize goes straight to the bank: approved, live, and its money never waits', async (t) => {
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
            clock.mark('invoice type live');
            await goLive(await (0, owner_clicks_designs_js_1.clickSettlementDesign)(o, {
                ...receipt,
                name: 'Bank transfers',
                title: 'Bank transfers and Transfer uses: new record types and 7 more changes',
                prefix: 'BT',
                application: 'Transfer uses',
                received: {
                    choice: 'Goes straight to the bank account',
                    says: /Issuing a receipt debits the bank account and credits receivables\. This money never waits for a deposit\./u,
                },
            }), 'Bank transfers');
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 4);
            clock.mark('bank payment type live');
            // Both cash accounts of the starter chart stay in use.
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['C-01', 'Customer A']]);
            await o.sidebar('Customer bill');
            await o.press('New');
            await o.fill('Name', 'Charge');
            await o.fill('Currency', 'CAD');
            await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
            await o.choose('Customer', 'Customer', 'Customer A');
            await o.fill('Line 1 item', 'Service');
            await o.fill('Line 1 amount', '15');
            await o.press('Save draft');
            await o.press('Issue');
            await (0, owner_clicks_deposit_js_1.confirmIssue)(o);
            await (0, owner_clicks_deposit_js_1.clickMoney)(o, 'Bank transfers', 'Transfer 1', '15');
            await o.press('Issue');
            strict_1.default.deepEqual(await (0, three_in_one_money_js_1.pickAccount)(o, page, three_in_one_money_js_1.BANK), [
                [three_in_one_money_js_1.BANK, '15.00', ''],
                ['1100 Accounts receivable', '', '15.00'],
            ]);
            await o.press('Show open balances');
            await o.fill('Document', 'Charge · CB-000001 · CAD 15.00');
            await o.fill('Amount to apply (CAD)', '15');
            await o.press('Review payment');
            await o.press('Confirm payment application');
            strict_1.default.match(await o.text(), /Applied 15\.00 CAD Balance 0\.00 CAD/u);
            strict_1.default.deepEqual(await (0, three_in_one_money_js_1.depositPage)(o, page), {
                says: 'No payment is waiting to be banked, and undeposited funds is zero.',
                offers: [],
            }, 'money already in the bank waits for a deposit');
            strict_1.default.deepEqual(await (0, owner_clicks_deposit_js_1.trialBalance)(o), [
                ['1010', 'Bank', '15.00', '0.00'],
                ['4000', 'Revenue', '0.00', '15.00'],
            ]);
            const net = await (0, from_blank_journey_js_1.netByRole)(f);
            strict_1.default.deepEqual(Object.fromEntries(Object.entries(net).filter(([, amount]) => amount !== '0')), { cash: '1500', revenue: '-1500' });
            clock.mark('one payment in the bank');
            o.assertClean('while a payment went straight to the bank');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
            const { rows } = await f.pool.query('SELECT pg_database_size(current_database())::text AS size');
            t.diagnostic('database bytes at the end: ' + rows[0].size);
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
        t.diagnostic('staff worker: ' + (worker?.output() ?? '').slice(-3000));
        throw error;
    }
    t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
