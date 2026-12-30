"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHOP-PLAN-2: several machines and people at once, against tables written by
 * hand; then many made-up shops, in which nobody is ever in two places.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const work_plan_js_1 = require("../../packages/canonical-model/src/work-plan.js");
const work_plan_times_js_1 = require("../../packages/canonical-model/src/work-plan-times.js");
const MONDAY = '2026-11-02';
const H = 3600;
const DAY = 24 * H;
const midnights = Array.from({ length: 367 }, (_, n) => n * DAY);
/** Mon to Fri from 8 to 16, or as said; its bookings are not free. */
const resource = (id, shift = {}) => {
    const { from = 8, to = 16, atOnce = 1, booked = [] } = shift;
    return {
        id,
        atOnce,
        down: shift.down ?? false,
        days: Array.from({ length: 366 }, (_, n) => {
            if (n % 7 >= 5)
                return { left: 0, open: 0, most: 0, free: [] };
            const cuts = booked.filter(([day]) => day === n);
            let free = [{ from: from, until: to, places: atOnce }];
            for (const [, a, b] of cuts)
                free = free
                    .flatMap((g) => [
                    { ...g, until: Math.min(g.until, a) },
                    { ...g, from: Math.max(g.from, b) },
                ])
                    .filter((g) => g.until > g.from);
            const open = free.reduce((sum, g) => sum + g.until - g.from, 0);
            const taken = cuts.reduce((sum, [, a, b]) => sum + b - a, 0);
            return {
                left: Math.min(open * atOnce, (shift.own ?? to - from) * atOnce - taken) *
                    H,
                open: open * H,
                most: (shift.own ?? to - from) * H,
                opens: n * DAY + from * H,
                free: free.map((g) => ({
                    from: n * DAY + g.from * H,
                    until: n * DAY + g.until * H,
                    places: g.places,
                })),
            };
        }),
    };
};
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
const named = (resourceId, hours = null) => ({
    resourceId,
    of: null,
    needed: hours === null ? null : hours * H,
});
const any = (of, hours) => ({
    resourceId: null,
    of,
    needed: hours * H,
});
const plan = (work, resources) => (0, work_plan_js_1.planWork)({ today: MONDAY, work, resources, midnights });
const clock = (t) => `${(0, work_plan_js_1.workDayAfter)(MONDAY, Math.floor(t / DAY)).slice(5)} ${String(Math.floor((t % DAY) / H)).padStart(2, '0')}:${String(Math.floor((t % H) / 60)).padStart(2, '0')}`;
const days = (list) => list.map((d) => d.day.slice(5) + ' ' + String(d.seconds / H)).join(', ');
/** `08:00 to 16:00 on booth 8 | ann 8`, by the work. */
const table = (result) => Object.fromEntries([
    ...result.planned.map((p) => [
        p.id,
        p.places
            ? `${clock(p.places.starts)} to ${clock(p.places.ends)}: ${[
                `${p.resourceId} ${days(p.days)}`,
                ...p.places.also.map((a) => `${a.resourceId} ${days(a.days)}`),
            ].join(' | ')}`
            : 'nothing left',
    ]),
    ...result.notPlanned.map((n) => [n.id, n.reason]),
]);
const FOUR = ['ann', 'bob', 'cem', 'dee'];
const PEOPLE = FOUR.map((id) => resource(id));
(0, node_test_1.default)('welding needs two who can weld and the booth: it starts when all three are free', () => {
    const result = plan([
        // Ann and Bob cut until noon, Cem until 10, Dee all Monday.
        work('1-cut-a', 'ann', 4, { priority: 1 }),
        work('1-cut-b', 'bob', 4, { priority: 1 }),
        work('1-cut-c', 'cem', 2, { priority: 1 }),
        work('1-cut-d', 'dee', 8, { priority: 1 }),
        work('2-weld', 'booth', 4, {
            priority: 2,
            also: [any(FOUR, 4), any(FOUR, 4)],
        }),
        // Behind it nobody who welds is planned elsewhere meanwhile.
        work('3-paint', 'ann', 2, { priority: 3 }),
        work('3-sand', 'cem', 2, { priority: 3 }),
    ], [resource('booth'), ...PEOPLE]);
    strict_1.default.deepEqual(table(result), {
        '1-cut-a': '11-02 08:00 to 11-02 12:00: ann 11-02 4',
        '1-cut-b': '11-02 08:00 to 11-02 12:00: bob 11-02 4',
        '1-cut-c': '11-02 08:00 to 11-02 10:00: cem 11-02 2',
        '1-cut-d': '11-02 08:00 to 11-02 16:00: dee 11-02 8',
        '2-weld': '11-02 12:00 to 11-02 16:00: booth 11-02 4 | ann 11-02 4 | bob 11-02 4',
        '3-paint': '11-03 08:00 to 11-03 10:00: ann 11-03 2',
        '3-sand': '11-02 10:00 to 11-02 12:00: cem 11-02 2',
    });
    const weld = result.planned.find((p) => p.id === '2-weld');
    strict_1.default.deepEqual(weld.places.also.map((a) => a.chosen), [true, true]);
    // Cem was free at 10 and the booth at 8, but never two and the booth.
    strict_1.default.equal(weld.places.waited, true);
    strict_1.default.deepEqual(weld.places.heldBy, []);
});
(0, node_test_1.default)('a name a person chose stays, also where somebody else is free earlier', () => {
    const people = [
        resource('ann'),
        resource('bob', { booked: [[0, 8, 14]] }),
        resource('cem'),
    ];
    const all = [...people, resource('booth')];
    const chosen = plan([work('weld', 'booth', 2, { also: [named('bob'), any(FOUR, 2)] })], all);
    strict_1.default.deepEqual(table(chosen), {
        weld: '11-02 14:00 to 11-02 16:00: booth 11-02 2 | bob 11-02 2 | ann 11-02 2',
    });
    strict_1.default.deepEqual(chosen.planned[0].places.heldBy, ['bob']);
    strict_1.default.deepEqual(chosen.planned[0].places.also.map((a) => a.chosen), [false, true]);
    strict_1.default.deepEqual(table(plan([
        work('weld', 'booth', 2, {
            also: [
                any(['ann', 'bob', 'cem'], 2),
                any(['ann', 'bob', 'cem'], 2),
            ],
        }),
    ], all)), {
        weld: '11-02 08:00 to 11-02 10:00: booth 11-02 2 | ann 11-02 2 | cem 11-02 2',
    });
});
(0, node_test_1.default)('the helper only for the first hour is free for other work after it', () => {
    strict_1.default.deepEqual(table(plan([
        work('1-frame', 'booth', 6, {
            also: [named('ann'), named('bob', 1)],
        }),
        work('2-saw', 'bob', 3),
    ], [resource('booth'), ...PEOPLE])), {
        '1-frame': '11-02 08:00 to 11-02 14:00: booth 11-02 6 | ann 11-02 6 | bob 11-02 1',
        '2-saw': '11-02 09:00 to 11-02 12:00: bob 11-02 3',
    });
});
(0, node_test_1.default)('hours of a machine beside hours of people: the lathe goes on without its setter', () => {
    const lathe = resource('lathe', { from: 6, to: 22 });
    strict_1.default.deepEqual(table(plan([
        // The setter comes at 8; two hours of him, ten of the machine.
        work('1-turn', 'lathe', 10, { also: [named('ann', 2)] }),
        // Both all the time: the machine stands still when the shift ends.
        work('2-guard', 'lathe', 10, { also: [named('bob')] }),
    ], [lathe, ...PEOPLE])), {
        '1-turn': '11-02 08:00 to 11-02 18:00: lathe 11-02 10 | ann 11-02 2',
        '2-guard': '11-03 08:00 to 11-04 10:00: lathe 11-03 8, 11-04 2 | bob 11-03 8, 11-04 2',
    });
});
(0, node_test_1.default)('a piece that does not fit before the end of the shift waits for the next, or is stretched', () => {
    const shop = [resource('booth'), ...PEOPLE];
    const pieces = (whole) => [
        work('1-first', 'booth', 5, { also: [named('ann')] }),
        work('2-coat', 'booth', 4, { also: [named('ann')], whole }),
        work('3-small', 'booth', 3),
    ];
    strict_1.default.deepEqual(table(plan(pieces(true), shop)), {
        '1-first': '11-02 08:00 to 11-02 13:00: booth 11-02 5 | ann 11-02 5',
        '2-coat': '11-03 08:00 to 11-03 12:00: booth 11-03 4 | ann 11-03 4',
        // The three free hours of Monday are not lost.
        '3-small': '11-02 13:00 to 11-02 16:00: booth 11-02 3',
    });
    strict_1.default.deepEqual(table(plan(pieces(false), shop)), {
        '1-first': '11-02 08:00 to 11-02 13:00: booth 11-02 5 | ann 11-02 5',
        '2-coat': '11-02 13:00 to 11-03 09:00: booth 11-02 3, 11-03 1 | ann 11-02 3, 11-03 1',
        '3-small': '11-03 09:00 to 11-03 12:00: booth 11-03 3',
    });
    // Uncut means also around a booking; ten hours fit into no shift of eight.
    strict_1.default.deepEqual(table(plan([
        work('coat', 'booth', 4, { whole: true }),
        work('long', 'booth', 10, { whole: true }),
    ], [resource('booth', { booked: [[0, 11, 12]] })])), { coat: '11-02 12:00 to 11-02 16:00: booth 11-02 4', long: 'noWholeShift' });
});
(0, node_test_1.default)('a repair needs a technician and one of two bays: the third waits for a bay', () => {
    const bays = ['bay-1', 'bay-2'];
    const repair = (id, who, hours, bay) => work(id, who, hours, { also: [any(bays, bay)] });
    strict_1.default.deepEqual(table(plan([
        repair('1', 'ann', 6, 2),
        repair('2', 'bob', 4, 4),
        repair('3', 'cem', 3, 3),
        repair('4', 'dee', 2, 1),
    ], [...PEOPLE, ...bays.map((id) => resource(id))])), {
        1: '11-02 08:00 to 11-02 14:00: ann 11-02 6 | bay-1 11-02 2',
        2: '11-02 08:00 to 11-02 12:00: bob 11-02 4 | bay-2 11-02 4',
        3: '11-02 10:00 to 11-02 13:00: cem 11-02 3 | bay-1 11-02 3',
        4: '11-02 12:00 to 11-02 14:00: dee 11-02 2 | bay-2 11-02 1',
    });
    // A bay that is down shows at the next reading, and so does a sick person.
    strict_1.default.deepEqual(table(plan([repair('1', 'ann', 6, 2), repair('2', 'bob', 4, 4)], [
        resource('ann', { booked: [[0, 8, 16]] }),
        resource('bob'),
        resource('bay-1', { down: true }),
        resource('bay-2'),
    ])), {
        1: '11-03 08:00 to 11-03 14:00: ann 11-03 6 | bay-2 11-03 2',
        2: '11-02 08:00 to 11-02 12:00: bob 11-02 4 | bay-2 11-02 4',
    });
});
(0, node_test_1.default)('one who can do both is not spent on what the other could do', () => {
    // Ann welds and paints, Bob only welds: Ann is asked first for welding.
    strict_1.default.deepEqual(table(plan([
        work('frame', 'booth', 2, {
            also: [any(['ann', 'bob'], 2), any(['ann'], 2)],
        }),
    ], [resource('booth'), ...PEOPLE])), {
        frame: '11-02 08:00 to 11-02 10:00: booth 11-02 2 | bob 11-02 2 | ann 11-02 2',
    });
});
(0, node_test_1.default)('the plan chooses the first machine too, and nobody where a place is not needed', () => {
    strict_1.default.deepEqual(table(plan([
        work('1', null, 6, { of: ['bay-1', 'bay-2'] }),
        work('2', null, 6, { of: ['bay-1', 'bay-2'] }),
        work('3', null, 3, { of: ['bay-1', 'bay-2'] }),
        // No hours for the welder and nobody named: no welder is needed.
        work('4', 'ann', 1, {
            also: [{ resourceId: null, of: ['bob'], needed: null }],
        }),
    ], [resource('bay-1'), resource('bay-2'), ...PEOPLE])), {
        1: '11-02 08:00 to 11-02 14:00: bay-1 11-02 6',
        2: '11-02 08:00 to 11-02 14:00: bay-2 11-02 6',
        3: '11-02 14:00 to 11-03 09:00: bay-1 11-02 2, 11-03 1',
        4: '11-02 08:00 to 11-02 09:00: ann 11-02 1',
    });
});
(0, node_test_1.default)('what cannot be planned says why', () => {
    const night = resource('night', { from: 18, to: 22 });
    strict_1.default.deepEqual(table(plan([
        work('few', 'booth', 1, { also: [any(['ann'], 1), any(['ann'], 1)] }),
        work('gone', 'booth', 1, { also: [named('nobody')] }),
        work('down', 'booth', 1, { also: [named('off')] }),
        work('twice', 'booth', 1, { also: [named('ann'), named('ann')] }),
        work('never', 'booth', 1, { also: [named('night')] }),
        work('open', null, 1),
        work('waits', 'booth', 1, after('never')),
    ], [resource('booth'), night, resource('off', { down: true }), ...PEOPLE])), {
        few: 'nobodyCan',
        gone: 'noResource',
        down: 'resourceDown',
        twice: 'sameTwice',
        never: 'placesNever',
        open: 'noResource',
        waits: 'waitsUnplanned',
    });
});
(0, node_test_1.default)('a booking stands, and those the work needs then are held for it first', () => {
    const booth = resource('booth', { booked: [[1, 8, 12]] });
    const weld = work('9-weld', 'booth', 6, {
        also: [named('ann'), any(['bob', 'cem'], 6)],
        booked: [{ at: 1, seconds: 4 * H, from: DAY + 8 * H }],
    });
    const result = plan([work('1-first', 'ann', 12), weld], [booth, ...PEOPLE]);
    strict_1.default.deepEqual(table(result), {
        // Ann's own work comes first in the order and goes round the booking.
        '1-first': '11-02 08:00 to 11-03 16:00: ann 11-02 8, 11-03 4',
        '9-weld': '11-03 08:00 to 11-04 10:00: booth 11-03 4, 11-04 2 | ann 11-03 4, 11-04 2 | bob 11-03 4, 11-04 2',
    });
    // Ann is away then: the booking stays, it is said, and all her six hours
    // come behind it, beside the rest of the others.
    const away = plan([weld], [booth, resource('ann', { booked: [[1, 9, 10]] }), ...PEOPLE.slice(1)]).planned[0];
    strict_1.default.equal(away.start, '2026-11-03');
    strict_1.default.deepEqual(away.marks, ['bookedAlone']);
    strict_1.default.deepEqual(away.places.missing, ['ann']);
    strict_1.default.deepEqual(away.places.also.map((a) => `${a.resourceId} ${days(a.days)}`), ['ann 11-03 4, 11-04 2', 'bob 11-03 6']);
});
const tuesday = (from, to) => ({
    at: 1,
    seconds: (to - from) * H,
    from: DAY + from * H,
});
(0, node_test_1.default)('behind a booking the work needs all its places again, with all their hours', () => {
    // Ann is booked for Frame on Tuesday 8 to 10; the booth is taken then.
    const first = plan([
        work('frame', 'booth', 6, {
            also: [named('ann', 2)],
            booked: [{ ...tuesday(8, 10), resourceId: 'ann' }],
            due: '2026-11-03',
        }),
    ], [
        resource('booth', { booked: [[1, 8, 10]] }),
        resource('ann', { booked: [[1, 8, 10]] }),
    ]);
    strict_1.default.deepEqual(table(first), {
        frame: '11-03 08:00 to 11-03 16:00: booth 11-03 6 | ann 11-03 2',
    });
    strict_1.default.deepEqual(first.planned[0].places.missing, ['booth']);
    // Booth and Ann 12 h each; the booth is booked all Tuesday, Ann is away.
    const hull = work('hull', 'booth', 12, {
        also: [named('ann')],
        booked: [tuesday(8, 16)],
    });
    const booth = resource('booth', { booked: [[1, 8, 16]] });
    strict_1.default.deepEqual(table(plan([hull, work('later', 'ann', 1)], [
        booth,
        resource('ann', {
            booked: [
                [0, 8, 16],
                [1, 8, 16],
            ],
        }),
    ])), {
        hull: '11-03 08:00 to 11-05 12:00: booth 11-03 8, 11-04 4 | ann 11-04 8, 11-05 4',
        later: '11-05 12:00 to 11-05 13:00: ann 11-05 1',
    });
    // Never free together again: not planned, with the reason.
    strict_1.default.deepEqual(table(plan([hull], [booth, resource('ann', { from: 18, to: 22 })])), { hull: 'placesNever' });
    // Nobody of two was free then: one is chosen anew behind it.
    strict_1.default.deepEqual(table(plan([
        work('coat', 'booth', 6, {
            also: [any(['bob', 'cem'], 3)],
            booked: [tuesday(8, 12)],
        }),
    ], [
        resource('booth', { booked: [[1, 8, 12]] }),
        resource('bob', { booked: [[1, 8, 14]] }),
        resource('cem', { booked: [[1, 8, 13]] }),
    ])), { coat: '11-03 08:00 to 11-03 16:00: booth 11-03 6 | cem 11-03 3' });
});
(0, node_test_1.default)('the longest place is filled first', () => {
    // Bob is free all day, Zoe until 9: she helps, and he welds.
    strict_1.default.deepEqual(table(plan([
        work('gate', 'booth', 1, {
            also: [any(['bob', 'zoe'], 1), any(['bob', 'zoe'], 4)],
        }),
    ], [
        resource('booth'),
        resource('bob'),
        resource('zoe', { booked: [[0, 9, 16]] }),
    ])), {
        gate: '11-02 08:00 to 11-02 12:00: booth 11-02 1 | zoe 11-02 1 | bob 11-02 4',
    });
});
(0, node_test_1.default)('hours done: one clock at a time, or the clocks of all who do it added up', () => {
    const started = (clockedBy, done) => plan([
        work('weld', 'booth', 8, {
            phase: 'started',
            done: done * H,
            also: [named('ann'), named('bob'), named('cem', 1)],
            ...(clockedBy && { clockedBy }),
        }),
    ], [resource('booth'), ...PEOPLE]).planned[0];
    strict_1.default.equal(started(undefined, 3).remaining, 5 * H);
    // Cem's hour, then 7 h of Ann and Bob each: 7 clocked is 1 h + 2 h.
    strict_1.default.equal(started('also', 7).remaining, 5 * H);
    strict_1.default.equal(started('also', 1.5).remaining, 7.5 * H);
    strict_1.default.equal(started('also', 17).remaining, 0);
    strict_1.default.deepEqual(started('also', 17).marks, ['hoursUsed']);
    // Cem's hour is over, so he is not asked again.
    strict_1.default.deepEqual(started('also', 7).places.also.map((a) => a.resourceId), ['ann', 'bob']);
});
(0, node_test_1.default)('two that start together, each with people of its own, and a quote behind agreed work', () => {
    const result = plan([
        work('hull', 'booth', 4, { also: [any(['ann', 'bob'], 4)] }),
        work('deck', 'hall', 4, {
            also: [any(['ann', 'bob'], 4)],
            with: { id: 'hull', finished: false },
        }),
        work('offer', 'booth', 2, { phase: 'quoted', priority: 1 }),
    ], [resource('booth'), resource('hall', { booked: [[0, 8, 10]] }), ...PEOPLE]);
    strict_1.default.deepEqual(table(result), {
        deck: '11-02 10:00 to 11-02 14:00: hall 11-02 4 | ann 11-02 4',
        hull: '11-02 10:00 to 11-02 14:00: booth 11-02 4 | bob 11-02 4',
        offer: '11-02 08:00 to 11-02 10:00: booth 11-02 2',
    });
    const deck = result.planned.find((p) => p.id === 'deck');
    strict_1.default.deepEqual(deck.together.ids, ['hull']);
    strict_1.default.deepEqual(deck.together.room, ['deck']);
});
(0, node_test_1.default)('its own hours a day are never exceeded', () => {
    strict_1.default.deepEqual(table(plan([work('a', 'saw', 14)], [resource('saw', { own: 6 })])), { a: '11-02 08:00 to 11-04 10:00: saw 11-02 6, 11-03 6, 11-04 2' });
    // Ann works 4 h of a shift from 8 to 16, at whatever time of it.
    const ann = resource('ann', { own: 4 });
    strict_1.default.deepEqual(table(plan([work('1', 'booth', 5, { also: [named('ann')] }), work('2', 'ann', 1)], [resource('booth', { booked: [[0, 8, 13]] }), ann])), {
        1: '11-02 13:00 to 11-03 10:00: booth 11-02 3, 11-03 2 | ann 11-02 3, 11-03 2',
        2: '11-02 08:00 to 11-02 09:00: ann 11-02 1',
    });
    const booked = plan([
        work('w', 'booth', 2, {
            also: [named('ann')],
            booked: [{ at: 0, seconds: 2 * H, from: 13 * H }],
        }),
    ], [resource('booth', { booked: [[0, 13, 15]] }), ann]).planned[0];
    strict_1.default.deepEqual([booked.marks, booked.places.missing], [[], []]);
});
/** Numbers that are the same at every run. */
const dice = (seed) => {
    let state = seed;
    return (sides) => {
        state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
        return Math.floor((state / 2_147_483_648) * sides);
    };
};
function madeUp(seed, pieces, people) {
    const roll = dice(seed);
    const crew = Array.from({ length: people }, (_, n) => `p${String(n)}`);
    const booths = Array.from({ length: Math.ceil(people / 3) }, (_, n) => `b${String(n)}`);
    const resources = [
        ...crew.map((id) => resource(id, {
            booked: roll(3) ? [] : [[roll(12), 8 + roll(4), 13 + roll(3)]],
        })),
        ...booths.map((id) => resource(id, { from: 6, to: 6 + 10 + roll(6) })),
    ];
    const items = Array.from({ length: pieces }, (_, n) => {
        const hours = 1 + roll(12);
        return work(`w${String(n).padStart(3, '0')}`, booths[roll(booths.length)], hours, {
            phase: roll(6) ? 'agreed' : 'quoted',
            priority: roll(4) || null,
            ...(n > 0 && !roll(4)
                ? after(`w${String(roll(n)).padStart(3, '0')}`)
                : {}),
            ...(!roll(3) && hours <= 8 ? { whole: true } : {}),
            also: [
                roll(4) ? any(crew, hours) : named(crew[roll(people)]),
                ...(roll(2) ? [any(crew, 1 + roll(3))] : []),
                ...(roll(3) ? [] : [any(crew.slice(0, 4), 1)]),
            ],
        });
    });
    return { resources, items };
}
/** Every sixth piece gets a booking of its own, of its booth or of a person it
 * names; some people have fewer hours a day than their shift. */
