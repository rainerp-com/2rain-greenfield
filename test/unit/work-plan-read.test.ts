/**
 * SHOP-PLAN-1: what a day has left once the working hours, days off and the
 * booking diary are read, with an injected instant; that the diary is read to
 * the end of the plan's days, each hour once; and that no cut answer is used.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dayRoom,
  DIARY_READS,
  hoursToSeconds,
  passingSeconds,
  planAroundDiary,
  planToday,
  workingHours,
  type BookedSpan,
  type DiaryPage,
  type DiaryPart,
  type WorkFacts,
  type WorkRow,
} from '../../packages/postgres-provider/src/work-plan-read.js';
import {
  workDayAfter,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';

const H = 3600;
const ZONE = 'America/Chicago';
const calendar = { days: [1, 2, 3, 4, 5], from: '08:00', to: '14:00' };
const at = (text: string) => Date.parse(text);

test('stored hours become whole seconds, a part of one rounded up', () => {
  assert.deepEqual(
    ['12', '0.25', '0.0001', '-3', '0', '7.50'].map(hoursToSeconds),
    [12 * H, 900, 1, 0, 0, 27000],
  );
  assert.equal(hoursToSeconds(null), null);
  // Time that passes has an end that a day can be named for.
  assert.deepEqual(
    ['12', '-3', '0', '1000001', '5901234123457', null].map(passingSeconds),
    [12 * H, 0, 0, 1_000_000 * H, 1_000_000 * H, null],
  );
});

test('a day is the working hours in the business’s zone, today only the rest', () => {
  // Monday 2 November 2026, 13:07 in Chicago (UTC-6 after the clocks changed).
  const now = at('2026-11-02T19:07:00Z');
  assert.equal(planToday(ZONE, now), '2026-11-02');
  const hours = workingHours(calendar, ZONE, now);
  const seconds = hours.map((h) => (h.until - h.from) / 1000);
  // 53 minutes are left: three whole quarters of an hour.
  assert.deepEqual(
    seconds.slice(0, 7),
    [2700, 21600, 21600, 21600, 21600, 0, 0],
  );
  assert.equal(
    new Date(hours[1]!.from).toISOString(),
    '2026-11-03T14:00:00.000Z',
  );
  // One minute later nothing has changed.
  assert.deepEqual(workingHours(calendar, ZONE, now + 60_000), hours);
  // The night the clocks go forward is an hour shorter, and says so.
  const night = workingHours(
    { days: [7], from: '00:00', to: '06:00' },
    ZONE,
    at('2027-03-13T12:00:00Z'),
  );
  assert.equal((night[1]!.until - night[1]!.from) / 1000, 5 * H);
  // After closing time today has nothing left.
  assert.equal(
    workingHours(calendar, ZONE, at('2026-11-02T23:00:00Z')).map(
      (h) => h.until - h.from,
    )[0],
    0,
  );
});

const hours = { from: 0, until: 8 * H * 1000 };
const span = (from: number, until: number, more: Partial<BookedSpan> = {}) => ({
  from: from * H * 1000,
  until: until * H * 1000,
  whole: false,
  work: null,
  diary: 0,
  owner: null,
  ...more,
});
const left = (room: ReturnType<typeof dayRoom>) => [
  room.left / H,
  room.open / H,
  room.most / H,
];

test('bookings leave the day: overlaps once, joined stretches as a whole', () => {
  assert.deepEqual(left(dayRoom(hours, null, 1, [])), [8, 8, 8]);
  assert.deepEqual(left(dayRoom(hours, null, 1, [span(-2, 3)])), [5, 5, 8]);
  // Its own six hours a day, two of them booked: four are left.
  assert.deepEqual(left(dayRoom(hours, 6 * H, 1, [span(0, 2)])), [4, 6, 6]);
  // Two places: one booking leaves the other place free.
  assert.deepEqual(left(dayRoom(hours, null, 2, [span(0, 3)])), [13, 8, 8]);
  // A joined stretch does not say how many places it holds: all of them.
  assert.deepEqual(
    left(dayRoom(hours, null, 2, [span(0, 3, { whole: true })])),
    [10, 5, 8],
  );
  assert.deepEqual(
    left(dayRoom(hours, null, 1, [span(0, 3), span(2, 4)])),
    [4, 4, 8],
  );
  // Out past its end: nobody knows when it is back.
  assert.deepEqual(
    left(dayRoom(hours, null, 1, [{ ...span(1, 2), until: null }])),
    [1, 1, 8],
  );
});

const row = (
  recordId: string,
  needed: string,
  more: Partial<WorkRow> = {},
) => ({
  recordId,
  phase: 'agreed' as const,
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
const facts = (work: WorkRow[], more: Partial<WorkFacts> = {}): WorkFacts => ({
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
interface Booked {
  readonly from: string;
  /** Null: out past its end. */
  readonly until: string | null;
  readonly on?: string;
  readonly whole?: boolean;
  readonly work?: string;
  readonly owner?: string;
  readonly diary?: number;
}
/** A diary holding `booked`, answering any window asked and noting it; an
 * answer with more than `most` bookings is cut, as the real one is. */
