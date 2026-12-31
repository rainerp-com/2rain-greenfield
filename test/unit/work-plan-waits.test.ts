/**
 * SHOP-PLAN-3: work that waits for several others, for time to pass and for a
 * place to stand, against dates written by hand (June 2026, Monday to Friday
 * from 08:00 to 16:00).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  WorkPlace,
  WorkStanding,
} from '../../packages/canonical-model/src/work-plan-times.js';
import {
  planWork,
  workDayAfter,
  type WorkAwaited,
  type WorkItem,
  type WorkResource,
} from '../../packages/canonical-model/src/work-plan.js';

const MONDAY = '2026-06-08';
const H = 3600;
const machine = (id: string): WorkResource => ({
  id,
  atOnce: 1,
  down: false,
  days: Array.from({ length: 366 }, (_, n) => {
    const open = n % 7 < 5 ? 8 * H : 0;
    return { left: open, open, most: open };
  }),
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
  waits: [],
  earliest: null,
  fixed: null,
  due: null,
  priority: null,
  since: null,
  name: id,
  ...more,
});
const open = (id: string) => ({ id, finished: false });
const quote = (id: string) => ({ ...open(id), quoteInto: true });
const machines = ['one', 'two', 'three', 'four', 'five'].map(machine);
const plan = (items: readonly WorkItem[]) => {
  const result = planWork({ today: MONDAY, work: items, resources: machines });
  // The same work in another order gives the same plan.
  assert.deepEqual(
    planWork({
      today: MONDAY,
      work: [...items].reverse().map((w) => ({
        ...w,
        ...(w.waits && { waits: [...w.waits].reverse() }),
      })),
      resources: machines,
    }),
    result,
  );
  return result;
};
const dates = (result: ReturnType<typeof plan>) =>
  Object.fromEntries([
    ...result.planned.map((p) => [p.id, `${p.start} to ${p.end}`]),
    ...result.notPlanned.map((n) => [
      n.id,
      n.reason + (n.of ? ': ' + n.of.join(', ') : ''),
    ]),
  ]);
const pieces = [
  work('leg', 'one', 8),
  work('top', 'two', 16),
  work('rail', 'three', 32),
];

test('a frame starts when its last piece is ready, however it is said', () => {
  const all = ['leg', 'top', 'rail'].map(open);
  const frame = (more: Partial<WorkItem>) =>
    plan([...pieces, work('frame', 'four', 4, more)]);
  assert.deepEqual(dates(frame({ waits: all })), {
    leg: '2026-06-08 to 2026-06-08',
    top: '2026-06-08 to 2026-06-09',
    rail: '2026-06-08 to 2026-06-11',
    frame: '2026-06-12 to 2026-06-12',
  });
  // Only the first of them named: Tuesday.
  assert.equal(
    dates(frame({ after: open('leg'), waits: [] })).frame,
    '2026-06-09 to 2026-06-09',
  );
  // One link and a list together; named twice counts once.
  const both = frame({ after: open('leg'), waits: [...all, open('rail')] });
  assert.equal(dates(both).frame, '2026-06-12 to 2026-06-12');
  assert.deepEqual(both.planned.find((p) => p.id === 'frame')!.last, ['rail']);
  // What is done holds nothing.
  assert.equal(
    dates(frame({ waits: [open('leg'), { id: 'rail', finished: true }] }))
      .frame,
    '2026-06-09 to 2026-06-09',
  );
  // Started work waits for nobody.
  assert.equal(
    dates(frame({ waits: all, phase: 'started' })).frame,
    '2026-06-08 to 2026-06-08',
  );
});

test('on the machine of the last piece it goes on the same day, behind it', () => {
  const last = plan([
    ...pieces,
    work('frame', 'three', 4, { waits: ['leg', 'top', 'rail'].map(open) }),
    work('coat', 'one', 2, { waits: [open('leg'), open('short')] }),
    work('short', 'one', 3, { priority: 1 }),
  ]);
  const got = dates(last);
  // The rail ends Thursday at the end of its day: the frame is on Friday.
  assert.equal(got.frame, '2026-06-12 to 2026-06-12');
  // Short 3 h and leg 8 h on one machine: Tuesday 11:00, and the coat then.
  assert.equal(got.leg, '2026-06-08 to 2026-06-09');
  assert.equal(got.coat, '2026-06-09 to 2026-06-09');
});

test('a quote that goes into agreed work does not hold it; one that work names does', () => {
  const cover = work('cover', 'five', 40, { phase: 'quoted' });
  const all = ['leg', 'top', 'rail'].map(open);
  const frame = (waits: readonly WorkAwaited[], more: Partial<WorkItem> = {}) =>
    dates(
      plan([...pieces, cover, work('frame', 'four', 4, { waits, ...more })]),
    ).frame;
  assert.equal(frame([...all, quote('cover')]), '2026-06-12 to 2026-06-12');
  // Also where that quote is not planned, or stands outside the plan.
  assert.equal(frame([...all, quote('gone')]), '2026-06-12 to 2026-06-12');
  // Its own list, or its own link, may name a quote, as today.
  assert.equal(frame([...all, open('cover')]), '2026-06-15 to 2026-06-15');
  assert.equal(
    frame([...all, quote('cover')], { after: open('cover') }),
    '2026-06-15 to 2026-06-15',
  );
  // A quote waits for the quotes that go into it.
  assert.equal(
    frame([...all, quote('cover')], { phase: 'quoted' }),
    '2026-06-15 to 2026-06-15',
  );
});

test('all that stops it is named: outside the plan, not to be planned, in a circle', () => {
  const none = work('bent', 'five', null);
  assert.deepEqual(
    dates(
      plan([
        ...pieces,
        none,
        work('frame', 'four', 4, {
          after: open('leg'),
          waits: [open('rail'), open('gone'), open('bent'), open('lost')],
        }),
        work('box', 'four', 4, { waits: [open('bent')] }),
      ]),
    ),
    {
      leg: '2026-06-08 to 2026-06-08',
      top: '2026-06-08 to 2026-06-09',
      rail: '2026-06-08 to 2026-06-11',
      bent: 'noHours',
      frame: 'waitsOutside: gone, lost, bent',
      box: 'waitsUnplanned: bent',
    },
  );
  // One link of each kind makes one circle.
  const circle = 'circle: a, b, c';
  assert.deepEqual(
    dates(
      plan([
        work('a', 'one', 1, { after: open('b') }),
        work('b', 'two', 1, { waits: [open('leg'), open('c')] }),
        work('c', 'three', 1, { waits: [open('a')] }),
        work('leg', 'one', 1),
        work('d', 'four', 1, { waits: [open('leg'), open('c')] }),
      ]),
    ),
    {
      a: circle,
      b: circle,
      c: circle,
      leg: '2026-06-08 to 2026-06-08',
      d: 'waitsUnplanned: c',
    },
  );
});

test('many links on one another are asked once each', () => {
  // 60 layers of 30, each waiting for all 30 before it: 53,100 links.
  const id = (layer: number, n: number) => `w${String(layer)}-${String(n)}`;
  const items = Array.from({ length: 60 * 30 }, (_, k) => {
    const [layer, n] = [Math.floor(k / 30), k % 30];
    return work(id(layer, n), machines[n % 5]!.id, 1, {
      // Hours used: such work holds others only by what it waits for itself.
      ...(layer > 0 && layer < 59 && { done: H }),
      waits: layer
        ? Array.from({ length: 30 }, (_x, m) => open(id(layer - 1, m)))
        : [],
    });
  });
  const result = planWork({
    today: MONDAY,
    work: items,
    resources: machines,
    most: 1,
  });
  assert.equal(result.planned.length, 1800);
  assert.equal(
    result.planned.find((p) => p.id === id(59, 0))!.start,
    '2026-06-09',
  );
});

// Time that must pass: every piece has a time of day.
const DAY = 24 * H;
const midnights = Array.from({ length: 367 }, (_, n) => n * DAY);
const byTheHour = (id: string, from = 8, until = 16): WorkResource => ({
  id,
  atOnce: 1,
  down: false,
  days: Array.from({ length: 366 }, (_, n) => {
    const open = n % 7 < 5 ? (until - from) * H : 0;
    const start = n * DAY + from * H;
    return {
      left: open,
      open,
      most: open,
      opens: start,
      free: open ? [{ from: start, until: start + open, places: 1 }] : [],
    };
  }),
});
const clocks = ['one', 'two', 'three', 'four'].map((id) => byTheHour(id));
const timed = (items: readonly WorkItem[], now = 0) =>
  planWork({
    today: MONDAY,
    work: items,
    resources: clocks,
    midnights,
    now,
  });
const at = (day: number, hour: number, minute = 0) =>
  day * DAY + hour * H + minute * 60;
const clock = (t: number) =>
  `${workDayAfter(MONDAY, Math.floor(t / DAY))} ${String(Math.floor((t % DAY) / H)).padStart(2, '0')}:${String(Math.floor((t % H) / 60)).padStart(2, '0')}`;
const one = (result: ReturnType<typeof timed>, id: string) => {
  const found = result.planned.find((p) => p.id === id);
  assert.ok(found, id + ' is planned: ' + JSON.stringify(result.notPlanned));
  return found;
};
const begins = (result: ReturnType<typeof timed>, id: string) =>
  clock(one(result, id).places!.starts);

test('what follows starts when the time has passed, and never before today’s rule', () => {
  /** A coat that ends at this hour of its day, and the next one after it. */
  const next = (
    day: number,
    end: number,
    pass: number | null,
    more: Partial<WorkItem> = {},
    first: Partial<WorkItem> = {},
  ) =>
    timed([
      work('coat', 'one', end - 8, {
        earliest: workDayAfter(MONDAY, day),
        ...(pass !== null && { pass: pass * H }),
        ...first,
      }),
      work('next', 'two', 1, { after: open('coat'), ...more }),
    ]);
  // It ends Tuesday 9 at 15:00.
  assert.equal(begins(next(1, 15, 16), 'next'), '2026-06-10 08:00');
  assert.equal(begins(next(1, 15, 20), 'next'), '2026-06-10 11:00');
  // Friday 12 at 15:00: over the days off, 65 hours later.
  const over = next(4, 15, 16, {}, { within: 48 * H });
  assert.equal(begins(over, 'next'), '2026-06-15 08:00');
  assert.deepEqual(one(over, 'next').tooLate, [
    { id: 'coat', within: 48 * H, after: 65 * H },
  ]);
  assert.equal(
    one(next(4, 15, 16, {}, { within: 65 * H }), 'next').tooLate,
    undefined,
  );
  // Monday 10:00: none, no hours and two hours are the next day elsewhere,
  // and the very moment on the same machine.
  for (const pass of [null, 0, 2]) {
    assert.equal(begins(next(0, 10, pass), 'next'), '2026-06-09 08:00');
    assert.equal(
      begins(next(0, 10, pass, { resourceId: 'one' }), 'next'),
      pass === 2 ? '2026-06-08 12:00' : '2026-06-08 10:00',
    );
  }
});

