"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-245 (estimate 399 s)
/**
 * PAUSE-RENT-1 beside BILL-AT-CAP-1: the 28-day price is billed as soon as it
 * is reached, so the invoice runs to a day still to come. What it settled is
 * the time that had passed when it was issued: a charge that stops after that
 * may start again. 100/400/1,000 for a day, a week and 28 days and 12 % on top,
 * worked out by hand. Day n is n days after the hand-over on 4 May 2026, 09:00.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const TYPE = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '1000'],
    percentages: ['Waiver'],
    chargeStop: true,
};
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
(0, node_test_1.default)('PAUSE-RENT-1: after an early 28-day bill a stopped charge starts again', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('charge-stop-early', [TYPE], false, async ({ app, hire, review, pool, world }) => {
        const { step, stop } = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 60);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, [...TYPE.prices, '12'])).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, TYPE.local);
        /** What stands: the time and its 12 %, in dollars. */
        const standing = async (on) => {
            const all = (await ready.standing(on)).map((l) => +l.cents / 100);
            return all.reduce((sum, cents) => sum + cents, 0);
        };
        const withFee = (time) => time + (time * 12) / 100;
        /** Billed on day 17: 1,000.00 and 120.00 for days 0 to 28. */
        const billed = async (issued = true) => {
            const on = await hire(TYPE, START, 60);
            await on.out(null);
            await on.elapsed(17 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.equal(await standing(on), 1120);
            if (issued)
                await on.issue();
            return on;
        };
        const goOn = (on, day) => step(on, 'charge_go_on', day === undefined ? {} : { effectiveAt: at(day) });
        const back = async (on, day) => {
            await on.elapsed(day * rate_hires_js_1.DAY);
            await step(on, 'return');
            await on.elapsed(day * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            for (let k = 0; k < 6; k++)
                if (/Nothing new to charge\./u.test(await on.generate()))
                    break;
            return standing(on);
        };
        const issuedRows = async (on) => (await pool.query(`SELECT to_jsonb(l)::text||to_jsonb(d)::text AS row FROM platform.billing_charge_lines l
                 JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
                 JOIN platform.open_item_supplied_lines d USING (tenant_id,environment_id,line_id)
                WHERE s.service_record=$1 AND d.issued_at IS NOT NULL ORDER BY l.line_id`, [on.recordId])).rows.map(({ row }) => row);
        await t.test('billed on day 17, stopped on day 18, kept from day 20, back on day 40: 38 days, 1,700.00 and 204.00', async () => {
            const on = await billed();
            const before = await issuedRows(on);
            strict_1.default.equal(before.length, 2);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(20 * rate_hires_js_1.DAY);
            await goOn(on);
            strict_1.default.deepEqual(await issuedRows(on), before);
            // A drafted line is stamped with the real clock, a booking step with
            // the test's: the line is put where it stands in this story.
            const client = await pool.connect();
            try {
                await client.query('SET session_replication_role = replica');
                await client.query('UPDATE platform.open_item_supplied_lines SET supplied_at=$1', [at(17)]);
                await client.query('RESET session_replication_role');
            }
            finally {
                client.release();
            }
            const billedThen = await issuedRows(on);
            // 28 days 1,000.00, and 10 days: a week 400.00 and 3 x 100.00.
            strict_1.default.equal(await back(on, 40), withFee(1700));
            strict_1.default.deepEqual(await issuedRows(on), billedThen);
            // The next invoice says why it begins two days after the first ends.
            strict_1.default.equal((await on.reasons()).filter((reason) => String(reason).startsWith('2 days not charged: charge stopped (22 May, 09:00 to 24 May, 09:00).')).length, 1);
        });
        await t.test('still out: the first press on day 46 bills the second 1,000.00 and 120.00, once', async () => {
            const on = await billed();
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(20 * rate_hires_js_1.DAY);
            await goOn(on);
            // 44 charged days and an hour: 28, and 17 started days that reach
            // 1,000.00. No press since day 17.
            await on.elapsed(46 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            strict_1.default.doesNotMatch(await on.generate(), /Nothing new to charge/u);
            strict_1.default.equal(await standing(on), 2240);
            strict_1.default.match(await on.generate(), /Nothing new|not due yet/u);
            strict_1.default.equal(await standing(on), 2240);
        });
        await t.test('started again on the day it stopped: all 40 days, 1,800.00 and 216.00', async () => {
            const on = await billed();
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await stop(on);
            await goOn(on);
            // 28 days 1,000.00, and 12 days: two weeks 800.00.
            strict_1.default.equal(await back(on, 40), withFee(1800));
        });
        await t.test('entered after day 28: from day 20 it is 38 days, from day 30 it is 28', async () => {
            for (const [day, time] of [
                [20, 1700],
                [30, 1000],
            ]) {
                const on = await billed();
                await on.elapsed(18 * rate_hires_js_1.DAY);
                await stop(on);
                await on.elapsed(30 * rate_hires_js_1.DAY);
                await goOn(on, day);
                strict_1.default.equal(await back(on, 40), withFee(time));
            }
        });
        await t.test('stopped and started twice: 35 days, 1,400.00 and 168.00', async () => {
            const on = await billed();
            for (const [from, to] of [
                [18, 20],
                [22, 25],
            ]) {
                await on.elapsed(from * rate_hires_js_1.DAY);
                await stop(on);
                await on.elapsed(to * rate_hires_js_1.DAY);
                await goOn(on);
            }
            // 28 days 1,000.00, and 7 days 400.00.
            strict_1.default.equal(await back(on, 40), withFee(1400));
        });
        await t.test('the early bill voided first: the same 1,700.00 and 204.00', async () => {
            const on = await billed();
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(19 * rate_hires_js_1.DAY);
            await on.voidInvoice();
            strict_1.default.equal(await standing(on), 0);
            await on.elapsed(20 * rate_hires_js_1.DAY);
            await goOn(on);
            strict_1.default.equal(await back(on, 40), withFee(1700));
        });
        await t.test('time that had passed when the bill was issued stays settled', async () => {
            const on = await billed(false);
            // The bill waits as a draft until day 19, and is made anew there.
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(19 * rate_hires_js_1.DAY);
            await on.generate();
            await on.issue();
            await on.elapsed(20 * rate_hires_js_1.DAY);
            await strict_1.default.rejects(goOn(on, 18.5), /booking\.stopInvoiced/u);
            await goOn(on, 19);
            // Days 0 to 18 and 19 to 40 are 39 days: 28 and 11, 1,800.00.
            strict_1.default.equal(await back(on, 40), withFee(1800));
        });
        await t.test('Issue and “charge again” pressed at the same moment: one of them, or the other first', async () => {
            for (const day of [18.5, 19]) {
                const on = await billed(false);
                await on.elapsed(18 * rate_hires_js_1.DAY);
                await stop(on);
                await on.elapsed(19 * rate_hires_js_1.DAY);
                await on.generate();
                const issue = await on.issuing();
                const [issued, again] = await Promise.allSettled([
                    issue(),
                    goOn(on, day),
                ]);
                const both = `${issued.status} ${again.status}`;
                // Inside the time the bill settles only one of them stands. From
                // that very moment on the bill may also have been issued first.
                strict_1.default.ok([
                    'fulfilled rejected',
                    'rejected fulfilled',
                    ...(day === 19 ? ['fulfilled fulfilled'] : []),
                ].includes(both), `${String(day)}: ${both}`);
                if (again.status === 'rejected') {
                    strict_1.default.match(String(again.reason), /booking\.(stopInvoiced|staleOwnerRevision|staleRevision)/u);
                    await goOn(on, 19);
                }
                // Back on day 31: 18 days and 12 are 30, 1,200.00; from day 18.5
                // on they are 31 started days, 1,300.00.
                const early = day === 18.5 && again.status === 'fulfilled';
                strict_1.default.equal(await back(on, 31), withFee(early ? 1300 : 1200));
            }
        });
    }, { onTestClock: true });
});
