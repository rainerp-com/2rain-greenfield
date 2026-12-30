"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-216 (estimate 419 s)
/**
 * PRICE-KIND-1 beside PAUSE-RENT-1 and FEE-28-1 on PostgreSQL: a price agreed
 * on a record in the middle of it, with time that is not charged and with a
 * percentage of the time. 90, 330 and 840 for a day, a week and 28 days; ten
 * per cent off is 81, 297 and 756. Every figure is worked out by hand.
 *
 * Hires and drills are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_plan_js_1 = require("../helpers/credit-ahead-plan.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const price_kind_js_1 = require("../helpers/price-kind.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
const DRILLS = {
    ...price_kind_js_1.MIXERS,
    downTime: true,
    chargeStop: true,
};
const LIFTS = {
    ...price_kind_js_1.PUMPS,
    local: 'custom_lift_hires',
    label: 'Lift hires',
    tools: 'Lifts',
    kinds: 'Heights',
    schedule: 'days28Reached',
    rule: 'Lift rates',
    percentages: ['Waiver'],
};
/** 28 days billed ahead; what is not used after an early return comes back. */
const RIGS = {
    ...price_kind_js_1.PUMPS,
    local: 'custom_rig_hires',
    label: 'Rig hires',
    tools: 'Rigs',
    kinds: 'Makes',
    rule: credit_ahead_plan_js_1.AHEAD_PLAN,
    ahead: {},
};
(0, node_test_1.default)('PRICE-KIND-1: a price agreed in mid-hire beside time that is not charged and a percentage, to the cent', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('price-kind-paused', [DRILLS, LIFTS, RIGS], false, async (world) => {
        const { hire, pool } = world;
        const steps = (0, pause_steps_js_1.pauseSteps)(world, DRILLS);
        const small = await (0, price_kind_js_1.named)(world, 'sizes', 'Small');
        const low = await (0, price_kind_js_1.named)(world, 'heights', 'Low');
        const heavy = await (0, price_kind_js_1.named)(world, 'makes', 'Heavy');
        const booked = async (type) => {
            const on = await hire(type, START, 70);
            on.next.kind = type === DRILLS ? small : type === LIFTS ? low : heavy;
            on.next.booking = await on.book();
            return on;
        };
        const standing = async (on) => {
            const { rows } = await pool.query('SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE released_at IS NULL');
            const stands = new Set(rows.map((row) => row.line));
            return (await on.lines())
                .filter(({ line }) => stands.has(line))
                .map((line) => line.cents);
        };
        const firstWeek = async () => {
            const on = await booked(DRILLS);
            await on.out(null);
            await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual(await standing(on), ['33000']);
            await on.issue();
            return on;
        };
        await (0, price_kind_js_1.publish)(await booked(DRILLS), 'group', price_kind_js_1.SMALL);
        await (0, price_kind_js_1.publish)(await booked(LIFTS), 'group', [...price_kind_js_1.SMALL, '12']);
        // Its own form lists its amounts by name: day, 4 weeks, waiver, week.
        await (0, price_kind_js_1.publish)(await booked(RIGS), 'group', [
            '100',
            '1000',
            '12',
            '400',
        ]);
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        /** Prices are published at the server's clock; the hires run on the
         * test's, before it. */
        const agreed = async (said) => {
            const shown = await said;
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role=replica');
                await client.query(`UPDATE platform.billing_rate_tables t SET published_at=c.instant-interval '1 minute'
                 FROM public.booking_test_clock c WHERE t.published_at>c.instant`);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
            return shown;
        };
        await t.test('five days of the billed week were down, entered later: the yes names the bill Generate makes', async () => {
            const on = await firstWeek();
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await steps.down(on, at(1), at(6));
            await on.elapsed(14 * rate_hires_js_1.DAY);
            await steps.step(on, 'return', { effectiveAt: at(14) });
            await on.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // Two days, 180.00, then nine at the new prices less those two:
            // 459 - 162. Billed is 330.00.
            const said = await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.percentOff)(on, '10')));
            strict_1.default.match(said, /comes to CAD 477\.00 for the time until now: CAD 330\.00 is on issued invoices, and the next bill for that time is CAD 147\.00\./u, 'the review names another bill than Generate makes');
            strict_1.default.match(await on.generate(), /5 days not charged: unit down/u);
            strict_1.default.deepEqual(await standing(on), ['33000', '14700']);
        });
        await t.test('down across the day the price changes: 330.00, 162.00 and 297.00 are 789.00', async () => {
            const on = await firstWeek();
            await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.percentOff)(on, '10')));
            await on.elapsed(11 * rate_hires_js_1.DAY);
            await steps.down(on, at(5), at(10));
            await on.elapsed(28 * rate_hires_js_1.DAY);
            await steps.step(on, 'return', { effectiveAt: at(28) });
            await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            await on.generate();
            await on.generate();
            strict_1.default.deepEqual(await standing(on), ['33000', '16200', '29700']);
        });
        await t.test('a percentage beside it: 12 % of the 28 days billed early, 5 % of what came after', async () => {
            const on = await booked(LIFTS);
            const home = await on.out(null);
            await on.elapsed(16 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual((await standing(on)).sort(), ['10080', '84000']);
            await on.issue();
            await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.enter)(on, 'record', [...price_kind_js_1.SMALL, '5'])));
            await home(35 * rate_hires_js_1.DAY);
            await on.elapsed(35 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            const shown = await on.generate();
            // A week, 330.00, and 5 % of it.
            strict_1.default.deepEqual((await standing(on)).sort(), ['10080', '1650', '33000', '84000'], 'the percentage did not follow its new rate');
            strict_1.default.match((0, rate_hires_js_1.words)(shown), /Waiver: 12 % of 840\.00 \+ 5 % of 330\.00 for the time charged since the start; 100\.80 of this percentage is billed already\. Price agreed for this record\./u);
        });
        await t.test('12 % and ten per cent off after the first 28 days: the second ones, billed early, are 756.00 and 90.72', async () => {
            const on = await booked(LIFTS);
            await on.out(null);
            await on.elapsed(16 * rate_hires_js_1.DAY);
            await on.generate();
            await on.issue();
            await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.percentOff)(on, '10')));
            await on.elapsed(43 * rate_hires_js_1.DAY);
            strict_1.default.match(await on.generate(), /are not due yet/u);
            await on.elapsed(44 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual((await standing(on)).sort(), [
                '10080',
                '75600',
                '84000',
                '9072',
            ]);
        });
        await t.test('billed ahead, a price agreed, then back early: what is not used is named to the cent', async () => {
            const on = await booked(RIGS);
            await on.out(null);
            await on.elapsed(rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual((await standing(on)).sort(), ['100000', '12000']);
            await on.issue();
            await on.elapsed(10 * rate_hires_js_1.DAY);
            await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.percentOff)(on, '10')));
            await on.elapsed(30 * rate_hires_js_1.DAY);
            await on.generate();
            // The next 28 days: 1,800 less 900, and 12 %.
            strict_1.default.deepEqual((await standing(on)).sort(), [
                '100000',
                '10800',
                '12000',
                '90000',
            ]);
            await on.issue();
            await (0, pause_steps_js_1.pauseSteps)(world, RIGS).step(on, 'return', {
                effectiveAt: at(30),
            });
            await on.elapsed(30 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // Two days at 90.00 are 180.00 of the 900.00: 720.00 and 12 %.
            strict_1.default.match(await on.generate(), /Billed 806\.40 ahead for time that is not used/u);
        });
        await t.test('down time, down time taken off and a stopped charge leave the prices of the hand-over', async () => {
            const on = await booked(DRILLS);
            await on.out(null);
            await on.elapsed(rate_hires_js_1.DAY);
            const other = await booked(DRILLS);
            await on.elapsed(rate_hires_js_1.DAY);
            await agreed((0, price_kind_js_1.publish)(other, 'group', ['95.00', '400.00', '900.00']));
            await on.elapsed(4 * rate_hires_js_1.DAY);
            await steps.down(on, at(2), at(3));
            await steps.undo(on);
            await steps.stop(on, at(3));
            strict_1.default.match((0, rate_hires_js_1.words)(await on.get(true)), /this record is charged CAD 90\.00 per day, CAD 330\.00 per week/u);
            await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual(await standing(on), ['27000'], 'the price found at the hand-over moved');
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { onTestClock: true, credits: true });
});
