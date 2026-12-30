"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-110 (estimate 532 s)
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
// UNIT-STOCK-2, clicked by the owner alone from a blank company, under the
// honesty rules of owner-clicks-purchase.test.ts: the hosting company's two
// steps come first, the staff ERP, identity service and worker run as their
// own processes with their own database logins, every control is found by the
// words a person reads, every design is approved by the owner on Decisions,
// nothing is posted beside the browser, and the page's request log matches the
// ERP listener's one for one.
//
// The owner designs the request and the arrival that stock an item, and a
// booking that moves stock ("Bookings that move stock" on Customize: a record
// type that is booked, with its item, where it is kept and where it is when it
// is out, and the record type that books it). They keep stock accounting on,
// receive five at CAD 4, book one of them by name, hand it over after reading
// what will move, see it at its out place on "Stock by location" (four and
// one, five in all on "Stock by item" and "Inventory value"), and take it
// back. The company's books never move after the receipt.
//
// BOOKING-TIMES-1: a second one went out two days ago and came back yesterday,
// and nobody wrote it down. The owner states both times on the confirmations;
// the booking and its stock keep them. Only the booking engine's clock is set
// back, while that booking is held and confirmed: nobody can wait two days.
const BOOKING = {
    name: 'Visit',
    booked: 'Tool',
    title: 'Tool and Visit: new record types and 6 more changes',
    lateDays: '3',
};
const UNIT = 'Pressure tester 1';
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
(0, node_test_1.default)('an owner alone books, hands over and takes back a unit that is in stock', async (t) => {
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
            // The place it is at when it is out, the unit, and who books it.
            await o.sidebar('Locations');
            await o.press('New');
            await o.fill('Code', 'OUT');
            await o.fill('Name', OUT);
            await o.fill('Type', 'Warehouse');
            await o.press('Save');
            await o.sidebar('Tool');
            await o.press('New');
            await o.fill('Name', UNIT);
            await o.fill('Stock item', 'Seal kit');
            await o.fill('Kept at', HOME);
            await o.fill('Out at', OUT);
            await o.press('Save');
            strict_1.default.equal(await o.heading(), 'Edit ' + UNIT);
            const open = async () => {
                await o.sidebar('Visit');
                await o.open('First visit');
            };
            await o.sidebar('Visit');
            await o.press('New');
            await o.fill('Name', 'First visit');
            await o.press('Save');
            await open();
            // Hours that have begun are refused in words, and nothing is held.
            const hold = async (from) => {
                await o.fill('Start', wallTime(from));
                await o.fill('End', wallTime(Date.now() + 3 * 3_600_000));
                await o.fill('Which Tool', UNIT);
                await o.press('Review Hold Tool');
                await o.press('Confirm Hold Tool');
            };
            await o.press('Hold Tool');
            await hold(Date.now() - 600_000);
            strict_1.default.match(await o.text(), /The start has already passed\./u);
            const from = Math.ceil(Date.now() / 60_000 + 0.5) * 60_000;
            await hold(from);
            strict_1.default.match(await o.text(), /Hold Tool: done/u);
            await o.press('Back to order');
            await o.press('Confirm Tool');
            await o.press('Review Confirm Tool');
            await o.press('Confirm Confirm Tool');
            strict_1.default.match(await o.text(), /Confirm Tool: done/u);
            // Booking alone moves nothing.
            strict_1.default.deepEqual(await byLocation(o), { NORTH: '5' });
            // BOOKED-STOCK-1: the same page says how much of it is booked.
            const held = async () => (await o.table('Held by bookings')).rows;
            const booked = [['Seal kit', HOME, '5', '1', '0', '4', UNIT]];
            strict_1.default.deepEqual(await held(), booked);
            await o.sidebar('Items');
            await o.open('PART-AX19');
            strict_1.default.deepEqual(await held(), booked, "the item's own page");
            clock.mark('book');
            // Its hours begin; the review names the item and both places.
            await page.waitForTimeout(Math.max(0, from - Date.now()) + 1_000);
            await open();
            await o.press('Hand over Tool');
            await o.press('Review Hand over Tool');
            strict_1.default.match(await o.text(), new RegExp(`Stock: 1 EA of Seal kit moves from ${HOME} to ${OUT}\\.`));
            strict_1.default.equal((await (0, owner_clicks_journey_js_1.stockMovements)(f)).length, 1, 'the review moved');
            await o.press('Confirm Hand over Tool');
            strict_1.default.match(await o.text(), /Hand over Tool: done/u);
            clock.mark('hand over');
            // Out: counted once, at its out place; nothing in the books moved.
            strict_1.default.deepEqual(await byLocation(o), { NORTH: '4', OUT: '1' });
            strict_1.default.deepEqual(await held(), [
                ['Seal kit', OUT, '1', '1', '0', '0', UNIT + ' (out)'],
            ]);
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit'), books, 'stock by item, inventory value or the trial balance moved');
            strict_1.default.equal(books.stock?.['On hand'], '5');
            strict_1.default.equal(books.value?.['On hand'], '5');
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), ledger);
            clock.mark('out, on screen');
            await open();
            await o.press('Return Tool');
            await o.press('Review Return Tool');
            strict_1.default.match(await o.text(), new RegExp(`Stock: 1 EA of Seal kit moves from ${OUT} to ${HOME}\\.`));
            await o.press('Confirm Return Tool');
            strict_1.default.match(await o.text(), /Return Tool: done/u);
            const back = await byLocation(o);
            strict_1.default.equal(back.NORTH, '5');
            strict_1.default.doesNotMatch(await o.text(), /Held by bookings/u);
            strict_1.default.ok(['0', undefined].includes(back.OUT), JSON.stringify(back));
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit'), books);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), ledger);
            clock.mark('take back');
            // Read only: the receipt and two moves of one, no value on a move,
            // and stock accounting says why there is none.
            const moves = await (0, owner_clicks_journey_js_1.stockMovements)(f);
            strict_1.default.deepEqual(moves.map((m) => m.quantity).sort(), [
                '-1',
                '-1',
                '1',
                '1',
                '5',
            ]);
            const outcomes = await f.pool.query(`SELECT disposition AS outcome, count(*)::int AS n
             FROM platform.stock_accounting_outcomes
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)
            GROUP BY 1 ORDER BY 1`, [realm.tenantId, realm.environmentId, f.company]);
            strict_1.default.deepEqual(outcomes.rows.find((row) => row.outcome === 'neutralTransfer'), { outcome: 'neutralTransfer', n: 2 });
            // The second one, recorded late.
            const SECOND = 'Pressure tester 2';
            await o.sidebar('Tool');
            await o.press('New');
            await o.fill('Name', SECOND);
            await o.fill('Stock item', 'Seal kit');
            await o.fill('Kept at', HOME);
            await o.fill('Out at', OUT);
            await o.press('Save');
            await o.sidebar('Visit');
            await o.press('New');
            await o.fill('Name', 'Second visit');
            await o.press('Save');
            const day = (back) => {
                const at = new Date(wallTime(Date.now()).slice(0, 10) + 'T00:00Z');
                at.setUTCDate(at.getUTCDate() - back);
                return at.toISOString().slice(0, 10);
            };
            const { rows: engineClock } = await f.pool.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql");
            await f.pool.query("CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() - interval '3 days' $$");
            try {
                await o.sidebar('Visit');
                await o.open('Second visit');
                await o.press('Hold Tool');
                await o.fill('Start', day(2) + 'T09:00');
                await o.fill('End', day(-2) + 'T09:00');
                await o.fill('Which Tool', SECOND);
                await o.press('Review Hold Tool');
                await o.press('Confirm Hold Tool');
                strict_1.default.match(await o.text(), /Hold Tool: done/u);
                await o.press('Back to order');
                await o.press('Confirm Tool');
                await o.press('Review Confirm Tool');
                await o.press('Confirm Confirm Tool');
                strict_1.default.match(await o.text(), /Confirm Tool: done/u);
            }
            finally {
                await f.pool.query(engineClock[0].sql);
            }
            const inWords = (at) => new Intl.DateTimeFormat('en-GB', {
                timeZone: 'UTC',
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
            })
                .format(new Date(at + 'Z'))
                .replace(',', '') + ` at ${at.slice(11)} (America/Edmonton).`;
            const [wentOut, cameBack] = [day(2) + 'T10:00', day(1) + 'T16:00'];
            await o.sidebar('Visit');
            await o.open('Second visit');
            await o.press('Hand over Tool');
            await o.fill('When it was handed over', day(-1) + 'T10:00');
            await o.fill('Note', 'Collected while the office was closed');
            await o.press('Review Hand over Tool');
            await o.press('Confirm Hand over Tool');
            strict_1.default.match(await o.text(), /too far back for this role, or in the/u);
            strict_1.default.deepEqual((await byLocation(o)).NORTH, '5', 'it moved');
            await o.sidebar('Visit');
            await o.open('Second visit');
            await o.press('Hand over Tool');
            await o.fill('When it was handed over', wentOut);
            await o.fill('Note', 'Collected while the office was closed');
            await o.press('Review Hand over Tool');
            strict_1.default.ok((await o.text()).includes('Handed over on ' + inWords(wentOut)), await o.text());
            await o.press('Confirm Hand over Tool');
            strict_1.default.match(await o.text(), /Hand over Tool: done/u);
            strict_1.default.deepEqual(await byLocation(o), { NORTH: '4', OUT: '1' });
            await o.sidebar('Visit');
            await o.open('Second visit');
            await o.press('Return Tool');
            await o.fill('When it came back', cameBack);
            await o.fill('Note', 'Left at the gate');
            await o.press('Review Return Tool');
            strict_1.default.ok((await o.text()).includes('Came back on ' + inWords(cameBack)), await o.text());
            await o.press('Confirm Return Tool');
            strict_1.default.match(await o.text(), /Return Tool: done/u);
            strict_1.default.equal((await byLocation(o)).NORTH, '5');
            strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.booksOnScreen)(o, 'Seal kit'), books);
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), ledger);
            // Read only: the times in the booking and in its stock.
            const { rows: times } = await f.pool.query(`SELECT DISTINCT to_char(h.effective_at AT TIME ZONE 'America/Edmonton','YYYY-MM-DD"T"HH24:MI') AS booking,
                  to_char(m.effective_at AT TIME ZONE 'America/Edmonton','YYYY-MM-DD"T"HH24:MI') AS stock
             FROM platform.inventory_document_grants g JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
             JOIN platform.booking_history h ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}'
              AND h.after_fact->>'state'=CASE g.reviewed#>>'{custody,phase}' WHEN 'out' THEN 'inUse' ELSE 'returned' END
            WHERE g.reviewed->>'effectiveAt' IS NOT NULL ORDER BY 1`);
            strict_1.default.deepEqual(times, [
                { booking: wentOut, stock: wentOut },
                { booking: cameBack, stock: cameBack },
            ]);
            clock.mark('recorded late');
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
