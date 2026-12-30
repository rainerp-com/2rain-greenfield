"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dayWords = void 0;
exports.billReachedByClicks = billReachedByClicks;
const strict_1 = __importDefault(require("node:assert/strict"));
const billing_refusals_js_1 = require("../../packages/canonical-model/src/billing-refusals.js");
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const owner_clicks_rental_designs_js_1 = require("./owner-clicks-rental-designs.js");
const owner_clicks_rental_reads_js_1 = require("./owner-clicks-rental-reads.js");
const staff_browser_fixture_js_1 = require("./staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("./staff-worker-process.js");
const one_day_js_1 = require("./one-day.js");
/** The company's calendar day, `back` days before today. */
const day = (back) => (0, one_day_js_1.dayOfCompany)(-back);
const dayWords = (back) => (0, billing_refusals_js_1.reading)('UTC')(day(back));
exports.dayWords = dayWords;
async function billReachedByClicks(t, rule) {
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
            const designs = [owner_clicks_rental_designs_js_1.BOOKED_RECORD_DESIGN, rule.design];
            for (const design of designs) {
                const title = await (0, owner_clicks_designs_js_1.clickFormDesign)(o, design);
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, design.entry);
                clock.mark(design.name);
            }
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, designs.length);
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
            await o.sidebar('Customers and suppliers');
            await o.press('New');
            await o.fill('Number', 'C-01');
            await o.fill('Name', 'Customer A');
            await o.press('Save');
            await o.sidebar('Machines');
            await o.press('New');
            await o.fill('Name', 'Loader 7');
            await o.press('Save');
            const [from, until] = [day(16) + 'T10:00', day(-40) + 'T10:00'];
            await o.sidebar('Rental orders');
            await o.press('New');
            await o.fill('Name', 'Order 1');
            await o.fill('Currency', 'CAD');
            await o.fill('Customer', 'Customer A');
            await o.fill('Starts at', from);
            await o.fill('Ends at', until);
            await o.press('Save');
            const openOrder = async () => {
                await o.sidebar('Rental orders');
                await o.open('Order 1');
            };
            await openOrder();
            const order = o.record();
            clock.mark('company, customer, machine and order');
            // All four prices on one form, one review, one publication.
            await o.press('Show prices');
            for (const [unit, typed, , of = 'CAD'] of rule.prices)
                await o.fill(`Time rates ${unit} (${of})`, typed);
            await o.fill('Time rates applies from', '2026-01-01');
            await o.press('Review Time rates price');
            const all = rule.prices
                .map(([unit, , shown]) => `${shown} ${unit}`)
                .join(', ');
            const review = await o.preview();
            strict_1.default.deepEqual(review.rows, [['Time rates', all, '2026-01-01']]);
            await o.press('Confirm price');
            strict_1.default.ok((await o.text()).includes(`From Price 2026-01-01 ${all}`), 'the record page does not list all four prices');
            clock.mark('prices');
            const { rows: engineClock } = await f.pool.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql");
            /** The booking engine reads this many minutes before the hand-over. */
            const bookingClock = (before) => f.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ('${from}'::timestamp AT TIME ZONE 'America/Edmonton') - interval '${String(before)} minutes' $$`);
            await bookingClock(60);
            const task = async (label, fields = []) => {
                await openOrder();
                await o.press(label);
                for (const [name, value] of fields)
                    await o.fill(name, value);
                await o.press('Review ' + label);
                await o.press('Confirm ' + label);
                strict_1.default.match(await o.text(), new RegExp(label + ': done', 'u'));
            };
            try {
                await task('Hold Machines', [
                    ['Start', from],
                    ['End', until],
                    ['Which Machines', 'Loader 7'],
                ]);
                await task('Confirm Machines');
                await bookingClock(0);
                await task('Hand over Machines');
            }
            finally {
                await f.pool.query(engineClock[0].sql);
            }
            clock.mark('booked and still out');
            await o.sidebar('Rental orders');
            await o.press('Ready to bill');
            const ready = await o.table('Due now');
            strict_1.default.deepEqual(ready.rows.map((row) => row.slice(1, 5)), [['Order 1', 'Customer A', `CAD ${rule.total}`, rule.why]], 'the list does not say what is due and why');
            await o.press('Make the draft invoices of the picked records');
            strict_1.default.match(await o.text(), new RegExp(`Order 1: draft invoice of CAD ${rule.total.replace('.', '\\.')} made\\.`, 'u'));
            strict_1.default.match(await o.text(), /Nothing to bill on these records\./u);
            const drafted = await (0, owner_clicks_rental_reads_js_1.chargesOf)(f, order);
            strict_1.default.deepEqual(drafted.map(({ plan, cents }) => [plan, cents]).sort(), rule.lines.map((cents) => ['Time rates', cents]));
            clock.mark('charges');
            await o.sidebar('Rental invoice');
            await o.openRow('Customer A', 'Draft');
            strict_1.default.equal(o.record(), drafted[0].invoice);
            const said = async () => {
                const text = await o.text();
                for (const reason of rule.reasons)
                    strict_1.default.ok(text.includes(reason), 'the invoice line does not say which rate was used and why');
            };
            await said();
            await o.press('Edit');
            await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
            await o.press('Save draft');
            await o.press('Issue');
            await o.press('Confirm Issue');
            strict_1.default.match(await o.text(), /Number RI-000001/u);
            await said();
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                receivable: rule.posted,
                revenue: `-${rule.posted}`,
            });
            clock.mark('invoice');
            o.assertClean('during the billing');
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
}
