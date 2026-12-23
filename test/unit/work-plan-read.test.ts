/**
 * SHOP-PLAN-1: what a day has left once the working hours, days off and the
 * booking diary are read, with an injected instant; and that the diary is
 * read as far as the plan reaches, each hour once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dayRoom,
  hoursToSeconds,
  planAroundDiary,
  planToday,
  workingHours,
  type BookedSpan,
  type WorkFacts,
  type WorkRow,
} from '../../packages/postgres-provider/src/work-plan-read.js';
import type { WorkPlanPage } from '../../packages/canonical-model/src/index.js';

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
  moreRows: false,
  ...more,
});
/** A diary holding `spans`, answering any window asked and noting it. */
function diary(spans: { from: string; until: string; whole?: boolean }[]) {
  const asked: string[] = [];
  return {
    asked,
    read: (ids: readonly string[], date: string, days: number) => {
      asked.push(`${ids.join()} ${date} ${String(days)}`);
      const low = at(date + 'T00:00:00Z');
      const high = low + days * 86_400_000;
      return Promise.resolve({
        down: [],
        spans: spans
          .filter((s) => at(s.from) < high && at(s.until) > low)
          .map((s) => ({
            resourceId: 'saw',
            from: at(s.from),
            until: at(s.until),
            whole: s.whole ?? false,
            work: null,
          })),
      });
    },
  };
}

test('the diary is read only as far as the plan reaches, and each hour counts once', async () => {
  const short = diary([]);
  await planAroundDiary(facts([row('a', '6')]), short.read);
  assert.deepEqual(short.asked, ['saw 2026-11-01 31']);

  // Both places are taken for six weeks but on Tuesday 1 December, the day
  // that two readings share: there one place is booked for two hours.
  const long = diary([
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
  ]);
  const page = (await planAroundDiary(
    facts([row('a', '6'), row('b', '6')], {
      from: '2026-12-01',
      resources: [{ recordId: 'saw', label: 'Saw', atOnce: '2', hours: null }],
    }),
    long.read,
  )) as WorkPlanPage;
  assert.deepEqual(
    page.rows[0]!.days[0]!.work.map((w) => [w.recordId, w.seconds / H]),
    [
      ['a', 6],
      ['b', 4],
    ],
  );
  assert.equal(page.lines[1]!.end, '2026-12-14');
  assert.equal(long.asked.length, 2);
});

test('a booking of another machine is that machine’s time, never work done here', async () => {
  const two = facts([row('a', '6')], {
    resources: ['saw', 'press'].map((recordId) => ({
      recordId,
      label: recordId,
      atOnce: null,
      hours: null,
    })),
  });
  const page = (await planAroundDiary(two, () =>
    Promise.resolve({
      down: [],
      spans: [
        {
          resourceId: 'press',
          from: at('2026-11-04T08:00:00Z'),
          until: at('2026-11-04T14:00:00Z'),
          whole: false,
          work: 'a',
        },
      ],
    }),
  )) as WorkPlanPage;
  assert.equal(page.lines[0]!.start, '2026-11-02');
  const press = page.rows.find((r) => r.recordId === 'press')!;
  assert.deepEqual([press.days[2]!.other / H, press.days[2]!.work], [6, []]);
});

test('a refused or cut reading of the diary leaves no plan', async () => {
  for (const reason of ['bookingsHidden', 'tooManyBookings'] as const)
    assert.equal(
      await planAroundDiary(facts([row('a', '6')]), () =>
        Promise.resolve(reason),
      ),
      reason,
    );
});

test('days off typed the wrong way round are still off; other work is one sum', async () => {
  const page = (await planAroundDiary(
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
  )) as WorkPlanPage;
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