test('done work holds what follows by the time alone, at every reading', () => {
  const done = (since: number, pass: number, within: number | null = null) => ({
    id: 'coat',
    finished: true,
    done: {
      since,
      pass: pass * H,
      within: within === null ? null : within * H,
    },
  });
  const next = (after: ReturnType<typeof done>, more: Partial<WorkItem> = {}) =>
    timed([work('next', 'two', 1, { after, ...more })]);
  // Done Wednesday 10 at 09:30, 24 hours: Thursday 09:30, not a day later.
  assert.equal(
    begins(next(done(at(2, 9, 30), 24)), 'next'),
    '2026-06-11 09:30',
  );
  // The same said in the list; the last of several decides.
  const several = timed([
    work('leg', 'one', 1),
    work('next', 'two', 1, {
      waits: [open('leg'), done(at(2, 9, 30), 24), done(at(2, 9, 30), 24)],
    }),
  ]);
  assert.equal(begins(several, 'next'), '2026-06-11 09:30');
  assert.deepEqual(one(several, 'next').last, ['coat']);
  // Long over: it holds nothing, but what must start within has a mark.
  const late = next(done(-at(9, 0), 24, 48));
  assert.equal(begins(late, 'next'), '2026-06-08 08:00');
  assert.deepEqual(one(late, 'next').tooLate, [
    { id: 'coat', within: 48 * H, after: at(9, 0) + at(0, 8) },
  ]);
  // Started work waits for nobody.
  assert.equal(
    begins(next(done(at(2, 9, 30), 24), { phase: 'started' }), 'next'),
    '2026-06-08 08:00',
  );
});

