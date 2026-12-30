"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-800 (estimate 310 s)
/**
 * FEE-AT-28-1 on PostgreSQL: the same fee beside a room let by the month, beside
 * time billed 28 days ahead, prepared by the daily run after months nobody ran
 * it, and where the time costs nothing.
 *
 * Hires, tools and rooms are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_plan_js_1 = require("../helpers/credit-ahead-plan.js");
const fee_with_time_js_1 = require("../helpers/fee-with-time.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
/** Let by the month for the agreed time: storage, a lease. */
const ROOMS = {
    local: 'custom_rooms_let',
    label: 'Rooms let',
    tools: 'Rooms',
    schedule: 'calendarMonth',
    rule: 'Room rent',
    units: ['month'],
    prices: ['250'],
    agreed: true,
    fee: 'Set up',
    feeWithTime: true,
};
const AHEAD = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28',
    rule: credit_ahead_plan_js_1.AHEAD_PLAN,
    units: ['day', 'week', 'fourWeek'],
    prices: [],
    ahead: {},
    fee: fee_with_time_js_1.DELIVERY,
    feeWithTime: true,
};
const FREE = {
    ...ROOMS,
    local: 'custom_loans',
    label: 'Loans',
    tools: 'Saws',
    rule: 'Loan rent',
    fee: 'Loan set up',
};
/** Days from 1 January 2026 to a day, at ten in the morning. */
const since = (day) => Date.parse(day) - Date.parse('2026-01-01') + 10 * rate_hires_js_1.HOUR;
(0, node_test_1.default)('FEE-AT-28-1: with the first month, with time billed ahead, prepared by itself, and alone at the end when no rent is owed', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('fee-with-time-rhythms', [ROOMS, AHEAD, FREE], false, async (w) => {
        const { app, pool, hire } = w;
        const f = await (0, fee_with_time_js_1.feeWorld)(w, [
            [ROOMS, ROOMS.rule, ROOMS.prices],
            [ROOMS, ROOMS.fee, ['80']],
            [
                AHEAD,
                credit_ahead_plan_js_1.AHEAD_PLAN,
                // The form asks for them by their names.
                Object.keys(credit_ahead_plan_js_1.AHEAD_RATES)
                    .sort()
                    .map((slot) => credit_ahead_plan_js_1.AHEAD_RATES[slot]),
            ],
            [AHEAD, AHEAD.fee, ['30']],
            [FREE, FREE.rule, ['0']],
            [FREE, FREE.fee, ['25']],
        ]);
        const room = () => hire(ROOMS, '2026-01-01T00:00', 181 - 1 / 24);
        await t.test('a room by the month: 250.00 and 80.00 on 1 February, then 250.00 a month', async () => {
            const on = await room();
            await on.elapsed(since('2026-01-20'));
            strict_1.default.deepEqual(await f.press(on), []);
            await on.elapsed(since('2026-02-01'));
            strict_1.default.deepEqual(await f.press(on), [
                ['room_rent 25000', 'set_up 8000'],
            ]);
            await on.issue();
            await on.elapsed(since('2026-03-01'));
            strict_1.default.deepEqual(await f.press(on), [
                ['room_rent 25000', 'set_up 8000'],
                ['room_rent 25000'],
            ]);
        });
        await t.test('billed ahead: 1,000.00, 120.00 and 30.00 at the hand-over, the next 28 days without it', async () => {
            const on = await hire(AHEAD, '2026-05-04T10:00', 90);
            await on.out(null);
            await on.elapsed(rate_hires_js_1.HOUR);
            const first = [['delivery 3000', 'time 100000', 'waiver 12000']];
            strict_1.default.deepEqual(await f.press(on), first);
            await on.issue();
            await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            strict_1.default.deepEqual(await f.press(on), [
                ...first,
                ['time 100000', 'waiver 12000'],
            ]);
        });
        await t.test('nobody ran it for three months: three drafts, the fee on the first alone, never again', async () => {
            const p = await (0, prepared_bills_js_1.preparing)({ app, pool });
            try {
                const ann = await p.owner();
                const { scheduleId } = await p.setUp(ann, ROOMS.local);
                const on = await room();
                await on.elapsed(since('2026-01-31'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await f.bills(on), []);
                await on.elapsed(since('2026-04-01'));
                await p.run(scheduleId);
                await p.run(scheduleId);
                const three = [
                    ['room_rent 25000', 'set_up 8000'],
                    ['room_rent 25000'],
                    ['room_rent 25000'],
                ];
                strict_1.default.deepEqual(await f.bills(on), three);
                const lines = await f.standing(on);
                const fee = lines.find((l) => l.component === 'set_up');
                const month = lines.find((l) => l.invoice === fee.invoice);
                strict_1.default.equal(month.from, '2026-01-01', 'the fee is on another month');
            }
            finally {
                await p.close();
            }
        });
        await t.test('time that costs nothing: no bill while it runs, 25.00 at the end', async () => {
            const on = await hire(FREE, '2026-01-01T00:00', 59);
            await on.elapsed(since('2026-02-02'));
            strict_1.default.deepEqual(await f.press(on), [], 'a bill is made because of the fee alone');
            await on.elapsed(since('2026-03-02'));
            strict_1.default.deepEqual(await f.press(on), [['loan_set_up 2500']]);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { prepared: [ROOMS.local], credits: true, onTestClock: true });
});
