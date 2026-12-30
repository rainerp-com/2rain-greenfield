"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-361 (estimate 326 s)
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_reached_js_1 = require("../helpers/owner-clicks-reached.js");
const owner_clicks_rental_designs_js_1 = require("../helpers/owner-clicks-rental-designs.js");
// FEE-28-1, clicked by the owner alone through the deployed staff ERP: a price
// rule with an hourly, a daily, a weekly and a 4-week price and two percentages
// of the time charged; the percentages are entered with the prices; one press
// on "Ready to bill" drafts the time and both percentages on one invoice, which
// is issued twelve days before those 28 days end.
// Machines and orders are a test case only (rule 17).
const LONG = 'per 4 weeks (28 days)';
const PRICES = [
    ['per hour', '25', 'CAD 25.00'],
    ['per day', '100', 'CAD 100.00'],
    ['per week', '400', 'CAD 400.00'],
    [LONG, '1000', 'CAD 1000.00'],
    ['for Eco fee, of the time charged', '2', '2 %', '%'],
    ['for Waiver, of the time charged', '12', '12 %', '%'],
];
const REASON = `Whole 28 days, ${(0, owner_clicks_reached_js_1.dayWords)(16)} to ${(0, owner_clicks_reached_js_1.dayWords)(-12)}: the 28-day price was reached on ${(0, owner_clicks_reached_js_1.dayWords)(1)}. 4 weeks, counted from the hand-over on ${(0, owner_clicks_reached_js_1.dayWords)(16)}, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.`;
const FEES = [
    'Eco fee: 2 % of 1,000.00 for the time charged.',
    'Waiver: 12 % of 1,000.00 for the time charged.',
];
const DESIGN = {
    ...owner_clicks_rental_designs_js_1.TIME_RATES_DESIGN,
    fields: [
        ...owner_clicks_rental_designs_js_1.TIME_RATES_DESIGN.fields,
        ['Percentage 1 name', 'Waiver'],
        ['Percentage 2 name', 'Eco fee'],
    ],
    ticks: ['Also per day', 'Also per week', `Also ${LONG}`],
    says: [
        'Beside the time it charges percentages of it: Waiver, Eco fee.',
        'It is worked out on all the time since the start, rounded to the cent',
        `per hour, per day, per week and ${LONG}`,
        'When it is billed: at least every 28 days, and as soon as the 28-day price is reached.',
        'Coming back later in that period costs nothing more and gives nothing back.',
    ],
};
(0, node_test_1.default)('FEE-28-1: an owner bills a whole 28 days with two percentages of it on day 16, by clicking', (t) => (0, owner_clicks_reached_js_1.billReachedByClicks)(t, {
    design: DESIGN,
    prices: PRICES,
    total: '1,140.00',
    why: [REASON, ...FEES].join(' '),
    lines: ['100000', '12000', '2000'],
    reasons: [REASON, ...FEES],
    posted: '114000',
}));
