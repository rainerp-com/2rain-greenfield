"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-192 (estimate 432 s)
/**
 * BATCH-268 on PostgreSQL: the daily run of REPEAT-BILL-1 over hires whose
 * prices go by the booked one's kind and are agreed anew on a record
 * (PRICE-KIND-1), whose time is not all charged (PAUSE-RENT-1), and that are
 * billed ahead with unused time given back (CREDIT-AHEAD-1). 90, 330 and 840
 * for a day, a week and 28 days. Every figure is worked out by hand.
 *
 * Hires, mixers and rigs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_plan_js_1 = require("../helpers/credit-ahead-plan.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const price_kind_js_1 = require("../helpers/price-kind.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
const DRILLS = { ...price_kind_js_1.MIXERS, downTime: true };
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
(0, node_test_1.default)('BATCH-268: the daily run beside a price agreed on the record, time not charged and time billed ahead', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('batch-268-prepared-price', [DRILLS, RIGS], false, async (world) => {
        const { app, hire, pool } = world;
        const steps = (0, pause_steps_js_1.pauseSteps)(world, DRILLS);
        const small = await (0, price_kind_js_1.named)(world, 'sizes', 'Small');
        const heavy = await (0, price_kind_js_1.named)(world, 'makes', 'Heavy');
        const booked = async (type) => {
            const on = await hire(type, START, 70);
            on.next.kind = type === DRILLS ? small : heavy;
            on.next.booking = await on.book();
            return on;
        };
        await (0, price_kind_js_1.publish)(await booked(DRILLS), 'group', price_kind_js_1.SMALL);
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
            await said;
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
        };
        const p = await (0, prepared_bills_js_1.preparing)({ app, pool });
        const cents = async (on) => (await p.standing(on.recordId)).map((line) => line.cents);
        try {
            const ann = await p.owner();
            const drills = (await p.setUp(ann, DRILLS.local)).scheduleId;
            const rigs = (await p.setUp(ann, RIGS.local)).scheduleId;
            const run = async (on, scheduleId = drills) => {
                await p.run(scheduleId);
                return (await p.itemsOf(scheduleId, on.recordId)).at(-1);
            };
            /** A week the run prepared, then only the price of 28 days another. */
            const agreedSince = async (before) => {
                const on = await booked(DRILLS);
                await on.out(null);
                await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
                await run(on);
                strict_1.default.deepEqual(await cents(on), ['33000']);
                await before(on);
                await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.enter)(on, 'record', ['90.00', '330.00', '800.00'])));
                return on;
            };
            await t.test('a draft the run prepared is not issued once another price is agreed on its record', async () => {
                let old = () => Promise.resolve();
                await agreedSince(async (on) => {
                    old = await on.issuing();
                    // Agreeing also moves the record on, which refuses the draft by
                    // itself; the line keeps the price's own fence all the same.
                    const [line] = await p.standing(on.recordId);
                    const { rows } = await pool.query('SELECT use_fences AS fences FROM platform.open_item_supplied_lines WHERE line_id=$1', [line.line]);
                    strict_1.default.match(JSON.stringify(rows[0]?.fences), /northstar\.billing:agreed-price/u, 'a prepared draft keeps no price it was worked out at');
                });
                await strict_1.default.rejects(old, /openItem\.lineSourceChanged/u, 'a prepared draft at an earlier price is issued');
            });
            await t.test('the next run makes that draft again, though its amount is the same', async () => {
                const on = await agreedSince(() => Promise.resolve());
                const [was] = await p.standing(on.recordId);
                const item = await run(on);
                const [line, ...more] = await p.standing(on.recordId);
                strict_1.default.deepEqual([line?.cents, more.length], ['33000', 0]);
                strict_1.default.notEqual(line?.line, was.line, `the run left the draft of the earlier price: ${JSON.stringify(item)}`);
                await on.issue();
            });
            await t.test('ten per cent off agreed after the first invoice: the run goes on by itself, 330.00, 297.00, 162.00 and nothing', async () => {
                const on = await booked(DRILLS);
                await on.out(null);
                await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
                await run(on);
                await on.issue();
                await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.percentOff)(on, '10')));
                for (const week of [2, 3, 4]) {
                    await on.elapsed(7 * week * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
                    const item = await run(on);
                    strict_1.default.ok(item && !['refused', 'failed'].includes(item.state), `a price agreed on the record stops the run: ${JSON.stringify(item)}`);
                }
                strict_1.default.deepEqual(await cents(on), ['33000', '29700', '16200']);
                strict_1.default.match((await on.reasons()).join(' '), /Agreed price\./u);
            });
            await t.test('time that is not charged: the run leaves it off the next bill and the line says why', async () => {
                const on = await booked(DRILLS);
                await on.out(null);
                await on.elapsed(rate_hires_js_1.DAY * 3);
                await steps.down(on, at(1), at(3));
                await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
                await run(on);
                // Five days are a week's price still.
                strict_1.default.deepEqual(await cents(on), ['33000']);
                strict_1.default.match((await on.reasons()).join(' '), /2 days not charged: unit down/u);
            });
            await t.test('billed ahead and back early: the run drafts the 28 days, then bills nothing for what is not used and is not refused', async () => {
                const on = await booked(RIGS);
                await on.out(null);
                await on.elapsed(rate_hires_js_1.HOUR);
                await run(on, rigs);
                strict_1.default.deepEqual((await cents(on)).sort(), ['100000', '12000']);
                await on.issue();
                await on.elapsed(10 * rate_hires_js_1.DAY);
                await (0, pause_steps_js_1.pauseSteps)(world, RIGS).step(on, 'return');
                await on.elapsed(29 * rate_hires_js_1.DAY);
                const item = await run(on, rigs);
                strict_1.default.deepEqual((await cents(on)).sort(), ['100000', '12000']);
                strict_1.default.notEqual(item?.state, 'refused', JSON.stringify(item));
                // 7 days at 400.00 and 3 at 100.00 are used; 12 % beside it.
                strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /336\.00 ahead for time that is not used/u);
            });
        }
        finally {
            await p.close();
        }
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, {
        onTestClock: true,
        credits: true,
        prepared: [DRILLS.local, RIGS.local],
    });
});
