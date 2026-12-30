"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-73 (estimate 601 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// UNIT-EXCHANGE-1, clicked by the owner alone from a blank company, under the
// honesty rules of owner-clicks-purchase.test.ts (own processes, own logins,
// controls found by their words, the owner approves on Decisions, the page's
// request log matches the listener's one for one).
//
// The owner designs a booking that moves stock and ticks that the booked one
// can be exchanged. Five are received at CAD 4. The first tester goes out on a
// visit, breaks down, and the owner exchanges it: another visit has the third
// one, which is refused with its reason before any confirmation; the second one
// is free, the page says what comes back and what goes out, and one
// confirmation does both. The visit goes on, its return brings the second one
// back, and the company's books never move after the receipt.
const BOOKING = {
    name: 'Visit',
    booked: 'Tool',
    title: 'Tool and Visit: new record types and 7 more changes',
    exchange: true,
};
const [ONE, TWO, THREE] = [1, 2, 3].map((n) => `Pressure tester ${String(n)}`);
const [HOME, OUT] = ['North depot', 'Out with customers'];
/** Wall time in the business calendar, as the Start and End fields take it. */
const wallTime = (ms) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
})
    .format(new Date(ms))
    .replace(' ', 'T');
/** "Stock by location": each place of the item, by its code, with what is on hand there. */
async function byLocation(o) {
    await o.sidebar('Stock by location');
    const table = await o.table();
    const column = (name) => {
        const at = table.columns.findIndex((c) => c.startsWith(name));
        strict_1.default.ok(at >= 0, name + ' not in ' + JSON.stringify(table.columns));
        return at;
    };
    const [item, place, hand] = ['Item', 'Location', 'On hand'].map(column);
    return Object.fromEntries(table.rows
        .filter((row) => row[item] === 'Seal kit')
        .map((row) => [row[place], row[hand]]));
}
(0, node_test_1.default)('an owner alone exchanges a unit that broke down during a visit, and the visit goes on', async (t) => {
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
            clock.mark('sign-in and warehouse');
            const live = async (title, entry) => {
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, entry);
            };
            for (const design of owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS) {
                strict_1.default.equal(design.kind, 'record');
                await live(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design), design.entry);
            }
            await live(await (0, owner_clicks_designs_js_1.clickBookingDesign)(o, BOOKING), 'Tool');
            strict_1.default.ok(await o.hasSidebarEntry('Visit'));
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, 3);
            clock.mark('designs');
            // The company keeps books and stock accounting.
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            const [receiving, chosen] = (0, owner_clicks_journey_js_1.stockAccounting)('Receive stock (Arrivals)');
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', receiving, chosen);
            clock.mark('company page');
            // Five in stock at CAD 4.
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['S-01', 'Supplier A']]);
            await (0, owner_clicks_journey_js_1.clickSupply)(o, {
                request: 'Request 1',
                line: 'First request line',
                quantity: '5',
                rate: '7',
                amount: '35',
                arrival: 'First delivery',
                cost: '4',
                receivedDaysAgo: 5,
            });
            await o.press('Receive stock');
            await o.press('Confirm Receive stock');
            strict_1.default.match(await o.text(), /Receive stock complete\./u);
            strict_1.default.deepEqual(await byLocation(o), { NORTH: '5' });
            const books = await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit');
            const ledger = await (0, from_blank_journey_js_1.netByRole)(f);
            strict_1.default.deepEqual(ledger, {
                accrued_liability: '-2000',
                inventory_asset: '2000',
            });
            clock.mark('receive');
            // The place it is at when it is out, the units, and who books them.
            await o.sidebar('Locations');
            await o.press('New');
            await o.fill('Code', 'OUT');
            await o.fill('Name', OUT);
            await o.fill('Type', 'Warehouse');
            await o.press('Save');
            for (const unit of [ONE, TWO, THREE]) {
                await o.sidebar('Tool');
                await o.press('New');
                await o.fill('Name', unit);
                await o.fill('Stock item', 'Seal kit');
                await o.fill('Kept at', HOME);
                await o.fill('Out at', OUT);
                await o.press('Save');
            }
            const open = async (visit) => {
                await o.sidebar('Visit');
                await o.open(visit);
            };
            const hold = async (visit, unit, from) => {
                await o.sidebar('Visit');
                await o.press('New');
                await o.fill('Name', visit);
                await o.press('Save');
                await open(visit);
                await o.press('Hold Tool');
                await o.fill('Start', wallTime(from));
                await o.fill('End', wallTime(from + 3 * 3_600_000));
                await o.fill('Which Tool', unit);
                await o.press('Review Hold Tool');
                await o.press('Confirm Hold Tool');
                strict_1.default.match(await o.text(), /Hold Tool: done/u);
                await o.press('Back to order');
                await o.press('Confirm Tool');
                await o.press('Review Confirm Tool');
                await o.press('Confirm Confirm Tool');
                strict_1.default.match(await o.text(), /Confirm Tool: done/u);
            };
            // Somebody else has the third one from an hour after the start.
            await hold('Second visit', THREE, Date.now() + 3_600_000);
            const from = Math.ceil(Date.now() / 60_000 + 0.7) * 60_000;
            await hold('First visit', ONE, from);
            clock.mark('book');
            await page.waitForTimeout(Math.max(0, from - Date.now()) + 1_000);
            await open('First visit');
            await o.press('Hand over Tool');
            await o.press('Review Hand over Tool');
            await o.press('Confirm Hand over Tool');
            strict_1.default.match(await o.text(), /Hand over Tool: done/u);
            strict_1.default.deepEqual(await byLocation(o), { NORTH: '4', OUT: '1' });
            clock.mark('hand over');
            // It breaks down. The third one is taken later: said before any yes.
            await open('First visit');
            await o.press('Exchange Tool');
            await o.fill('Which other Tool', THREE);
            await o.press('Review Exchange Tool');
            strict_1.default.match(await o.text(), new RegExp(`${THREE} is not free for the rest of this booking, until [0-9: -]+: it is taken from [0-9: -]+ by another booking\\. Choose another one\\.`, 'u'));
            await o.press('Edit inputs');
            await o.fill('Which other Tool', TWO);
            await o.fill('Note', 'It leaks');
            await o.press('Review Exchange Tool');
            const review = await o.text();
            for (const said of [
                `${ONE} comes back and ${TWO} goes out. The booking goes on until`,
                'The hours, the price and this record do not change. Time is billed as one stretch.',
                `Comes back to stock: 1 EA of Seal kit moves from ${OUT} to ${HOME}.`,
                `Leaves stock: 1 EA of Seal kit moves from ${HOME} to ${OUT}.`,
            ])
                strict_1.default.ok(review.includes(said), said + ' is not in: ' + review);
            strict_1.default.equal((await (0, owner_clicks_journey_js_1.stockMovements)(f)).length, 3, 'the review moved');
            await o.press('Confirm Exchange Tool');
            strict_1.default.match(await o.text(), /Exchange Tool: done/u);
            clock.mark('exchange');
            // One is out as before, but another one; nothing in the books moved.
            strict_1.default.deepEqual(await byLocation(o), { NORTH: '4', OUT: '1' });
            strict_1.default.deepEqual((await o.table('Held by bookings')).rows, [
                ['Seal kit', HOME, '4', '1', '0', '3', THREE],
                ['Seal kit', OUT, '1', '1', '0', '0', TWO + ' (out)'],
            ]);
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit'), books);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), ledger);
            clock.mark('out, on screen');
            // Both pages say which units the visit had, and when.
            await open('First visit');
            strict_1.default.match(await o.text(), new RegExp(`Tool was exchanged: ${ONE} from [0-9: -]+ to [0-9: -]+, then ${TWO} since [0-9: -]+\\.`, 'u'));
            for (const [unit, when] of [
                [ONE, 'from [0-9: -]+ to [0-9: -]+'],
                [TWO, 'since [0-9: -]+'],
            ]) {
                await o.sidebar('Tool');
                await o.open(unit);
                strict_1.default.match(await o.text(), new RegExp(`Out on bookings that were exchanged: First visit ${when}\\.`, 'u'));
            }
            clock.mark('both pages');
            await open('First visit');
            await o.press('Return Tool');
            await o.press('Review Return Tool');
            strict_1.default.ok((await o.text()).includes(TWO), 'the return names the other');
            await o.press('Confirm Return Tool');
            strict_1.default.match(await o.text(), /Return Tool: done/u);
            const back = await byLocation(o);
            strict_1.default.equal(back.NORTH, '5');
            strict_1.default.ok(['0', undefined].includes(back.OUT), JSON.stringify(back));
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit'), books);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), ledger);
            clock.mark('take back');
            // Read only: the receipt, and four moves of one each way.
            strict_1.default.deepEqual((await (0, owner_clicks_journey_js_1.stockMovements)(f)).map((m) => Number(m.quantity)).sort(), [-1, -1, -1, -1, 1, 1, 1, 1, 5]);
            o.assertClean('during the booking');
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
