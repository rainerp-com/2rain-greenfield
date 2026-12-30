"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-304 (estimate 362 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pricing_window_words_js_1 = require("../../packages/customization/src/pricing-window-words.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_rental_designs_js_1 = require("../helpers/owner-clicks-rental-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// FORM-GAPS-1, clicked by the owner alone through the deployed staff ERP: a
// price per month, billed by calendar month, picked by its visible words on the
// price form, read in the preview, approved and live. What it then bills is in
// calendar-month-bills.test.ts. Machines and orders are a test case only
// (rule 17). PRICE-DAYS-1: such a price goes by the days of the calendar month;
// the preview and the approver say both amounts of the example.
const READ = [
    pricing_window_words_js_1.CALENDAR_MONTH_WORDS.cut,
    pricing_window_words_js_1.PRICING_WINDOW_WORDS.calendarMonth,
    pricing_window_words_js_1.CALENDAR_PRICE_WORDS.example,
    pricing_window_words_js_1.CALENDAR_PRICE_WORDS.remade,
];
const MONTHLY = {
    ...owner_clicks_rental_designs_js_1.DAILY_RULE_DESIGN,
    fields: [
        ...owner_clicks_rental_designs_js_1.DAILY_RULE_DESIGN.fields.map(([label, value]) => label === 'Price rule name'
            ? [label, 'Rent']
            : label === 'The price is'
                ? [label, 'per month']
                : [label, value]),
        ['When it is billed', 'Every calendar month, on its first day'],
    ],
    says: [
        'Rent charges one CAD price per month on each of the Rental orders.',
        'When it is billed: every calendar month, on its first day.',
        ...READ,
    ],
};
(0, node_test_1.default)('FORM-GAPS-1: an owner makes a rule billed by calendar month by clicking', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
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
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            const designs = [owner_clicks_rental_designs_js_1.BOOKED_RECORD_DESIGN, MONTHLY];
            for (const design of designs) {
                const title = await (0, owner_clicks_designs_js_1.clickFormDesign)(o, design);
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                // Whoever approves reads how a calendar month is billed.
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true, design === MONTHLY
                    ? READ.map((sentence) => new RegExp(sentence.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'))
                    : []);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, design.entry);
                clock.mark(design.name);
            }
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(f.pool, realm, designs.length);
            const { rows } = await f.pool.query(`SELECT count(*)::int AS found FROM platform.customization_patches
            WHERE convert_from(payload, 'UTF8') LIKE '%"pricingWindow":"calendarMonth"%'`);
            strict_1.default.equal(rows[0].found, 1);
            o.assertClean('during the design');
            o.stop();
        }, { drafts: true, blank: true, deployed: true });
    }
    catch (error) {
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        for (const line of clicks?.trace() ?? [])
            t.diagnostic(line);
        t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
});