function withBookings(seed, { resources, items }) {
    const roll = dice(seed * 7);
    const all = new Map(resources.map((one) => [
        one.id,
        one.id.startsWith('p') && !roll(3)
            ? {
                ...one,
                days: one.days.map((d) => ({
                    ...d,
                    left: Math.min(d.left, 5 * H),
                })),
            }
            : one,
    ]));
    let at = 14;
    const booked = items.map((w, n) => {
        if (n % 6 !== 3)
            return w;
        at += at % 7 === 4 ? 3 : 1;
        const person = roll(2) ? `p${String(roll(6))}` : null;
        const id = person ?? w.resourceId;
        const [from, seconds] = [at * DAY + (9 + roll(3)) * H, (1 + roll(3)) * H];
        const until = from + seconds;
        const one = all.get(id);
        all.set(id, {
            ...one,
            days: one.days.map((d, day) => day !== at
                ? d
                : {
                    ...d,
                    left: Math.min(d.left - seconds, d.free[0].until - d.free[0].from - seconds),
                    free: d
                        .free.flatMap((g) => [
                        { ...g, until: from },
                        { ...g, from: until },
                    ])
                        .filter((g) => g.until > g.from),
                }),
        });
        return {
            ...w,
            booked: [{ at, seconds, from, resourceId: id }],
            ...(person && { also: [named(person), ...w.also.slice(1)] }),
        };
    });
    return { resources: [...all.values()], items: booked };
}
(0, node_test_1.default)('in many made-up shops nobody is in two places, and all of a piece go on together', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
        const { resources, items } = withBookings(seed, madeUp(seed, 40, 6));
        const result = plan(items, resources);
        const again = plan([...items].reverse(), [...resources].reverse());
        strict_1.default.deepEqual(table(again), table(result), `seed ${String(seed)}`);
        const used = new Map();
        const add = (id, list) => {
            for (const { day, seconds } of list) {
                const key = id + ' ' + day;
                used.set(key, (used.get(key) ?? 0) + seconds);
            }
        };
        for (const p of result.planned) {
            add(p.resourceId, p.days);
            const all = [p.resourceId, ...p.places.also.map((a) => a.resourceId)];
            strict_1.default.equal(new Set(all).size, all.length, 'nobody twice in one piece');
            for (const a of p.places.also)
                add(a.resourceId, a.days);
            const w = items.find((x) => x.id === p.id);
            // Every place got all its hours, also behind a booking.
            const full = (list) => list.reduce((sum, d) => sum + d.seconds, 0);
            strict_1.default.equal(full(p.days), w.needed, `${p.id}, seed ${String(seed)}`);
            strict_1.default.deepEqual(p.places.also.map((a) => full(a.days)).sort((a, b) => a - b), w.also.map((a) => a.needed ?? w.needed).sort((a, b) => a - b), `${p.id}, seed ${String(seed)}`);
            const before = result.planned.find((x) => x.id === w.after?.id);
            if (w.booked)
                strict_1.default.equal(p.start, (0, work_plan_js_1.workDayAfter)(MONDAY, w.booked[0].at));
            else {
                if (w.whole)
                    strict_1.default.equal(p.places.ends - p.places.starts, p.remaining);
                if (before)
                    strict_1.default.ok(p.places.starts >= before.places.ends);
            }
        }
        for (const [key, seconds] of used) {
            const [id, day] = key.split(' ');
            const at = (0, work_plan_js_1.workDaysBetween)(MONDAY, day);
            // What is left of a day leaves the work's own bookings out already.
            const own = result.planned
                .flatMap((p) => [p, ...p.places.also])
                .filter((one) => one.resourceId === id)
                .flatMap((one) => one.booked)
                .filter((d) => d.day === day)
                .reduce((sum, d) => sum + d.seconds, 0);
            strict_1.default.ok(seconds - own <= resources.find((r) => r.id === id).days[at].left, `${key}: ${String(seconds / H)} h, seed ${String(seed)}`);
        }
    }
});
(0, node_test_1.default)('work that needs one machine and may be stretched gets the days it had before', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
        const { resources, items } = madeUp(seed, 25, 5);
        const roll = dice(seed);
        const plain = items.map((w) => ({
            ...w,
            also: [],
            whole: false,
            due: roll(3) ? null : (0, work_plan_js_1.workDayAfter)(MONDAY, roll(20)),
            earliest: roll(4) ? null : (0, work_plan_js_1.workDayAfter)(MONDAY, roll(10)),
        }));
        const daysOf = (result) => result.planned.map((p) => [p.id, p.start, p.end, p.days, p.marks]);
        strict_1.default.deepEqual(daysOf(plan(plain, resources)), daysOf((0, work_plan_js_1.planWork)({ today: MONDAY, work: plain, resources })), `seed ${String(seed)}`);
    }
});
(0, node_test_1.default)('200 pieces of work in under two seconds, and a limit on the steps', (t) => {
    const { resources, items } = madeUp(7, 200, 12);
    const times = Array.from({ length: 5 }, () => {
        const from = performance.now();
        plan(items, resources);
        return performance.now() - from;
    }).sort((a, b) => a - b);
    t.diagnostic(`200 pieces: ${times.map((x) => x.toFixed(0)).join(', ')} ms`);
    strict_1.default.ok(times[2] < 2_000, String(times));
    strict_1.default.throws(() => (0, work_plan_js_1.planWork)({
        today: MONDAY,
        work: items,
        resources,
        midnights,
        most: 1000,
    }), work_plan_times_js_1.WorkPlanTooLarge);
});