test('with all its hours used and not done, the time counts from now', () => {
  const used = timed(
    [
      work('coat', 'one', 4, { done: 4 * H, pass: 16 * H, within: 1 }),
      work('next', 'two', 1, { after: open('coat') }),
    ],
    at(0, 13, 15),
  );
  assert.equal(one(used, 'coat').remaining, 0);
  assert.equal(begins(used, 'next'), '2026-06-09 08:00');
  const longer = timed(
    [
      work('coat', 'one', 4, { done: 4 * H, pass: 21 * H }),
      work('next', 'two', 1, { after: open('coat') }),
    ],
    at(0, 13, 15),
  );
  assert.equal(begins(longer, 'next'), '2026-06-09 10:15');
  // Nobody knows when it ended, so nothing is called too late.
  assert.equal(one(used, 'next').tooLate, undefined);
});

test('a booking stands: booked too early is told by the moment where a time is set', () => {
  const booked = (from: number, pass: number | null) =>
    timed([
      work('coat', 'one', 2, { ...(pass !== null && { pass: pass * H }) }),
      work('next', 'two', 1, {
        after: open('coat'),
        waits: [],
        booked: [
          { at: Math.floor(from / DAY), seconds: H, from, resourceId: 'two' },
        ],
      }),
    ]);
  const marked = (from: number, pass: number | null) =>
    one(booked(from, pass), 'next').marks.includes('bookedTooEarly');
  // The coat ends Monday 10:00. With three hours it may begin at 13:00.
  assert.equal(marked(at(0, 12), 3), true);
  assert.equal(marked(at(0, 13), 3), false);
  assert.equal(begins(booked(at(0, 12), 3), 'next'), '2026-06-08 12:00');
  // Without a time the days are compared, as ever.
  assert.equal(marked(at(0, 13), null), true);
  assert.equal(marked(at(1, 8), null), false);
  // Too early by 20 hours the next day.
  assert.equal(marked(at(1, 8), 24), true);
});

