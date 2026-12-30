"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHOP-PLAN-1: what a day has left once the working hours, days off and the
 * booking diary are read, with an injected instant; that the diary is read to
 * the end of the plan's days, each hour once; and that no cut answer is used.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const work_plan_read_js_1 = require("../../packages/postgres-provider/src/work-plan-read.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const H = 3600;
const ZONE = 'America/Chicago';
const calendar = { days: [1, 2, 3, 4, 5], from: '08:00', to: '14:00' };
const at = (text) => Date.parse(text);
(0, node_test_1.default)('stored hours become whole seconds, a part of one rounded up', () => {
    strict_1.default.deepEqual(['12', '0.25', '0.0001', '-3', '0', '7.50'].map(work_plan_read_js_1.hoursToSeconds), [12 * H, 900, 1, 0, 0, 27000]);
    strict_1.default.equal((0, work_plan_read_js_1.hoursToSeconds)(null), null);
});
(0, node_test_1.default)('a day is the working hours in the business’s zone, today only the rest', () => {
    // Monday 2 November 2026, 13:07 in Chicago (UTC-6 after the clocks changed).
    const now = at('2026-11-02T19:07:00Z');
    strict_1.default.equal((0, work_plan_read_js_1.planToday)(ZONE, now), '2026-11-02');
    const hours = (0, work_plan_read_js_1.workingHours)(calendar, ZONE, now);
    const seconds = hours.map((h) => (h.until - h.from) / 1000);
    // 53 minutes are left: three whole quarters of an hour.
    strict_1.default.deepEqual(seconds.slice(0, 7), [2700, 21600, 21600, 21600, 21600, 0, 0]);
    strict_1.default.equal(new Date(hours[1].from).toISOString(), '2026-11-03T14:00:00.000Z');
    // One minute later nothing has changed.
    strict_1.default.deepEqual((0, work_plan_read_js_1.workingHours)(calendar, ZONE, now + 60_000), hours);
    // The night the clocks go forward is an hour shorter, and says so.
    const night = (0, work_plan_read_js_1.workingHours)({ days: [7], from: '00:00', to: '06:00' }, ZONE, at('2027-03-13T12:00:00Z'));
    strict_1.default.equal((night[1].until - night[1].from) / 1000, 5 * H);
    // After closing time today has nothing left.
    strict_1.default.equal((0, work_plan_read_js_1.workingHours)(calendar, ZONE, at('2026-11-02T23:00:00Z')).map((h) => h.until - h.from)[0], 0);
});
const hours = { from: 0, until: 8 * H * 1000 };
const span = (from, until, more = {}) => ({
    from: from * H * 1000,
    until: until * H * 1000,
    whole: false,
    work: null,
    diary: 0,
    owner: null,
    ...more,
});
const left = (room) => [
    room.left / H,
    room.open / H,
    room.most / H,
];
(0, node_test_1.default)('bookings leave the day: overlaps once, joined stretches as a whole', () => {
    strict_1.default.deepEqual(left((0, work_plan_read_js_1.dayRoom)(hours, null, 1, [])), [8, 8, 8]);
    strict_1.default.deepEqual(left((0, work_plan_read_js_1.dayRoom)(hours, null, 1, [span(-2, 3)])), [5, 5, 8]);
    // Its own six hours a day, two of them booked: four are left.
    strict_1.default.deepEqual(left((0, work_plan_read_js_1.dayRoom)(hours, 6 * H, 1, [span(0, 2)])), [4, 6, 6]);
    // Two places: one booking leaves the other place free.
    strict_1.default.deepEqual(left((0, work_plan_read_js_1.dayRoom)(hours, null, 2, [span(0, 3)])), [13, 8, 8]);
    // A joined stretch does not say how many places it holds: all of them.
    strict_1.default.deepEqual(left((0, work_plan_read_js_1.dayRoom)(hours, null, 2, [span(0, 3, { whole: true })])), [10, 5, 8]);
    strict_1.default.deepEqual(left((0, work_plan_read_js_1.dayRoom)(hours, null, 1, [span(0, 3), span(2, 4)])), [4, 4, 8]);
    // Out past its end: nobody knows when it is back.
    strict_1.default.deepEqual(left((0, work_plan_read_js_1.dayRoom)(hours, null, 1, [{ ...span(1, 2), until: null }])), [1, 1, 8]);
});
const row = (recordId, needed, more = {}) => ({
    recordId,
    phase: 'agreed',
    resourceId: 'saw',
    needed,
    afterId: null,
    earliest: null,
    fixed: null,
    due: null,
    priority: null,
    since: null,
    label: recordId,
    visible: true,
    clocked: 0,
    diary: 0,
    inCompany: true,
    ...more,
});
const facts = (work, more = {}) => ({
    zone: 'UTC',
    now: at('2026-11-02T05:00:00Z'),
    from: undefined,
    shown: 7,
    calendar,
    work,
    finished: new Set(),
    resources: [{ recordId: 'saw', label: 'Saw', atOnce: null, hours: null }],
    timeOff: [],
    clocked: false,
    quotedLeftOut: false,
    unlisted: 0,
    outside: { count: 0, more: false },
    ...more,
});
/** A diary holding `booked`, answering any window asked and noting it; an
 * answer with more than `most` bookings is cut, as the real one is. */
