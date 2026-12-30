"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-488 (estimate 209 s)
/**
 * HIRE-CORRECT-1, review round 3: "Change dates" under a rule that bills the
 * agreed time ahead. Worked out by hand at 100.00 a day and a waiver of 12 %:
 * a day is 100.00 + 12.00, so 3 days are 336.00 and 2 days 224.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const NS = 'northstar.app:';
const HIRES = {
    ...credit_ahead_world_js_1.AHEAD,
    ahead: { keeps: true },
    dates: true,
    agreed: true,
};
/** "Change dates" to another end: the review, and its yes. */
async function changeDates(on, end) {
    const role = 'custom_hires_tools_change_dates';
    const action = { compositionAction: `${NS}action.${role}` };
    const form = await on.post(action);
    const taskToken = /name="taskToken" value="([^"]+)"/u.exec(form.html)?.[1];
    strict_1.default.ok(taskToken, (0, rate_hires_js_1.words)(form.html).slice(-900));
    const review = await on.post({
        ...action,
        taskToken,
        taskStage: 'prepare',
        [`${NS}input.${role}_when:start`]: credit_ahead_world_js_1.AGREED,
        [`${NS}input.${role}_when:end`]: end,
    });
    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review.html)?.[1];
    strict_1.default.ok(preparedId, (0, rate_hires_js_1.words)(review.html).slice(-1500));
    return {
        shown: (0, rate_hires_js_1.words)(review.html),
        press: async () => {
            const { html } = await on.post({
                ...action,
                taskToken,
                preparedId,
                taskStage: 'confirm',
            });
            strict_1.default.match((0, rate_hires_js_1.words)(html), /Change dates[^—]*: done/u, (0, rate_hires_js_1.words)(html).slice(-1500));
        },
    };
}
(0, node_test_1.default)('agreed for 3 days and issued, 2 days and credited, 3 days again: the review, Generate and the record all say to bill 112.00 by hand', { timeout: 900_000 }, () => (0, credit_ahead_world_js_1.withAheadHires)('hire-corrections-dates', HIRES, async ({ hires, books }) => {
    const party = await hires.customer('Longer again');
    const on = await hires.hire(HIRES, credit_ahead_world_js_1.AGREED, 3, party);
    await on.out(null);
    await on.elapsed(rate_hires_js_1.DAY);
    await on.generate();
    const lines = await on.lines();
    strict_1.default.deepEqual(lines.map((l) => l.cents).sort(), ['30000', '3600']);
    const { invoice } = lines[0];
    await books.issueAll(invoice, lines.map((l) => l.line), '2026-05-08', '336');
    const nothing = async () => {
        for (const page of [
            (await on.prepare()).shown,
            (0, rate_hires_js_1.words)(await on.get()),
        ])
            strict_1.default.doesNotMatch(page, /by hand|give a credit/u);
    };
    await nothing();
    const shorter = await changeDates(on, '2026-05-06T10:00');
    (0, hire_corrections_js_1.says)(shorter.shown, 'That is CAD 112.00 too much: give a credit for CAD 112.00 on HI-');
    await shorter.press();
    // Generate and the record name the invoice and the days of each part too.
    for (const page of [(await on.prepare()).shown, (0, rate_hires_js_1.words)(await on.get())])
        (0, hire_corrections_js_1.says)(page, 'That is CAD 112.00 too much: HI-', ', 4 to 7 May 2026, 100.00 too much', ', 4 to 7 May 2026, 12.00 too much', ' For it, give a credit for CAD 112.00 on HI-');
    for (const [of, amount] of [
        ['30000', '100'],
        ['3600', '12'],
    ]) {
        const { line } = lines.find((l) => l.cents === of);
        const note = await books.credit(party, { invoice, line }, amount, '2026-05-08');
        await note.issue();
    }
    // It costs what stands: every page says so, and asks nothing.
    await nothing();
    const longer = await changeDates(on, '2026-05-07T10:00');
    const owed = ['CAD 224.00 stands billed', 'bill CAD 112.00 by hand'];
    (0, hire_corrections_js_1.says)(longer.shown, ...owed);
    strict_1.default.doesNotMatch(longer.shown, /the next charge/u);
    await longer.press();
    const generate = (await on.prepare()).shown;
    (0, hire_corrections_js_1.says)(generate, ...owed);
    strict_1.default.doesNotMatch(generate, /Nothing new to charge/u);
    (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(await on.get()), ...owed);
    // A day more than was ever billed: Generate bills that one, and says so.
    const more = await changeDates(on, '2026-05-08T10:00');
    strict_1.default.match(more.shown, /next charge bills (?:the other )?CAD 112\.00/u);
    (0, hire_corrections_js_1.says)(more.shown, 'bill CAD 112.00 by hand');
    await more.press();
    (0, hire_corrections_js_1.says)(await on.generate(), 'bill CAD 112.00 by hand');
    strict_1.default.deepEqual((await on.lines()).map((l) => l.cents).sort(), [
        '10000',
        '1200',
        '30000',
        '3600',
    ]);
}));