// A place to stand, round the clock.
const rack = (
  id: string,
  atOnce: number,
  more: Partial<WorkResource> = {},
): WorkResource => ({
  ...byTheHour(id),
  atOnce,
  days: byTheHour(id).days.map((d) => ({
    ...d,
    left: d.left * atOnce,
    free: d.free!.map((g) => ({ ...g, places: atOnce })),
  })),
  ...more,
});
const after = (
  resourceId: string | null,
  hours: number,
  more: Partial<WorkPlace> = {},
): Partial<WorkItem> => ({
  also: [
    {
      resourceId,
      of: null,
      needed: null,
      only: true,
      stands: { seconds: hours * H, places: 1 },
      ...more,
    },
  ],
});
const places = (
  items: readonly WorkItem[],
  racks: readonly WorkResource[],
  more: Partial<Parameters<typeof planWork>[0]> = {},
) => {
  const input = {
    today: MONDAY,
    resources: [...clocks, ...racks],
    midnights,
    now: 0,
    ...more,
  };
  const result = planWork({ ...input, work: items });
  assert.deepEqual(
    planWork({ ...input, work: [...items].reverse() }),
    result,
    'the order it arrives in changes nothing',
  );
  return result;
};
const jobs = (n: number, hours: number, more: Partial<WorkItem>) =>
  Array.from({ length: n }, (_, k) =>
    work(`job${String(k + 1)}`, 'one', hours, more),
  );
const starts = (result: ReturnType<typeof timed>) =>
  Object.fromEntries([
    ...result.planned.map((p) => [
      p.id,
      p.places ? clock(p.places.starts).slice(5) : 'nothing left',
    ]),
    ...result.notPlanned.map((n) => [n.id, n.reason]),
  ]);

