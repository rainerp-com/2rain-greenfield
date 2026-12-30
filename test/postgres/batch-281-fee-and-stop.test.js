"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-803 (estimate 150 s)
/**
 * BATCH-281: FEE-AT-28-1 where it meets RENT-STOPS-1. A delivery of 30.00,
 * charged once, goes with the first bill of the time it belongs to. When the
 * customer ends the charge on day 18, that bill is made for eighteen days, at
 * once where the 28-day price was reached and else at the return; the
 * fee is on it once, and neither the return nor the next run bills it again.
 * Day n is n days after the hand-over.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fee_with_time_js_1 = require("../helpers/fee-with-time.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
/** The 28-day price is reached on day 17. */
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['120', '480', '1200'],
    fee: fee_with_time_js_1.DELIVERY,
    feeWithTime: true,
    downTime: true,
    chargeStop: true,
    moments: true,
};
/** Reached on day 22 only: the stop comes before it. */
const VANS = {
    ...HIRES,
    local: 'custom_vans',
    label: 'Vans',
    tools: 'Keys',
    rule: 'Van rates',
    prices: ['100', '300', '1000'],
    fee: 'Van delivery',
};
const AGREED = '2026-05-04T10:00';
(0, node_test_1.default)('BATCH-281: the charge stops on day 18: one bill, the fee on it once, nothing on the next run', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('batch-281-fee-stop', [HIRES, VANS], false, async (w) => {
        const { pool, world, hire } = w;
        const f = await (0, fee_with_time_js_1.feeWorld)(w, [
            [HIRES, HIRES.rule, HIRES.prices],
            [HIRES, HIRES.fee, ['30']],
            [VANS, VANS.rule, VANS.prices],
            [VANS, VANS.fee, ['30']],
        ]);
        const scene = async (type, at, total, bills) => {
            const { step, stop, collect } = (0, pause_steps_js_1.pauseSteps)({ pool, world }, type);
            const on = await hire(type, AGREED, 60);
            await on.out(null);
            await on.elapsed(15 * rate_hires_js_1.DAY - rate_hires_js_1.HOUR);
            strict_1.default.deepEqual(await f.press(on), [], 'billed before it was due');
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await stop(on);
            // Where the price is not reached the bill waits for the return.
            const waits = async () => {
                if (at === 'return')
                    strict_1.default.deepEqual(await f.press(on), [], 'billed too early');
            };
            if (at === 'stop')
                strict_1.default.match(await on.generate(), total);
            await waits();
            await on.elapsed(19 * rate_hires_js_1.DAY);
            await collect(on);
            await waits();
            await on.elapsed(20 * rate_hires_js_1.DAY);
            await step(on, 'return');
            await on.elapsed(20 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            if (at === 'return')
                strict_1.default.match(await on.generate(), total);
            strict_1.default.deepEqual(await f.bills(on), bills);
            strict_1.default.deepEqual(await f.press(on), bills, 'the next run bills again');
            await on.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), bills, `the fee or the time is billed again: ${(0, rate_hires_js_1.words)(await on.get()).slice(0, 400)}`);
        };
        await t.test('the 28-day price was reached: 1,230.00', () => scene(HIRES, 'stop', /Total CAD 1230\.00/u, [
            ['delivery 3000', 'time_rates 120000'],
        ]));
        await t.test('it was not: three weeks, 930.00', () => scene(VANS, 'return', /Total CAD 930\.00/u, [
            ['van_delivery 3000', 'van_rates 90000'],
        ]));
    }, { onTestClock: true });
});
