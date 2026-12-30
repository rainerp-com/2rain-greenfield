"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-576 (estimate 200 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const installed_design_js_1 = require("../helpers/installed-design.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// PREPAID-SPREAD-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes: a bill of 1,200.00 for twelve months waits in
// Prepaid expenses, the month that is due is read and booked, the bill is not
// voided under it, and the rest is booked once when the cost ends early. A
// signed-in owner may not make the choice yet, so the design is installed.
const NS = 'northstar.app:';
const BOOK = 'Book the months that are due';
/**
 * The first day of the month `n` months from the one that is due first. One month
 * is due and no other: that is the last one, and on the last day of a month, when
 * it is due itself, this one.
 */
const month = (() => {
    const [y, m, d] = (0, owner_clicks_journey_js_1.companyToday)().split('-').map(Number);
    const first = d === new Date(Date.UTC(y, m, 0)).getUTCDate() ? m - 1 : m - 2;
    return (n) => new Date(Date.UTC(y, first + n, 1)).toISOString().slice(0, 10);
})();
const INSTALLED = [
    {
        name: 'Supplier bills',
        draft: (authored) => {
            const change = (0, index_js_1.draftSupplierSettlement)(authored, 'Office bill', {
                target: NS + 'entity.party',
                prefix: 'OB',
                paymentLabel: 'Office payment',
                paymentPrefix: 'OP',
                applicationLabel: 'Office allocation',
            });
            return {
                ...change,
                patches: change.patches.map((member) => member.kind ===
                    'declareOpenItemPosting' &&
                    member.entity ===
                        NS + 'entity.custom_office_bill'
                    ? {
                        ...member,
                        spreadCosts: 'northstar.ledger:role.prepaid_expense',
                    }
                    : member),
            };
        },
    },
];
(0, node_test_1.default)('PREPAID-SPREAD-1: an owner books a cost month by month and ends it early, by clicking', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let clicks;
    let worker;
    try {
        await (0, installed_design_js_1.withInstalled)(INSTALLED, (initial) => (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            requests.splice(0);
            await o.watch();
            await o.home();
            const openCompany = async () => {
                await o.sidebar('Companies');
                await o.open('DEFAULT');
            };
            await openCompany();
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            await o.sidebar('Customers and suppliers');
            await o.press('New');
            await o.fill('Number', 'S-01');
            await o.fill('Name', 'Insurer A');
            await o.press('Save');
            clock.mark('company and supplier');
            await o.sidebar('Office bill');
            await o.press('New');
            await o.fill('Name', 'Policy of the year');
            await o.fill('Currency', 'CAD');
            await o.fill('Document date', month(0));
            await o.choose('Supplier', 'Insurer', 'Insurer A');
            await o.fill('Line 1 item', 'Insurance for twelve months');
            await o.fill('Line 1 amount', '1200');
            await o.fill('Line 1 cost from', month(0));
            await o.fill('Line 1 number of months', '12');
            await o.press('Save draft');
            await o.press('Issue');
            const issue = await o.preview();
            strict_1.default.match(issue.summary, /CAD 1200\.00 waits in Prepaid expenses and is booked as a cost in 12 monthly shares, .*: 100\.00 a month\./u);
            await o.press('Confirm Issue');
            strict_1.default.match(await o.text(), /Issue complete\./u);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                prepaid_expense: '120000',
                payable: '-120000',
            });
            clock.mark('bill');
            await openCompany();
            await o.press('Review ' + BOOK);
            const share = await o.preview();
            strict_1.default.match(share.summary, /\(1 of 12\): 100\.00\./u);
            strict_1.default.deepEqual(share.rows.map((row) => row.slice(1)), [
                ['100.00', ''],
                ['', '100.00'],
            ]);
            strict_1.default.deepEqual((await (0, from_blank_journey_js_1.netByRole)(f)).expense, undefined, 'a month was booked before the yes');
            await o.press('Confirm ' + BOOK);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                expense: '10000',
                prepaid_expense: '110000',
                payable: '-120000',
            });
            clock.mark('one month');
            await o.sidebar('Office bill');
            await o.open('Policy of the year');
            await o.pressVoid('Entered by mistake');
            const refused = await o.pressRefused('Confirm Void');
            strict_1.default.match(refused, /cannot be voided while months of its cost are in the books: \d{4}-\d\d-\d\d 100\.00\. Undo them first/u);
            clock.mark('void refused');
            await o.home();
            await openCompany();
            await o.press('Review ' + BOOK);
            strict_1.default.equal(await o.heading(), 'No month is due now');
            await o.tick(`OB-000001: CAD 1100.00 left, 11 months, the last ${month(11).slice(0, 7)}`);
            await o.press('Review the rest');
            const rest = await o.preview();
            strict_1.default.ok(rest.summary.includes(`OB-000001: ${month(1).slice(0, 7)} to ${month(11).slice(0, 7)}, CAD 1100.00 in all. No month of this bill comes after it.`), rest.summary);
            strict_1.default.deepEqual(rest.rows.map((row) => row.slice(1)), [
                ['1100.00', ''],
                ['', '1100.00'],
            ]);
            await o.press('Confirm ' + BOOK);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                expense: '120000',
                prepaid_expense: '0',
                payable: '-120000',
            });
            clock.mark('ended early');
            o.assertClean('during the journey');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            initial,
            onErpRequest: ({ method, path }) => {
                requests.push({ method, path });
            },
        }));
    }
    catch (error) {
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
    t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
