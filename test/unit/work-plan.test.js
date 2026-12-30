"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHOP-PLAN-1: the plan, against tables written by hand first (the record's
 * "Own example"), then over many made-up shops.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const work_plan_js_1 = require("../../packages/canonical-model/src/work-plan.js");
const MONDAY = '2026-11-02';
const H = 3600;
/** Mon to Fri `hours` a day, from Monday 2 November 2026. */
const room = (seconds, atOnce) => ({
    left: seconds * atOnce,
    open: seconds,
    most: seconds,
});
const resource = (id, hours, atOnce = 1) => ({
    id,
    atOnce,
    down: false,
    days: Array.from({ length: 366 }, (_, n) => room(n % 7 < 5 ? hours * H : 0, atOnce)),
});
const work = (id, resourceId, hours, more = {}) => ({
    id,
    phase: 'agreed',
    resourceId,
    needed: hours === null ? null : hours * H,
    done: 0,
    after: null,
    earliest: null,
    fixed: null,
    due: null,
    priority: null,
    since: null,
    name: id,
    ...more,
});
const after = (id) => ({ after: { id, finished: false } });
const plan = (items, resources = [resource('saw', 6), resource('welder', 8)], today = MONDAY) => (0, work_plan_js_1.planWork)({ today, work: items, resources });
const table = (result) => Object.fromEntries(result.planned.map((p) => [
    p.id,
    p.days.map((d) => d.day.slice(5) + ' ' + d.seconds / H),
]));
const one = (result, id) => {
    const found = result.planned.find((p) => p.id === id);
    strict_1.default.ok(found, id + ' is planned: ' + JSON.stringify(result.notPlanned));
    return found;
};
const EXAMPLE = [
    work('a', 'saw', 12),
    work('b', 'saw', 5, { due: '2026-11-06' }),
    work('c', 'welder', 20, after('a')),
];
(0, node_test_1.default)('the example written by hand: saw 6 h, welder 8 h, jobs of 12, 5 and 20 hours', () => {
    const result = plan(EXAMPLE);
    strict_1.default.deepEqual(table(result), {
        b: ['11-02 5'],
        a: ['11-02 1', '11-03 6', '11-04 5'],
        c: ['11-05 8', '11-06 8', '11-09 4'],
    });
    strict_1.default.equal(one(result, 'b').spare, 4);
    strict_1.default.equal(one(result, 'a').spare, null);
    strict_1.default.deepEqual(result.notPlanned, []);
});
(0, node_test_1.default)('the same example with the waiting job due on Friday: three days late', () => {
    const result = plan([
        work('a', 'saw', 12),
        work('b', 'saw', 5),
        work('c', 'welder', 20, { ...after('a'), due: '2026-11-06' }),
    ]);
    // A comes before B by name now that neither has a due date.
    strict_1.default.deepEqual(table(result), {
        c: ['11-04 8', '11-05 8', '11-06 4'],
        a: ['11-02 6', '11-03 6'],
        b: ['11-04 5'],
    });
    strict_1.default.equal(one(result, 'c').spare, 0);
    const late = plan([
        work('a', 'saw', 12),
        work('b', 'saw', 5, { due: '2026-11-06' }),
        work('c', 'welder', 20, { ...after('a'), due: '2026-11-06' }),
    ]);
    strict_1.default.deepEqual(table(late), table(plan(EXAMPLE)));
    strict_1.default.equal(one(late, 'c').end, '2026-11-09');
    strict_1.default.equal(one(late, 'c').spare, -3);
});
(0, node_test_1.default)('hours done leave the plan; hours used up are said, never planned again', () => {
    const result = plan([
        work('a', 'saw', 12, { phase: 'started', done: 7.5 * H }),
        work('b', 'saw', 5, { phase: 'started', done: 6 * H }),
        work('c', 'saw', 2, after('b')),
    ]);
    strict_1.default.deepEqual(table(result), {
        a: ['11-02 4.5'],
        b: [],
        c: ['11-02 1.5', '11-03 0.5'],
    });
    strict_1.default.deepEqual(one(result, 'b').marks, ['hoursUsed']);
    strict_1.default.equal(one(result, 'b').end, MONDAY);
});
(0, node_test_1.default)('the order: started, fixed day, agreed before quoted, priority, due, oldest', () => {
    const saw = [resource('saw', 6)];
    const items = [
        work('g-oldest', 'saw', 6, { since: '2026-01-01' }),
        work('h-newer', 'saw', 6, { since: '2026-02-01' }),
        work('f-due', 'saw', 6, { due: '2026-12-01' }),
        work('e-priority', 'saw', 6, { priority: 2 }),
        work('d-first', 'saw', 6, { priority: 1 }),
        work('i-quoted', 'saw', 6, { phase: 'quoted', priority: 1 }),
        work('a-started', 'saw', 6, { phase: 'started', priority: 9 }),
        work('b-fixed', 'saw', 6, { fixed: '2026-11-04', priority: 9 }),
    ];
    const starts = (list) => Object.fromEntries(plan(list, saw).planned.map((p) => [p.id, p.start]));
    const expected = {
        'a-started': '2026-11-02',
        'd-first': '2026-11-03',
        'b-fixed': '2026-11-04',
        'e-priority': '2026-11-05',
        'f-due': '2026-11-06',
        'g-oldest': '2026-11-09',
        'h-newer': '2026-11-10',
        'i-quoted': '2026-11-11',
    };
    strict_1.default.deepEqual(starts(items), expected);
    // The same work in another order is the same plan.
    strict_1.default.deepEqual(starts([...items].reverse()), expected);
    strict_1.default.deepEqual(plan(items, saw), plan([...items].reverse(), saw));
});
(0, node_test_1.default)('a “not before” day that has passed is marked while nothing has begun', () => {
    const saw = [resource('saw', 6)];
    const marks = (more) => one(plan([work('a', 'saw', 3, { earliest: '2026-10-30', ...more })], saw), 'a').marks;
    strict_1.default.deepEqual(marks({}), ['earliestPassed']);
    strict_1.default.deepEqual(marks({ phase: 'quoted' }), ['earliestPassed']);
    // Today is not past; its stage, its hours or a clock say that it began; and
    // a fixed day speaks for itself.
    strict_1.default.deepEqual(marks({ earliest: MONDAY }), []);
    strict_1.default.deepEqual(marks({ phase: 'started' }), []);
    strict_1.default.deepEqual(marks({ done: 60 }), []);
    strict_1.default.deepEqual(marks({ begun: true }), []);
    strict_1.default.deepEqual(marks({ fixed: '2026-10-30' }), ['fixedPassed']);
    strict_1.default.deepEqual(marks({ fixed: '2026-11-04' }), []);
});
(0, node_test_1.default)('a fixed day that is past, full or a day off is planned late and marked', () => {
    const saw = [resource('saw', 6)];
    strict_1.default.deepEqual(one(plan([work('a', 'saw', 3, { fixed: '2026-10-30' })], saw), 'a').marks, ['fixedPassed']);
    const weekend = one(plan([work('a', 'saw', 3, { fixed: '2026-11-07' })], saw), 'a');
    strict_1.default.deepEqual([weekend.start, weekend.marks], ['2026-11-09', ['fixedMissed']]);
    const full = plan([
        work('a', 'saw', 6, { fixed: '2026-11-03', priority: 1 }),
        work('b', 'saw', 6, { fixed: '2026-11-03', priority: 2 }),
    ], saw);
    strict_1.default.deepEqual(one(full, 'a').marks, []);
    strict_1.default.deepEqual([one(full, 'b').start, one(full, 'b').marks], ['2026-11-04', ['fixedMissed']]);
    strict_1.default.equal(one(plan([work('a', 'saw', 3, { earliest: '2026-11-05' })], saw), 'a')
        .start, '2026-11-05');
});
(0, node_test_1.default)('nothing is left out in silence: each reason by its own case', () => {
    const result = plan([
        work('no-hours', 'saw', null),
        work('no-resource', null, 3),
        work('gone', 'lathe', 3),
        work('x', 'saw', 3, after('y')),
        work('y', 'saw', 3, after('x')),
        work('self', 'saw', 3, after('self')),
        work('behind-circle', 'saw', 3, after('x')),
        work('behind-no-hours', 'saw', 3, after('no-hours')),
        work('outside', 'saw', 3, after('left-out')),
        work('finished', 'saw', 3, { after: { id: 'gone-too', finished: true } }),
        work('huge', 'welder', 9999),
        work('far', 'welder', 1, { earliest: '2028-01-01' }),
    ]);
    strict_1.default.deepEqual(Object.fromEntries(result.notPlanned.map((n) => [n.id, n.reason])), {
        'no-hours': 'noHours',
        'no-resource': 'noResource',
        gone: 'noResource',
        x: 'circle',
        y: 'circle',
        self: 'circle',
        'behind-circle': 'waitsUnplanned',
        'behind-no-hours': 'waitsUnplanned',
        outside: 'waitsOutside',
        huge: 'noRoom',
        far: 'noRoom',
    });
    strict_1.default.deepEqual(result.planned.map((p) => p.id), ['finished']);
});
(0, node_test_1.default)('booked time is not free; its own booking is its fixed time, counted once', () => {
    // The reviewer's case: the saw is booked all Tuesday for somebody else.
    const saw = resource('saw', 6);
    const booked = {
        ...saw,
        days: saw.days.map((d, n) => (n === 1 ? { ...d, left: 0, open: 0 } : d)),
    };
    strict_1.default.deepEqual(table(plan(EXAMPLE, [booked, resource('welder', 8)])), {
        b: ['11-02 5'],
        a: ['11-02 1', '11-04 6', '11-05 5'],
        c: ['11-06 8', '11-09 8', '11-10 4'],
    });
    // The same Tuesday booked for A itself: A keeps it, and it counts once.
    const own = plan(EXAMPLE.map((w) => w.id === 'a' ? { ...w, booked: [{ at: 1, seconds: 6 * H }] } : w), [booked, resource('welder', 8)]);
    strict_1.default.deepEqual(table(own), {
        b: ['11-02 5'],
        a: ['11-03 6', '11-04 6'],
        c: ['11-05 8', '11-06 8', '11-09 4'],
    });
    // Booked before what it waits for ends: kept, and said.
    const early = plan([
        work('a', 'welder', 16),
        work('b', 'saw', 6, {
            ...after('a'),
            booked: [{ at: 1, seconds: 6 * H }],
        }),
    ], [booked, resource('welder', 8)]);
    strict_1.default.deepEqual(one(early, 'b').marks, ['bookedTooEarly']);
});
(0, node_test_1.default)('a machine that is down gets no work, and its work says so', () => {
    const result = plan(EXAMPLE, [
        { ...resource('saw', 6), down: true },
        resource('welder', 8),
    ]);
    strict_1.default.deepEqual(result.planned, []);
    strict_1.default.deepEqual(result.notPlanned.map((n) => [n.id, n.reason]), [
        ['b', 'resourceDown'],
        ['a', 'resourceDown'],
        ['c', 'waitsUnplanned'],
    ]);
});
(0, node_test_1.default)('the reviewer’s rows: two at once, a fixed Tuesday, read at 13:00', () => {
    const a = work('a', 'saw', 12);
    const b = work('b', 'saw', 5, { due: '2026-11-06' });
    strict_1.default.deepEqual(table(plan([a, b], [resource('saw', 6, 2)])), {
        b: ['11-02 5'],
        a: ['11-02 6', '11-03 6'],
    });
    strict_1.default.deepEqual(table(plan([{ ...a, fixed: '2026-11-03' }, b], [resource('saw', 6)])), { a: ['11-03 6', '11-04 6'], b: ['11-02 5'] });
    const saw = resource('saw', 6);
    const oneLeft = {
        ...saw,
        days: saw.days.map((d, n) => (n === 0 ? room(H, 1) : d)),
    };
    strict_1.default.deepEqual(table(plan([a, b], [oneLeft])), {
        b: ['11-02 1', '11-03 4'],
        a: ['11-03 2', '11-04 6', '11-05 4'],
    });
});
(0, node_test_1.default)('two at once: twice the hours of a day, but one job never works twice at once', () => {
    const bay = [resource('bay', 8, 2)];
    const result = plan([work('a', 'bay', 12), work('b', 'bay', 12), work('c', 'bay', 2)], bay);
    strict_1.default.deepEqual(table(result), {
        a: ['11-02 8', '11-03 4'],
        b: ['11-02 8', '11-03 4'],
        c: ['11-03 2'],
    });
    // Its own hours a day are fewer than the hours it is open.
    const short = {
        ...bay[0],
        days: bay[0].days.map((d) => ({
            ...d,
            left: d.left && 12 * H,
            most: 6 * H,
        })),
    };
    strict_1.default.deepEqual(table(plan([work('a', 'bay', 12)], [short])), {
        a: ['11-02 6', '11-03 6'],
    });
    // Waiting work on such a bay starts the next day: the other place is not
    // free of what it waits for.
    const waits = plan([work('a', 'bay', 4), work('b', 'bay', 4, after('a'))], bay);
    strict_1.default.equal(one(waits, 'b').start, '2026-11-03');
});
/** A small repeatable generator: a failing shop is named by its seed. */
function random(seed) {
    let state = seed;
    return (n) => {
        state = (state * 48271) % 2147483647;
        return state % n;
    };
}
(0, node_test_1.default)('1,000 made-up shops: hours are exact, no day is given twice, waiting holds', () => {
    for (let seed = 1; seed <= 1000; seed += 1) {
        const pick = random(seed);
        const resources = Array.from({ length: 1 + pick(3) }, (_, n) => {
            const atOnce = 1 + pick(2);
            return {
                id: 'r' + n,
                atOnce,
                down: pick(12) === 0,
                days: Array.from({ length: 366 }, () => room(pick(3) * pick(5) * 1800, atOnce)),
            };
        });
        const count = 1 + pick(14);
        const items = Array.from({ length: count }, (_, n) => work('w' + n, 'r' + pick(resources.length), pick(30), {
            phase: ['quoted', 'agreed', 'started'][pick(3)],
            done: pick(3) * 1111,
            ...(pick(3) === 0 ? after('w' + pick(count)) : {}),
            fixed: pick(6) === 0 ? (0, work_plan_js_1.workDayAfter)(MONDAY, pick(20) - 5) : null,
            earliest: pick(4) === 0 ? (0, work_plan_js_1.workDayAfter)(MONDAY, pick(20) - 5) : null,
            priority: pick(2) === 0 ? pick(4) : null,
        }));
        const input = { today: MONDAY, work: items, resources };
        const result = (0, work_plan_js_1.planWork)(input);
        const say = 'seed ' + seed;
        strict_1.default.deepEqual((0, work_plan_js_1.planWork)({ ...input, work: [...items].reverse() }), result, say);
        strict_1.default.equal(result.planned.length + result.notPlanned.length, count, say + ': every piece is planned or named');
        const used = new Map();
        const byId = new Map(result.planned.map((p) => [p.id, p]));
        for (const p of result.planned) {
            const item = items.find((w) => w.id === p.id);
            const total = p.days.reduce((sum, d) => sum + d.seconds, 0);
            strict_1.default.equal(total, Math.max(0, item.needed - item.done), say);
            for (const d of p.days) {
                const key = p.resourceId + ' ' + d.day;
                used.set(key, (used.get(key) ?? 0) + d.seconds);
                strict_1.default.ok(d.day >= MONDAY, say);
            }
            if (item.phase === 'started' || !item.after)
                continue;
            const before = byId.get(item.after.id);
            strict_1.default.ok(before, say + ': planned only behind planned work');
            const same = before.resourceId === p.resourceId &&
                resources.find((r) => r.id === p.resourceId).atOnce === 1;
            if (before.remaining > 0)
                strict_1.default.ok(same ? p.start >= before.end : p.start > before.end, say + ': ' + p.id + ' waits for ' + before.id);
        }
        for (const [key, seconds] of used) {
            const [id, day] = key.split(' ');
            const r = resources.find((x) => x.id === id);
            const at = (Date.parse(day) - Date.parse(MONDAY)) / 86_400_000;
            strict_1.default.ok(seconds <= r.days[at].left, say + ': ' + key + ' has more hours than it works');
        }
    }
});
(0, node_test_1.default)('2,000 open pieces of work are planned within a second', () => {
    const items = Array.from({ length: 2000 }, (_, n) => work('w' + String(n).padStart(4, '0'), 'r' + (n % 40), 1 + (n % 9), {
        ...(n % 3 === 0 && n > 0
            ? after('w' + String(n - 1).padStart(4, '0'))
            : {}),
    }));
    const resources = Array.from({ length: 40 }, (_, n) => resource('r' + n, 8));
    const began = performance.now();
    const result = plan(items, resources);
    const took = performance.now() - began;
    strict_1.default.equal(result.planned.length, 2000);
    strict_1.default.ok(took < 1000, 'took ' + Math.round(took) + ' ms');
});
