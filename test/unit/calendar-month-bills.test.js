"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FORM-GAPS-1, pure: a rule billed by calendar month, as the owner's form
 * drafts it. The amounts are written out, and the bills of many hires are
 * compared with one bill at the end.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_start_js_1 = require("../helpers/rate-start.js");
const MONTH = { month: 1000 };
const DAILY = { day: 90 };
const CARD = { day: 90, week: 330, fourWeek: 840 };
const bills = (prices, from, to) => (0, rate_start_js_1.inPieces)({
    prices,
    agreed: (0, rate_start_js_1.at)(from),
    out: (0, rate_start_js_1.at)(from),
    back: (0, rate_start_js_1.at)(to),
    schedule: 'calendarMonth',
}).map((cents) => Number(cents) / 100);
(0, node_test_1.default)('31 January and one month: the end of February, in a plain and in a leap year', () => {
    // PRICE-DAYS-1: one day of January, and February by its own days.
    strict_1.default.deepEqual(bills(MONTH, '2027-01-31T09:00', '2027-02-28T09:00'), [32.26, 964.28]);
    strict_1.default.deepEqual(bills(MONTH, '2028-01-31T09:00', '2028-02-29T09:00'), [32.26, 965.52]);
    // An hour more begins the last day of February.
    strict_1.default.deepEqual(bills(MONTH, '2027-01-31T09:00', '2027-02-28T10:00'), [32.26, 1000]);
    strict_1.default.deepEqual(bills(MONTH, '2028-01-31T09:00', '2028-02-29T10:00'), [32.26, 1000]);
    // By the day: one started day in January, the rest in February.
    strict_1.default.deepEqual(bills(DAILY, '2027-01-31T09:00', '2027-02-28T09:00'), [
        90,
        27 * 90,
    ]);
    strict_1.default.deepEqual(bills(DAILY, '2028-01-31T09:00', '2028-02-29T09:00'), [
        90,
        28 * 90,
    ]);
});
(0, node_test_1.default)('a whole February has 28 days, 29 in a leap year, and one month price', () => {
    for (const [year, days] of [
        ['2027', 28],
        ['2028', 29],
    ]) {
        const [from, to] = [`${year}-02-01T00:00`, `${year}-03-01T00:00`];
        strict_1.default.deepEqual(bills(DAILY, from, to), [days * 90]);
        strict_1.default.deepEqual(bills(MONTH, from, to), [1000]);
        strict_1.default.deepEqual(bills(CARD, from, to), [days === 28 ? 840 : 930]);
    }
});
(0, node_test_1.default)('stopped in the middle of a month', () => {
    // PRICE-DAYS-1: 15 of the 31 days of March.
    strict_1.default.deepEqual(bills(MONTH, '2027-01-01T00:00', '2027-03-16T00:00'), [1000, 1000, 483.87]);
    strict_1.default.deepEqual(bills(DAILY, '2027-01-01T00:00', '2027-03-16T00:00'), [
        31 * 90,
        28 * 90,
        15 * 90,
    ]);
    // 17 of 31 days, all of February, 9 of 31 days.
    strict_1.default.deepEqual(bills(MONTH, '2027-01-15T09:00', '2027-03-10T09:00'), [548.39, 1000, 290.32]);
    // 11 started days in June, 22 in all.
    strict_1.default.deepEqual(bills(CARD, '2026-06-20T09:00', '2026-07-12T09:00'), [660, 180]);
});
(0, node_test_1.default)('the bills of the calendar months come to what one bill at the end charges', () => {
    let several = 0;
    for (const prices of [...rate_start_js_1.SETS, MONTH, DAILY, CARD])
        for (const from of [
            '2028-01-31T09:00',
            '2027-01-31T00:00',
            '2026-02-25T22:40',
            '2026-10-20T09:00',
            '2026-12-31T23:30',
        ])
            for (const eachPeriod of [false, true])
                for (const days of [1, 6, 23, 30, 39, 58, 77, 100]) {
                    const out = (0, rate_start_js_1.at)(from);
                    const use = {
                        prices,
                        eachPeriod,
                        agreed: out,
                        out,
                        back: out + days * rate_start_js_1.DAY + (days % 5) * rate_start_js_1.HOUR,
                    };
                    const pieces = (0, rate_start_js_1.inPieces)({ ...use, schedule: 'calendarMonth' });
                    if (pieces.length > 1)
                        several++;
                    strict_1.default.equal((0, rate_start_js_1.sum)(pieces), (0, rate_start_js_1.total)(use), `the calendar months do not add up to the whole: ${JSON.stringify(prices)}, ${String(days)} days from ${from}`);
                }
    strict_1.default.ok(several > 300, String(several));
});
(0, node_test_1.default)('each bill after the first begins on the first of a month at midnight', () => {
    const out = (0, rate_start_js_1.at)('2028-01-31T09:00');
    const use = {
        prices: rate_start_js_1.FOUR,
        agreed: out,
        out,
        back: (0, rate_start_js_1.at)('2028-04-10T09:00'),
        schedule: 'calendarMonth',
    };
    const due = (asOf) => {
        const result = (0, rate_start_js_1.review)(use, (0, rate_start_js_1.at)(asOf));
        return result.status === 'due' ? result.cycle.end : null;
    };
    strict_1.default.equal(due('2028-01-31T23:59'), null, 'billed before the month ended');
    strict_1.default.equal(due('2028-02-01T00:00'), new Date((0, rate_start_js_1.at)('2028-02-01T00:00')).toISOString());
});
