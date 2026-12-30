"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-253 (estimate 394 s)
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_reached_js_1 = require("../helpers/owner-clicks-reached.js");
const owner_clicks_rental_designs_js_1 = require("../helpers/owner-clicks-rental-designs.js");
// BILL-AT-CAP-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes: a price rule with an hourly, a daily, a
// weekly and a 4-week price, billed as the form proposes for them; a machine
// out for sixteen days and still out; "Ready to bill" beside the orders says
// that the whole 28 days are owed and since when; one press drafts them, and
// the invoice is issued twelve days before those 28 days end. Only the booking
// engine's clock is set back, while the machine is held and handed over.
// Machines and orders are a test case only (rule 17).
const LONG = 'per 4 weeks (28 days)';
const PRICES = [
    ['per hour', '25', 'CAD 25.00'],
    ['per day', '100', 'CAD 100.00'],
    ['per week', '400', 'CAD 400.00'],
    [LONG, '1000', 'CAD 1000.00'],
];
const REASON = `Whole 28 days, ${(0, owner_clicks_reached_js_1.dayWords)(16)} to ${(0, owner_clicks_reached_js_1.dayWords)(-12)}: the 28-day price was reached on ${(0, owner_clicks_reached_js_1.dayWords)(1)}. 4 weeks, counted from the hand-over on ${(0, owner_clicks_reached_js_1.dayWords)(16)}, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.`;
const DESIGN = {
    ...owner_clicks_rental_designs_js_1.TIME_RATES_DESIGN,
    ticks: ['Also per day', 'Also per week', `Also ${LONG}`],
    says: [
        `per hour, per day, per week and ${LONG}`,
        'When it is billed: at least every 28 days, and as soon as the 28-day price is reached.',
        'Coming back later in that period costs nothing more and gives nothing back.',
    ],
};
(0, node_test_1.default)('BILL-AT-CAP-1: an owner bills a whole 28 days on day 16, from the list of what is ready to bill, by clicking', (t) => (0, owner_clicks_reached_js_1.billReachedByClicks)(t, {
    design: DESIGN,
    prices: PRICES,
    total: '1,000.00',
    why: REASON,
    lines: ['100000'],
    reasons: [REASON],
    posted: '100000',
}));
