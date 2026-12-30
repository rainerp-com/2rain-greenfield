"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pricing_opening_js_1 = require("../../packages/canonical-model/src/pricing-opening.js");
const calendar_js_1 = require("../../packages/domain/src/billing/calendar.js");
const occurrences_js_1 = require("../../packages/domain/src/billing/occurrences.js");
const DAY = 86_400_000;
(0, node_test_1.default)('the page finds the pricing period of a moment as the engine does, over changes of the clock and short months', () => {
    for (const zone of ['America/Edmonton', 'Europe/Amsterdam', 'UTC'])
        for (const start of [
            '2026-01-31T16:30:00.000Z',
            '2026-03-07T16:00:00.000Z',
            '2026-10-30T14:15:00.000Z',
            '2027-05-03T15:00:00.000Z',
        ])
            for (const window of [
                'day',
                'week',
                'fourWeek',
                'month',
                'calendarMonth',
            ]) {
                const anchor = Date.parse(start);
                const calendar = new calendar_js_1.BillingCalendar(anchor, zone);
                for (let days = 0; days < 100; days += 1)
                    for (const at of [
                        calendar.day(days),
                        anchor + days * DAY + 5_000_000,
                    ]) {
                        const engine = (0, occurrences_js_1.pricingWindows)(calendar, window, at + 1, null).at(-1)?.start ??
                            anchor;
                        strict_1.default.equal(new Date((0, pricing_opening_js_1.pricingOpening)(window, zone, anchor, at)).toISOString(), new Date(engine).toISOString(), `${zone} ${window} from ${start}, ${String(days)} days`);
                    }
            }
});
