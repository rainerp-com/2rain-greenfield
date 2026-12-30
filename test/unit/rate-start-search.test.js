"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RATE-START-1, the search of one continuous window over price sets where an
 * hour is a small or a large part of a day: the amounts of an independent
 * search (`cheapest`, which drops no way), and two years of time far inside
 * the engine's step limit for the sets that need the most steps.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cover_js_1 = require("../../packages/domain/src/billing/cover.js");
const calendar_js_1 = require("../../packages/domain/src/billing/calendar.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const MINUTE = 60_000;
/** One price for the time from a start, and the steps the search took. */
function priced(calendar, prices, start, end) {
    const span = [{ start, end }];
    const days = Math.ceil((end - start) / rate_start_js_1.DAY) + 2;
    const budget = { remaining: 100_000 };
    const { price } = (0, cover_js_1.priceCover)((0, cover_js_1.timeline)(calendar, 0, days, span), (0, cover_js_1.continuousMonths)(calendar, days, span), {
        id: 'time',
        kind: 'time',
        base: 'serviceInterval',
        stage: 'beforeMinimum',
        taxClassification: 'standard',
        partialTime: 'wholeStarted',
        minimumScope: 'perEnrollment',
        rates: Object.fromEntries(Object.keys(prices).map((u) => [u, u])),
    }, Object.fromEntries(Object.entries(prices).map(([unit, price]) => [unit, String(price)])), budget);
    return { cents: Number(price.cents()), steps: 100_000 - budget.remaining };
}
(0, node_test_1.default)('random price sets, to the minute, up to 130 days: the amount of a search that drops nothing', (t) => {
    let seed = 7920;
    const random = () => {
        seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
        return ((seed >>> 8) & 0x7fffff) / 0x800000;
    };
    const between = (low, high) => low + (high - low) * random();
    const money = (x) => Math.round(x * 100) / 100;
    let hires = 0;
    for (let set = 0; set < 60; set++) {
        const day = between(20, 300);
        const week = money(day * (random() < 0.2 ? 7 : between(2, 7.5)));
        const month = money(week * (random() < 0.2 ? 4 : between(1.5, 5)));
        const prices = {
            // Mostly an hour that costs close to 1/20 to 1/25 of a day.
            hour: money(day / (random() < 0.6 ? between(17, 25.5) : between(2, 30))),
            ...(random() > 0.12 && { day: money(day) }),
            ...(random() > 0.12 && { week }),
            ...(random() < 0.4 && { fourWeek: money(month * between(0.7, 1.2)) }),
            month,
        };
        const start = (0, rate_start_js_1.at)([
            '2028-01-31T09:00',
            '2026-02-25T09:00',
            '2026-10-28T23:20',
            '2026-03-05T22:40',
            '2026-01-30T23:50',
            '2026-05-04T09:00',
        ][set % 6]);
        const calendar = new calendar_js_1.BillingCalendar(start, rate_start_js_1.ZONE);
        const ends = Array.from({ length: 50 }, () => start + Math.floor(between(1, 130 * 24 * 60)) * MINUTE).sort((a, b) => a - b);
        const least = (0, rate_start_js_1.cheapest)(prices, start, ends);
        let before = 0;
        ends.forEach((end, k) => {
            const { cents } = priced(calendar, prices, start, end);
            const said = `${JSON.stringify(prices)}, ${String((end - start) / rate_start_js_1.HOUR)} hours`;
            strict_1.default.equal(cents, least[k], `not the cheapest combination: ${said}`);
            strict_1.default.ok(cents >= before, `more time costs less: ${said}`);
            before = cents;
            hires++;
        });
    }
    t.diagnostic(`${String(hires)} hires`);
});
(0, node_test_1.default)('two years with the price sets that need the most steps stay inside half the step limit', (t) => {
    const start = (0, rate_start_js_1.at)('2026-01-29T09:07');
    const calendar = new calendar_js_1.BillingCalendar(start, rate_start_js_1.ZONE);
    for (const prices of [
        { hour: 14.99, day: 327.33, week: 1329.16, month: 9043.14 },
        { hour: 10, day: 210, week: 1470, month: 6000 },
        { hour: 1, day: 23.5, week: 164.5, month: 714.29 },
        {
            hour: 15.5,
            day: 356.98,
            week: 2558.37,
            fourWeek: 11127.71,
            month: 12242.61,
        },
        { hour: 10, week: 1500, month: 6000 },
    ]) {
        const began = performance.now();
        const { steps } = priced(calendar, prices, start, start + 731 * rate_start_js_1.DAY + 5 * rate_start_js_1.HOUR + MINUTE);
        t.diagnostic(`${JSON.stringify(prices)}: ${String(steps)} steps, ${String(Math.round(performance.now() - began))} ms`);
        strict_1.default.ok(steps < 50_000, `${String(steps)} steps for two years`);
    }
});
