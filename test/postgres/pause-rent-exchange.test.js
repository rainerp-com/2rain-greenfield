"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-445 (estimate 183 s)
/**
 * PAUSE-RENT-1, design read, change 5: a machine breaks down, another one is
 * brought, and the rent of the new one runs. The mark "down" never swallows the
 * rest of the hire unseen: the exchange asks, and the return says how much is
 * not charged. 30.00 a day, billed once, worked out by hand.
 *
 * Hires and machines are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const TYPE = {
    local: 'custom_machine_hires',
    label: 'Machine hires',
    tools: 'Machines',
    schedule: 'end',
    rule: 'Daily',
    units: ['day'],
    prices: ['30'],
    exchange: true,
    downTime: true,
};
const NS = 'northstar.app:';
const START = '2026-05-04T09:00';
(0, node_test_1.default)('PAUSE-RENT-1: an exchange ends the down time of the one that leaves, or says that it does not', { timeout: 600_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('pause-rent-exchange', [TYPE], false, async ({ hire, review, pool }) => {
        const press = async (on, verb, inputs) => {
            const name = `${TYPE.local}_machines_${verb}`;
            const launch = { compositionAction: `${NS}action.${name}` };
            const opened = await on.post(launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(opened.html)?.[1];
            strict_1.default.ok(taskToken, (0, rate_hires_js_1.words)(opened.html).slice(-900));
            const shown = await on.post({
                ...launch,
                taskToken,
                taskStage: 'prepare',
                ...Object.fromEntries(Object.entries(inputs).map(([key, value]) => [
                    key.startsWith('booking') ? key : `${NS}input.${name}_${key}`,
                    value,
                ])),
            });
            const preparedId = /name="preparedId" value="([^"]+)"/u.exec(shown.html)?.[1];
            strict_1.default.ok(preparedId, (0, rate_hires_js_1.words)(shown.html).slice(-900));
            const done = await on.post({
                ...launch,
                taskToken,
                preparedId,
                taskStage: 'confirm',
            });
            strict_1.default.match((0, rate_hires_js_1.words)(done.html), /done/u, (0, rate_hires_js_1.words)(done.html).slice(-900));
            return { asked: opened.html, shown: (0, rate_hires_js_1.words)(shown.html) };
        };
        const priced = await hire(TYPE, START, 20);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, TYPE.prices)).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        /** Broken on day 3, exchanged on day 4, back on day 20. */
        const story = async (answer) => {
            const on = await hire(TYPE, START, 20);
            await on.out(null);
            await on.elapsed(3 * rate_hires_js_1.DAY);
            await press(on, 'down', { reason: 'The pump stopped' });
            await on.elapsed(4 * rate_hires_js_1.DAY);
            const other = await on.unit();
            const exchange = await press(on, 'exchange', {
                other,
                reason: 'Broken',
                bookingEndPause: answer,
            });
            await on.elapsed(20 * rate_hires_js_1.DAY);
            // The page reads the real clock, so the moment is stated.
            const back = await press(on, 'return', {
                bookingWhen: '2026-05-24T09:00',
                reason: 'Fetched',
            });
            await on.generate();
            return {
                exchange,
                back: back.shown,
                cents: (await on.lines()).map((line) => line.cents),
            };
        };
        await t.test('ended by the exchange: one day is not charged, 19 x 30.00 = 570.00', async () => {
            const { exchange, back, cents } = await story('yes');
            strict_1.default.match(exchange.asked, /<select name="bookingEndPause"><option value="yes" selected>/u);
            strict_1.default.match(exchange.shown, /Marked as down since 2026-05-07 09:00\. That ends with the exchange: time is charged from then on\./u);
            strict_1.default.match(back, /1 day not charged: unit down \(7 May, 09:00 to 8 May, 09:00\)\./u);
            strict_1.default.doesNotMatch(back, /never marked as working again/u);
            strict_1.default.deepEqual(cents, ['57000']);
        });
        await t.test('left open on purpose: the return says that 17 days are not charged, 3 x 30.00 = 90.00', async () => {
            const { exchange, back, cents } = await story('no');
            strict_1.default.match(exchange.shown, /It stays so: time is not charged until “works again” is recorded or the return\./u);
            strict_1.default.match(back, /17 days not charged: unit down [^.]*\. It was never marked as working again; this return ends it\./u);
            strict_1.default.deepEqual(cents, ['9000']);
        });
    }, { onTestClock: true });
});
