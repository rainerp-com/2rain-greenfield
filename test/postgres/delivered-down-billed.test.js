"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-153 (estimate 475 s)
/**
 * BATCH-266: DELIVER-UNIT-1 beside PAUSE-RENT-1 and FEE-28-1. A delivery starts
 * the hire, the unit is down for a while, the 28-day price is reached early,
 * and a pick-up ends the hire. 100/400/1,000 for a day, a week and 28 days,
 * 12 % on top, worked out by hand in the join review.
 *
 * Hires, tools and deliveries are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const delivered_unit_world_js_1 = require("../helpers/delivered-unit-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const NS = 'northstar.app:';
const TYPE = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '1000'],
    percentages: ['Waiver'],
    downTime: true,
};
const HOUR = rate_hires_js_1.DAY / 24;
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
/** A job whose Complete also does one step on the hire it names. */
const job = (label, verb) => {
    const entity = `${NS}entity.custom_${label.toLowerCase()}`;
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            },
            {
                kind: 'addLink',
                entity,
                label: 'Visit',
                target: `${NS}entity.${TYPE.local}`,
            },
            {
                kind: 'declareLifecycle',
                entity,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
                transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
            },
            {
                kind: 'addLinkedStep',
                entity,
                action: 'Complete',
                link: `${NS}relation.custom_${label.toLowerCase()}_visit`,
                operation: `${NS}operation.${TYPE.local}_tools_${verb}`,
            },
        ],
    };
};
(0, node_test_1.default)('BATCH-266: a delivery starts the rent and a pick-up ends it; the days it was down are charged by nobody', { timeout: 600_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('delivered-down-billed', [TYPE], false, async ({ hire, review, pool, world }) => {
        const steps = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const jobs = (0, delivered_unit_world_js_1.jobsWorld)(world, pool);
        const press = async (type, on) => (await jobs.job(type, on.recordId)).press();
        const priced = await hire(TYPE, START, 50);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, [...TYPE.prices, '12'])).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const cents = async (on) => (await on.lines())
            .map((line) => Number(line.cents))
            .sort((a, b) => a - b);
        /** Booked, and out by the delivery job at the agreed start. */
        const delivered = async () => {
            const on = await hire(TYPE, START, 50);
            await on.book();
            await on.elapsed(0);
            await press('delivery', on);
            return on;
        };
        await t.test('down days 3 to 6, billed early on day 18, back on day 40: 1,600.00 and 192.00, no day twice', async () => {
            const on = await delivered();
            await on.elapsed(17 * rate_hires_js_1.DAY);
            await steps.down(on, at(3), at(6));
            strict_1.default.match(await on.generate(), /are not due yet/u);
            strict_1.default.deepEqual(await cents(on), [], 'billed before its price');
            // The 16th charged day has begun.
            await on.elapsed(18 * rate_hires_js_1.DAY + HOUR);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [12000, 100000]);
            await on.issue();
            await on.elapsed(40 * rate_hires_js_1.DAY);
            await press('pickup', on);
            await on.generate();
            // 37 charged days: 1,000.00, 400.00 and two days.
            strict_1.default.deepEqual(await cents(on), [7200, 12000, 60000, 100000], 'the last bill is not 600.00 and 72.00');
        });
        await t.test('down days 4 to 9 entered after the bill, back on day 19: 224.00 to credit, and nothing billed again', async () => {
            const on = await delivered();
            await on.elapsed(17 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [12000, 100000]);
            await on.issue();
            await on.elapsed(19 * rate_hires_js_1.DAY);
            await steps.down(on, at(4), at(9));
            await press('pickup', on);
            // 14 charged days, 800.00 and 96.00, of 1,120.00.
            strict_1.default.match(await on.generate(), /Billed 224\.00 \(with its percentages\) more than the time costs, because some of it is not charged\. No later bill can take it off, so credit it\./u);
            strict_1.default.deepEqual(await cents(on), [12000, 100000]);
        });
    }, {
        onTestClock: true,
        more: [job('Delivery', 'start'), job('Pickup', 'return')],
    });
});