function diary(booked, most = Infinity) {
    const asked = [];
    return {
        asked,
        read: (part) => {
            const { resourceIds, date, days } = part;
            asked.push(`${resourceIds.join()} ${date} ${String(days)}`);
            const low = at(date + 'T00:00:00Z');
            const high = low + days * 86_400_000;
            const found = booked.filter((s) => (s.diary ?? 0) === part.diary &&
                resourceIds.includes(s.on ?? 'saw') &&
                at(s.from) < high &&
                (s.until === null || at(s.until) > low));
            if (found.length > most)
                return Promise.resolve('cut');
            return Promise.resolve({
                cursor: null,
                named: true,
                down: [],
                spans: found.map((s) => ({
                    resourceId: s.on ?? 'saw',
                    from: at(s.from),
                    until: s.until === null ? null : at(s.until),
                    whole: s.whole ?? false,
                    work: s.work ?? null,
                    diary: part.diary,
                    owner: s.owner ?? s.work ?? null,
                })),
            });
        },
    };
}
const nobody = () => Promise.resolve(new Map());
const machines = (...ids) => ids.map((recordId) => ({
    recordId,
    label: recordId,
    atOnce: null,
    hours: null,
}));
async function planned(given, read, names = new Map()) {
    const page = await (0, work_plan_read_js_1.planAroundDiary)(given, read, (ids) => Promise.resolve(new Map([...names].filter(([id]) => ids.includes(id)))));
    strict_1.default.ok(typeof page !== 'string', String(page));
    return page;
}
const dates = (page) => page.lines.map((l) => `${l.recordId} ${l.start ?? '-'} ${l.end ?? '-'}`);
const cells = (page, recordId) => page.rows
    .find((r) => r.recordId === recordId)
    .days.flatMap((d, n) => d.work.length || d.other
    ? [
        [
            n,
            ...d.work.map((w) => `${w.recordId} ${w.seconds / H}`),
            ...(d.other ? [`other ${d.other / H}`] : []),
        ].join(' '),
    ]
    : []);