test('nothing begins that has no place at its end; it is counted back from when one frees', () => {
  // Three jobs of 2 hours in one booth, two places after it for 24 hours.
  const three = places(jobs(3, 2, after('rack', 24)), [rack('rack', 2)]);
  assert.deepEqual(starts(three), {
    job1: '06-08 08:00',
    job2: '06-08 10:00',
    job3: '06-09 08:00',
  });
  assert.deepEqual(
    three.planned.map((p) => p.stands!.waited),
    [false, false, true],
  );
  assert.deepEqual(one(three, 'job3').stands!.at, [
    {
      resourceId: 'rack',
      chosen: false,
      from: at(1, 10),
      until: at(2, 10),
      places: 1,
    },
  ]);
  // The only place frees Tuesday at 10:30: 08:30, so that it is done then.
  const booked = rack('rack', 1, {
    round: [{ from: at(1, 10, 30), until: midnights.at(-1)!, places: 1 }],
  });
  assert.deepEqual(starts(places(jobs(1, 2, after('rack', 24)), [booked])), {
    job1: '06-09 08:30',
  });
  // Over the end of a day: 7 hours that may end Wednesday at 09:00 at the
  // earliest begin on Tuesday at 10:00.
  const wednesday = rack('rack', 1, {
    round: [{ from: at(2, 9), until: midnights.at(-1)!, places: 1 }],
  });
  assert.deepEqual(starts(places(jobs(1, 7, after('rack', 24)), [wednesday])), {
    job1: '06-09 10:00',
  });
});

test('a place is read round the clock: a booking at night counts, a closed day ends nothing', () => {
  // Booked Monday 17:00 to 22:00: it is not free from 16:00 for three hours.
  const evening = rack('rack', 1, {
    round: [
      { from: 0, until: at(0, 17), places: 1 },
      { from: at(0, 22), until: midnights.at(-1)!, places: 1 },
    ],
  });
  // The first moment that finds everything ends it on Tuesday, a quarter in.
  const late = places(jobs(1, 8, after('rack', 3)), [evening]);
  assert.deepEqual(starts(late), { job1: '06-08 08:15' });
  assert.equal(one(late, 'job1').end, '2026-06-09');
  assert.equal(one(late, 'job1').stands!.at[0]!.from, at(1, 8, 15));
  assert.deepEqual(starts(places(jobs(1, 8, after('rack', 1)), [evening])), {
    job1: '06-08 08:00',
  });
  // Friday 16:00 with 60 hours: until Monday 04:00, over the weekend.
  const friday = { earliest: workDayAfter(MONDAY, 4), ...after('rack', 60) };
  const over = places(
    [
      work('a', 'one', 8, friday),
      work('b', 'two', 8, { ...friday, name: 'b' }),
    ],
    [rack('rack', 1)],
  );
  // The other begins so that it is done on Monday, when the place is free.
  assert.deepEqual(starts(over), { a: '06-12 08:00', b: '06-12 08:15' });
});

test('a machine that keeps the work is free again when its time is over', () => {
  const kept = { stands: { seconds: 16 * H, places: 1 } };
  // Until Tuesday 02:00: the next one begins at 08:00.
  assert.deepEqual(starts(places(jobs(2, 2, kept), [])), {
    job1: '06-08 08:00',
    job2: '06-09 08:00',
  });
  const short = { stands: { seconds: H, places: 1 } };
  assert.deepEqual(starts(places(jobs(2, 2, short), [])), {
    job1: '06-08 08:00',
    job2: '06-08 11:00',
  });
  // The same work without that choice follows at once.
  assert.deepEqual(starts(places(jobs(2, 2, {}), [])), {
    job1: '06-08 08:00',
    job2: '06-08 10:00',
  });
  // One that is needed for the first hour only is kept until the end as well.
  const hour = places(
    [
      work('long', 'one', 6, {
        also: [
          {
            resourceId: 'rack',
            of: null,
            needed: H,
            stands: { seconds: 2 * H, places: 1 },
          },
        ],
      }),
      work('next', 'rack', 1),
    ],
    [rack('rack', 1)],
  );
  assert.equal(begins(hour, 'next'), '2026-06-09 08:00');
});

