/**
 * SHOP-PLAN-1: the plan, against tables written by hand first (the record's
 * "Own example"), then over many made-up shops.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  planWork,
  workDayAfter,
  type WorkItem,
  type WorkResource,
} from '../../packages/canonical-model/src/work-plan.js';

const MONDAY = '2026-11-02';
const H = 3600;
/** Mon to Fri `hours` a day, from Monday 2 November 2026. */
const room = (seconds: number, atOnce: number) => ({
  left: seconds * atOnce,
  open: seconds,
  most: seconds,
});
const resource = (id: string, hours: number, atOnce = 1): WorkResource => ({
  id,
  atOnce,
  down: false,
  days: Array.from({ length: 366 }, (_, n) =>
    room(n % 7 < 5 ? hours * H : 0, atOnce),
  ),
});
const work = (
  id: string,
  resourceId: string | null,
  hours: number | null,
  more: Partial<WorkItem> = {},
): WorkItem => ({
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
const after = (id: string) => ({ after: { id, finished: false } });
const plan = (
  items: WorkItem[],
  resources = [resource('saw', 6), resource('welder', 8)],
  today = MONDAY,
) => planWork({ today, work: items, resources });
const table = (result: ReturnType<typeof planWork>) =>
  Object.fromEntries(
    result.planned.map((p) => [
      p.id,
      p.days.map((d) => d.day.slice(5) + ' ' + d.seconds / H),
    ]),
  );
const one = (result: ReturnType<typeof planWork>, id: string) => {
  const found = result.planned.find((p) => p.id === id);
  assert.ok(found, id + ' is planned: ' + JSON.stringify(result.notPlanned));
  return found;
};

const EXAMPLE = [
  work('a', 'saw', 12),
  work('b', 'saw', 5, { due: '2026-11-06' }),
  work('c', 'welder', 20, after('a')),
];

test('the example written by hand: saw 6 h, welder 8 h, jobs of 12, 5 and 20 hours', () => {
  const result = plan(EXAMPLE);
  assert.deepEqual(table(result), {
    b: ['11-02 5'],
    a: ['11-02 1', '11-03 6', '11-04 5'],
    c: ['11-05 8', '11-06 8', '11-09 4'],
  });
  assert.equal(one(result, 'b').spare, 4);
  assert.equal(one(result, 'a').spare, null);
  assert.deepEqual(result.notPlanned, []);
});

test('the same example with the waiting job due on Friday: three days late', () => {
  const result = plan([
    work('a', 'saw', 12),
    work('b', 'saw', 5),
    work('c', 'welder', 20, { ...after('a'), due: '2026-11-06' }),
  ]);
  // A comes before B by name now that neither has a due date.
  assert.deepEqual(table(result), {
    c: ['11-04 8', '11-05 8', '11-06 4'],
    a: ['11-02 6', '11-03 6'],
    b: ['11-04 5'],
  });
  assert.equal(one(result, 'c').spare, 0);
  const late = plan([
    work('a', 'saw', 12),
    work('b', 'saw', 5, { due: '2026-11-06' }),
    work('c', 'welder', 20, { ...after('a'), due: '2026-11-06' }),
  ]);
  assert.deepEqual(table(late), table(plan(EXAMPLE)));
  assert.equal(one(late, 'c').end, '2026-11-09');
  assert.equal(one(late, 'c').spare, -3);
});

test('hours done leave the plan; hours used up are said, never planned again', () => {
  const result = plan([
    work('a', 'saw', 12, { phase: 'started', done: 7.5 * H }),
    work('b', 'saw', 5, { phase: 'started', done: 6 * H }),
    work('c', 'saw', 2, after('b')),
  ]);
  assert.deepEqual(table(result), {
    a: ['11-02 4.5'],
    b: [],
    c: ['11-02 1.5', '11-03 0.5'],
  });
  assert.deepEqual(one(result, 'b').marks, ['hoursUsed']);
  assert.equal(one(result, 'b').end, MONDAY);
});

test('the order: started, fixed day, agreed before quoted, priority, due, oldest', () => {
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
  const starts = (list: WorkItem[]) =>
    Object.fromEntries(plan(list, saw).planned.map((p) => [p.id, p.start]));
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
  assert.deepEqual(starts(items), expected);
  // The same work in another order is the same plan.
  assert.deepEqual(starts([...items].reverse()), expected);
  assert.deepEqual(plan(items, saw), plan([...items].reverse(), saw));
});

test('a “not before” day that has passed is marked while nothing has begun', () => {
  const saw = [resource('saw', 6)];
  const marks = (more: Partial<WorkItem>) =>
    one(
      plan([work('a', 'saw', 3, { earliest: '2026-10-30', ...more })], saw),
      'a',
    ).marks;
  assert.deepEqual(marks({}), ['earliestPassed']);
  assert.deepEqual(marks({ phase: 'quoted' }), ['earliestPassed']);
  // Today is not past; its stage, its hours or a clock say that it began; and
  // a fixed day speaks for itself.
  assert.deepEqual(marks({ earliest: MONDAY }), []);
  assert.deepEqual(marks({ phase: 'started' }), []);
  assert.deepEqual(marks({ done: 60 }), []);
  assert.deepEqual(marks({ begun: true }), []);
  assert.deepEqual(marks({ fixed: '2026-10-30' }), ['fixedPassed']);
  assert.deepEqual(marks({ fixed: '2026-11-04' }), []);
});

test('a fixed day that is past, full or a day off is planned late and marked', () => {
  const saw = [resource('saw', 6)];
  assert.deepEqual(
    one(plan([work('a', 'saw', 3, { fixed: '2026-10-30' })], saw), 'a').marks,
    ['fixedPassed'],
  );
  const weekend = one(
    plan([work('a', 'saw', 3, { fixed: '2026-11-07' })], saw),
    'a',
  );
  assert.deepEqual(
    [weekend.start, weekend.marks],
    ['2026-11-09', ['fixedMissed']],
  );
  const full = plan(
    [
      work('a', 'saw', 6, { fixed: '2026-11-03', priority: 1 }),
      work('b', 'saw', 6, { fixed: '2026-11-03', priority: 2 }),
    ],
    saw,
  );
  assert.deepEqual(one(full, 'a').marks, []);
  assert.deepEqual(
    [one(full, 'b').start, one(full, 'b').marks],
    ['2026-11-04', ['fixedMissed']],
  );
  assert.equal(
    one(plan([work('a', 'saw', 3, { earliest: '2026-11-05' })], saw), 'a')
      .start,
    '2026-11-05',
  );
});

test('nothing is left out in silence: each reason by its own case', () => {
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
  assert.deepEqual(
    Object.fromEntries(result.notPlanned.map((n) => [n.id, n.reason])),
    {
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
    },
  );
  assert.deepEqual(
    result.planned.map((p) => p.id),
    ['finished'],
  );
});

test('booked time is not free; its own booking is its fixed time, counted once', () => {
  // The reviewer's case: the saw is booked all Tuesday for somebody else.
  const saw = resource('saw', 6);
  const booked = {
    ...saw,
    days: saw.days.map((d, n) => (n === 1 ? { ...d, left: 0, open: 0 } : d)),
  };
  assert.deepEqual(table(plan(EXAMPLE, [booked, resource('welder', 8)])), {
    b: ['11-02 5'],
    a: ['11-02 1', '11-04 6', '11-05 5'],
    c: ['11-06 8', '11-09 8', '11-10 4'],
  });
  // The same Tuesday booked for A itself: A keeps it, and it counts once.
  const own = plan(
    EXAMPLE.map((w) =>
      w.id === 'a' ? { ...w, booked: [{ at: 1, seconds: 6 * H }] } : w,
    ),
    [booked, resource('welder', 8)],
  );
  assert.deepEqual(table(own), {
    b: ['11-02 5'],
    a: ['11-03 6', '11-04 6'],
    c: ['11-05 8', '11-06 8', '11-09 4'],
  });
  // Booked before what it waits for ends: kept, and said.
  const early = plan(
    [
      work('a', 'welder', 16),
      work('b', 'saw', 6, {
        ...after('a'),
        booked: [{ at: 1, seconds: 6 * H }],
      }),
    ],
    [booked, resource('welder', 8)],
  );
  assert.deepEqual(one(early, 'b').marks, ['bookedTooEarly']);
});

test('a machine that is down gets no work, and its work says so', () => {
  const result = plan(EXAMPLE, [
    { ...resource('saw', 6), down: true },
    resource('welder', 8),
  ]);
  assert.deepEqual(result.planned, []);
  assert.deepEqual(
    result.notPlanned.map((n) => [n.id, n.reason]),
    [
      ['b', 'resourceDown'],
      ['a', 'resourceDown'],
      ['c', 'waitsUnplanned'],
    ],
  );
});

test('the reviewer’s rows: two at once, a fixed Tuesday, read at 13:00', () => {
  const a = work('a', 'saw', 12);
  const b = work('b', 'saw', 5, { due: '2026-11-06' });
  assert.deepEqual(table(plan([a, b], [resource('saw', 6, 2)])), {
    b: ['11-02 5'],
    a: ['11-02 6', '11-03 6'],
  });
  assert.deepEqual(
    table(plan([{ ...a, fixed: '2026-11-03' }, b], [resource('saw', 6)])),
    { a: ['11-03 6', '11-04 6'], b: ['11-02 5'] },
  );
  const saw = resource('saw', 6);
  const oneLeft = {
    ...saw,
    days: saw.days.map((d, n) => (n === 0 ? room(H, 1) : d)),
  };
  assert.deepEqual(table(plan([a, b], [oneLeft])), {
    b: ['11-02 1', '11-03 4'],
    a: ['11-03 2', '11-04 6', '11-05 4'],
  });
});

test('two at once: twice the hours of a day, but one job never works twice at once', () => {
  const bay = [resource('bay', 8, 2)];
  const result = plan(
    [work('a', 'bay', 12), work('b', 'bay', 12), work('c', 'bay', 2)],
    bay,
  );
  assert.deepEqual(table(result), {
    a: ['11-02 8', '11-03 4'],
    b: ['11-02 8', '11-03 4'],
    c: ['11-03 2'],
  });
  // Its own hours a day are fewer than the hours it is open.
  const short = {
    ...bay[0]!,
    days: bay[0]!.days.map((d) => ({
      ...d,
      left: d.left && 12 * H,
      most: 6 * H,
    })),
  };
  assert.deepEqual(table(plan([work('a', 'bay', 12)], [short])), {
    a: ['11-02 6', '11-03 6'],
  });
  // Waiting work on such a bay starts the next day: the other place is not
  // free of what it waits for.
  const waits = plan(
    [work('a', 'bay', 4), work('b', 'bay', 4, after('a'))],
    bay,
  );
  assert.equal(one(waits, 'b').start, '2026-11-03');
});

/** A small repeatable generator: a failing shop is named by its seed. */
function random(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
}
test('1,000 made-up shops: hours are exact, no day is given twice, waiting holds', () => {
  for (let seed = 1; seed <= 1000; seed += 1) {
    const pick = random(seed);
    const resources = Array.from({ length: 1 + pick(3) }, (_, n) => {
      const atOnce = 1 + pick(2);
      return {
        id: 'r' + n,
        atOnce,
        down: pick(12) === 0,
        days: Array.from({ length: 366 }, () =>
          room(pick(3) * pick(5) * 1800, atOnce),
        ),
      };
    });
    const count = 1 + pick(14);
    const items = Array.from({ length: count }, (_, n) =>
      work('w' + n, 'r' + pick(resources.length), pick(30), {
        phase: (['quoted', 'agreed', 'started'] as const)[pick(3)]!,
        done: pick(3) * 1111,
        ...(pick(3) === 0 ? after('w' + pick(count)) : {}),
        fixed: pick(6) === 0 ? workDayAfter(MONDAY, pick(20) - 5) : null,
        earliest: pick(4) === 0 ? workDayAfter(MONDAY, pick(20) - 5) : null,
        priority: pick(2) === 0 ? pick(4) : null,
      }),
    );
    const input = { today: MONDAY, work: items, resources };
    const result = planWork(input);
    const say = 'seed ' + seed;
    assert.deepEqual(
      planWork({ ...input, work: [...items].reverse() }),
      result,
      say,
    );
    assert.equal(
      result.planned.length + result.notPlanned.length,
      count,
      say + ': every piece is planned or named',
    );
    const used = new Map<string, number>();
    const byId = new Map(result.planned.map((p) => [p.id, p]));
    for (const p of result.planned) {
      const item = items.find((w) => w.id === p.id)!;
      const total = p.days.reduce((sum, d) => sum + d.seconds, 0);
      assert.equal(total, Math.max(0, item.needed! - item.done), say);
      for (const d of p.days) {
        const key = p.resourceId + ' ' + d.day;
        used.set(key, (used.get(key) ?? 0) + d.seconds);
        assert.ok(d.day >= MONDAY, say);
      }
      if (item.phase === 'started' || !item.after) continue;
      const before = byId.get(item.after.id);
      assert.ok(before, say + ': planned only behind planned work');
      const same =
        before.resourceId === p.resourceId &&
        resources.find((r) => r.id === p.resourceId)!.atOnce === 1;
      if (before.remaining > 0)
        assert.ok(
          same ? p.start >= before.end : p.start > before.end,
          say + ': ' + p.id + ' waits for ' + before.id,
        );
    }
    for (const [key, seconds] of used) {
      const [id, day] = key.split(' ');
      const r = resources.find((x) => x.id === id)!;
      const at = (Date.parse(day!) - Date.parse(MONDAY)) / 86_400_000;
      assert.ok(
        seconds <= r.days[at]!.left,
        say + ': ' + key + ' has more hours than it works',
      );
    }
  }
});

test('2,000 open pieces of work are planned within a second', () => {
  const items = Array.from({ length: 2000 }, (_, n) =>
    work('w' + String(n).padStart(4, '0'), 'r' + (n % 40), 1 + (n % 9), {
      ...(n % 3 === 0 && n > 0
        ? after('w' + String(n - 1).padStart(4, '0'))
        : {}),
    }),
  );
  const resources = Array.from({ length: 40 }, (_, n) => resource('r' + n, 8));
  const began = performance.now();
  const result = plan(items, resources);
  const took = performance.now() - began;
  assert.equal(result.planned.length, 2000);
  assert.ok(took < 1000, 'took ' + Math.round(took) + ' ms');
});
