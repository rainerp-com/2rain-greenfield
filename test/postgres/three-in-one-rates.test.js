"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-301 (estimate 363 s)
/**
 * THREE-IN-ONE-1, what a short rental costs: three hours, and two days that
 * were agreed as five, collected late, written down after the agreed end and
 * brought back early. A second hand-over on one order is a gap and is recorded
 * as it is today.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const three_in_one_rates_js_1 = require("../helpers/three-in-one-rates.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const RENTALS = [
    {
        name: 'Three hours',
        agreed: [(0, three_in_one_js_1.daysAgo)(3), (0, three_in_one_js_1.daysAgo)(1)],
        out: [3, '10:00'],
        back: [3, '13:00'],
        cents: 7500,
        why: '3 hours: 3 x hourly rate 25.00.',
        billed: async ({ o }, rental) => {
            // Gap N10: one order, one hand-over; a replacement is a new order.
            await o.visit(rental.address);
            await o.press('Hold Fleet unit');
            for (const [label, value] of [
                ['Start', (0, three_in_one_js_1.wall)(2)],
                ['End', (0, three_in_one_js_1.wall)(2 * 24 * 60)],
                ['Which Fleet units', 'Loader 2'],
            ])
                await o.fill(label, value);
            await o.press('Review Hold Fleet unit');
            await o.press('Confirm Hold Fleet unit');
            strict_1.default.match(await o.text(), /already had its Fleet unit out and returned\. Start a new Rental orders for the next rental\./u);
        },
    },
    {
        // Agreed from day 9, collected on day 7, back on day 5 before the agreed
        // end: two days are 200. From the agreed start it would be four: 400.
        name: 'Collected late, back early',
        agreed: [(0, three_in_one_js_1.daysAgo)(9), (0, three_in_one_js_1.daysAgo)(4)],
        out: [7, '09:00'],
        back: [5, '09:00'],
        cents: 20000,
        why: '2 days: 2 x daily rate 100.00, cheaper than 48 x 25.00.',
        // HIRE-RIGHT-1 (S20) closed gap N11: typed in after the booked time ended,
        // it is recorded for the time it happened. Only the clock's own step may
        // lie between: whoever still has the page from before it is stopped.
        handOver: async (shop, rental) => {
            const { f, o, page } = shop;
            const late = {
                'When it was handed over': (0, three_in_one_js_1.daysAgo)(...rental.out),
                Note: 'Written down later',
            };
            const tab = await page.context().newPage();
            tab.setDefaultTimeout(15000);
            const other = (0, owner_clicks_js_1.ownerClicks)(tab, f.realm.erpOrigin, f.realm.identityOrigin);
            await other.watch();
            shop.joins(other);
            await other.visit(rental.address);
            await other.press('Hand over Fleet unit');
            for (const [label, value] of Object.entries(late))
                await other.fill(label, value);
            await other.press('Review Hand over Fleet unit');
            await (0, three_in_one_js_1.task)(o, 'Hand over Fleet unit', late);
            const events = () => f.pool
                .query(`SELECT operation FROM platform.booking_history
              WHERE booking_id=(SELECT booking_id FROM platform.booking_commitments
                WHERE state='inUse') ORDER BY revision`)
                .then(({ rows }) => rows.map(({ operation }) => operation));
            const recorded = await events();
            strict_1.default.equal(recorded.at(-2), 'markNoShow', 'not behind the clock');
            strict_1.default.match(recorded.at(-1), /_unit_start$/u);
            await other.press('Confirm Hand over Fleet unit');
            strict_1.default.match(await other.text(), /This booking changed since you opened it\. Check it and try again\./u);
            strict_1.default.deepEqual(await events(), recorded, 'the old page was taken');
        },
    },
];
(0, node_test_1.default)('a short rental is billed for the time the unit was out at the cheapest rate', (t) => (0, three_in_one_rates_js_1.billRentals)(t, RENTALS));
