"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-747 (estimate 200 s)
/**
 * BATCH-279: FACTS-OF-DATES-1 with RENT-STOPS-1. The hours that come with a
 * hire (a month 160, a week 40, a day 8) count until its charge ended, not
 * until it came back: out on 3 June, stopped on 13 July, back on 20 July is 1
 * month, 1 week and 3 days, 224 hours and not 264. A stop still to come does
 * not count before its moment. Hires and pumps are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booked_time_draft_js_1 = require("../../packages/customization/src/booked-time-draft.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const TYPE = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Pumps',
    schedule: 'end',
    rule: 'Daily',
    units: ['day'],
    prices: ['30'],
    downTime: true,
    chargeStop: true,
    moments: true,
    corrections: true,
};
const NS = 'northstar.app:';
const ENTITY = `${NS}entity.${TYPE.local}`;
const SLOT = `${NS}slot.${TYPE.local}_pumps`;
const STOP = 'operatorRequested';
/** As the form of Customize drafts it. */
const HOURS = (0, booked_time_draft_js_1.draftBookedTime)([{ entityId: ENTITY, roles: [{ slotId: SLOT }] }], {
    entityId: ENTITY,
    slotId: SLOT,
    labels: { months: 'Months out', weeks: 'Weeks out', days: 'Days out' },
    allowance: {
        label: 'Hours allowed',
        months: '160',
        weeks: '40',
        days: '8',
    },
}).patches;
/** Day n of a hire that went out on 3 June 2026 at 09:00; Alberta has no
 * change of the clock between then and 20 July. */
const at = (days) => new Date(Date.parse('2026-06-03T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
const [JULY_10, JULY_13, JULY_20] = [37, 40, 47];
(0, node_test_1.default)('BATCH-279: the hours that come with a hire count until its charge ended', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('batch-279-charged-time', [TYPE], false, async ({ pool, world, hire }) => {
        const { step, stop, collect, correctMoment } = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const out = async () => {
            const on = await hire(TYPE, '2026-06-03T09:00', 60);
            await on.out(null);
            return on;
        };
        const back = async (on, day) => {
            await on.elapsed(day * rate_hires_js_1.DAY);
            await step(on, 'return');
            await on.elapsed(day * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
        };
        const figures = async (on) => {
            const { values } = await world.read(TYPE.local, on.recordId);
            return ['months_out', 'weeks_out', 'days_out', 'hours_allowed'].map((name) => {
                const value = values[`${NS}field.${TYPE.local}_${name}`];
                return value === null || value === undefined
                    ? null
                    : Number(value);
            });
        };
        const NONE = [null, null, null, null];
        await t.test('stopped on 13 July, back on 20 July: 224 hours, not 264; the stop put right moves them', async () => {
            const on = await out();
            await on.elapsed(JULY_10 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await figures(on), NONE);
            // Planned for 13 July: nothing before that day.
            await stop(on, at(JULY_13));
            strict_1.default.deepEqual(await figures(on), NONE);
            await on.elapsed(JULY_13 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            strict_1.default.deepEqual(await figures(on), [1, 1, 3, 224]);
            await back(on, JULY_20);
            strict_1.default.deepEqual(await figures(on), [1, 1, 3, 224]);
            // Never stopped: until it came back. 160 + 80 + 24.
            await correctMoment(on, STOP);
            strict_1.default.deepEqual(await figures(on), [1, 2, 3, 264]);
        });
        await t.test('collected on 10 July without a stop: until then, 160 + 40', async () => {
            const on = await out();
            await on.elapsed(JULY_10 * rate_hires_js_1.DAY);
            await collect(on);
            strict_1.default.deepEqual(await figures(on), [1, 1, 0, 200]);
            await back(on, JULY_20);
            strict_1.default.deepEqual(await figures(on), [1, 1, 0, 200]);
        });
        await t.test('time that was stopped and went on is not taken out', async () => {
            const on = await out();
            await on.elapsed(10 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(12 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await figures(on), [0, 1, 3, 64]);
            await step(on, 'charge_go_on');
            strict_1.default.deepEqual(await figures(on), NONE);
            await back(on, JULY_20);
            strict_1.default.deepEqual(await figures(on), [1, 2, 3, 264]);
        });
    }, {
        onTestClock: true,
        more: HOURS,
    });
});
