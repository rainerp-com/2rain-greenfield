"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-67 (estimate 622 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const billing_refusals_js_1 = require("../../packages/canonical-model/src/billing-refusals.js");
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_rental_designs_js_1 = require("../helpers/owner-clicks-rental-designs.js");
const owner_clicks_rental_reads_js_1 = require("../helpers/owner-clicks-rental-reads.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const one_day_js_1 = require("../helpers/one-day.js");
// PRICE-KIND-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes: machines of a size, one price rule whose
// prices can differ for each machine and each size, the prices of the large
// size typed with the day price left empty, a machine out for six hours and
// billed one week, and a page, a review and an invoice line that say why.
// Only the booking engine's clock is set back, while the late booking is held
// and confirmed. Machines and orders are a test case only (rule 17).
const DECIMAL = 'Decimal (up to 20 whole digits and 9 decimal places)';
const SIZES = {
    name: 'Sizes',
    title: 'Sizes: new record type and 2 more changes',
    entry: 'Sizes',
    lines: 'Size notes',
    value: 'Weight',
    valueType: DECIMAL,
};
const MACHINES = {
    name: 'Machines',
    title: 'Machines: new record type and 3 more changes',
    entry: 'Machines',
    header: { type: 'Sizes', name: 'Size' },
    lines: 'Machine notes',
    value: 'Hours run',
    valueType: DECIMAL,
};
const ORDERS = {
    ...owner_clicks_rental_designs_js_1.BOOKED_RECORD_DESIGN,
    name: 'Rental orders',
    title: 'Rental orders: new record type and 5 more changes',
    fields: [
        ['Booking record name', 'Rental orders'],
        ['Customer record type', 'Party'],
        ['Customer link name', 'Customer'],
        ['What is booked', 'Machines'],
    ],
    says: ['Use the existing Machines.'],
};
const RATES = {
    ...owner_clicks_rental_designs_js_1.DAILY_RULE_DESIGN,
    fields: [
        ...owner_clicks_rental_designs_js_1.DAILY_RULE_DESIGN.fields.map(([label, value]) => label === 'Price rule name'
            ? [label, 'Machine rates']
            : [label, value]),
        [
            'Its prices are',
            'Can differ for each Machines, and each Size of Machines',
        ],
    ],
    ticks: ['Also per week', 'Also per 4 weeks (28 days)'],
    says: [
        'Its prices can differ for each Machines, and each Size of Machines.',
        'The closest price is charged: one agreed for the record',
        'A time price a set leaves out is not charged',
        'another one given in exchange keeps the price',
    ],
};
/** The company's calendar day, `back` days before today. */
const day = (back) => (0, one_day_js_1.dayOfCompany)(-back);
const REASON = `6 hours, counted from the hand-over on ${(0, billing_refusals_js_1.reading)('UTC')(day(1))}, 10:00: weekly rate 600.00. Price for Large; it has no daily price, so at least one week is charged.`;
(0, node_test_1.default)('PRICE-KIND-1: an owner sets the prices of a size, leaves the day price out and bills a week, by clicking', async (t) => {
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
            const designs = [
                [SIZES, () => (0, owner_clicks_designs_js_1.clickRecordDesign)(o, SIZES)],
                [MACHINES, () => (0, owner_clicks_designs_js_1.clickRecordDesign)(o, MACHINES)],
                [ORDERS, () => (0, owner_clicks_designs_js_1.clickFormDesign)(o, ORDERS)],
                [RATES, () => (0, owner_clicks_designs_js_1.clickFormDesign)(o, RATES)],
            ];
            for (const [design, click] of designs) {
                // BATCH-268: prices that can differ are a money part of their own,
                // which the installer opens by name, with a ruling.
                if (design === RATES) {
                    await (0, owner_clicks_designs_js_1.openBuilder)(o);
                    await o.reveal(RATES.section);
                    const closed = await o.text();
                    strict_1.default.match(closed, /Prices that can differ, for one record, type or customer: It decides about money, so it is not open here yet\./u);
                    strict_1.default.ok(!closed.includes('Its prices are'), closed);
                    await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'pricedBy');
                }
                const title = await click();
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
            const make = async ({ name, value }, title, line, link) => {
                await o.sidebar(name);
                await o.press('New');
                await o.fill('Name', title);
                await o.choose('Location', 'North', 'North depot');
                await link?.();
                await o.fill('Line 1 description', line);
                await o.fill('Line 1 ' + value.toLowerCase(), '7');
                await o.press('Save draft');
                strict_1.default.equal(await o.heading(), title, await o.text());
            };
            await make(SIZES, 'Large', 'Over five tonnes');
            await make(MACHINES, 'Loader 7', 'At delivery', () => o.choose('Size', 'Lar', 'Large'));
            const [from, until] = [day(1) + 'T09:00', day(-2) + 'T09:00'];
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
            const { rows: engineClock } = await f.pool.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql");
            await f.pool.query("CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() - interval '3 days' $$");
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
            }
            finally {
                await f.pool.query(engineClock[0].sql);
            }
            // The size is the booked machine's, so its form is on this order.
            await openOrder();
            await o.press('Show prices');
            const form = o.form('Review Machine rates kind price');
            await o.fill('Machine rates kind price per week (CAD)', '600', form);
            await o.fill('Machine rates kind price per 4 weeks (28 days) (CAD)', '1500', form);
            await o.fill('Machine rates kind price from', '2026-01-01', form);
            await o.press('Review Machine rates kind price');
            const review = await o.preview();
            strict_1.default.deepEqual(review.rows, [
                [
                    'Machine rates',
                    'Price for Large',
                    'no price per day, CAD 600.00 per week, CAD 1500.00 per 4 weeks (28 days)',
                    '2026-01-01',
                    'No end',
                ],
            ]);
            await o.press('Confirm price');
            strict_1.default.match(await o.text(), /this record is charged no price per day, CAD 600\.00 per week/u);
            clock.mark('prices');
            await task('Hand over Machines', [
                ['When it was handed over', day(1) + 'T10:00'],
                ['Note', 'Collected while the office was closed'],
            ]);
            await task('Return Machines', [
                ['When it came back', day(1) + 'T16:00'],
                ['Note', 'Left at the gate'],
            ]);
            clock.mark('booked, out and back');
            await openOrder();
            strict_1.default.ok((await o.text()).includes(`How the part not yet billed is worked out: ${REASON}`), 'the order does not say which rate was used and why');
            await o.press('Generate charges');
            await o.press('Review Generate charges');
            const lines = await o.table();
            strict_1.default.deepEqual(lines.columns, [
                'Price rule',
                'From',
                'To',
                'Amount',
                'Rates used and why',
            ]);
            strict_1.default.deepEqual(lines.rows.map((row) => [row[0], row[3], row[4]]), [['Machine rates', 'CAD 600.00', REASON]], 'the review does not show the week and why it was charged');
            await o.press('Confirm Generate charges');
            strict_1.default.match(await o.text(), /Generate charges: done/u);
            const drafted = await (0, owner_clicks_rental_reads_js_1.chargesOf)(f, order);
            strict_1.default.deepEqual(drafted.map(({ plan, cents }) => [plan, cents]), [['Machine rates', '60000']]);
            clock.mark('charges');
            await o.sidebar('Rental invoice');
            await o.openRow('Customer A', 'Draft');
            strict_1.default.equal(o.record(), drafted[0].invoice);
            strict_1.default.ok((await o.text()).includes(REASON), 'the invoice line does not say which rate was used and why');
            await o.press('Edit');
            await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
            await o.press('Save draft');
            await o.press('Issue');
            await o.press('Confirm Issue');
            strict_1.default.match(await o.text(), /Number RI-000001/u);
            strict_1.default.ok((await o.text()).includes(REASON));
            strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
                receivable: '60000',
                revenue: '-60000',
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
});
