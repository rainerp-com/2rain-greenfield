"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PLAN-DATES-1: which of two days decides a start, and work that begins
 * together. The tables are the brief's own, in June 2026: 1 June is a Monday,
 * Monday to Friday, 8 hours a day from 08:00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const work_plan_js_1 = require("../../apps/web/src/work-plan.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const work_plan_read_js_1 = require("../../packages/postgres-provider/src/work-plan-read.js");
const H = 3600;
const MONDAY = '2026-06-01';
const job = (recordId, resourceId, needed, more = {}) => ({
    recordId,
    phase: 'agreed',
    resourceId,
    needed: String(needed),
    afterId: null,
    earliest: null,
    fixed: null,
    due: null,
    priority: null,
    since: null,
    label: recordId[0].toUpperCase() + recordId.slice(1),
    visible: true,
    clocked: 0,
    diary: 0,
    inCompany: true,
    ...more,
});
/** The page as it is read, on places of 8 hours a day, with these bookings. */
async function read(work, booked = {}, more = {}) {
    const page = await (0, work_plan_read_js_1.planAroundDiary)({
        zone: 'UTC',
        now: Date.parse(MONDAY + 'T05:00:00Z'),
        from: undefined,
        shown: 14,
        calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '16:00' },
        work,
        finished: new Set(more.finished ?? []),
        resources: [...new Set(work.map((w) => w.resourceId))]
            .sort()
            .map((id) => ({
            recordId: id,
            label: id,
            atOnce: more.atOnce?.[id] ?? null,
            hours: null,
        })),
        timeOff: [],
        clocked: false,
        quotedLeftOut: false,
        unlisted: 0,
        outside: { count: 0, more: false },
    }, ({ resourceIds }) => Promise.resolve({
        spans: resourceIds.flatMap((resourceId) => (booked[resourceId] ?? []).map(({ on, hours, ...span }) => ({
            from: Date.parse(on + 'T00:00:00Z') + hours[0] * H * 1000,
            until: Date.parse(on + 'T00:00:00Z') + hours[1] * H * 1000,
            whole: false,
            work: null,
            diary: 0,
            owner: null,
            ...span,
            resourceId,
        }))),
        down: [],
        cursor: null,
        named: true,
    }), 
    // Done work the reader may read, by its name.
    (ids) => Promise.resolve(new Map(ids.filter((id) => id === 'welding').map((id) => [id, 'Welding']))));
    strict_1.default.ok(typeof page !== 'string', JSON.stringify(page));
    return page;
}
const line = (page, id) => page.lines.find((l) => l.recordId === id);
/** `day hours` of one piece of work. */
const hoursOf = (page, id) => page.rows.flatMap((r) => r.days.flatMap((d, n) => d.work
    .filter((w) => w.recordId === id)
    .map((w) => `${page.days[n].slice(5)} ${String(w.seconds / H)}`)));