function diary(booked: readonly Booked[], most = Infinity) {
  const asked: string[] = [];
  return {
    asked,
    read: (part: DiaryPart): Promise<DiaryPage> => {
      const { resourceIds, date, days } = part;
      asked.push(`${resourceIds.join()} ${date} ${String(days)}`);
      const low = at(date + 'T00:00:00Z');
      const high = low + days * 86_400_000;
      const found = booked.filter(
        (s) =>
          (s.diary ?? 0) === part.diary &&
          resourceIds.includes(s.on ?? 'saw') &&
          at(s.from) < high &&
          (s.until === null || at(s.until) > low),
      );
      if (found.length > most) return Promise.resolve('cut');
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
const nobody = () => Promise.resolve(new Map<string, string>());
const machines = (...ids: string[]) =>
  ids.map((recordId) => ({
    recordId,
    label: recordId,
    atOnce: null,
    hours: null,
  }));
async function planned(
  given: WorkFacts,
  read: (part: DiaryPart) => Promise<DiaryPage>,
  names: ReadonlyMap<string, string> = new Map(),
) {
  const page = await planAroundDiary(given, read, (ids) =>
    Promise.resolve(new Map([...names].filter(([id]) => ids.includes(id)))),
  );
  assert.ok(typeof page !== 'string', String(page));
  return page;
}
const dates = (page: WorkPlanPage) =>
  page.lines.map((l) => `${l.recordId} ${l.start ?? '-'} ${l.end ?? '-'}`);
const cells = (page: WorkPlanPage, recordId: string) =>
  page.rows
    .find((r) => r.recordId === recordId)!
    .days.flatMap((d, n) =>
      d.work.length || d.other
        ? [
            [
              n,
              ...d.work.map((w) => `${w.recordId} ${w.seconds / H}`),
              ...(d.other ? [`other ${d.other / H}`] : []),
            ].join(' '),
          ]
        : [],
    );

test('the diary is read to the end of the plan’s days, and each hour counts once', async () => {
  // Work on the saw: every day of the plan. The press has none: the days shown.
  const short = diary([]);
  await planned(
    facts([row('a', '6')], { resources: machines('saw', 'press') }),
    short.read,
  );
  assert.deepEqual(short.asked, ['saw 2026-11-01 367', 'press 2026-11-01 8']);

  // Both places are taken for six weeks but on Tuesday 1 December: there one
  // place is booked for two hours. No answer holds more than two bookings, so
  // the days are halved and two readings share a day.
  const booked: Booked[] = [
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
  const page = await planned(
    facts([row('a', '6'), row('b', '6')], {
      from: '2026-12-01',
      resources: [{ recordId: 'saw', label: 'Saw', atOnce: '2', hours: null }],
    }),
    long.read,
  );
  assert.deepEqual(
    page.rows[0]!.days[0]!.work.map((w) => [w.recordId, w.seconds / H]),
    [
      ['a', 6],
      ['b', 4],
    ],
  );
  assert.equal(page.lines[1]!.end, '2026-12-14');
  assert.ok(long.asked.length > 2);
});

test('its own booking counts however far ahead, and every page shows one plan', async () => {
  // The reviewer's example: saw 6 h, welder 8 h, today Monday 2 November.
  // A is booked on the saw on Thursday 17 December; C waits for A.
  const shop = (from: string | undefined, shown: number) =>
    facts(
      [
        row('A', '6', { due: '2026-12-18' }),
        row('B', '6'),
        row('C', '8', { resourceId: 'welder', afterId: 'A' }),
      ],
      {
        from,
        shown,
        calendar: { ...calendar, to: '16:00' },
        resources: [
          { recordId: 'saw', label: 'Saw', atOnce: null, hours: '6' },
          { recordId: 'welder', label: 'Welder', atOnce: null, hours: '8' },
        ],
      },
    );
  const booked: Booked[] = [
    {
      from: '2026-12-17T08:00:00Z',
      until: '2026-12-17T14:00:00Z',
      work: 'A',
    },
  ];
  const first = await planned(shop(undefined, 7), diary(booked).read);
  assert.deepEqual(dates(first), [
    'A 2026-12-17 2026-12-17',
    'B 2026-11-02 2026-11-02',
    'C 2026-12-18 2026-12-18',
  ]);
  const later = await planned(shop('2026-12-10', 14), diary(booked).read);
  assert.deepEqual(later.lines, first.lines);
  // The last day of the plan is still read.
  const last = await planned(
    shop(undefined, 1),
    diary([
      {
        from: '2027-11-02T08:00:00Z',
        until: '2027-11-02T14:00:00Z',
        work: 'A',
      },
    ]).read,
  );
  assert.equal(last.lines[0]!.start, '2027-11-02');
});

test('a double booking is said, with every name the reader may read', async () => {
  const morning = {
    from: '2026-11-03T08:00:00Z',
    until: '2026-11-03T14:00:00Z',
  };
  const own: Booked = { ...morning, work: 'A' };
  const tuesday = async (
    booked: readonly Booked[],
    more: Partial<WorkFacts> = {},
    work: WorkRow[] = [row('A', '6'), row('B', '6', { fixed: '2026-11-05' })],
    names?: ReadonlyMap<string, string>,
  ) => {
    const page = await planned(facts(work, more), diary(booked).read, names);
    const day = page.rows[0]!.days[1]!;
    return {
      cell: cells(page, 'saw').find((c) => c.startsWith('1 ')),
      twice: day.twice,
      total: day.total / H,
      marks: page.lines.map((l) => `${l.recordId} ${l.marks.join()}`).sort(),
    };
  };
  const A = { recordId: 'A', label: 'A' };
  // Alone: no mark, and no field either.
  assert.deepEqual(await tuesday([own]), {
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
    assert.deepEqual(await tuesday([own, other]), {
      cell: '1 A 6 other 6',
      twice: { work: [A], other: true },
      total: 6,
      marks: ['A bookedTwice', 'B '],
    });
  // Two of the reader's own: both by name.
  assert.deepEqual(
    await tuesday([own, { ...morning, work: 'B' }], {}, [
      row('A', '6'),
      row('B', '6'),
    ]),
    {
      cell: '1 A 6 B 6',
      twice: { work: [A, { recordId: 'B', label: 'B' }], other: false },
      total: 6,
      marks: ['A bookedTwice', 'B bookedTwice'],
    },
  );
  // A record that is not in the plan has its name when the reader may read it.
  const done = [own, { ...morning, owner: 'done' }];
  assert.deepEqual(
    (await tuesday(done, {}, undefined, new Map([['done', 'Done job']]))).twice,
    {
      work: [A, { recordId: 'done', label: 'Done job' }],
      other: false,
    },
  );
  assert.deepEqual((await tuesday(done)).twice, { work: [A], other: true });
  // Two places: one beside another is no double booking, a third is.
  const bay = [{ recordId: 'saw', label: 'Bay', atOnce: '2', hours: null }];
  const beside = [own, { ...morning, owner: 'x' }];
  assert.equal((await tuesday(beside, { resources: bay })).twice, undefined);
  assert.deepEqual(
    (
      await tuesday([...beside, { ...morning, whole: true }], {
        resources: bay,
      })
    ).twice,
    { work: [A], other: true },
  );
});

test('another kind of work: seen in two diaries once, and a real clash still said', async () => {
  const morning = {
    from: '2026-11-03T08:00:00Z',
    until: '2026-11-03T14:00:00Z',
  };
  const work = [
    row('A', '6', { fixed: '2026-11-05' }),
    row('service s', '6', { visible: false, label: 'HIDDEN', diary: 1 }),
  ];
  // The page's diary shows it as a joined stretch, its own diary names it.
  const once: Booked[] = [
    { ...morning, whole: true },
    { ...morning, diary: 1, work: 'service s' },
  ];
  const quiet = await planned(facts(work), diary(once).read);
  assert.deepEqual(cells(quiet, 'saw'), ['1 other 6', '3 A 6']);
  assert.ok(quiet.rows[0]!.days.every((d) => d.twice === undefined));
  const clash = await planned(
    facts(work),
    diary([
      ...once,
      { ...morning, work: 'A' },
      { ...morning, diary: 1, whole: true },
    ]).read,
  );
  assert.deepEqual(cells(clash, 'saw'), ['1 A 6 other 6']);
  assert.deepEqual(clash.rows[0]!.days[1]!.twice, {
    work: [{ recordId: 'A', label: 'A' }],
    other: true,
  });
  assert.ok(!/HIDDEN|service s/u.test(JSON.stringify([quiet, clash])));

  // Its own diary may not be read: a plan all the same, and it is said. The
  // hidden work stands once as booked and once as planned: later, never earlier.
  const { read } = diary(once);
  const partly = await planned(facts(work), (part) =>
    part.diary === 1 ? Promise.resolve('hidden') : read(part),
  );
  assert.deepEqual(cells(partly, 'saw'), ['0 other 6', '1 other 6', '3 A 6']);
  assert.deepEqual(
    [partly.someBookingsHidden, quiet.someBookingsHidden],
    [true, false],
  );
  // The same is said when the answer comes without names, for the reader's
  // own work too; and not where nothing nameless is booked.
  const nameless = async (booked: readonly Booked[]) => {
    const { read } = diary(booked);
    const page = await planned(facts([row('A', '6')]), async (part) => {
      const answer = await read(part);
      return typeof answer === 'string' ? answer : { ...answer, named: false };
    });
    return page.someBookingsHidden;
  };
  assert.equal(await nameless([{ ...morning, whole: true }]), true);
  assert.equal(await nameless([]), false);
});

test('a booking outside working hours is said, for the work is planned elsewhere', async () => {
  const page = await planned(
    facts([row('A', '6')]),
    diary([
      {
        from: '2026-11-03T18:00:00Z',
        until: '2026-11-03T23:00:00Z',
        work: 'A',
      },
    ]).read,
  );
  assert.deepEqual(dates(page), ['A 2026-11-02 2026-11-02']);
  assert.deepEqual(page.lines[0]!.marks, ['bookedOutside']);
});

test('a booking of another machine is that machine’s time, never work done here', async () => {
  const page = await planned(
    facts([row('a', '6')], { resources: machines('saw', 'press') }),
    diary([
      {
        on: 'press',
        from: '2026-11-04T08:00:00Z',
        until: '2026-11-04T14:00:00Z',
        work: 'a',
      },
    ]).read,
  );
  assert.equal(page.lines[0]!.start, '2026-11-02');
  const press = page.rows.find((r) => r.recordId === 'press')!;
  assert.deepEqual([press.days[2]!.other / H, press.days[2]!.work], [6, []]);
});

/** 20 technicians, each with three bookings of two hours on every working
 * day of six weeks: 1,800, and no answer holds more than 1,024. */
const people = Array.from(
  { length: 20 },
  (_, n) => 'tech' + String(n).padStart(2, '0'),
);
const busy: Booked[] = people.flatMap((on) =>
  Array.from({ length: 42 }, (_, n) => workDayAfter('2026-11-02', n))
    .filter((day) => ![0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay()))
    .flatMap((day) =>
      [8, 10, 12].map((hour) => ({
        on,
        from: `${day}T${String(hour).padStart(2, '0')}:00:00Z`,
        until: `${day}T${String(hour + 2)}:00:00Z`,
      })),
    ),
);

test('an ordinary busy shop gets its plan: a cut answer is asked again for less', async () => {
  const shop = facts(
    people.map((resourceId, n) => row('job' + String(n), '6', { resourceId })),
    { resources: machines(...people) },
  );
  const whole = await planned(shop, diary(busy).read);
  const cut = diary(busy, 1024);
  const page = await planned(shop, cut.read);
  assert.deepEqual(page, whole);
  // Every working day of six weeks is full: the first free one is 14 December.
  assert.ok(page.lines.every((l) => l.start === '2026-12-14'));
  assert.equal(cut.asked.length, 3);
  // Down to one machine and a few days, when it must be.
  const [one] = people;
  const alone = facts([row('job0', '6', { resourceId: one! })], {
    resources: machines(one!),
  });
  const tight = diary(busy, 10);
  assert.deepEqual((await planned(alone, tight.read)).lines, [whole.lines[0]]);
  assert.ok(tight.asked.length > 10);
});

test('fewer days on the page ask for fewer days', async () => {
  const month = diary(busy);
  const week = diary(busy);
  const idle = { resources: machines(...people) };
  await planned(facts([], { ...idle, shown: 31 }), month.read);
  await planned(facts([], { ...idle, shown: 1 }), week.read);
  assert.equal(month.asked.length, 1);
  assert.deepEqual(
    week.asked.map((a) => a.split(' ').slice(1).join(' ')),
    ['2026-11-01 2'],
  );
});

test('a refused, cut or changing reading of the diary leaves no plan; all of it has one limit', async () => {
  const shop = facts([row('a', '6')]);
  for (const [answer, reason] of [
    ['hidden', 'bookingsHidden'],
    ['cut', 'tooManyBookings'],
    ['changed', 'bookingsChanged'],
  ] as const)
    assert.equal(
      await planAroundDiary(shop, () => Promise.resolve(answer), nobody),
      reason,
    );
  // A booking made between two pages: that part is read again from its start.
  const { read } = diary([
    { from: '2026-11-02T08:00:00Z', until: '2026-11-02T14:00:00Z' },
  ]);
  let n = 0;
  const again = await planned(shop, async (part) => {
    n += 1;
    if (n === 2) return 'changed';
    const page = await read(part);
    return n === 1 && typeof page !== 'string'
      ? { ...page, cursor: 'more' }
      : page;
  });
  assert.deepEqual(cells(again, 'saw'), ['0 other 6', '1 a 6']);
  // Pages without end stop at the limit.
  let reads = 0;
  assert.equal(
    await planAroundDiary(
      shop,
      () => {
        reads += 1;
        return Promise.resolve({
          spans: [],
          down: [],
          cursor: 'more',
          named: true,
        });
      },
      nobody,
    ),
    'tooManyBookings',
  );
  assert.equal(reads, DIARY_READS);
});

test('days off typed the wrong way round are still off; other work is one sum', async () => {
  const page = await planned(
    facts(
      [
        row('mine', '6'),
        row('x', '1', { visible: false, label: 'HIDDEN', priority: 1 }),
        row('y', '2', { visible: false, label: 'HIDDEN', priority: 1 }),
      ],
      {
        timeOff: [{ resourceId: 'saw', from: '2026-11-04', to: '2026-11-03' }],
      },
    ),
    diary([
      {
        from: '2026-11-02T08:00:00Z',
        until: '2026-11-02T09:00:00Z',
        whole: true,
      },
    ]).read,
  );
  assert.deepEqual(
    page.rows[0]!.days.slice(0, 4).map((d) => [
      d.total / H,
      d.other / H,
      d.work.map((w) => w.seconds / H).join(),
    ]),
    [
      [6, 4, '2'],
      [0, 0, ''],
      [0, 0, ''],
      [6, 0, '4'],
    ],
  );
  assert.ok(!JSON.stringify(page).includes('HIDDEN'));
});

test('work that has begun: its written start stays, and nothing “no longer fits” while all goes to plan', async () => {
  // Gate needs 12 h on a machine of 8 h a day; its dates were written on Friday:
  // Monday 2 to Tuesday 3 November. Eight hours are clocked on Monday.
  const gate = async (
    now: string,
    clocked: number | null,
    begun: 'yes' | 'below' | 'unseen' | undefined,
    more: Partial<WorkRow> = {},
  ) => {
    const page = await planned(
      facts(
        [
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
        ],
        { now: at(now), calendar: { ...calendar, to: '16:00' } },
      ),
      diary([]).read,
    );
    const { start, end, written } = page.lines[0]!;
    return [start, end, written!.fits, written!.used ?? false];
  };
  const tuesday = '2026-11-03T05:00:00Z';
  assert.deepEqual(await gate(tuesday, 8 * H, 'yes', { phase: 'started' }), [
    '2026-11-03',
    '2026-11-03',
    true,
    false,
  ]);
  // Four hours were clocked only: the end is a day late, and that is said.
  assert.deepEqual(await gate(tuesday, 2 * H, 'yes', { phase: 'started' }), [
    '2026-11-03',
    '2026-11-04',
    false,
    false,
  ]);
  // Not begun at all: now the start no longer fits either.
  assert.deepEqual(await gate(tuesday, 0, undefined), [
    '2026-11-03',
    '2026-11-04',
    false,
    false,
  ]);
  // All hours used and not closed: no date to compare, on this day or later.
  for (const now of [tuesday, '2026-11-05T05:00:00Z'])
    assert.deepEqual(
      (await gate(now, 12 * H, 'yes', { phase: 'started' })).slice(2),
      [true, true],
    );
  // Who may not see its time is told no day that would follow from guessing.
  assert.deepEqual((await gate(tuesday, null, 'unseen')).slice(2), [
    true,
    false,
  ]);
});

// SHOP-PLAN-3: who reads what of the several that work waits for.
const waiting = async (
  waits: WorkRow['waits'],
  seen: Partial<Record<'leg' | 'rail', boolean>> = {},
  more: Partial<WorkRow> = {},
) => {
  const ids = ['one', 'two', 'three'];
  const page = await planAroundDiary(
    facts(
      [
        row('leg', '3', { resourceId: 'one', visible: seen.leg ?? true }),
        row('rail', '9', { resourceId: 'two', visible: seen.rail ?? true }),
        row('frame', '3', {
          resourceId: 'three',
          ...(waits && { waits }),
          ...more,
        }),
      ],
      {
        resources: ids.map((recordId) => ({
          recordId,
          label: recordId,
          atOnce: null,
          hours: null,
        })),
      },
    ),
    () => Promise.resolve({ spans: [], down: [], cursor: null, named: true }),
    () => Promise.resolve(new Map()),
  );
  assert.ok(typeof page !== 'string');
  return page.lines.find((l) => l.recordId === 'frame')!;
};
const told = (id: string) => ({ id, told: true });

test('a hidden piece is only “other work”: no name, no number, no mark; the day is the same', async () => {
  const both = [told('leg'), told('rail')];
  const open = await waiting(both);
  assert.equal(open.start, '2026-11-04');
  assert.deepEqual(open.after, {
    recordId: 'rail',
    label: 'rail',
    end: '2026-11-03',
  });
  assert.deepEqual(open.waits, { count: 2, other: false });
  // The one that decides is hidden, by its own right or by that of the list.
  for (const line of [
    await waiting(both, { rail: false }),
    await waiting([told('leg'), { id: 'rail', told: false }]),
  ]) {
    assert.equal(line.start, open.start);
    assert.deepEqual(line.after, { recordId: null, label: null, end: null });
    assert.deepEqual(line.waits, { count: 1, other: true });
    assert.ok(!/rail|2026-11-03/u.test(JSON.stringify(line)));
  }
  // The one that decides is known, another is not.
  const other = await waiting(both, { leg: false });
  assert.equal(other.after!.recordId, 'rail');
  assert.deepEqual(other.waits, { count: 1, other: true });
  assert.ok(!/"leg"/u.test(JSON.stringify(other)));
  // Beside a day of its own no kind of cause is told either.
  const asked = { earliest: '2026-11-03' };
  assert.equal((await waiting(both, {}, asked)).begins!.by, 'before');
  const dated = await waiting(both, { rail: false }, asked);
  assert.equal(dated.begins!.by, 'partner');
  assert.equal(dated.begins!.on, null);
  // A circle through a list that may not be read names nobody else.
  const circle = await waiting([{ id: 'frame', told: false }]);
  assert.equal(circle.notPlanned, 'circle');
  // Without such links in the plan the line has none of this.
  const plain = await waiting(undefined, {}, { afterId: 'rail' });
  assert.ok(!('waits' in plain));
});

test('hours that must pass are hours of the clock, over the night it changes', async () => {
  // New York, a machine that is open all day; the clocks go back on 1 November.
  const day = { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '24:00' };
  const page = async (more: Partial<WorkRow>, seen = true) => {
    const result = await planAroundDiary(
      facts(
        [
          // 22:00 in New York.
          row('coat', '14', {
            resourceId: 'one',
            passes: '12',
            within: '1',
            visible: seen,
          }),
          row('next', '1', {
            resourceId: 'two',
            afterId: 'coat',
            waits: [],
            ...more,
          }),
        ],
        {
          zone: 'America/New_York',
          now: at('2026-10-31T12:00:00Z'),
          calendar: day,
          timed: true,
          resources: ['one', 'two'].map((recordId) => ({
            recordId,
            label: recordId,
            atOnce: null,
            hours: null,
          })),
        },
      ),
      () => Promise.resolve({ spans: [], down: [], cursor: null, named: true }),
      () => Promise.resolve(new Map([['gone', 'Gone']])),
    );
    assert.ok(typeof result !== 'string');
    return result.lines;
  };
  const [coat, next] = await page({});
  assert.deepEqual([coat!.end, coat!.places!.endsAt], ['2026-10-31', '22:00']);
  assert.deepEqual(
    [next!.start, next!.places!.startsAt],
    ['2026-11-01', '09:00'],
  );
  assert.deepEqual(next!.after!.passes, {
    seconds: 12 * H,
    until: { day: '2026-11-01', at: '09:00' },
  });
  assert.equal(next!.tooLate![0]!.after, 12 * H);
  const [unseen] = await page({}, false);
  assert.equal(unseen!.places!.startsAt, '09:00');
  assert.deepEqual(unseen!.after, { recordId: null, label: null, end: null });
  assert.equal(unseen!.tooLate, undefined);
  // Done work is named with the moment, as long as its time runs.
  const done = (since: string) => ({
    afterId: null,
    waits: [
      {
        id: 'gone',
        told: true,
        done: { since: at(since) / 1000, pass: 12 * H, within: 24 * H },
      },
    ],
  });
  const [, held] = await page(done('2026-11-01T02:00:00Z'));
  assert.equal(held!.places!.startsAt, '09:00');
  assert.deepEqual(held!.after, {
    recordId: 'gone',
    label: 'Gone',
    end: null,
    passes: {
      seconds: 12 * H,
      until: { day: '2026-11-01', at: '09:00' },
      done: { day: '2026-10-31', at: '22:00' },
    },
  });
  assert.deepEqual(held!.waits, { count: 1, other: false });
  const [, over] = await page(done('2026-10-29T02:00:00Z'));
  assert.equal(over!.after, null);
  assert.deepEqual(over!.tooLate, [
    { recordId: 'gone', label: 'Gone', within: 24 * H, after: 58 * H },
  ]);
  // Of one this reader may not read there is no name, no figure and no mark.
  const unread = done('2026-10-29T02:00:00Z').waits.map((one) => ({
    ...one,
    told: false,
  }));
  const [, hidden] = await page({ afterId: null, waits: unread });
  assert.equal(hidden!.tooLate, undefined);
});

test('a place is read with its bookings uncut, and done work there is told by name or not at all', async () => {
  const booked = (from: string, until: string, work: string | null) => ({
    resourceId: 'rack',
    from: at(from),
    until: at(until),
    whole: work === null,
    work,
    diary: 0,
    owner: work,
  });
  const page = async (
    more: Partial<WorkFacts>,
    spans: readonly ReturnType<typeof booked>[] = [],
    stands: Partial<NonNullable<NonNullable<WorkRow['stands']>[0]>> = {},
  ) => {
    const result = await planAroundDiary(
      facts(
        [
          row('paint', '2', {
            resourceId: 'saw',
            also: [{ resourceId: 'rack', of: null, needed: null, diary: 0 }],
            stands: [null, { hours: '3', places: null, only: true, ...stands }],
          }),
        ],
        {
          timed: true,
          resources: ['saw', 'rack'].map((recordId) => ({
            recordId,
            label: recordId,
            atOnce: null,
            hours: null,
          })),
          standing: [],
          ...more,
        },
      ),
      ({ resourceIds }) =>
        Promise.resolve({
          spans: spans.filter((s) => resourceIds.includes(s.resourceId)),
          down: [],
          cursor: null,
          named: true,
        }),
      () => Promise.resolve(new Map([['door', 'Door']])),
    );
    assert.ok(typeof result !== 'string');
    return result;
  };
  const starts = ({ lines }: WorkPlanPage) =>
    `${lines[0]!.start!} ${lines[0]!.places!.startsAt}`;
  assert.equal(starts(await page({})), '2026-11-02 08:00');
  // Booked in the evening, after its working hours: from 14:00 on Monday it
  // would have to be free until 17:00, so the work is done by 12:00 at best.
  const evening = [
    booked('2026-11-02T15:00:00Z', '2026-11-02T22:00:00Z', null),
  ];
  assert.equal(starts(await page({}, evening)), '2026-11-02 08:00');
  assert.equal(
    starts(await page({}, evening, { hours: '6' })),
    '2026-11-02 12:15',
  );
  // The work's own booking of the place counts once.
  const own = [booked('2026-11-02T09:00:00Z', '2026-11-03T22:00:00Z', 'paint')];
  const mine = await page({}, own);
  assert.equal(starts(mine), '2026-11-02 08:00');
  // It stands there under its own name, and a booking by night is no fault.
  const rackDay = mine.rows.find((r) => r.recordId === 'rack')!.days[1]!;
  assert.deepEqual(
    [rackDay.other, rackDay.work],
    [0, [{ recordId: 'paint', seconds: 6 * H }]],
  );
  const night = [
    booked('2026-11-02T18:00:00Z', '2026-11-02T22:00:00Z', 'paint'),
  ];
  assert.deepEqual((await page({}, night)).lines[0]!.marks, []);
  // Done work, by the end of its time; with a name only for who may read it.
  const until = at('2026-11-03T10:30:00Z') / 1000;
  const door = {
    resourceId: 'rack',
    of: null,
    diary: 0,
    until,
    places: 1,
  };
  const told = await page({ standing: [{ ...door, recordId: 'door' }] });
  assert.equal(starts(told), '2026-11-03 08:30');
  assert.deepEqual(told.standing, [
    {
      recordId: 'door',
      label: 'Door',
      resourceId: 'rack',
      until: { day: '2026-11-03', at: '10:30' },
    },
  ]);
  const rack = (p: WorkPlanPage) =>
    p.rows.find((r) => r.recordId === 'rack')!.days;
  assert.deepEqual(rack(told)[0]!.stands, {
    work: [{ recordId: 'door', label: 'Door' }],
    other: false,
  });
  assert.equal(rack(told)[2]!.stands, undefined);
  const hidden = await page({ standing: [{ ...door, recordId: 'HIDDEN' }] });
  assert.equal(starts(hidden), starts(told));
  assert.equal(hidden.standing, undefined);
  assert.deepEqual(rack(hidden)[0]!.stands, { work: [], other: true });
  assert.ok(!/HIDDEN/u.test(JSON.stringify(hidden)));
  // In a place that is not on this page: nothing is said without its name.
  const elsewhere = await page({
    standing: [
      { ...door, recordId: 'door', resourceId: 'far' },
      { ...door, recordId: 'door' },
    ],
  });
  assert.deepEqual(elsewhere.standing, told.standing);
  const far = await page({
    standing: [{ ...door, recordId: 'door', resourceId: 'far' }],
  });
  assert.equal(far.standing, undefined);
  // Its own booking of the place, by night too, is not a second one.
  const twice = await page({ standing: [{ ...door, recordId: 'door' }] }, [
    booked('2026-11-01T09:00:00Z', '2026-11-03T10:30:00Z', 'door'),
  ]);
  assert.equal(starts(twice), '2026-11-03 08:30');
});