(0, node_test_1.default)('the diary is read to the end of the plan’s days, and each hour counts once', async () => {
    // Work on the saw: every day of the plan. The press has none: the days shown.
    const short = diary([]);
    await planned(facts([row('a', '6')], { resources: machines('saw', 'press') }), short.read);
    strict_1.default.deepEqual(short.asked, ['saw 2026-11-01 367', 'press 2026-11-01 8']);
    // Both places are taken for six weeks but on Tuesday 1 December: there one
    // place is booked for two hours. No answer holds more than two bookings, so
    // the days are halved and two readings share a day.
    const booked = [
        {
            from: '2026-11-02T00:00:00Z',
            until: '2026-12-01T00:00:00Z',
            whole: true,
        },
        { from: '2026-12-01T08:00:00Z', until: '2026-12-01T10:00:00Z' },
        {
            from: '2026-12-02T00:00:00Z',
            until: '2026-12-14T00:00:00Z',
            whole: true,
        },
    ];
    const long = diary(booked, 2);
    const page = await planned(facts([row('a', '6'), row('b', '6')], {
        from: '2026-12-01',
        resources: [{ recordId: 'saw', label: 'Saw', atOnce: '2', hours: null }],
    }), long.read);
    strict_1.default.deepEqual(page.rows[0].days[0].work.map((w) => [w.recordId, w.seconds / H]), [
        ['a', 6],
        ['b', 4],
    ]);
    strict_1.default.equal(page.lines[1].end, '2026-12-14');
    strict_1.default.ok(long.asked.length > 2);
});
(0, node_test_1.default)('its own booking counts however far ahead, and every page shows one plan', async () => {
    // The reviewer's example: saw 6 h, welder 8 h, today Monday 2 November.
    // A is booked on the saw on Thursday 17 December; C waits for A.
    const shop = (from, shown) => facts([
        row('A', '6', { due: '2026-12-18' }),
        row('B', '6'),
        row('C', '8', { resourceId: 'welder', afterId: 'A' }),
    ], {
        from,
        shown,
        calendar: { ...calendar, to: '16:00' },
        resources: [
            { recordId: 'saw', label: 'Saw', atOnce: null, hours: '6' },
            { recordId: 'welder', label: 'Welder', atOnce: null, hours: '8' },
        ],
    });
    const booked = [
        {
            from: '2026-12-17T08:00:00Z',
            until: '2026-12-17T14:00:00Z',
            work: 'A',
        },
    ];
    const first = await planned(shop(undefined, 7), diary(booked).read);
    strict_1.default.deepEqual(dates(first), [
        'A 2026-12-17 2026-12-17',
        'B 2026-11-02 2026-11-02',
        'C 2026-12-18 2026-12-18',
    ]);
    const later = await planned(shop('2026-12-10', 14), diary(booked).read);
    strict_1.default.deepEqual(later.lines, first.lines);
    // The last day of the plan is still read.
    const last = await planned(shop(undefined, 1), diary([
        {
            from: '2027-11-02T08:00:00Z',
            until: '2027-11-02T14:00:00Z',
            work: 'A',
        },
    ]).read);
    strict_1.default.equal(last.lines[0].start, '2027-11-02');
});
(0, node_test_1.default)('a double booking is said, with every name the reader may read', async () => {
    const morning = {
        from: '2026-11-03T08:00:00Z',
        until: '2026-11-03T14:00:00Z',
    };
    const own = { ...morning, work: 'A' };
    const tuesday = async (booked, more = {}, work = [row('A', '6'), row('B', '6', { fixed: '2026-11-05' })], names) => {
        const page = await planned(facts(work, more), diary(booked).read, names);
        const day = page.rows[0].days[1];
        return {
            cell: cells(page, 'saw').find((c) => c.startsWith('1 ')),
            twice: day.twice,
            total: day.total / H,
            marks: page.lines.map((l) => `${l.recordId} ${l.marks.join()}`).sort(),
        };
    };
    const A = { recordId: 'A', label: 'A' };
    // Alone: no mark, and no field either.
    strict_1.default.deepEqual(await tuesday([own]), {
        cell: '1 A 6',
        twice: undefined,
        total: 6,
        marks: ['A ', 'B '],
    });
    // Something hidden at the same time, or out past its end since last week.
    for (const other of [
        { ...morning, whole: true },
        { from: '2026-10-26T08:00:00Z', until: null },
    ])
        strict_1.default.deepEqual(await tuesday([own, other]), {
            cell: '1 A 6 other 6',
            twice: { work: [A], other: true },
            total: 6,
            marks: ['A bookedTwice', 'B '],
        });
    // Two of the reader's own: both by name.
    strict_1.default.deepEqual(await tuesday([own, { ...morning, work: 'B' }], {}, [
        row('A', '6'),
        row('B', '6'),
    ]), {
        cell: '1 A 6 B 6',
        twice: { work: [A, { recordId: 'B', label: 'B' }], other: false },
        total: 6,
        marks: ['A bookedTwice', 'B bookedTwice'],
    });
    // A record that is not in the plan has its name when the reader may read it.
    const done = [own, { ...morning, owner: 'done' }];
    strict_1.default.deepEqual((await tuesday(done, {}, undefined, new Map([['done', 'Done job']]))).twice, {
        work: [A, { recordId: 'done', label: 'Done job' }],
        other: false,
    });
    strict_1.default.deepEqual((await tuesday(done)).twice, { work: [A], other: true });
    // Two places: one beside another is no double booking, a third is.
    const bay = [{ recordId: 'saw', label: 'Bay', atOnce: '2', hours: null }];
    const beside = [own, { ...morning, owner: 'x' }];
    strict_1.default.equal((await tuesday(beside, { resources: bay })).twice, undefined);
    strict_1.default.deepEqual((await tuesday([...beside, { ...morning, whole: true }], {
        resources: bay,
    })).twice, { work: [A], other: true });
});
(0, node_test_1.default)('another kind of work: seen in two diaries once, and a real clash still said', async () => {
    const morning = {
        from: '2026-11-03T08:00:00Z',
        until: '2026-11-03T14:00:00Z',
    };
    const work = [
        row('A', '6', { fixed: '2026-11-05' }),
        row('service s', '6', { visible: false, label: 'HIDDEN', diary: 1 }),
    ];
    // The page's diary shows it as a joined stretch, its own diary names it.
    const once = [
        { ...morning, whole: true },
        { ...morning, diary: 1, work: 'service s' },
    ];
    const quiet = await planned(facts(work), diary(once).read);
    strict_1.default.deepEqual(cells(quiet, 'saw'), ['1 other 6', '3 A 6']);
    strict_1.default.ok(quiet.rows[0].days.every((d) => d.twice === undefined));
    const clash = await planned(facts(work), diary([
        ...once,
        { ...morning, work: 'A' },
        { ...morning, diary: 1, whole: true },
    ]).read);
    strict_1.default.deepEqual(cells(clash, 'saw'), ['1 A 6 other 6']);
    strict_1.default.deepEqual(clash.rows[0].days[1].twice, {
        work: [{ recordId: 'A', label: 'A' }],
        other: true,
    });
    strict_1.default.ok(!/HIDDEN|service s/u.test(JSON.stringify([quiet, clash])));
    // Its own diary may not be read: a plan all the same, and it is said. The
    // hidden work stands once as booked and once as planned: later, never earlier.
    const { read } = diary(once);
    const partly = await planned(facts(work), (part) => part.diary === 1 ? Promise.resolve('hidden') : read(part));
    strict_1.default.deepEqual(cells(partly, 'saw'), ['0 other 6', '1 other 6', '3 A 6']);
    strict_1.default.deepEqual([partly.someBookingsHidden, quiet.someBookingsHidden], [true, false]);
    // The same is said when the answer comes without names, for the reader's
    // own work too; and not where nothing nameless is booked.
    const nameless = async (booked) => {
        const { read } = diary(booked);
        const page = await planned(facts([row('A', '6')]), async (part) => {
            const answer = await read(part);
            return typeof answer === 'string' ? answer : { ...answer, named: false };
        });
        return page.someBookingsHidden;
    };
    strict_1.default.equal(await nameless([{ ...morning, whole: true }]), true);
    strict_1.default.equal(await nameless([]), false);
});
(0, node_test_1.default)('a booking outside working hours is said, for the work is planned elsewhere', async () => {
    const page = await planned(facts([row('A', '6')]), diary([
        {
            from: '2026-11-03T18:00:00Z',
            until: '2026-11-03T23:00:00Z',
            work: 'A',
        },
    ]).read);
    strict_1.default.deepEqual(dates(page), ['A 2026-11-02 2026-11-02']);
    strict_1.default.deepEqual(page.lines[0].marks, ['bookedOutside']);
});
(0, node_test_1.default)('a booking of another machine is that machine’s time, never work done here', async () => {
    const page = await planned(facts([row('a', '6')], { resources: machines('saw', 'press') }), diary([
        {
            on: 'press',
            from: '2026-11-04T08:00:00Z',
            until: '2026-11-04T14:00:00Z',
            work: 'a',
        },
    ]).read);
    strict_1.default.equal(page.lines[0].start, '2026-11-02');
    const press = page.rows.find((r) => r.recordId === 'press');
    strict_1.default.deepEqual([press.days[2].other / H, press.days[2].work], [6, []]);
});
/** 20 technicians, each with three bookings of two hours on every working
 * day of six weeks: 1,800, and no answer holds more than 1,024. */
