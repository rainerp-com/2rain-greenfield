"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-397 (estimate 310 s)
/**
 * THREE-IN-ONE-1, what a long rental costs: agreed for two days and brought
 * back after nine, and three weeks, which cost the month and not three weeks.
 */
const node_test_1 = __importDefault(require("node:test"));
const three_in_one_rates_js_1 = require("../helpers/three-in-one-rates.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const RENTALS = [
    {
        name: 'Agreed two days, back after nine',
        agreed: [(0, three_in_one_js_1.daysAgo)(25), (0, three_in_one_js_1.daysAgo)(23)],
        out: [25, '09:00'],
        back: [16, '09:00'],
        cents: 60000,
        why: '9 days: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00.',
    },
    {
        name: 'Three weeks',
        agreed: [(0, three_in_one_js_1.daysAgo)(28), (0, three_in_one_js_1.daysAgo)(7)],
        out: [28, '09:00'],
        back: [7, '09:00'],
        cents: 100000,
        why: '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
    },
];
(0, node_test_1.default)('a long rental is billed for the time the unit was out at the cheapest rate', (t) => (0, three_in_one_rates_js_1.billRentals)(t, RENTALS));