test('how many places it takes; more than there are is a reason of its own', () => {
  const two = after('rack', 24, { stands: { seconds: 24 * H, places: 2 } });
  assert.deepEqual(starts(places(jobs(2, 2, two), [rack('rack', 3)])), {
    job1: '06-08 08:00',
    job2: '06-09 08:00',
  });
  assert.deepEqual(starts(places(jobs(1, 2, two), [rack('rack', 1)])), {
    job1: 'tooFewPlaces',
  });
  const any = after(null, 24, {
    of: ['small', 'large'],
    stands: { seconds: 24 * H, places: 2 },
  });
  const chosen = places(jobs(1, 2, any), [rack('small', 1), rack('large', 2)]);
  assert.deepEqual(one(chosen, 'job1').stands!.at[0]!.resourceId, 'large');
  assert.equal(one(chosen, 'job1').stands!.at[0]!.chosen, true);
  // One that is down takes nothing new; none at all is said as ever.
  const down = rack('large', 2, { down: true });
  assert.deepEqual(starts(places(jobs(1, 2, any), [rack('small', 1), down])), {
    job1: 'tooFewPlaces',
  });
  assert.deepEqual(starts(places(jobs(1, 2, after('large', 24)), [down])), {
    job1: 'resourceDown',
  });
  // Also where the work has booked that place, but not its own time.
  const wanted = {
    ...after('large', 24),
    booked: [{ at: 1, seconds: H, from: at(1, 9), resourceId: 'large' }],
  };
  assert.deepEqual(starts(places(jobs(1, 2, wanted), [down])), {
    job1: 'resourceDown',
  });
  // Full to the end of all days.
  const full = rack('rack', 1, { round: [] });
  assert.deepEqual(starts(places(jobs(1, 2, after('rack', 24)), [full])), {
    job1: 'placeNever',
  });
  // Nothing filled in, or no hours: no place is asked for.
  for (const stands of [
    { seconds: 0, places: 1 },
    { seconds: 24 * H, places: 0 },
  ])
    assert.deepEqual(
      starts(places(jobs(1, 2, after('rack', 1, { stands })), [full])),
      { job1: '06-08 08:00' },
    );
});

test('work that cannot wait keeps its time, is marked, and what is full stays full', () => {
  const full = rack('rack', 1, {
    round: [{ from: at(3, 0), until: midnights.at(-1)!, places: 1 }],
  });
  const begun = places(
    [
      work('begun', 'one', 2, { phase: 'started', ...after('rack', 24) }),
      work('booked', 'two', 2, {
        ...after('rack', 24),
        booked: [{ at: 1, seconds: 2 * H, from: at(1, 9), resourceId: 'two' }],
      }),
      work('waits', 'three', 2, after('rack', 24)),
    ],
    [full],
  );
  assert.deepEqual(starts(begun), {
    begun: '06-08 08:00',
    booked: '06-09 09:00',
    waits: '06-10 14:15',
  });
  assert.deepEqual(
    begun.planned.map((p) => p.marks.includes('noPlaceAfter')),
    [true, true, false],
  );
  // With its hours used it holds the place from now.
  const used = places(
    [
      work('used', 'one', 2, { done: 2 * H, ...after('rack', 24) }),
      work('next', 'two', 2, after('rack', 24)),
    ],
    [rack('rack', 1)],
    { now: at(0, 13, 15) },
  );
  assert.equal(begins(used, 'next'), '2026-06-09 11:15');
  assert.equal(one(used, 'used').stands!.at[0]!.until, at(1, 13, 15));
});

test('a quote with its hours used takes its place after agreed work, and never moves it', () => {
  const both = (phase: 'quoted' | 'agreed') =>
    places(
      [
        work('used', 'one', 2, {
          phase,
          done: 2 * H,
          priority: 1,
          ...after('rack', 24),
        }),
        work('next', 'two', 2, after('rack', 24)),
      ],
      [rack('rack', 1)],
    );
  assert.deepEqual(starts(both('quoted')), {
    next: '06-08 08:00',
    used: 'nothing left',
  });
  assert.ok(one(both('quoted'), 'used').marks.includes('noPlaceAfter'));
  // Agreed work with its hours used is there already, so the other one waits.
  assert.notEqual(starts(both('agreed')).next, '06-08 08:00');
});

