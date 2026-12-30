"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCHED-2a (design read amendments 13, 22, 23): one schedule pass is bounded by
 * count and monotonic time, a failing scope or handler never stops the rest, the
 * effect key never depends on the attempt, and booking-due work still runs beside
 * a slow or failing schedule pass.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const workflow_worker_js_1 = require("../../packages/postgres-provider/src/workflow-worker.js");
const worker_scheduler_js_1 = require("../../packages/postgres-provider/src/worker-scheduler.js");
const schedule_work_js_1 = require("../../packages/runtime/src/schedule-work.js");
const calendar_recurrence_js_1 = require("../../packages/canonical-model/src/calendar-recurrence.js");
const schedule_test_kind_js_1 = require("../helpers/schedule-test-kind.js");
const scope = { tenantId: 't', environmentId: 'e' };
const recurrence = (0, schedule_work_js_1.scheduleRecurrenceFrom)(schedule_test_kind_js_1.dailyAtRecurrence, (date) => date.getTime(), (instant) => new Date(instant));
function occurrence(n, kind = 'test.record') {
    return {
        scope,
        companyId: 'c',
        scheduleId: 's' + n,
        kind,
        revision: 1,
        recurrence: {},
        payload: {},
        occurrenceKey: '2027-01-01',
        dueAt: new Date('2027-01-01T13:00:00Z'),
        leaseToken: 'token' + n,
        attempts: 1,
        advance: false,
    };
}
/** A port whose every claim returns one fresh occurrence, forever. */
function endlessPort(scopes = [scope]) {
    let n = 0;
    const finished = [];
    const port = {
        scopes: async () => scopes,
        claim: async (s) => {
            if (s.tenantId === 'broken')
                throw new Error('claim failed');
            return [{ ...occurrence((n += 1)), scope: s }];
        },
        finish: async (o) => {
            finished.push(o);
            return true;
        },
    };
    return { port, finished };
}
const kind = (run = async () => ({
    state: 'done',
    outcome: {},
})) => ({ id: 'test.record', run });
(0, node_test_1.default)('a pass stops at its occurrence count', async () => {
    const { port, finished } = endlessPort();
    const report = await (0, schedule_work_js_1.runSchedulePass)(port, {
        kinds: [kind()],
        recurrence,
        maxOccurrencesPerPass: 7,
    });
    strict_1.default.deepEqual(report, { claimed: 7, finished: 7, stoppedBy: 'count' });
    strict_1.default.equal(finished.length, 7);
    const capped = await (0, schedule_work_js_1.runSchedulePass)(endlessPort().port, {
        kinds: [kind()],
        recurrence,
        maxOccurrencesPerPass: 1_000,
    });
    strict_1.default.equal(capped.claimed, 100, 'the per-pass bound is at most 100');
});
(0, node_test_1.default)('a pass stops at its time budget, on the monotonic clock', async () => {
    let now = 0;
    const slow = kind(async () => {
        now += 400;
        return { state: 'done', outcome: {} };
    });
    const report = await (0, schedule_work_js_1.runSchedulePass)(endlessPort().port, {
        kinds: [slow],
        recurrence,
        monotonic: () => now,
        passBudgetMs: 1_000,
    });
    strict_1.default.deepEqual(report, { claimed: 3, finished: 3, stoppedBy: 'time' });
});
(0, node_test_1.default)('a failing scope or handler does not stop the others; the pass reports it', async () => {
    const { port, finished } = endlessPort([
        { tenantId: 'broken', environmentId: 'e' },
        scope,
    ]);
    let calls = 0;
    const flaky = kind(async () => {
        calls += 1;
        if (calls === 1)
            throw new Error('handler crashed');
        return { state: 'done', outcome: {} };
    });
    await strict_1.default.rejects((0, schedule_work_js_1.runSchedulePass)(port, {
        kinds: [flaky],
        recurrence,
        maxOccurrencesPerPass: 3,
    }), (error) => {
        strict_1.default.deepEqual(error.errors.map((e) => e.message), ['claim failed', 'handler crashed']);
        return true;
    });
    strict_1.default.equal(finished.length, 2, 'the crashed occurrence stays claimed');
});
(0, node_test_1.default)('an unknown kind fails its occurrence visibly', async () => {
    const { port, finished } = endlessPort();
    const outcomes = [];
    const recording = {
        ...port,
        finish: async (o, outcome) => {
            outcomes.push(outcome);
            return port.finish(o, outcome);
        },
    };
    await (0, schedule_work_js_1.runSchedulePass)(recording, {
        kinds: [],
        recurrence,
        maxOccurrencesPerPass: 1,
    });
    strict_1.default.deepEqual(outcomes, [
        { state: 'failed', outcome: { reason: 'kind.unknown' } },
    ]);
    strict_1.default.equal(finished.length, 1);
});
(0, node_test_1.default)('the effect key is the same on every attempt and lease (C2)', () => {
    const first = occurrence(1);
    const again = { ...first, leaseToken: 'other', attempts: 3 };
    strict_1.default.equal((0, schedule_work_js_1.scheduleIdempotencyKey)(first, 'create'), (0, schedule_work_js_1.scheduleIdempotencyKey)(again, 'create'));
    strict_1.default.notEqual((0, schedule_work_js_1.scheduleIdempotencyKey)(first, 'create'), (0, schedule_work_js_1.scheduleIdempotencyKey)({ ...first, occurrenceKey: '2027-01-02' }, 'create'));
});
(0, node_test_1.default)('booking-due work still runs when the schedule pass is slow or throws (amendment 22)', async () => {
    let bookingPolls = 0, failures = 0, schedulePolls = 0;
    let now = 0;
    const schedules = {
        async poll() {
            schedulePolls += 1;
            if (schedulePolls % 2 === 0)
                throw new Error('schedule pass failed');
            // Slow: every handler takes longer than the whole budget; the pass
            // still ends after one occurrence.
            const report = await (0, schedule_work_js_1.runSchedulePass)(endlessPort().port, {
                kinds: [
                    kind(async () => {
                        now += 10_000;
                        return { state: 'done', outcome: {} };
                    }),
                ],
                recurrence,
                monotonic: () => now,
                passBudgetMs: 5_000,
            });
            strict_1.default.equal(report.claimed, 1);
        },
    };
    const booking = {
        async poll() {
            bookingPolls += 1;
        },
    };
    const stop = (0, worker_scheduler_js_1.superviseWorkerPolls)([schedules, booking], () => {
        failures += 1;
    }, 1);
    while (bookingPolls < 4)
        await new Promise((resolve) => setTimeout(resolve, 5));
    await stop();
    strict_1.default.ok(schedulePolls >= 4);
    strict_1.default.ok(failures >= 2, 'the failing schedule pass was reported');
});
(0, node_test_1.default)('with scheduled work off, or not registered, the banner shows (amendment 23)', () => {
    strict_1.default.equal((0, workflow_worker_js_1.workflowSchedulerConfig)({}), undefined);
    strict_1.default.equal((0, workflow_worker_js_1.workflowSchedulerConfig)({ NORTH_STAR_WORKFLOW_SCHEDULER: 'off' }), undefined);
    strict_1.default.equal((0, schedule_work_js_1.scheduledWorkBanner)({ schedulerOn: false, scheduleWorkRegistered: true }), schedule_work_js_1.SCHEDULES_NOT_RUNNING);
    strict_1.default.equal((0, schedule_work_js_1.scheduledWorkBanner)({ schedulerOn: true, scheduleWorkRegistered: false }), schedule_work_js_1.SCHEDULES_NOT_RUNNING);
    strict_1.default.equal((0, schedule_work_js_1.scheduledWorkBanner)({ schedulerOn: true, scheduleWorkRegistered: true }), null);
});
(0, node_test_1.default)('the recurrence adapter pages past a truncated answer to the first occurrence after the instant', () => {
    const calendar = [
        {
            calendarId: 'c',
            version: 1,
            effectiveFrom: null,
            timeZone: 'America/Toronto',
            businessDayBoundary: '00:00',
            weekStart: 1,
        },
    ];
    // Start more than 400 days back: the first page truncates.
    strict_1.default.deepEqual(recurrence({ at: '08:00', start: '2025-01-01' }, calendar, null, new Date('2027-03-14T12:00:00Z')), { key: '2027-03-15', dueAt: new Date('2027-03-15T12:00:00Z') });
    strict_1.default.deepEqual(recurrence({ at: 'soon' }, calendar, null, new Date()), {
        refused: 'recurrence.invalid',
    });
    strict_1.default.deepEqual(recurrence({ at: '08:00', start: '2027-01-01' }, [], null, new Date()), { refused: 'calendar.undeclared' });
});
(0, node_test_1.default)('a finish that raises fails its occurrence only; the next occurrence still finishes', async () => {
    const { port, finished } = endlessPort();
    const raising = {
        ...port,
        finish: async (o, outcome) => {
            if (o.scheduleId === 's1')
                throw new Error('schedule.finishInvalid');
            return port.finish(o, outcome);
        },
    };
    const result = await (0, schedule_work_js_1.runSchedulePass)(raising, {
        kinds: [kind()],
        recurrence,
        maxOccurrencesPerPass: 3,
    }).then(() => 'resolved', (error) => error.errors.map((e) => e.message).join(','));
    strict_1.default.deepEqual(finished.map((o) => o.scheduleId), ['s2', 's3'], 'finish: a raising finish ended the scope pass; later occurrences did not finish');
    strict_1.default.equal(result, 'schedule.finishInvalid');
});
(0, node_test_1.default)('a hung handler is cut off at the pass budget on a real timer; booking-due work keeps polling (amendment 22)', async () => {
    let bookingPolls = 0;
    const failures = [];
    let passes = 0;
    const hung = {
        async poll() {
            passes += 1;
            await (0, schedule_work_js_1.runSchedulePass)(endlessPort().port, {
                kinds: [kind(() => new Promise(() => undefined))],
                recurrence,
                passBudgetMs: 50,
            }).catch((error) => {
                failures.push(error);
                throw error;
            });
        },
    };
    const booking = {
        async poll() {
            bookingPolls += 1;
        },
    };
    const stop = (0, worker_scheduler_js_1.superviseWorkerPolls)([hung, booking], () => undefined, 1);
    const started = performance.now();
    while (bookingPolls < 3 && performance.now() - started < 3_000)
        await new Promise((resolve) => setTimeout(resolve, 5));
    // Before stop(): stopping drains the current pass, which a hung handler
    // without a deadline never ends.
    strict_1.default.ok(bookingPolls >= 3, 'deadline: a hung schedule handler stalled booking-due work');
    await stop();
    strict_1.default.ok(passes >= 2);
    const deadline = failures[0];
    strict_1.default.equal(deadline.errors[0].message, 'schedule.handlerDeadline');
});
(0, node_test_1.default)("the recurrence adapter runs SCHED-1's calendarRecurrence over a dated calendar version (ISO effectiveFrom)", () => {
    const sched1 = (0, schedule_work_js_1.scheduleRecurrenceFrom)(calendar_recurrence_js_1.calendarRecurrence, (date) => date.toISOString(), (instant) => new Date(instant));
    const calendar = [
        {
            calendarId: 'default',
            version: 1,
            effectiveFrom: null,
            timeZone: 'America/Toronto',
            businessDayBoundary: '00:00',
            weekStart: 1,
        },
        {
            calendarId: 'override',
            version: 2,
            effectiveFrom: '2027-01-01T00:00:00.000Z',
            timeZone: 'Europe/Berlin',
            businessDayBoundary: '00:00:00',
            weekStart: 1,
        },
    ];
    const daily = {
        pattern: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5, 6, 7], everyWeeks: 1 },
        at: '08:00',
        start: '2026-12-01',
    };
    strict_1.default.deepEqual(sched1(daily, calendar, null, new Date('2027-03-14T12:00:00Z')), { key: '2027-03-15', dueAt: new Date('2027-03-15T07:00:00Z') }, 'calendar: the adapter did not hand SCHED-1 an ISO effectiveFrom');
    // Before the dated version: the default (Toronto) decides.
    strict_1.default.deepEqual(sched1(daily, calendar, null, new Date('2026-12-10T12:00:00Z')), { key: '2026-12-10', dueAt: new Date('2026-12-10T13:00:00Z') });
    // SCHED-1 refuses a Date where an ISO instant belongs.
    const dated = [
        {
            ...calendar[1],
            effectiveFrom: new Date('2027-01-01T00:00:00Z'),
        },
    ];
    strict_1.default.deepEqual(sched1(daily, dated, null, new Date('2027-03-14T12:00:00Z')), { refused: 'calendar.invalid' });
    // ...which the store answers by suspending the schedule ('calendar').
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleNextFrom)({ refused: 'calendar.invalid' }), {
        next: null,
        unarmed: 'calendar',
    });
});
// SCHED-2b: catch-up listing, refusal versus transient, policy defaults, words.
const toronto = [
    {
        calendarId: 'cal',
        version: 1,
        effectiveFrom: null,
        timeZone: 'America/Toronto',
        businessDayBoundary: '00:00:00',
        weekStart: 1,
    },
];
const rule = { at: '08:00', start: '2027-01-01' };
(0, node_test_1.default)('the backlog after a claimed occurrence is every date due by the decision, oldest first (SCHED-2b)', () => {
    const claimed = {
        ...occurrence(1),
        recurrence: rule,
        occurrenceKey: '2027-01-01',
        dueAt: new Date('2027-01-01T13:00:00Z'),
    };
    const answer = (0, schedule_work_js_1.scheduleCatchUp)(recurrence, { ...claimed, decidedAt: new Date('2027-01-04T13:00:00Z') }, toronto);
    strict_1.default.deepEqual(answer.missed?.map((o) => o.key), ['2027-01-02', '2027-01-03', '2027-01-04']);
    strict_1.default.equal(answer.notListed, 0);
    strict_1.default.equal(answer.next?.key, '2027-01-05');
    // Decided at the claimed instant itself: no backlog (SCHED-2a's behaviour).
    const plain = (0, schedule_work_js_1.scheduleCatchUp)(recurrence, claimed, toronto);
    strict_1.default.deepEqual([plain.missed, plain.next?.key], [[], '2027-01-02']);
});
(0, node_test_1.default)('a long backlog lists the newest 400 and counts the older ones (SCHED-2b)', () => {
    const listing = (0, schedule_work_js_1.scheduleOccurrencesThrough)(recurrence, rule, toronto, { key: '2027-01-01', dueAt: new Date('2027-01-01T13:00:00Z') }, new Date('2029-01-01T00:00:00Z'));
    strict_1.default.equal(listing.listed.length, schedule_work_js_1.SCHEDULE_BACKLOG_LISTED);
    strict_1.default.equal(listing.listed.length + listing.notListed, 731);
    strict_1.default.equal(listing.listed.at(-1)?.key, '2028-12-31');
    strict_1.default.equal(listing.next.next?.key, '2029-01-01');
});
(0, node_test_1.default)('only a decided refusal steps a schedule past; a timeout or lost connection does not (confirm item 13)', () => {
    const pgError = (code, message) => Object.assign(new Error(message), { code });
    strict_1.default.equal((0, schedule_work_js_1.isScheduleRefusal)(new schedule_work_js_1.ScheduleRefusal('schedule.x')), true);
    strict_1.default.equal((0, schedule_work_js_1.isScheduleRefusal)(pgError('P0001', 'schedule.advanceRefused')), true);
    strict_1.default.equal((0, schedule_work_js_1.isScheduleRefusal)(pgError('55P03', 'canceling statement due to lock timeout')), false);
    strict_1.default.equal((0, schedule_work_js_1.isScheduleRefusal)(pgError('57014', 'canceling statement due to statement timeout')), false);
    strict_1.default.equal((0, schedule_work_js_1.isScheduleRefusal)(pgError('P0001', 'other.refusal')), false);
    strict_1.default.equal((0, schedule_work_js_1.isScheduleRefusal)(new Error('Connection terminated')), false);
});
(0, node_test_1.default)('a kind named without a policy catches up the latest only, bound 3 (SCHED-2b, D7, amendment 15)', () => {
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleKindPolicy)('report.deliver'), {
        id: 'report.deliver',
        catchUp: 'latestOnly',
        staleAfterMinutes: null,
        backlogLimit: 3,
    });
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleKindPolicy)({ id: 'record.repeat', catchUp: 'each' }).backlogLimit, 3);
});
(0, node_test_1.default)('missed occurrences are said in words, never silently (design §6)', () => {
    const o = (state, skipReason = null) => ({
        state,
        skipReason,
    });
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleMissedWords)([o('done')]), []);
    strict_1.default.deepEqual((0, schedule_work_js_1.scheduleMissedWords)([
        o('skipped', 'superseded'),
        o('skipped', 'superseded'),
        o('skipped', 'backlog'),
        o('skipped', 'stale'),
        o('skipped', 'suspended'),
        o('skipped', 'ended'),
        o('skipped', 'beforeArmed'),
        o('failed'),
        o('done'),
    ]), [
        '2 runs did not run because a newer date was due.',
        '1 run exceeded the catch-up limit.',
        '1 run came too late to be useful and did not run.',
        '1 run did not run while this schedule was suspended.',
        '1 run did not run because this schedule was ended.',
        '1 run fell before this schedule was switched on.',
        '1 run failed.',
    ]);
});
(0, node_test_1.default)('SCHED-3A: a request names a standing authority whole, for somebody else, and never beside an AI chat', async () => {
    const id = (digit) => `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`;
    const robot = id('1');
    const standing = {
        authorityId: id('2'),
        holderId: id('3'),
        companyId: id('4'),
        work: `occurrence:${id('5')}:2026-12-22`,
        leaseToken: id('6'),
        executor: 'robot',
    };
    const enter = (extra) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        tenantId: id('7'),
        environmentId: id('8'),
        principalId: robot,
        ...extra,
    })).enter({});
    const run = await enter({ standing });
    strict_1.default.deepEqual((0, request_context_js_1.standingAuthorityOf)(run), standing);
    strict_1.default.equal((0, request_context_js_1.agentDelegationOf)(run), null);
    strict_1.default.equal((0, request_context_js_1.standingAuthorityOf)(await enter({})), null);
    strict_1.default.ok(!('standing' in run), 'the context keeps its four fields');
    for (const wrong of [
        { standing: { ...standing, holderId: robot } },
        { standing: { ...standing, leaseToken: 'none' } },
        { standing: { ...standing, work: 'occurrence' } },
        { standing: { ...standing, executor: 'person' } },
        { standing: { ...standing, companyId: undefined } },
        {
            standing,
            agent: {
                issuanceId: id('9'),
                humanId: id('3'),
                companyId: id('4'),
                approvingHumanId: null,
            },
        },
    ])
        await strict_1.default.rejects(enter(wrong), {
            name: 'InvalidAuthenticatedIdentityError',
        });
});
(0, node_test_1.default)('SCHED-3A: scheduled work is switched off: no product code registers it or acts under an authority', () => {
    const callers = (0, node_fs_1.globSync)([
        'apps/*/src/**/*.{ts,tsx}',
        'packages/*/src/**/*.ts',
    ]).filter((file) => 
    // DAILY-STEP's own file: test/unit/daily-work.test.ts holds that nothing calls it.
    !/postgres-provider\/src\/(?:schedules|standing-authority|daily-items)\.ts$/u.test(file) &&
        /scheduleWorkRegistration|standingRunEntry|standingRunIdentity|PostgresStandingAuthorities/u.test((0, node_fs_1.readFileSync)(file, 'utf8')));
    // The owner's setup stands in daily-items.ts (JOURNAL-READY-1); the same test
    // holds who may call it.
    strict_1.default.deepEqual(callers, []);
});
