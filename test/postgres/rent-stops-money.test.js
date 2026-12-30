"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-739 (estimate 200 s)
/**
 * RENT-STOPS-1 on PostgreSQL: out, stopped, collected, back. The charge ends
 * with the stop, else with the collection, else with the return, whatever the
 * price goes by; the unit stays out until its return. Every amount is worked
 * out by hand. Day n is n days after the hand-over on 4 May 2026, 09:00.
 *
 * Hires and machines are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const rule = (name, tools, schedule, units, prices) => ({
    local: `custom_${name.toLowerCase()}`,
    label: name,
    tools,
    schedule,
    rule: `${name} rent`,
    units,
    prices,
    downTime: true,
    chargeStop: true,
    moments: true,
});
const WEEKLY = rule('Loans', 'Spares', 'end', ['day', 'week'], ['30', '180']);
const FOURTH = rule('Lets', 'Sets', 'days28', ['day', 'fourWeek'], ['30', '600']);
const MONTHLY = rule('Stays', 'Rooms', 'calendarMonth', ['month'], ['930']);
const TYPES = [WEEKLY, FOURTH, MONTHLY];
const START = '2026-05-04T09:00';
(0, node_test_1.default)('RENT-STOPS-1: the charge ends with the stop, the collection or the return', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('rent-stops-money', TYPES, false, async ({ pool, world, hire, review }) => {
        const steps = new Map(TYPES.map((type) => [type, (0, pause_steps_js_1.pauseSteps)({ pool, world }, type)]));
        for (const type of TYPES) {
            const on = await hire(type, START, 5);
            const done = await on.post((0, rate_hires_js_1.controls)((await review(on, type.prices)).html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        }
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const total = async (on) => (await on.lines()).reduce((sum, { cents }) => sum + +cents, 0) / 100;
        /** Out, and stopped, collected and back on those days; billed. */
        const billed = async (type, days, starts = START) => {
            const { step, stop, collect } = steps.get(type);
            const on = await hire(type, starts, 60);
            await on.out(null);
            if (days.stopped !== undefined) {
                await on.elapsed(days.stopped * rate_hires_js_1.DAY);
                await stop(on);
            }
            if (days.collected !== undefined) {
                await on.elapsed(days.collected * rate_hires_js_1.DAY);
                await collect(on);
            }
            await on.elapsed(days.back * rate_hires_js_1.DAY);
            await step(on, 'return');
            await on.elapsed(days.back * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            for (let k = 0; k < 6; k++)
                if (/Nothing new to charge\./u.test(await on.generate()))
                    break;
            return { on, amount: await total(on) };
        };
        await t.test('by the week: 180.00 + 30.00', async () => {
            const { amount } = await billed(WEEKLY, {
                stopped: 8,
                collected: 9,
                back: 10,
            });
            strict_1.default.equal(amount, 210);
            strict_1.default.equal((await billed(WEEKLY, { collected: 9, back: 10 })).amount, 240);
        });
        await t.test('every 28 days: 600.00, then 2 x 30.00', async () => {
            const { on, amount } = await billed(FOURTH, {
                stopped: 30,
                collected: 31,
                back: 32,
            });
            strict_1.default.equal(amount, 660);
            strict_1.default.deepEqual((await on.lines()).map(({ cents }) => cents), ['60000', '6000']);
        });
        await t.test('by the calendar month: 28 of 31 days of May, 3 of 30 of June', async () => {
            const { on, amount } = await billed(MONTHLY, {
                stopped: 31,
                collected: 32,
                back: 33,
            });
            // 4 to 31 May: 28 days x 30.00; 1 to 3 June: 3 x 31.00.
            strict_1.default.deepEqual((await on.lines()).map(({ cents }) => cents), ['84000', '9300']);
            strict_1.default.equal(amount, 933);
        });
        await t.test('by the month, out on 11 June: 740.00, without the stop 830.00, without both 860.00', async () => {
            const june = '2026-06-11T09:00';
            const [collected, back] = [26 + 1 / 24, 27 + 2 / 24];
            // 11 to 30 June: 20 x 31.00; then 4, 7 and 8 days of July, 30.00.
            const amounts = [];
            for (const days of [
                { stopped: 24 - 1 / 24, collected, back },
                { collected, back },
                { back },
            ])
                amounts.push((await billed(MONTHLY, days, june)).amount);
            strict_1.default.deepEqual(amounts, [740, 830, 860]);
        });
        await t.test('a stop before, on and after the edge of a week and of 28 days', async () => {
            const amounts = async (type, edge) => {
                const found = [];
                for (const stopped of [edge - 1, edge, edge + 1])
                    found.push((await billed(type, {
                        stopped,
                        collected: edge + 2,
                        back: edge + 3,
                    })).amount);
                return found;
            };
            // A week costs what 6 days do; 28 days never cost more than 600.00.
            strict_1.default.deepEqual(await amounts(WEEKLY, 7), [180, 180, 210]);
            strict_1.default.deepEqual(await amounts(FOURTH, 28), [600, 600, 630]);
        });
        await t.test('the night the clock changes: a day is the same hour of the next day', async () => {
            const night = '2026-03-07T09:00';
            const day = async (hours) => (await billed(WEEKLY, { stopped: hours / 24, collected: 2, back: 3 }, night)).amount;
            // 23 hours to 09:00 of 8 March are one day; 09:30 begins another.
            strict_1.default.equal(await day(23), 30);
            strict_1.default.equal(await day(23.5), 60);
        });
    }, { onTestClock: true });
});