const people = Array.from({ length: 20 }, (_, n) => 'tech' + String(n).padStart(2, '0'));
const busy = people.flatMap((on) => Array.from({ length: 42 }, (_, n) => (0, index_js_1.workDayAfter)('2026-11-02', n))
    .filter((day) => ![0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay()))
    .flatMap((day) => [8, 10, 12].map((hour) => ({
    on,
    from: `${day}T${String(hour).padStart(2, '0')}:00:00Z`,
    until: `${day}T${String(hour + 2)}:00:00Z`,
}))));
(0, node_test_1.default)('an ordinary busy shop gets its plan: a cut answer is asked again for less', async () => {
    const shop = facts(people.map((resourceId, n) => row('job' + String(n), '6', { resourceId })), { resources: machines(...people) });
    const whole = await planned(shop, diary(busy).read);
    const cut = diary(busy, 1024);
    const page = await planned(shop, cut.read);
    strict_1.default.deepEqual(page, whole);
    // Every working day of six weeks is full: the first free one is 14 December.
    strict_1.default.ok(page.lines.every((l) => l.start === '2026-12-14'));
    strict_1.default.equal(cut.asked.length, 3);
    // Down to one machine and a few days, when it must be.
    const [one] = people;
    const alone = facts([row('job0', '6', { resourceId: one })], {
        resources: machines(one),
    });
    const tight = diary(busy, 10);
    strict_1.default.deepEqual((await planned(alone, tight.read)).lines, [whole.lines[0]]);
    strict_1.default.ok(tight.asked.length > 10);
});
(0, node_test_1.default)('fewer days on the page ask for fewer days', async () => {
    const month = diary(busy);
    const week = diary(busy);
    const idle = { resources: machines(...people) };
    await planned(facts([], { ...idle, shown: 31 }), month.read);
    await planned(facts([], { ...idle, shown: 1 }), week.read);
    strict_1.default.equal(month.asked.length, 1);
    strict_1.default.deepEqual(week.asked.map((a) => a.split(' ').slice(1).join(' ')), ['2026-11-01 2']);
});
(0, node_test_1.default)('a refused, cut or changing reading of the diary leaves no plan; all of it has one limit', async () => {
    const shop = facts([row('a', '6')]);
    for (const [answer, reason] of [
        ['hidden', 'bookingsHidden'],
        ['cut', 'tooManyBookings'],
        ['changed', 'bookingsChanged'],
    ])
        strict_1.default.equal(await (0, work_plan_read_js_1.planAroundDiary)(shop, () => Promise.resolve(answer), nobody), reason);
    // A booking made between two pages: that part is read again from its start.
    const { read } = diary([
        { from: '2026-11-02T08:00:00Z', until: '2026-11-02T14:00:00Z' },
    ]);
    let n = 0;
    const again = await planned(shop, async (part) => {
        n += 1;
        if (n === 2)
            return 'changed';
        const page = await read(part);
        return n === 1 && typeof page !== 'string'
            ? { ...page, cursor: 'more' }
            : page;
    });
    strict_1.default.deepEqual(cells(again, 'saw'), ['0 other 6', '1 a 6']);
    // Pages without end stop at the limit.
    let reads = 0;
    strict_1.default.equal(await (0, work_plan_read_js_1.planAroundDiary)(shop, () => {
        reads += 1;
        return Promise.resolve({
            spans: [],
            down: [],
            cursor: 'more',
            named: true,
        });
    }, nobody), 'tooManyBookings');
    strict_1.default.equal(reads, work_plan_read_js_1.DIARY_READS);
});
(0, node_test_1.default)('days off typed the wrong way round are still off; other work is one sum', async () => {
    const page = await planned(facts([
        row('mine', '6'),
        row('x', '1', { visible: false, label: 'HIDDEN', priority: 1 }),
        row('y', '2', { visible: false, label: 'HIDDEN', priority: 1 }),
    ], {
        timeOff: [{ resourceId: 'saw', from: '2026-11-04', to: '2026-11-03' }],
    }), diary([
        {
            from: '2026-11-02T08:00:00Z',
            until: '2026-11-02T09:00:00Z',
            whole: true,
        },
    ]).read);
    strict_1.default.deepEqual(page.rows[0].days.slice(0, 4).map((d) => [
        d.total / H,
        d.other / H,
        d.work.map((w) => w.seconds / H).join(),
    ]), [
        [6, 4, '2'],
        [0, 0, ''],
        [0, 0, ''],
        [6, 0, '4'],
    ]);
    strict_1.default.ok(!JSON.stringify(page).includes('HIDDEN'));
});
(0, node_test_1.default)('work that has begun: its written start stays, and nothing “no longer fits” while all goes to plan', async () => {
    // Gate needs 12 h on a machine of 8 h a day; its dates were written on Friday:
    // Monday 2 to Tuesday 3 November. Eight hours are clocked on Monday.
    const gate = async (now, clocked, begun, more = {}) => {
        const page = await planned(facts([
            row('gate', '12', {
                clocked,
                written: {
                    start: '2026-11-02',
                    end: '2026-11-03',
                    revision: 3,
                    ...(begun && { begun }),
                },
                ...more,
            }),
        ], { now: at(now), calendar: { ...calendar, to: '16:00' } }), diary([]).read);
        const { start, end, written } = page.lines[0];
        return [start, end, written.fits, written.used ?? false];
    };
    const tuesday = '2026-11-03T05:00:00Z';
    strict_1.default.deepEqual(await gate(tuesday, 8 * H, 'yes', { phase: 'started' }), [
        '2026-11-03',
        '2026-11-03',
        true,
        false,
    ]);
    // Four hours were clocked only: the end is a day late, and that is said.
    strict_1.default.deepEqual(await gate(tuesday, 2 * H, 'yes', { phase: 'started' }), [
        '2026-11-03',
        '2026-11-04',
        false,
        false,
    ]);
    // Not begun at all: now the start no longer fits either.
    strict_1.default.deepEqual(await gate(tuesday, 0, undefined), [
        '2026-11-03',
        '2026-11-04',
        false,
        false,
    ]);
    // All hours used and not closed: no date to compare, on this day or later.
    for (const now of [tuesday, '2026-11-05T05:00:00Z'])
        strict_1.default.deepEqual((await gate(now, 12 * H, 'yes', { phase: 'started' })).slice(2), [true, true]);
    // Who may not see its time is told no day that would follow from guessing.
    strict_1.default.deepEqual((await gate(tuesday, null, 'unseen')).slice(2), [
        true,
        false,
    ]);
});
