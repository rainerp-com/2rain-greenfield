"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-241 (estimate 400 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: clocked time after "do not bill it again". At
 * 91.00 an hour 2 h are 182.00. Corrected to less, nothing is to credit;
 * corrected to more, only the difference is billed; "Bill it again" then bills
 * what is right by now, once.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const let_go_js_1 = require("../helpers/let-go.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
/** On the company's own clock, as a person types it. */
const civil = (instant) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
    dateStyle: 'short',
    timeStyle: 'short',
})
    .format(instant)
    .replace(' ', 'T');
(0, node_test_1.default)('clocked time after "do not bill it again"', { timeout: 900_000 }, async () => {
    const s = await (0, time_billing_world_js_1.timeBillingWorld)('money-asks-let-go-time', (0, time_corrections_fixture_js_1.correctionsRelease)());
    const { w } = s;
    const { world } = w;
    await (0, time_correctors_js_1.named)(w, w.ana, [[(0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT), time_billing_fixture_js_1.VISIT]]);
    const amounts = async (bill) => (await s.lines(bill)).map(([, amount]) => amount);
    const billed = async (name, day) => {
        const visit = await s.visit(name, '91');
        const start = Date.parse(`${day}T16:00:00Z`);
        const entryId = await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, `${day}T16:00:00Z`, 120);
        const bill = (await s.press(time_billing_fixture_js_1.VISIT, visit)).documentId;
        strict_1.default.deepEqual(await amounts(bill), ['182.00']);
        strict_1.default.equal((await s.issue(bill, '182')).outcome, 'succeeded');
        // Later that day, so more hours can be entered.
        await w.clock(new Date(start + 5 * 3_600_000).toISOString());
        let revision = 2;
        /** The entry is so many minutes long from now on. */
        const lasts = async (minutes) => {
            const done = await w.invoke(w.ana.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT), {
                recordId: visit,
                arguments: {
                    act: 'correct',
                    reason: 'Forgot to clock out',
                    entryId,
                    entryRevision: revision++,
                    startedAt: civil(start),
                    endedAt: civil(start + minutes * 60_000),
                },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        return { visit, bill, lasts };
    };
    const credit = (visit) => s.refusedPress(time_billing_fixture_js_1.VISIT, visit, w.ana, time_corrections_fixture_js_1.BACK);
    const TOO_MUCH = /billed too much, less|Credit it by hand|another type of invoice/u;
    // Down to 1 h: with the invoice standing, 91.00 goes back.
    const stands = await billed('Stands', '2025-01-06');
    await stands.lasts(60);
    strict_1.default.match(await s.refusedPress(time_billing_fixture_js_1.VISIT, stands.visit), /CAD 91\.00 was billed too much/u);
    const less = await billed('Less', '2025-01-07');
    await (0, let_go_js_1.letGo)(world, time_billing_fixture_js_1.BILL, less.bill);
    strict_1.default.match(await s.refusedPress(time_billing_fixture_js_1.VISIT, less.visit), /Nothing new to bill|no .*time/iu);
    await less.lasts(60);
    const said = await s.refusedPress(time_billing_fixture_js_1.VISIT, less.visit);
    strict_1.default.doesNotMatch(said, TOO_MUCH, 'waived money is asked back');
    strict_1.default.match(said, let_go_js_1.NOTHING_TO_CREDIT);
    const back = await credit(less.visit);
    strict_1.default.doesNotMatch(back, TOO_MUCH, 'waived money is credited');
    strict_1.default.match(back, let_go_js_1.NOTHING_TO_CREDIT);
    await (0, let_go_js_1.billAgain)(world, time_billing_fixture_js_1.BILL, less.bill);
    const hour = (await s.press(time_billing_fixture_js_1.VISIT, less.visit)).documentId;
    strict_1.default.deepEqual(await amounts(hour), ['91.00']);
    // Up to 3 h: only the hour more; then down to 2:30, half of that hour back.
    const more = await billed('More', '2025-01-08');
    await (0, let_go_js_1.letGo)(world, time_billing_fixture_js_1.BILL, more.bill);
    await more.lasts(180);
    const third = (await s.press(time_billing_fixture_js_1.VISIT, more.visit)).documentId;
    strict_1.default.deepEqual(await amounts(third), ['91.00']);
    strict_1.default.equal((await s.issue(third, '91')).outcome, 'succeeded');
    await more.lasts(150);
    strict_1.default.match(await s.refusedPress(time_billing_fixture_js_1.VISIT, more.visit), /CAD 45\.50 was billed too much/u);
    // Down to 1 h: the invoiced hour goes back whole, the waived one never.
    await more.lasts(60);
    const both = await s.refusedPress(time_billing_fixture_js_1.VISIT, more.visit);
    strict_1.default.match(both, /CAD 91\.00 was billed too much/u);
    strict_1.default.match(both, let_go_js_1.NOTHING_TO_CREDIT);
    await more.lasts(180);
    await (0, let_go_js_1.billAgain)(world, time_billing_fixture_js_1.BILL, more.bill);
    const two = (await s.press(time_billing_fixture_js_1.VISIT, more.visit)).documentId;
    strict_1.default.deepEqual(await amounts(two), ['182.00']);
});
