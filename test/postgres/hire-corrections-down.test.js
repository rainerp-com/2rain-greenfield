"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-485 (estimate 273 s)
/**
 * HIRE-CORRECT-1 beside PAUSE-RENT-1: down time and a stop of the charge follow
 * the real return, whatever was put right before. By hand at 30.00 a day: 12
 * days less 5 down are 210.00, 10 days until the stop 300.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Day rate',
    units: ['day'],
    prices: ['30'],
    corrections: true,
    downTime: true,
    chargeStop: true,
};
const AGREED = '2026-05-04T10:00';
(0, node_test_1.default)('down time and a planned stop go on when the return that ended them never happened', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('hire-corrections-down', [HIRES], false, async (hires) => {
        const { pool, hire } = hires;
        const steps = (0, pause_steps_js_1.pauseSteps)(hires, HIRES);
        const ready = (0, ready_to_bill_js_1.readyPages)(hires, HIRES.local);
        const first = await hire(HIRES, AGREED, 2);
        const priced = await first.post({
            ...(0, rate_hires_js_1.controls)(await first.get(true), 'name="priceAmount0"', `name="pricePlan" value="${HIRES.rule}"`),
            priceAmount0: '30',
            priceFrom: '2026-01-01',
        });
        strict_1.default.equal((await first.post((0, rate_hires_js_1.controls)(priced.html, 'confirmationGrant'))).status, 303, (0, rate_hires_js_1.words)(priced.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        await t.test('down since day 7, returned on day 9, the hand-over corrected, the return taken back, really back on day 12: 210.00', async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await steps.down(on, '2026-05-11T16:00:00.000Z');
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await on.move('return');
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'handOver', '2026-05-04T11:00')).press());
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            await on.elapsed(12 * rate_hires_js_1.DAY);
            await on.move('return');
            await on.generate();
            strict_1.default.deepEqual((await on.lines()).map((l) => l.cents), ['21000']);
        });
        await t.test('the same, and the down time entered only after the return, until that very moment: 210.00', async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await on.move('return');
            await steps.down(on, '2026-05-11T16:00:00.000Z', '2026-05-13T16:00:00.000Z');
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            await on.elapsed(12 * rate_hires_js_1.DAY);
            await on.move('return');
            await on.generate();
            strict_1.default.deepEqual((await on.lines()).map((l) => l.cents), ['21000']);
        });
        await t.test('the charge is to stop on day 10; the return is corrected from day 5 to day 14, to day 8, and to day 14 again: 300.00, 240.00, 300.00', async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(4 * rate_hires_js_1.DAY);
            await steps.stop(on, '2026-05-14T16:00:00.000Z');
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await on.move('return');
            await on.elapsed(15 * rate_hires_js_1.DAY);
            for (const [day, cents] of [
                ['18', '30000'],
                ['12', '24000'],
                ['18', '30000'],
            ]) {
                const review = await (0, hire_corrections_js_1.put)(on, 'back', `2026-05-${day}T10:00`);
                // The price before the yes is the price that is billed.
                (0, hire_corrections_js_1.says)(review.shown, `: CAD ${cents.slice(0, -2)}.00 before tax`, ...(cents === '30000'
                    ? ['The charge was to stop on 2026-05-14 10:00']
                    : []));
                await (0, hire_corrections_js_1.done)(review.press());
                await on.generate();
                strict_1.default.deepEqual((await ready.standing(on)).map((l) => l.cents), [cents], day);
            }
        });
        await t.test('the charge is to stop on day 10; a return on day 5 took that off and never happened: back on day 14 it is 300.00', async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(4 * rate_hires_js_1.DAY);
            await steps.stop(on, '2026-05-14T16:00:00.000Z');
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await on.move('return');
            const undone = await (0, hire_corrections_js_1.put)(on, 'never');
            (0, hire_corrections_js_1.says)(undone.shown, ': CAD 300.00 before tax', 'It counts again');
            await (0, hire_corrections_js_1.done)(undone.press());
            await on.elapsed(14 * rate_hires_js_1.DAY);
            await on.move('return');
            await on.generate();
            strict_1.default.deepEqual((await on.lines()).map((l) => l.cents), ['30000']);
        });
    }, { onTestClock: true });
});
