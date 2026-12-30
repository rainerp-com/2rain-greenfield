"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-840 (estimate 200 s)
/**
 * TIME-RULES-1 on PostgreSQL, through the pages: what a company asks of clocked
 * time. Everything is worked out by hand; the clocks are Denver's, 64.00 an
 * hour is sold and 30.00 an hour is paid. "Glaze firings" is a record type no
 * code names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const my_time_js_1 = require("../helpers/my-time.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const time_rules_fixture_js_1 = require("../helpers/time-rules-fixture.js");
const time_rules_world_js_1 = require("../helpers/time-rules-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let shared;
const shop = () => (shared ??= (0, time_rules_world_js_1.rulesWorld)('time-rules'));
(0, node_test_1.after)(async () => (await shared)?.stop());
const right = (local) => [(0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(local), local];
const HOUR = 3600;
(0, node_test_1.default)('left empty the clock runs on and the page says what is missing; answered, it ends and the time keeps the answers', async () => {
    const s = await shop();
    const { w } = s;
    await w.clock('2025-03-04T13:30:00Z'); // 06:30
    const firing = await w.record(time_rules_fixture_js_1.FIRING, 'First firing');
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_in');
    await w.clock('2025-03-04T15:30:00Z');
    const said = { asks_1: 'Forty mugs', asks_2: (0, time_rules_fixture_js_1.RESULT_OF)('even') };
    const empty = await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', {
        asks_2: (0, time_rules_fixture_js_1.RESULT_OF)('even'),
    });
    strict_1.default.match(empty.text, /What came out/u);
    strict_1.default.equal((await s.one(time_rules_fixture_js_1.FIRING, firing)).state, 'open');
    // The writer asks by itself, whatever a page let through.
    const open = await s.one(time_rules_fixture_js_1.FIRING, firing);
    const by = (answers) => (0, time_clock_world_js_1.outcome)(w.invoke(w.ben.actor, `${time_rules_fixture_js_1.FIRING}_clock_out`, {
        recordId: firing,
        arguments: {
            entryId: String(open.entryId),
            entryRevision: Number(open.revision),
            answers,
        },
    }));
    strict_1.default.equal(await by({ [time_rules_fixture_js_1.RESULT]: (0, time_rules_fixture_js_1.RESULT_OF)('even') }), 'timeClock.toFillIn');
    strict_1.default.equal(await by({ [time_rules_fixture_js_1.DONE]: 'Mugs', [time_rules_fixture_js_1.RESULT]: 'northstar.app:option.other' }), 'timeClock.toFillIn', 'a choice the field does not have was taken for an answer');
    // A picture from before the clock, or of somebody else, is not this one.
    await s.picture(w.ben, firing, '2025-03-01T00:00:00Z');
    await s.picture(w.ana, firing);
    const picture = await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', said);
    strict_1.default.match(picture.text, /The clock of Ben Okafor runs on\. Before it ends, add a picture to this record under “Kiln picture”\./u);
    // The top bar has no question to answer: it says so and ends nothing.
    const bar = await s.send(w.ben, '/?timeClock=clockOut', {
        entryId: String(open.entryId),
        entryRevision: String(open.revision),
    });
    strict_1.default.match(String(bar.cookie), /timeClock\.toFillIn/u);
    const told = await s.send(w.ben, s.recordPath(time_rules_fixture_js_1.FIRING, firing), undefined, String(bar.cookie).split(';')[0]);
    strict_1.default.match(told.whole, /To be filled in: What came out, Glaze, Kiln picture Open it/u);
    strict_1.default.equal((await s.one(time_rules_fixture_js_1.FIRING, firing)).state, 'open');
    await s.picture(w.ben, firing);
    const done = await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', said);
    strict_1.default.equal(done.status, 200, done.text.slice(0, 900));
    const entry = await s.one(time_rules_fixture_js_1.FIRING, firing);
    strict_1.default.deepEqual([entry.state, entry.seconds, entry.owed, entry.breakSeconds], ['closed', 2 * HOUR, undefined, undefined]);
    strict_1.default.deepEqual(entry.said, {
        [time_rules_fixture_js_1.DONE]: 'Forty mugs',
        [time_rules_fixture_js_1.RESULT]: (0, time_rules_fixture_js_1.RESULT_OF)('even'),
        [`${agent_world_js_1.NS}:field.${time_rules_fixture_js_1.FIRING}_kiln_picture`]: 'added',
    });
    const page = (await s.page(w.ana, time_rules_fixture_js_1.FIRING, firing)).text;
    strict_1.default.match(page, /What came out: Forty mugs/u);
    strict_1.default.match(page, /Glaze: Even/u);
});
(0, node_test_1.default)('who may no longer open the record can always stop; the time says it is to be filled in, and its person fills it in later', async () => {
    const s = await shop();
    const { w } = s;
    await w.clock('2025-03-05T13:30:00Z');
    const firing = await w.record(time_rules_fixture_js_1.FIRING, 'Archived meanwhile');
    const { entryId } = await w.clockIn(w.ben, time_rules_fixture_js_1.FIRING, firing);
    const { revision } = await w.world.read(time_rules_fixture_js_1.FIRING, firing);
    await w.invoke('manager', `${time_rules_fixture_js_1.FIRING}_archive`, {
        recordId: firing,
        expectedRevision: Number(revision),
    });
    await w.clock('2025-03-05T14:30:00Z');
    const bar = await s.send(w.ben, '/?timeClock=clockOut', {
        entryId: String(entryId),
        entryRevision: '1',
    });
    strict_1.default.match(String(bar.cookie), /clockedOut/u, 'a person could not stop');
    const { rows } = await w.admin.query(`SELECT about, count(value)::int AS said FROM platform.time_entry_words WHERE entry_id=$1 GROUP BY about ORDER BY about`, [entryId]);
    strict_1.default.equal(rows.length, 3);
    strict_1.default.ok(rows.every((one) => one.said === 0));
});
(0, node_test_1.default)('a forgotten clock that somebody else ends is to be filled in: it stands in the list, and only who may fills it in', async () => {
    const s = await shop();
    const { w } = s;
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_rules_fixture_js_1.FIRING)]);
    await w.settle();
    await w.clock('2025-03-06T13:30:00Z');
    const firing = await w.record(time_rules_fixture_js_1.FIRING, 'Forgotten');
    const { entryId } = await w.clockIn(w.ben, time_rules_fixture_js_1.FIRING, firing);
    await w.clock('2025-03-07T15:00:00Z');
    const on = { record: firing, entry: String(entryId) };
    const ends = await s.button(w.ana, 'correctTime', time_rules_fixture_js_1.FIRING, on, {
        startedAt: '2025-03-06T06:30',
        endedAt: '2025-03-06T12:30',
        reason: 'Forgot to clock out',
    });
    // Six hours, half of one is a break: the page says the sum that is written.
    strict_1.default.match(ends.review.text, /06:30 to 12:30 \(5 h 30 min\), without a break of 30 min/u);
    strict_1.default.equal((await ends.yes()).status, 200);
    const entry = await s.one(time_rules_fixture_js_1.FIRING, firing);
    strict_1.default.deepEqual([entry.seconds, entry.breakSeconds, entry.owed.length], [5.5 * HOUR, 0.5 * HOUR, 3]);
    const page = (await s.page(w.ana, time_rules_fixture_js_1.FIRING, firing)).text;
    strict_1.default.match(page, /To be filled in/u);
    const fill = await s.button(w.ben, 'fillInTime', time_rules_fixture_js_1.FIRING, on, {
        about: time_rules_fixture_js_1.DONE,
        words: 'Two cracked bowls',
    });
    strict_1.default.match(fill.review.text, /The hours, the cost and the bills stay/u);
    strict_1.default.equal((await fill.yes()).status, 200);
    const now = await s.one(time_rules_fixture_js_1.FIRING, firing);
    strict_1.default.equal(now.revision, entry.revision, 'saying it changed the time');
    strict_1.default.equal(now.said[time_rules_fixture_js_1.DONE], 'Two cracked bowls');
    strict_1.default.equal(now.owed.length, 2);
    // The same form again says it once.
    strict_1.default.match((await fill.yes()).text, /filled in/u);
    // What was said is not said over.
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(w.ben.actor, `${time_rules_fixture_js_1.FIRING}_clock_out`, {
        recordId: firing,
        arguments: {
            act: 'fill',
            entryId: String(entryId),
            entryRevision: Number(now.revision),
            answers: { [time_rules_fixture_js_1.DONE]: 'Something else' },
        },
    })), 'timeClock.fillEmpty');
    await drop();
});
(0, node_test_1.default)('a break is started and ended, or taken off by the rule, over midnight too; the longer one counts and never both', async () => {
    const s = await shop();
    const { w } = s;
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_billing_fixture_js_1.VISIT)]);
    await w.settle();
    // 22:00 to 04:00, a break of 45 minutes across midnight; the rule takes 30.
    const visit = await s.visit('Night', '64');
    await w.clock('2025-03-11T04:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'clock_in');
    await w.clock('2025-03-11T05:30:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'break_start');
    const during = await s.page(w.ben, time_billing_fixture_js_1.VISIT, visit);
    strict_1.default.match(during.text, /on a break since 23:30/u);
    strict_1.default.match(during.text, /End Break/u);
    strict_1.default.doesNotMatch(during.text, /Start Break/u);
    const twice = await s.one(time_billing_fixture_js_1.VISIT, visit);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(w.ben.actor, `${time_billing_fixture_js_1.VISIT}_clock_out`, {
        recordId: visit,
        arguments: {
            act: 'breakStart',
            entryId: String(twice.entryId),
            entryRevision: Number(twice.revision),
        },
    })), 'timeClock.onBreak');
    await w.clock('2025-03-11T06:15:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'break_end');
    await w.clock('2025-03-11T10:00:00Z');
    await w.settle();
    const night = await s.one(time_billing_fixture_js_1.VISIT, visit);
    strict_1.default.deepEqual([night.seconds, night.breakSeconds, night.workDay], [5.25 * HOUR, 0.75 * HOUR, '2025-03-10'], 'two breaks were taken off one stretch, or none');
    // 5.25 h at 64.00 are 336.00; with the break they would be 384.00.
    const bill = (await s.press(time_billing_fixture_js_1.VISIT, visit)).documentId;
    strict_1.default.deepEqual((await s.lines(bill)).map(([, amount]) => Number(amount)), [336]);
    // Counted again by who may correct time, with a reason: 384.00.
    const back = await s.button(w.ana, 'putBreakBack', time_billing_fixture_js_1.VISIT, { record: visit, entry: String(night.entryId) }, { reason: 'He watched the kiln' });
    strict_1.default.match(back.review.text, /Hours 5\.25 h 6\.00 h/u);
    strict_1.default.equal((await back.yes()).status, 200);
    const whole = await s.one(time_billing_fixture_js_1.VISIT, visit);
    strict_1.default.deepEqual([whole.seconds, whole.breakSeconds, whole.breakBack], [6 * HOUR, undefined, true]);
    const again = (await s.press(time_billing_fixture_js_1.VISIT, visit)).documentId;
    strict_1.default.deepEqual((await s.lines(again)).map(([, amount]) => Number(amount)), [384]);
    const page = (await s.page(w.ben, time_billing_fixture_js_1.VISIT, visit)).text;
    strict_1.default.match(page, /counted as worked/u);
    strict_1.default.match(page, /He watched the kiln/u);
    // Whoever has no right to correct sees no such button and presses none.
    const other = await s.visit('Rule alone', '64');
    await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, other, '2025-03-12T14:00:00Z', 6 * 60);
    const ruled = await s.one(time_billing_fixture_js_1.VISIT, other);
    strict_1.default.deepEqual([ruled.seconds, ruled.breakSeconds], [5.5 * HOUR, 0.5 * HOUR]);
    // Billed and issued, nothing of it is still due: a merge asks this.
    const issued = (await s.press(time_billing_fixture_js_1.VISIT, other)).documentId;
    strict_1.default.equal((await s.issue(issued, '352')).outcome, 'succeeded');
    strict_1.default.equal(await s.stillDue(time_billing_fixture_js_1.VISIT, other, issued), false, 'the break was asked for as time that is still to bill');
    const denied = await s.button(w.ben, 'putBreakBack', time_billing_fixture_js_1.VISIT, { record: other, entry: String(ruled.entryId) }, { reason: 'Mine' });
    strict_1.default.equal(denied.asked.status, 404);
    strict_1.default.equal((await (0, time_clock_world_js_1.outcome)(w.invoke(w.ben.actor, `${time_billing_fixture_js_1.VISIT}_correct_time`, {
        recordId: other,
        arguments: {
            act: 'breakBack',
            entryId: String(ruled.entryId),
            entryRevision: 2,
            reason: 'Mine',
        },
    }))) === 'succeeded', false);
    // Exactly five hours is not longer than five hours.
    const five = await s.visit('Five', '64');
    await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, five, '2025-03-13T14:00:00Z', 5 * 60);
    strict_1.default.deepEqual(await s.seconds(time_billing_fixture_js_1.VISIT, five), [5 * HOUR]);
    await drop();
});
(0, node_test_1.default)('a clock that ends on a break ends the break with it, and a correction keeps the break inside the time', async () => {
    const s = await shop();
    const { w } = s;
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_billing_fixture_js_1.VISIT)]);
    await w.settle();
    const visit = await s.visit('Went home on a break', '64');
    await w.clock('2025-03-18T14:00:00Z'); // 08:00
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'clock_in');
    await w.clock('2025-03-18T16:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'break_start');
    await w.clock('2025-03-18T17:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'clock_out');
    const entry = await s.one(time_billing_fixture_js_1.VISIT, visit);
    strict_1.default.deepEqual([entry.seconds, entry.breakSeconds], [2 * HOUR, HOUR]);
    // To 10:15: a quarter of an hour of the break is left inside.
    const shorter = await s.button(w.ana, 'correctTime', time_billing_fixture_js_1.VISIT, { record: visit, entry: String(entry.entryId) }, {
        startedAt: '2025-03-18T08:00',
        endedAt: '2025-03-18T10:15',
        reason: 'Left earlier',
    });
    strict_1.default.match(shorter.review.text, /\(2 h 0 min\), without a break of 15 min/u);
    strict_1.default.equal((await shorter.yes()).status, 200);
    const now = await s.one(time_billing_fixture_js_1.VISIT, visit);
    strict_1.default.deepEqual([now.seconds, now.breakSeconds], [2 * HOUR, HOUR / 4]);
    await drop();
});
(0, node_test_1.default)('the break is in no cost, and who sees hours and no money sees the break and no money', async () => {
    const s = await shop();
    const { w } = s;
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [
        [`${agent_world_js_1.NS}:permission.${time_billing_fixture_js_1.JOB}_pay_rates`, time_billing_fixture_js_1.JOB],
        [`${agent_world_js_1.NS}:permission.${time_billing_fixture_js_1.JOB}_pay_rates_add`, time_billing_fixture_js_1.JOB],
    ]);
    await w.settle();
    const job = await s.job('Costed without a break');
    await s.invoke(`${time_billing_fixture_js_1.JOB}_set_rate`, {
        recordId: job,
        arguments: {
            workerRecordId: w.ben.worker,
            effectiveFrom: '2025-01-01',
            rate: '30',
            currency: 'CAD',
        },
    });
    await s.clocked(w.ben, time_billing_fixture_js_1.JOB, job, '2025-03-19T14:00:00Z', 8 * 60);
    // 7.50 h at 30.00 are 225.00, not 240.00.
    strict_1.default.deepEqual((await s.labour(time_billing_fixture_js_1.JOB, job)).totals, [
        { currency: 'CAD', amount: '225.00', entries: 1 },
    ]);
    strict_1.default.deepEqual(await s.labour(time_billing_fixture_js_1.JOB, job, w.ben), { status: 'withheld' });
    const page = (await s.page(w.ben, time_billing_fixture_js_1.JOB, job)).text;
    strict_1.default.match(page, /7\.50 h/u);
    strict_1.default.match(page, /0\.50 h/u);
    strict_1.default.doesNotMatch(page, /225\.00|30\.00/u);
    await drop();
});
(0, node_test_1.default)('a day and a job run side by side: each has its own break, and the job’s day counts neither twice', async () => {
    const s = await shop();
    const { w } = s;
    await w.settle();
    const day = await s.made(time_corrections_fixture_js_1.DAY, { name: 'Wednesday' }, {});
    const visit = await s.visit('Of that day', '64');
    await w.clock('2031-03-26T14:00:00Z');
    await w.clockIn(w.ben, time_corrections_fixture_js_1.DAY, day);
    await w.clockIn(w.ben, time_billing_fixture_js_1.VISIT, visit);
    await w.clock('2031-03-26T16:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'break_start');
    await w.clock('2031-03-26T17:00:00Z');
    await s.task(w.ben, time_billing_fixture_js_1.VISIT, visit, 'break_end');
    await w.clock('2031-03-26T18:00:00Z');
    const running = await w.run(w.ben.actor, (view) => (0, my_time_js_1.myTime)(w.world.runtime, view));
    // Four hours of the day, three of them worked on the job so far.
    strict_1.default.deepEqual(running.days.slice(0, 1).map((one) => [one.hours, one.onJobs, one.onNoJob]), [[4, 3, 1]]);
    await w.settle();
    strict_1.default.deepEqual(await s.seconds(time_billing_fixture_js_1.VISIT, visit), [3 * HOUR]);
    strict_1.default.deepEqual(await s.seconds(time_corrections_fixture_js_1.DAY, day), [4 * HOUR]);
});