test('as the approver reads: work that goes on the next day does not hold its place by night against what only stands there', () => {
  // Twelve hours at the place, Monday to Tuesday noon; the other one ends on
  // Monday at 16:00 and stands in the same place for 16 hours. In both orders.
  for (const first of ['lies', 'stands']) {
    const result = places(
      [
        work('lies', 'rack', 12, { priority: first === 'lies' ? 1 : 2 }),
        work('stands', 'two', 8, {
          priority: first === 'stands' ? 1 : 2,
          ...after('rack', 16),
        }),
      ],
      [rack('rack', 1)],
    );
    assert.deepEqual(
      starts(result),
      { lies: '06-08 08:00', stands: '06-08 08:00' },
      first,
    );
  }
});

test('booked work has its place before other work is planned', () => {
  const held = places(
    [
      work('first', 'one', 2, { priority: 1, ...after('rack', 24) }),
      work('booked', 'two', 2, {
        ...after('rack', 24),
        booked: [{ at: 0, seconds: 2 * H, from: at(0, 10), resourceId: 'two' }],
      }),
    ],
    [rack('rack', 1)],
  );
  // The place is taken from Monday 12:00 to Tuesday 12:00.
  assert.deepEqual(starts(held), {
    first: '06-09 10:00',
    booked: '06-08 10:00',
  });
});

test('done work still stands there; its own booking of the place counts once', () => {
  const standing = (more: Partial<WorkStanding> = {}): WorkStanding => ({
    id: 'gone',
    resourceId: 'rack',
    of: null,
    until: at(1, 10, 30),
    places: 1,
    ...more,
  });
  const next = (
    list: readonly WorkStanding[],
    racks: readonly WorkResource[],
    more: Partial<WorkPlace> = {},
  ) => places(jobs(1, 2, after('rack', 24, more)), racks, { standing: list });
  const one1 = [rack('rack', 1)];
  assert.deepEqual(starts(next([], one1)), { job1: '06-08 08:00' });
  assert.deepEqual(starts(next([standing()], one1)), { job1: '06-09 08:30' });
  // Two places, one of them booked by the done work itself until Tuesday.
  const own = rack('rack', 2, {
    round: [
      { from: 0, until: at(1, 0), places: 1 },
      { from: at(1, 0), until: midnights.at(-1)!, places: 2 },
    ],
  });
  const around = [{ resourceId: 'rack', from: 0, until: at(1, 0) }];
  assert.deepEqual(starts(next([standing({ around })], [own])), {
    job1: '06-08 08:00',
  });
  assert.deepEqual(starts(next([standing()], [own])), { job1: '06-08 14:15' });
  // Where the plan had chosen, it takes one that suits, always the same.
  const any = standing({ resourceId: null, of: ['left', 'rack'] });
  const left = [rack('left', 1), rack('rack', 1)];
  const unknown = next(
    [any, standing({ id: 'other', resourceId: 'left' })],
    left,
  );
  assert.deepEqual(unknown.standing, [
    { id: 'other', resourceId: 'left', until: at(1, 10, 30) },
    {
      id: 'gone',
      resourceId: 'rack',
      until: at(1, 10, 30),
      unknown: true,
    },
  ]);
  assert.deepEqual(starts(unknown), { job1: '06-09 08:30' });
  // Over: it stands nowhere.
  assert.deepEqual(next([standing({ until: 0 })], one1).standing, []);
});

test('somebody else is chosen where the first one is not free late enough', () => {
  // The place frees Monday 12:00. Ann works on Monday until 10:00, and never
  // again; Bob until 16:00.
  const later = rack('rack', 1, {
    round: [{ from: at(0, 12), until: midnights.at(-1)!, places: 1 }],
  });
  const result = places(
    [
      work('paint', null, 1, {
        of: ['ann', 'bob'],
        ...after('rack', 24),
      }),
    ],
    [
      {
        ...byTheHour('ann', 8, 10),
        days: byTheHour('ann', 8, 10).days.map((d, n) =>
          n ? { left: 0, open: 0, most: 0, free: [] } : d,
        ),
      },
      byTheHour('bob'),
      later,
    ],
  );
  assert.equal(begins(result, 'paint'), '2026-06-08 11:00');
  assert.equal(one(result, 'paint').resourceId, 'bob');
});
