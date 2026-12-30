"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-505 (estimate 263 s)
/**
 * EARLY-OUT-1, review round 1, on PostgreSQL. Time that is billed keeps its
 * prices however often the start moves: the agreed start edited twice, or put
 * back, under a rule that charges from it and under a rule older than the
 * choice; a hand-over corrected twice under a rule that charges from it. And
 * before the yes at Hold and Hand over the page says what early time costs.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ONE = { units: ['day'], prices: ['100'], schedule: 'days28' };
const TYPES = [
    {
        ...ONE,
        local: 'custom_hires',
        label: 'Hires',
        tools: 'Tools',
        rule: 'From agreed',
        earlyStart: 'agreedStart',
    },
    {
        ...ONE,
        local: 'custom_out_hires',
        label: 'Out hires',
        tools: 'Machines',
        rule: 'From hand over',
        earlyStart: 'handOver',
    },
    {
        ...ONE,
        local: 'custom_old_hires',
        label: 'Old hires',
        tools: 'Lifts',
        rule: 'As before',
    },
    {
        ...rate_hires_js_1.FOUR,
        local: 'custom_month_hires',
        label: 'Month hires',
        tools: 'Pumps',
        rule: 'Month by month',
        schedule: 'end',
        eachPeriod: true,
    },
];
const [AGREED, OUT, OLD, MONTHS] = TYPES;
const START = '2026-05-04T09:00';
const TEN_MINUTES = 10 * 60_000;
(0, node_test_1.default)('EARLY-OUT-1: a start that moves again and again never prices billed time anew', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('early-out-moves', TYPES, false, async (world) => {
        const { pool, hire, review } = world;
        const cents = async (on) => (await on.lines()).map((line) => Number(line.cents));
        const publish = async (type, on, factor) => {
            const shown = await review(on, type.prices.map((price) => String(Number(price) * factor)));
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        };
        const nothingMore = async (on, before, when) => {
            strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /Not yet billed CAD 0\.00/u, `the page asks for billed time again, ${when}`);
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u, `billed time was charged again, ${when}`);
            strict_1.default.deepEqual(await cents(on), before);
        };
        const holders = [];
        for (const type of TYPES) {
            const on = await hire(type, START, 2);
            await publish(type, on, 1);
            holders.push(on);
        }
        // Two bills of 28 days, the start moved between them.
        const twice = async (type) => {
            const on = await hire(type, START, 60);
            const early = type === OUT ? -rate_hires_js_1.HOUR : 0;
            await on.out(56 * rate_hires_js_1.DAY - 5 * rate_hires_js_1.HOUR, 60, early);
            await on.generate();
            await on.issue();
            if (type === OUT)
                await on.correct({ start: -TEN_MINUTES });
            else
                await on.startAt('2026-05-04T08:00');
            await on.generate();
            await on.issue();
            strict_1.default.deepEqual(await cents(on), [280000, 280000], type.rule);
            return on;
        };
        const edited = await twice(AGREED);
        const corrected = await twice(OUT);
        const once = async (type, bill) => {
            const on = await hire(type, START, 60);
            await on.out(21 * rate_hires_js_1.DAY - 5 * rate_hires_js_1.HOUR, 60);
            await on.generate();
            await on.issue();
            strict_1.default.deepEqual(await cents(on), [bill], type.rule);
            return on;
        };
        const old = await once(OLD, 210000);
        const months = await once(MONTHS, 100000);
        for (const [k, type] of TYPES.entries())
            await publish(type, holders[k], 1.2);
        await t.test('the agreed start edited a second time, then put back: nothing more', async () => {
            for (const civil of ['2026-05-04T07:00', START]) {
                await edited.startAt(civil);
                await nothingMore(edited, [280000, 280000], `start ${civil}`);
            }
        });
        await t.test('the hand-over corrected a second time, then put back: nothing more', async () => {
            for (const start of [-TEN_MINUTES, 2 * TEN_MINUTES]) {
                await corrected.correct({ start });
                await nothingMore(corrected, [280000, 280000], String(start));
            }
        });
        await t.test('a rule older than the choice, one price or month by month, the agreed start corrected by an hour: nothing more', async () => {
            for (const [on, bill] of [
                [old, 210000],
                [months, 100000],
            ]) {
                await on.startAt('2026-05-04T08:00');
                await nothingMore(on, [bill], 'start 08:00');
            }
        });
        await t.test('a line names its start only once the start has moved', async () => {
            const { rows } = await pool.query(`SELECT l.fence->>'agreedAt' AS at FROM platform.billing_charge_lines l
               JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
              WHERE s.service_record=$1 ORDER BY l.period_start, l.line_id`, [edited.recordId]);
            strict_1.default.deepEqual(rows.map(({ at }) => at), [null, '2026-05-04T14:00:00.000Z']);
        });
        /** What the page says before the yes; the yes itself stays offered. */
        const asked = async (type, on, verb, inputs) => {
            const name = `${type.local}_${type.tools.toLowerCase()}_${verb}`;
            const launch = { compositionAction: `northstar.app:action.${name}` };
            const task = await on.post(launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(task.html)?.[1];
            strict_1.default.ok(taskToken, (0, rate_hires_js_1.words)(task.html).slice(-900));
            const shown = await on.post({
                ...launch,
                taskToken,
                taskStage: 'prepare',
                ...Object.fromEntries(Object.entries(inputs).map(([key, value]) => [
                    key === 'bookingWhen'
                        ? key
                        : `northstar.app:input.${name}_${key}`,
                    value,
                ])),
            });
            strict_1.default.match(shown.html, /name="taskStage" value="confirm"/u, (0, rate_hires_js_1.words)(shown.html).slice(-1500));
            return (/<div role="status" data-task-early-charge><p>([^<]*)<\/p>/u.exec(shown.html)?.[1] ?? null);
        };
        const FREE = 'The contract starts at 09:00. It is charged from then: the time before is not charged.';
        const CHARGED = 'The contract starts at 09:00. This time is charged from 08:00.';
        for (const [type, early, name] of [
            [AGREED, FREE, 'charged from the agreed start'],
            [OUT, CHARGED, 'charged from the hand-over'],
            [OLD, null, 'without the choice'],
        ])
            await t.test(`Hold and Hand over an hour early, ${name}: said before the yes, and nothing when it is on time`, async () => {
                const held = await hire(type, START, 5);
                const resource = await held.unit();
                const booked = await hire(type, START, 5);
                await booked.book(5, -rate_hires_js_1.HOUR);
                for (const [at, said] of [
                    ['2026-05-04T08:00', early],
                    [START, null],
                ]) {
                    strict_1.default.equal(await asked(type, held, 'hold', {
                        resource,
                        'when:start': at,
                        'when:end': '2026-05-09T09:00',
                    }), said, `Hold from ${at}`);
                    strict_1.default.equal(await asked(type, booked, 'start', {
                        bookingWhen: at,
                        reason: 'Entered later',
                    }), said, `Hand over at ${at}`);
                }
            });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    });
});