/** What the page says of one piece of work, without its marks of HTML. */
const words = (page, id) => {
    const html = (0, work_plan_js_1.workPlanBody)(page, { resource: 'Station' }, (r) => '/?r=' + r);
    const row = new RegExp(`<(tr|li) data-record="${id}">.*?</\\1>`, 'su').exec(html);
    strict_1.default.ok(row, id + ' is on the page');
    return row[0].replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\s+/gu, ' ');
};
const cutting = (hours) => job('cutting', 'saw', hours);
const welding = (more = {}) => job('welding', 'bench', 8, {
    afterId: 'cutting',
    earliest: '2026-06-08',
    ...more,
});
const painting = (more = {}) => job('painting', 'booth', 8, { withId: 'welding', ...more });
const BOOTH = { booth: [{ on: '2026-06-08', hours: [8, 12] }] };
(0, node_test_1.default)('cutting ends on 2 June, welding not before the 8th: the 8th, decided by the day', async () => {
    const page = await read([cutting(16), welding()]);
    strict_1.default.equal(line(page, 'cutting').end, '2026-06-02');
    strict_1.default.equal(line(page, 'welding').start, '2026-06-08');
    strict_1.default.deepEqual(line(page, 'welding').begins, {
        by: 'day',
        on: '2026-06-08',
        waited: false,
        asked: '2026-06-08',
        fixed: false,
        late: 0,
        gaveWay: null,
        early: 0,
        behind: [],
    });
    strict_1.default.match(words(page, 'welding'), /Decided by its “not before” day \(2026-06-08\)/u);
    strict_1.default.doesNotMatch(words(page, 'welding'), /later than asked/u);
});
(0, node_test_1.default)('cutting ends on 9 June: the 10th, decided by the one before, 2 days later than asked', async () => {
    const page = await read([cutting(56), welding()]);
    strict_1.default.equal(line(page, 'cutting').end, '2026-06-09');
    strict_1.default.equal(line(page, 'welding').start, '2026-06-10');
    strict_1.default.equal(line(page, 'welding').begins?.by, 'before');
    strict_1.default.equal(line(page, 'welding').begins?.late, 2);
    strict_1.default.match(words(page, 'welding'), /Decided by the work before it \(2026-06-10\) 2 calendar days later than asked \(“not before” day 2026-06-08\)/u);
    // A fixed date that cannot be kept says its days as well.
    const fixed = await read([
        cutting(56),
        welding({ earliest: null, fixed: '2026-06-08' }),
    ]);
    strict_1.default.equal(line(fixed, 'welding').start, '2026-06-10');
    strict_1.default.match(words(fixed, 'welding'), /2 calendar days later than asked \(fixed date 2026-06-08\)/u);
});
(0, node_test_1.default)('two causes in a row are both said: the day or the work before, then no free hours', async () => {
    // 6 June is a Saturday.
    const page = await read([cutting(16), welding({ earliest: '2026-06-06' })]);
    strict_1.default.equal(line(page, 'welding').start, '2026-06-08');
    strict_1.default.match(words(page, 'welding'), /its “not before” day \(2026-06-06\), then no free hours until 2026-06-08 2 calendar days later than asked/u);
    const full = await read([cutting(56), welding()], {
        bench: [
            { on: '2026-06-10', hours: [8, 16] },
            { on: '2026-06-11', hours: [8, 16] },
        ],
    });
    strict_1.default.equal(line(full, 'welding').start, '2026-06-12');
    strict_1.default.match(words(full, 'welding'), /the work before it \(2026-06-10\), then no free hours until 2026-06-12 4 calendar days later than asked/u);
});
(0, node_test_1.default)('“not before” never gives way without a word: beside a fixed date, beside its own booking', async () => {
    const fixed = await read([cutting(16), welding({ fixed: '2026-06-03' })]);
    strict_1.default.equal(line(fixed, 'welding').start, '2026-06-08');
    strict_1.default.match(words(fixed, 'welding'), /Decided by its “not before” day \(2026-06-08\) Its fixed date 2026-06-03 is not kept : its “not before” day is later/u);
    // Without any work before it as well.
    const alone = await read([
        job('welding', 'bench', 8, { fixed: '2026-06-03', earliest: '2026-06-08' }),
    ]);
    strict_1.default.equal(line(alone, 'welding').start, '2026-06-08');
    strict_1.default.match(words(alone, 'welding'), /fixed date 2026-06-03 is not kept/u);
    const own = await read([cutting(16), welding()], {
        bench: [{ on: '2026-06-04', hours: [8, 16], work: 'welding' }],
    });
    strict_1.default.equal(line(own, 'welding').start, '2026-06-04');
    strict_1.default.deepEqual(line(own, 'welding').marks, []);
    strict_1.default.match(words(own, 'welding'), /Decided by its own booking \(2026-06-04\) Its booking stands 4 calendar days before its “not before” day \(2026-06-08\)/u);
    // Booked before the work it waits for ends: that is still said, and only then.
    const early = await read([cutting(16), welding()], {
        bench: [{ on: '2026-06-02', hours: [8, 16], work: 'welding' }],
    });
    strict_1.default.deepEqual(line(early, 'welding').marks, ['bookedTooEarly']);
});
(0, node_test_1.default)('painting starts with welding: both that morning, and the page says whose day it is', async () => {
    const page = await read([cutting(16), welding(), painting()]);
    for (const id of ['welding', 'painting']) {
        strict_1.default.deepEqual(hoursOf(page, id), ['06-08 8'], id);
        strict_1.default.equal(line(page, id).together?.at, '08:00', id);
    }
    strict_1.default.match(words(page, 'painting'), /Starts together with Welding , at 08:00 Decided by the day asked for Welding \(2026-06-08\)/u);
    strict_1.default.match(words(page, 'welding'), /Starts together with Painting/u);
    // The end of what one of them waits for holds both.
    const late = await read([cutting(56), welding(), painting()]);
    for (const id of ['welding', 'painting'])
        strict_1.default.equal(line(late, id).start, '2026-06-10', id);
    strict_1.default.match(words(late, 'painting'), /Decided by the work before Welding/u);
    // The one with the day waits for nothing itself: its days late are said too.
    const priming = await read([
        job('priming', 'saw', 56),
        welding({ afterId: null }),
        painting({ afterId: 'priming' }),
    ]);
    strict_1.default.equal(line(priming, 'welding').start, '2026-06-10');
    strict_1.default.match(words(priming, 'welding'), /Decided by the work before Painting \(2026-06-10\) 2 calendar days later than asked/u);
});
(0, node_test_1.default)('the booth is taken until noon: both at noon, and the page says for which one', async () => {
    const page = await read([cutting(16), welding(), painting()], BOOTH);
    for (const id of ['welding', 'painting']) {
        strict_1.default.deepEqual(hoursOf(page, id), ['06-08 4', '06-09 4'], id);
        strict_1.default.equal(line(page, id).together?.at, '12:00', id);
    }
    strict_1.default.match(words(page, 'welding'), /at 12:00 Decided by its “not before” day \(2026-06-08\), then no free hours for Painting until 2026-06-08 12:00/u);
    strict_1.default.match(words(page, 'painting'), /the day asked for Welding \(2026-06-08\), then no free hours for this work until 2026-06-08 12:00/u);
});
(0, node_test_1.default)('the morning left free is given to other work; work behind the pair starts after it', async () => {
    const short = welding({ needed: '2' });
    const page = await read([
        cutting(16),
        short,
        painting(),
        job('grinding', 'bench', 3, { afterId: 'welding' }),
        job('small', 'bench', 4, { earliest: '2026-06-08', due: '2026-12-01' }),
    ], BOOTH);
    strict_1.default.deepEqual(hoursOf(page, 'welding'), ['06-08 2']);
    // Welding ends at 14:00: two hours are left behind it that day, not six.
    strict_1.default.deepEqual(hoursOf(page, 'grinding'), ['06-08 2', '06-09 1']);
    strict_1.default.deepEqual(hoursOf(page, 'small'), ['06-08 4']);
});
(0, node_test_1.default)('two places at once: the pair may stand side by side there, and never on one place', async () => {
    const pair = [
        job('left', 'bay', 6),
        job('right', 'bay', 6, { withId: 'left' }),
    ];
    const both = await read(pair, {}, { atOnce: { bay: '2' } });
    for (const id of ['left', 'right'])
        strict_1.default.deepEqual(hoursOf(both, id), ['06-01 6'], id);
    // One place is taken until 11:00: not one at 08:00 and one at 11:00.
    const later = await read(pair, { bay: [{ on: MONDAY, hours: [8, 11] }] }, { atOnce: { bay: '2' } });
    strict_1.default.deepEqual(['left', 'right'].map((id) => line(later, id).together?.at), ['11:00', '11:00']);
    const one = await read(pair);
    for (const id of ['left', 'right']) {
        strict_1.default.equal(line(one, id).notPlanned, 'togetherSamePlace', id);
        strict_1.default.match(words(one, id), /cannot do that many at once/u);
    }
});
(0, node_test_1.default)('a circle is refused with the names in it, also over both kinds of link', async () => {
    const mixed = await read([
        job('cutting', 'saw', 8, { afterId: 'welding' }),
        welding({ afterId: null }),
        painting({ afterId: 'cutting' }),
        job('free', 'saw', 8),
    ]);
    for (const id of ['cutting', 'welding', 'painting']) {
        strict_1.default.equal(line(mixed, id).notPlanned, 'circle', id);
        strict_1.default.match(words(mixed, id), /In the circle: Cutting , Painting , Welding \./u);
    }
    strict_1.default.equal(line(mixed, 'free').start, MONDAY);
    const itself = await read([painting({ withId: 'painting' })]);
    strict_1.default.match(words(itself, 'painting'), /In the circle: Painting \./u);
    // Each naming the other says one thing twice.
    const each = await read([
        welding({ afterId: null, withId: 'painting' }),
        painting(),
    ]);
    strict_1.default.equal(line(each, 'painting').start, '2026-06-08');
});
(0, node_test_1.default)('started work is not moved, nor is a booking; both are said', async () => {
    const begun = await read([
        welding({ phase: 'started', afterId: null }),
        painting({ earliest: '2026-06-03' }),
    ]);
    strict_1.default.equal(line(begun, 'welding').start, MONDAY);
    strict_1.default.equal(line(begun, 'painting').start, '2026-06-03');
    strict_1.default.match(words(begun, 'painting'), /Starts with Welding : already begun/u);
    // Done work holds nobody.
    const done = await read([painting()], {}, { finished: ['welding'] });
    strict_1.default.equal(line(done, 'painting').start, MONDAY);
    strict_1.default.match(words(done, 'painting'), /Starts with Welding : already begun/u);
    // Between two that wait for each other through a started one, nothing is left.
    const between = await read([
        painting({ earliest: '2026-06-03' }),
        welding({ afterId: null, phase: 'started' }),
        job('sanding', 'saw', 8, { withId: 'welding' }),
    ]);
    strict_1.default.equal(line(between, 'sanding').start, MONDAY);
    strict_1.default.equal(line(between, 'painting').start, '2026-06-03');
    // Painting is booked for Thursday 10:00: welding comes to it.
    const own = {
        booth: [{ on: '2026-06-04', hours: [10, 16], work: 'painting' }],
    };
    const booked = await read([job('welding', 'bench', 8), painting()], own);
    strict_1.default.deepEqual(hoursOf(booked, 'painting'), ['06-04 6', '06-05 2']);
    strict_1.default.deepEqual(hoursOf(booked, 'welding'), ['06-04 6', '06-05 2']);
    strict_1.default.equal(line(booked, 'welding').together?.at, '10:00');
    strict_1.default.match(words(booked, 'welding'), /Decided by the booking of Painting \(2026-06-04\)/u);
    // Welding cannot be there on Thursday: the booking stays, and both say so.
    const apart = await read([cutting(16), welding(), painting()], own);
    strict_1.default.equal(line(apart, 'painting').start, '2026-06-04');
    strict_1.default.equal(line(apart, 'welding').start, '2026-06-08');
    for (const id of ['welding', 'painting'])
        strict_1.default.match(words(apart, id), /Does not start together with/u);
});
(0, node_test_1.default)('a partner that cannot be planned holds the other, by name', async () => {
    const page = await read([
        welding({ afterId: null, needed: null }),
        painting(),
        job('alone', 'saw', 8, { withId: 'cancelled' }),
        job('huge', 'bench', 9999),
        job('beside', 'lathe', 2, { withId: 'huge' }),
    ]);
    strict_1.default.deepEqual(['welding', 'painting', 'alone', 'huge', 'beside'].map((id) => line(page, id).notPlanned), [
        'noHours',
        'togetherUnplanned',
        'togetherOutside',
        'noRoom',
        'togetherUnplanned',
    ]);
    strict_1.default.match(words(page, 'painting'), /It is about: Welding \./u);
    // What a refused group tried to take is free again.
    strict_1.default.deepEqual(page.rows.flatMap((r) => r.days.flatMap((d) => d.work)), []);
});
(0, node_test_1.default)('a partner or a circle the reader may not read leaves no name', async () => {
    const page = await read([
        cutting(16),
        welding({ visible: false, label: 'SECRET', inCompany: false }),
        painting(),
        job('waits', 'saw', 8, { afterId: 'hidden' }),
        job('hidden', 'saw', 8, {
            afterId: 'waits',
            visible: false,
            label: 'SECRET',
        }),
    ], BOOTH);
    const sent = JSON.stringify(page);
    for (const secret of ['SECRET', '"welding"', '"hidden"'])
        strict_1.default.ok(!sent.includes(secret), secret);
    // The day it may not start before lies with the hidden work: nothing of it.
    strict_1.default.match(words(page, 'painting'), /Is to start together with other work Decided by other work 2026-06-09/u);
    strict_1.default.deepEqual(line(page, 'painting').together, {
        names: { work: [], other: true },
        begun: { work: [], other: false },
        of: { work: [], other: true },
        room: { work: [], other: false },
        at: null,
        apart: { work: [], other: false },
        unheld: { work: [], other: false },
    });
    strict_1.default.equal(line(page, 'painting').begins?.on, null);
    // Nor that hidden work has begun, is booked, or is only a quote.
    for (const hidden of [
        { phase: 'started' },
        { phase: 'quoted', needed: '9' },
        {},
    ]) {
        const other = await read([
            welding({ visible: false, afterId: null, ...hidden }),
            painting({ earliest: '2026-06-09' }),
        ], { bench: [{ on: '2026-06-04', hours: [10, 16], work: 'welding' }] });
        strict_1.default.doesNotMatch(words(other, 'painting'), /begun|quote|booking|2026-06-04|10:00/u);
    }
    strict_1.default.match(words(page, 'waits'), /In the circle: Waits , other work\./u);
});
(0, node_test_1.default)('a quote never holds or lifts agreed work; it takes the moment if there is room', async () => {
    // The reviewer's shop: A is due on Monday 8 June, D goes first, C is a quote.
    const a = job('a', 'saw', 8, { due: '2026-06-08', earliest: '2026-06-08' });
    const d = job('d', 'bench', 8, { priority: 1, earliest: '2026-06-08' });
    const c = job('c', 'saw', 8, { phase: 'quoted', withId: 'd' });
    const page = await read([a, d, c]);
    strict_1.default.deepEqual(['a', 'd', 'c'].map((id) => line(page, id).start), ['2026-06-08', '2026-06-08', '2026-06-09']);
    strict_1.default.match(words(page, 'd'), /Does not start together with C : a quote never holds agreed work/u);
    strict_1.default.match(words(page, 'c'), /Does not start together with D : this is a quote, and a quote never holds agreed work Decided by D \(2026-06-08\), then no free hours for this work until 2026-06-09 08:00/u);
    // With room it starts then, at the hour the agreed work begins.
    const half = await read([
        job('e', 'bench', 3, { earliest: '2026-06-08', due: '2026-06-08' }),
        { ...d, priority: null },
        { ...c, resourceId: 'booth' },
    ]);
    for (const id of ['d', 'c'])
        strict_1.default.match(words(half, id), /Starts together with [CD] , at 11:00/u);
    strict_1.default.deepEqual(hoursOf(half, 'd'), ['06-08 5', '06-09 3']);
    // Agreed work that is booked is decided by its booking, and the quote comes to it.
    const promised = await read([job('d', 'bench', 4), { ...c, resourceId: 'booth' }], { bench: [{ on: '2026-06-04', hours: [10, 14], work: 'd' }] });
    strict_1.default.match(words(promised, 'd'), /Starts together with C , at 10:00 Decided by its own booking \(2026-06-04\)/u);
    strict_1.default.match(words(promised, 'c'), /Starts together with D , at 10:00 Decided by D \(2026-06-04\)/u);
    // A quote that cannot be planned, or is named by the agreed work, is no hold.
    const lost = await read([
        { ...d, withId: 'c' },
        { ...c, withId: null, needed: null },
    ]);
    strict_1.default.equal(line(lost, 'd').start, '2026-06-08');
});
(0, node_test_1.default)('one rule: agreed work first, then quotes, also with a day of their own or in a group', async () => {
    const a = job('a', 'saw', 8, { due: '2026-06-08', earliest: '2026-06-08' });
    const q1 = job('q1', 'bench', 2, { phase: 'quoted', fixed: '2026-06-08' });
    const q2 = job('q2', 'saw', 8, { phase: 'quoted', withId: 'q1' });
    const group = await read([a, q1, q2]);
    strict_1.default.deepEqual(['a', 'q1', 'q2'].map((id) => line(group, id).start), ['2026-06-08', '2026-06-09', '2026-06-09']);
    strict_1.default.match(words(group, 'q1'), /1 calendar day later than asked \(fixed date 2026-06-08\): agreed work goes before a quote/u);
    const alone = await read([a, { ...q1, resourceId: 'saw' }]);
    strict_1.default.equal(line(alone, 'a').start, '2026-06-08');
    strict_1.default.equal(line(alone, 'q1').start, '2026-06-09');
    strict_1.default.match(words(alone, 'q1'), /Decided by its fixed date \(2026-06-08\), then no free hours until 2026-06-09 1 calendar day later than asked \(fixed date 2026-06-08\): agreed work goes before a quote/u);
    // The one exception: agreed work whose own link waits for a quote. That quote
    // goes before every other quote, and the page says it is not agreed yet.
    const waits = await read([
        job('b', 'saw', 8, { afterId: 'q3' }),
        job('q3', 'bench', 8, { phase: 'quoted', priority: 9 }),
        job('q4', 'saw', 40, { phase: 'quoted', fixed: MONDAY }),
    ]);
    strict_1.default.deepEqual(['q3', 'b', 'q4'].map((id) => line(waits, id).start), ['2026-06-01', '2026-06-02', '2026-06-01']);
    strict_1.default.deepEqual(hoursOf(waits, 'b'), ['06-02 8']);
    strict_1.default.match(words(waits, 'b'), /Not agreed yet : this work waits for a quote/u);
    // A booking of a quote stands, and is the reason that they do not start as one.
    const booked = await read([job('d', 'bench', 4), { ...q2, withId: 'd', needed: '6' }], { saw: [{ on: '2026-06-04', hours: [10, 16], work: 'q2' }] });
    strict_1.default.equal(line(booked, 'q2').start, '2026-06-04');
    strict_1.default.equal(line(booked, 'd').start, MONDAY);
    for (const id of ['d', 'q2'])
        strict_1.default.match(words(booked, id), /start together with (D|Q2) , for a booking is not moved/u);
});
(0, node_test_1.default)('a quote that misses its fixed day blames agreed work only where that took the hours', async () => {
    const quote = job('q', 'saw', 8, { phase: 'quoted', fixed: '2026-06-06' });
    const said = /agreed work goes before a quote/u;
    // 6 June is a Saturday: the day is closed, and nobody is in the way.
    const closed = await read([quote, job('a', 'saw', 8)]);
    strict_1.default.equal(line(closed, 'q').start, '2026-06-08');
    strict_1.default.match(words(closed, 'q'), /then no free hours until 2026-06-08 2 calendar days later than asked/u);
    strict_1.default.doesNotMatch(words(closed, 'q'), said);
    // Agreed work has the Monday behind it: now it is.
    const monday = job('a', 'saw', 8, { earliest: '2026-06-08' });
    const taken = await read([quote, monday]);
    strict_1.default.equal(line(taken, 'q').start, '2026-06-09');
    strict_1.default.match(words(taken, 'q'), said);
    // Another quote, a booking, or work the reader may not read: not said.
    const other = { phase: 'quoted', priority: 1, fixed: '2026-06-06' };
    for (const page of [
        await read([quote, { ...monday, ...other }]),
        await read([quote], { saw: [{ on: '2026-06-08', hours: [8, 16] }] }),
        await read([quote, { ...monday, visible: false }]),
    ]) {
        strict_1.default.equal(line(page, 'q').start, '2026-06-09');
        strict_1.default.doesNotMatch(words(page, 'q'), said);
    }
});
(0, node_test_1.default)('the day on which hidden work ends is not told, for work alone and in a pair', async () => {
    const hidden = { ...cutting(56), visible: false, label: 'SECRET' };
    const full = {
        bench: [
            { on: '2026-06-10', hours: [8, 16] },
            { on: '2026-06-11', hours: [8, 16] },
        ],
    };
    const alone = await read([hidden, welding()], full);
    strict_1.default.equal(line(alone, 'welding').start, '2026-06-12');
    strict_1.default.match(words(alone, 'welding'), /Decided by other work 4 calendar days later than asked/u);
    const pair = await read([hidden, welding(), painting()], full);
    for (const page of [alone, pair])
        for (const id of ['welding', 'painting'])
            if (line(page, id)) {
                strict_1.default.doesNotMatch(JSON.stringify(line(page, id)), /2026-06-(09|10|11)|SECRET/u);
                strict_1.default.match(words(page, id), /Decided by other work/u);
                strict_1.default.doesNotMatch(words(page, id), /no free hours|work before/u);
            }
    // Nor that a hidden partner is on the same machine.
    const same = await read([
        job('left', 'saw', 2, { visible: false }),
        job('right', 'saw', 2, { withId: 'left' }),
    ]);
    strict_1.default.equal(line(same, 'right').notPlanned, 'togetherUnplanned');
});
(0, node_test_1.default)('groups that wait for each other are a circle, though no record comes back to itself', async () => {
    const page = await read([
        job('a', 'r1', 1, { withId: 'b' }),
        job('b', 'r2', 1, { afterId: 'c' }),
        job('c', 'r3', 1, { withId: 'd' }),
        job('d', 'r4', 1, { afterId: 'a' }),
    ]);
    for (const id of ['a', 'b', 'c', 'd'])
        strict_1.default.match(words(page, id), /In the circle: A , B , C , D \./u);
    // Three that name each other round say one thing three times.
    const round = await read([
        job('a', 'r1', 1, { withId: 'b' }),
        job('b', 'r2', 2, { withId: 'c' }),
        job('c', 'r3', 3, { withId: 'a' }),
    ]);
    strict_1.default.match(words(round, 'a'), /Starts together with B , C , at 08:00/u);
});
(0, node_test_1.default)('one free only in the mornings, the other only in the afternoons: said as it is', async () => {
    const days = Array.from({ length: 380 }, (_, n) => (0, index_js_1.workDayAfter)(MONDAY, n));
    const page = await read([job('left', 'saw', 2), job('right', 'bench', 2, { withId: 'left' })], {
        saw: days.map((on) => ({ on, hours: [8, 12] })),
        bench: days.map((on) => ({ on, hours: [12, 16] })),
    });
    for (const id of ['left', 'right'])
        strict_1.default.match(words(page, id), /no moment was found at which/u);
});
(0, node_test_1.default)('without a typed day beside a link, and without a partner, nothing new is on the page', async () => {
    const page = await read([
        cutting(16),
        welding({ earliest: null }),
        job('dated', 'booth', 8, { earliest: '2026-06-06' }),
    ]);
    strict_1.default.doesNotMatch(JSON.stringify(page), /"begins"|"together"|"stoppedBy"/u);
});
/** A small repeatable generator: a failing shop is named by its seed. */
function random(seed) {
    let state = seed;
    return (n) => {
        state = (state * 48271) % 2147483647;
        return state % n;
    };
}
(0, node_test_1.default)('1,500 made-up shops with pairs: one moment each, exact hours, no hour twice', () => {
    let pairs = 0;
    let crossed = 0;
    let compared = 0;
    for (let seed = 1; seed <= 1500; seed += 1) {
        const pick = random(seed);
        const say = 'seed ' + String(seed);
        const resources = Array.from({ length: 2 + pick(3) }, (_, n) => {
            const atOnce = 1 + pick(2);
            return {
                id: 'r' + String(n),
                atOnce,
                down: false,
                days: Array.from({ length: 366 }, () => {
                    const from = 8 * H + pick(3) * H;
                    const until = pick(4) === 0 ? from : from + (1 + pick(6)) * H;
                    const free = until > from ? [{ from, until, places: atOnce }] : [];
                    const open = until - from;
                    return {
                        left: open * atOnce,
                        open,
                        most: open,
                        opens: 8 * H,
                        free,
                    };
                }),
            };
        });
        const count = 2 + pick(9);
        const items = Array.from({ length: count }, (_, n) => ({
            id: 'w' + String(n),
            phase: ['quoted', 'agreed', 'agreed', 'started'][pick(4)],
            resourceId: 'r' + String(pick(resources.length)),
            needed: (1 + pick(12)) * H,
            done: 0,
            after: pick(3) === 0
                ? { id: 'w' + String(pick(count)), finished: false }
                : null,
            with: pick(2) === 0
                ? { id: 'w' + String(pick(count)), finished: false }
                : null,
            earliest: pick(4) === 0 ? (0, index_js_1.workDayAfter)(MONDAY, pick(12)) : null,
            fixed: pick(4) === 0 ? (0, index_js_1.workDayAfter)(MONDAY, pick(12)) : null,
            due: null,
            priority: pick(3),
            since: null,
            name: 'w' + String(n),
        }));
        const input = { today: MONDAY, work: items, resources };
        const result = (0, index_js_1.planWork)(input);
        strict_1.default.deepEqual((0, index_js_1.planWork)({ ...input, work: [...items].reverse() }), result, say);
        strict_1.default.equal(result.planned.length + result.notPlanned.length, count, say);
        const byId = new Map(result.planned.map((p) => [p.id, p]));
        const phaseOf = (id) => items.find((w) => w.id === id).phase;
        if (!items.some((w) => w.phase !== 'quoted' && w.after && phaseOf(w.after.id) === 'quoted')) {
            // Agreed work stands exactly as if the quotes did not name it.
            const without = (0, index_js_1.planWork)({
                ...input,
                work: items
                    .filter((w) => w.phase !== 'quoted')
                    .map((w) => w.with && phaseOf(w.with.id) === 'quoted'
                    ? { ...w, with: null }
                    : w),
            });
            for (const p of without.planned)
                strict_1.default.deepEqual(byId.get(p.id)?.days, p.days, say + ': ' + p.id);
            compared += 1;
        }
        const used = new Map();
        for (const p of result.planned) {
            const item = items.find((w) => w.id === p.id);
            strict_1.default.equal(p.days.reduce((sum, d) => sum + d.seconds, 0), item.needed, say);
            for (const d of p.days) {
                const key = p.resourceId + ' ' + d.day;
                used.set(key, (used.get(key) ?? 0) + d.seconds);
            }
            if (item.phase === 'started')
                continue;
            if (item.earliest)
                strict_1.default.ok(p.start >= item.earliest, say);
            if (item.after) {
                const before = byId.get(item.after.id);
                const same = before.resourceId === p.resourceId &&
                    resources.find((r) => r.id === p.resourceId).atOnce === 1;
                strict_1.default.ok(same ? p.start >= before.end : p.start > before.end, say);
            }
            for (const other of p.together?.ids ?? []) {
                const partner = byId.get(other);
                const quote = item.phase === 'quoted';
                if (quote !== (items.find((w) => w.id === other).phase === 'quoted')) {
                    crossed += 1;
                    if (partner && !p.together.unheld.includes(other))
                        strict_1.default.deepEqual([partner.start, partner.together.at], [p.start, p.together.at], say);
                    else if (partner && quote)
                        strict_1.default.ok(p.start >= partner.start, say);
                    continue;
                }
                strict_1.default.ok(partner, say + ': never one without the other');
                strict_1.default.deepEqual([partner.start, partner.together.at], [p.start, p.together.at], say + ': one moment');
                pairs += 1;
            }
        }
        for (const [key, seconds] of used) {
            const [id, day] = key.split(' ');
            const at = (Date.parse(day) - Date.parse(MONDAY)) / 86_400_000;
            strict_1.default.ok(seconds <= resources.find((r) => r.id === id).days[at].left, say + ': ' + key);
        }
    }
    strict_1.default.ok(pairs > 500, String(pairs) + ' pairs were met');
    strict_1.default.ok(crossed > 200 && compared > 300, `${String(crossed)} ${String(compared)}`);
});
(0, node_test_1.default)('2,000 open pieces of work, 600 of them in pairs, within a second', () => {
    const resources = Array.from({ length: 40 }, (_, n) => ({
        id: 'r' + String(n),
        atOnce: 1,
        down: false,
        days: Array.from({ length: 366 }, (_x, d) => {
            const open = d % 7 < 5 ? 8 * H : 0;
            return {
                left: open,
                open,
                most: open,
                opens: 0,
                free: open ? [{ from: 0, until: open, places: 1 }] : [],
            };
        }),
    }));
    const work = Array.from({ length: 2000 }, (_, n) => ({
        id: 'w' + String(n),
        phase: 'agreed',
        resourceId: 'r' + String(n % 40),
        needed: (1 + (n % 9)) * H,
        done: 0,
        after: n % 5 === 4 ? { id: 'w' + String(n - 3), finished: false } : null,
        with: n % 20 < 3 && n > 0 ? { id: 'w' + String(n + 7), finished: false } : null,
        earliest: null,
        fixed: null,
        due: null,
        priority: null,
        since: null,
        name: 'w' + String(n),
    }));
    const began = performance.now();
    const result = (0, index_js_1.planWork)({ today: MONDAY, work, resources });
    const took = performance.now() - began;
    strict_1.default.equal(result.planned.length, 2000);
    strict_1.default.ok(took < 1000, 'took ' + String(Math.round(took)) + ' ms');
});
(0, node_test_1.default)('a passed “not before” day is said in words, and not where work began or its time may not be seen', async () => {
    const passed = { earliest: '2026-05-28' };
    const page = await read([
        job('still', 'saw', 4, passed),
        job('running', 'bench', 4, { ...passed, running: true }),
        job('clocked', 'booth', 4, { ...passed, clocked: 60 }),
        job('unseen', 'mill', 4, { ...passed, clocked: null }),
    ]);
    strict_1.default.deepEqual(page.lines.map((l) => [l.recordId, l.marks]).sort(), [
        ['clocked', []],
        ['running', []],
        ['still', ['earliestPassed']],
        ['unseen', []],
    ]);
    const html = (0, work_plan_js_1.workPlanBody)(page, { resource: 'Place' }, (r) => '/?r=' + r);
    strict_1.default.equal(html.split('Its “not before” day has passed and nothing has begun').length, 2);
});
