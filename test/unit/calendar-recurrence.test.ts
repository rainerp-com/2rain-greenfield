/**
 * SCHED-1: the shared scheduler's calendar rule (SCHEDULER-SHARED §2.1).
 * Each discriminating test names the claim whose removal reds it
 * (test/evidence/SCHED-1.expected-red.json: C8 fold, C9 gap, C10 day clamp).
 *
 * America/Toronto: clocks skip 02:00-03:00 on 2027-03-14 and repeat
 * 01:00-02:00 on 2027-11-07. Australia/Lord_Howe shifts by half an hour.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CALENDAR_RECURRENCE_MAX_LIMIT,
  calendarRecurrence,
  calendarRecurrencePreview,
  calendarRecurrenceProblem,
  describeCalendarRecurrence,
  parseCalendarRecurrence,
  type CalendarOccurrence,
  type CalendarRecurrenceRule,
  type CalendarVersion,
} from '../../packages/canonical-model/src/calendar-recurrence.js';
import * as canonicalModel from '../../packages/canonical-model/src/index.js';

const DAY_MS = 86_400_000;

function calendar(
  timeZone: string,
  extra: Partial<CalendarVersion> = {},
): CalendarVersion[] {
  return [
    {
      version: 1,
      effectiveFrom: null,
      timeZone,
      businessDayBoundary: '00:00:00',
      weekStart: 1,
      ...extra,
    },
  ];
}
const TORONTO = calendar('America/Toronto');
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

function daily(at: string, start: string): CalendarRecurrenceRule {
  return {
    pattern: { kind: 'weekly', weekdays: EVERY_DAY, everyWeeks: 1 },
    at,
    start,
  };
}

function ok(result: ReturnType<typeof calendarRecurrence>) {
  assert.ok(!('refused' in result), `refused: ${JSON.stringify(result)}`);
  return result;
}

/** Every occurrence through `through`, read in pages the way a worker would. */
function all(
  rule: unknown,
  versions: readonly CalendarVersion[],
  through: string,
  page = CALENDAR_RECURRENCE_MAX_LIMIT,
): CalendarOccurrence[] {
  const out: CalendarOccurrence[] = [];
  let after: string | null = null;
  for (;;) {
    const result = ok(calendarRecurrence(rule, versions, after, through, page));
    out.push(...result.occurrences);
    if (result.occurrences.length < page) return out;
    after = result.occurrences.at(-1)!.key;
  }
}

/** The wall clock of an instant in a zone, read by Intl (not by the module). */
const formats = new Map<string, Intl.DateTimeFormat>();
function wall(instant: string | number, zone: string): string {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formats.set(zone, format);
  }
  const parts = Object.fromEntries(
    format
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

test('C8: the 2027-11-07 fold fires once, keyed by its civil date, at the earlier 01:30 (EDT)', () => {
  const rule = daily('01:30', '2027-11-06');
  // A worker passing every 15 minutes through the night, resuming from the
  // last key it fired: the repeated hour must not fire the day again.
  const fired: CalendarOccurrence[] = [];
  let cursor: string | null = null;
  for (
    let at = Date.parse('2027-11-06T00:00:00Z');
    at <= Date.parse('2027-11-09T00:00:00Z');
    at += 15 * 60_000
  ) {
    const result = calendarRecurrence(
      rule,
      TORONTO,
      cursor,
      new Date(at).toISOString(),
      400,
    );
    if ('refused' in result) {
      fired.push({ key: result.refused, dueAt: '', calendarVersion: 0 });
      break;
    }
    for (const occurrence of result.occurrences) {
      assert.match(
        occurrence.key,
        /^\d{4}-\d{2}-\d{2}$/u,
        'occurrence keys are civil dates, not instants',
      );
      fired.push(occurrence);
      cursor = occurrence.key;
    }
  }
  assert.deepEqual(
    fired.map((occurrence) => occurrence.key),
    ['2027-11-06', '2027-11-07', '2027-11-08'],
    'the fold night fired exactly once per civil date',
  );
  assert.equal(
    fired[1]!.dueAt,
    '2027-11-07T05:30:00.000Z',
    'the repeated 01:30 is the earlier instant (EDT)',
  );
  assert.equal(wall(fired[2]!.dueAt, 'America/Toronto'), '2027-11-08 01:30');
});

test('C9: 2027-03-14 02:30 in the spring gap fires at 03:00 EDT, never before its time', () => {
  const [before, gap, after] = ok(
    calendarRecurrence(
      daily('02:30', '2027-03-13'),
      TORONTO,
      null,
      '2027-03-15T23:59:59Z',
      400,
    ),
  ).occurrences;
  assert.equal(gap!.key, '2027-03-14');
  assert.equal(
    gap!.dueAt,
    '2027-03-14T07:00:00.000Z',
    'a gap time fires at the first valid instant after it (03:00 EDT)',
  );
  assert.equal(wall(gap!.dueAt, 'America/Toronto'), '2027-03-14 03:00');
  assert.equal(wall(before!.dueAt, 'America/Toronto'), '2027-03-13 02:30');
  assert.equal(wall(after!.dueAt, 'America/Toronto'), '2027-03-15 02:30');
});

test('C10: monthly day 31 falls on the last day of shorter months, never skipping or rolling over', () => {
  const rule = {
    pattern: { kind: 'monthly', day: 31, everyMonths: 1 },
    at: '08:00',
    start: '2027-01-01',
    end: { until: '2028-12-31' },
  };
  const keys = all(rule, TORONTO, '2030-01-01T00:00:00Z').map(
    (occurrence) => occurrence.key,
  );
  assert.equal(keys.length, 24, 'one occurrence in every month');
  assert.ok(keys.includes('2027-02-28'), 'February 2027 lands on the 28th');
  assert.ok(keys.includes('2028-02-29'), 'February 2028 lands on the 29th');
  assert.ok(keys.includes('2027-04-30'), 'April lands on the 30th');
  assert.ok(!keys.includes('2027-03-03'), 'never rolls into March');
});

test('a yearly Feb 29 lands on Feb 28 in other years', () => {
  const rule = {
    pattern: { kind: 'monthly', day: 29, everyMonths: 12 },
    at: 'businessDayStart',
    start: '2028-02-29',
  };
  const keys = all(rule, TORONTO, '2032-12-31T00:00:00Z').map(
    (occurrence) => occurrence.key,
  );
  assert.deepEqual(keys, [
    '2028-02-29',
    '2029-02-28',
    '2030-02-28',
    '2031-02-28',
    '2032-02-29',
  ]);
});

test('everyWeeks counts weeks from the start in the calendar week_start (amendment 6)', () => {
  const rule = {
    pattern: { kind: 'weekly', weekdays: [6, 7], everyWeeks: 2 },
    at: '09:00',
    start: '2027-01-02', // a Saturday
  };
  const through = '2027-01-25T00:00:00Z';
  const monday = all(rule, calendar('Etc/UTC', { weekStart: 1 }), through);
  const sunday = all(rule, calendar('Etc/UTC', { weekStart: 7 }), through);
  assert.deepEqual(
    monday.map((occurrence) => occurrence.key),
    ['2027-01-02', '2027-01-03', '2027-01-16', '2027-01-17'],
  );
  assert.deepEqual(
    sunday.map((occurrence) => occurrence.key),
    ['2027-01-02', '2027-01-10', '2027-01-16', '2027-01-24'],
  );
});

test('everyMonths is anchored at the start month and never fires before start', () => {
  const rule = {
    pattern: { kind: 'monthly', day: 10, everyMonths: 3 },
    at: '08:00',
    start: '2027-01-15',
  };
  const keys = all(rule, TORONTO, '2027-12-31T00:00:00Z').map(
    (occurrence) => occurrence.key,
  );
  assert.deepEqual(keys, ['2027-04-10', '2027-07-10', '2027-10-10']);
});

test('count counts the rule’s dates from its start, so resuming after a skipped date never adds one', () => {
  const rule = {
    pattern: { kind: 'monthly', day: 'last', everyMonths: 1 },
    at: '17:00',
    start: '2027-01-01',
    end: { count: 3 },
  };
  const whole = ok(
    calendarRecurrence(rule, TORONTO, null, '2030-01-01T00:00:00Z', 400),
  );
  assert.deepEqual(
    whole.occurrences.map((occurrence) => occurrence.key),
    ['2027-01-31', '2027-02-28', '2027-03-31'],
  );
  assert.equal(whole.next, null, 'the rule has ended');
  // January was skipped (paused): resuming after it still ends in March.
  const resumed = ok(
    calendarRecurrence(
      rule,
      TORONTO,
      '2027-01-31',
      '2030-01-01T00:00:00Z',
      400,
    ),
  );
  assert.deepEqual(
    resumed.occurrences.map((occurrence) => occurrence.key),
    ['2027-02-28', '2027-03-31'],
  );
});

test('until is inclusive and ends the rule', () => {
  const rule = {
    ...daily('08:00', '2027-05-01'),
    end: { until: '2027-05-03' },
  };
  const result = ok(
    calendarRecurrence(rule, TORONTO, null, '2027-06-01T00:00:00Z', 400),
  );
  assert.deepEqual(
    result.occurrences.map((occurrence) => occurrence.key),
    ['2027-05-01', '2027-05-02', '2027-05-03'],
  );
  assert.equal(result.next, null);
});

test('through and limit stop the page and next names the first occurrence not returned', () => {
  const rule = daily('08:00', '2027-05-01');
  const byTime = ok(
    calendarRecurrence(rule, TORONTO, null, '2027-05-02T12:00:00Z', 400),
  );
  assert.deepEqual(
    byTime.occurrences.map((occurrence) => occurrence.key),
    ['2027-05-01', '2027-05-02'],
  );
  assert.deepEqual(byTime.next, {
    key: '2027-05-03',
    dueAt: '2027-05-03T12:00:00.000Z',
  });
  // Exactly at its due instant counts as due.
  const atDue = ok(
    calendarRecurrence(
      rule,
      TORONTO,
      '2027-05-02',
      '2027-05-03T12:00:00Z',
      400,
    ),
  );
  assert.deepEqual(
    atDue.occurrences.map((occurrence) => occurrence.key),
    ['2027-05-03'],
  );
  const byLimit = ok(
    calendarRecurrence(rule, TORONTO, null, '2027-06-01T00:00:00Z', 2),
  );
  assert.equal(byLimit.occurrences.length, 2);
  assert.equal(byLimit.next?.key, '2027-05-03');
});

test('a calendar version change mid-range moves the zone from that version on, and each occurrence names its version', () => {
  const versions: CalendarVersion[] = [
    ...TORONTO,
    {
      version: 2,
      effectiveFrom: '2027-06-02T00:00:00Z',
      timeZone: 'America/Vancouver',
      businessDayBoundary: '06:00',
      weekStart: 1,
    },
  ];
  const occurrences = ok(
    calendarRecurrence(
      daily('08:00', '2027-06-01'),
      versions,
      null,
      '2027-06-03T23:00:00Z',
      400,
    ),
  ).occurrences;
  assert.deepEqual(occurrences, [
    {
      key: '2027-06-01',
      dueAt: '2027-06-01T12:00:00.000Z',
      calendarVersion: 1,
    },
    {
      key: '2027-06-02',
      dueAt: '2027-06-02T15:00:00.000Z',
      calendarVersion: 2,
    },
    {
      key: '2027-06-03',
      dueAt: '2027-06-03T15:00:00.000Z',
      calendarVersion: 2,
    },
  ]);
  const start = ok(
    calendarRecurrence(
      { ...daily('businessDayStart', '2027-06-03') },
      versions,
      null,
      '2027-06-03T23:00:00Z',
      400,
    ),
  ).occurrences;
  assert.equal(start[0]!.dueAt, '2027-06-03T13:00:00.000Z', '06:00 PDT');
});

test('refusals: a bad rule, cursor, instant or limit; no calendar; an unknown zone', () => {
  const rule = daily('08:00', '2027-05-01');
  const through = '2027-06-01T00:00:00Z';
  const cases: [
    unknown,
    CalendarVersion[],
    string | null,
    string,
    number,
    string,
  ][] = [
    [{ ...rule, at: '8am' }, TORONTO, null, through, 10, 'recurrence.invalid'],
    [
      { ...rule, pattern: { kind: 'daily' } },
      TORONTO,
      null,
      through,
      10,
      'recurrence.invalid',
    ],
    [{ ...rule, extra: 1 }, TORONTO, null, through, 10, 'recurrence.invalid'],
    [
      { ...rule, end: { until: '2027-04-30' } },
      TORONTO,
      null,
      through,
      10,
      'recurrence.invalid',
    ],
    [rule, TORONTO, '2027-02-30', through, 10, 'recurrence.invalid'],
    [rule, TORONTO, null, '2027-06-01', 10, 'recurrence.invalid'],
    [rule, TORONTO, null, through, 0, 'recurrence.invalid'],
    [rule, TORONTO, null, through, 401, 'recurrence.invalid'],
    [rule, [], null, through, 10, 'calendar.undeclared'],
    [
      rule,
      [{ ...TORONTO[0]!, effectiveFrom: '2027-05-10T00:00:00Z' }],
      null,
      through,
      10,
      'calendar.undeclared',
    ],
    [rule, calendar('Mars/Olympus'), null, through, 10, 'calendar.zoneUnknown'],
  ];
  for (const [input, versions, after, until, limit, refused] of cases)
    assert.deepEqual(
      calendarRecurrence(input, versions, after, until, limit),
      { refused },
      JSON.stringify(input),
    );
  assert.equal(
    parseCalendarRecurrence({
      ...rule,
      pattern: { kind: 'weekly', weekdays: [3, 1], everyWeeks: 1 },
    }),
    null,
    'weekdays are stored sorted without repeats',
  );
});

test('the same inputs give the same output (no clock, no state)', () => {
  const rule = {
    pattern: { kind: 'weekly', weekdays: [1, 4], everyWeeks: 3 },
    at: '02:30',
    start: '2026-01-01',
  };
  const first = JSON.stringify(all(rule, TORONTO, '2030-12-31T00:00:00Z'));
  const second = JSON.stringify(all(rule, TORONTO, '2030-12-31T00:00:00Z', 7));
  assert.equal(first, second, 'paging does not change the occurrences');
  const source = readFileSync(
    'packages/canonical-model/src/calendar-recurrence.ts',
    'utf8',
  );
  assert.doesNotMatch(source, /Date\.now|new Date\(\)|performance\.now/u);
});

// ---------------------------------------------------------------------------
// Property tests: 2026-2030, four zones, against an oracle built from Intl.
// ---------------------------------------------------------------------------

const ZONES = [
  'Etc/UTC',
  'America/Toronto',
  'America/Vancouver',
  'Australia/Lord_Howe',
];
const TIMES = [
  '00:00',
  '01:30',
  '01:45',
  '02:15',
  '02:30',
  '08:00',
  '23:45',
  'businessDayStart',
];
const SHAPES = [
  { kind: 'weekly', weekdays: EVERY_DAY, everyWeeks: 1 },
  { kind: 'weekly', weekdays: [1, 3, 5], everyWeeks: 2 },
  { kind: 'weekly', weekdays: [7], everyWeeks: 4 },
  { kind: 'monthly', day: 31, everyMonths: 1 },
  { kind: 'monthly', day: 'last', everyMonths: 3 },
  { kind: 'monthly', day: 29, everyMonths: 12 },
  { kind: 'monthly', day: 15, everyMonths: 6 },
] as const;

function dayNumber(key: string): number {
  return Date.parse(`${key}T00:00:00Z`) / DAY_MS;
}
function keyOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Whether the rule's pattern takes this civil day, by brute force. */
function oracleMatches(
  shape: (typeof SHAPES)[number],
  start: number,
  day: number,
): boolean {
  const date = new Date(day * DAY_MS);
  if (shape.kind === 'weekly') {
    const iso = ((date.getUTCDay() + 6) % 7) + 1;
    const monday = (d: number) =>
      d - ((new Date(d * DAY_MS).getUTCDay() + 6) % 7);
    const weeks = (monday(day) - monday(start)) / 7;
    return (
      day >= start &&
      weeks % shape.everyWeeks === 0 &&
      (shape.weekdays as readonly number[]).includes(iso)
    );
  }
  const startDate = new Date(start * DAY_MS);
  const months =
    (date.getUTCFullYear() - startDate.getUTCFullYear()) * 12 +
    date.getUTCMonth() -
    startDate.getUTCMonth();
  const last = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const wanted = shape.day === 'last' ? last : Math.min(shape.day, last);
  return (
    day >= start &&
    months % shape.everyMonths === 0 &&
    date.getUTCDate() === wanted
  );
}

test('property: 2026-2030 in four zones, every matching civil day once, in order, at its wall time', () => {
  const start = '2026-01-01';
  const through = '2031-01-02T00:00:00Z';
  const startDay = dayNumber(start);
  const lastDay = dayNumber('2030-12-31');
  let checked = 0;
  for (const zone of ZONES)
    for (const shape of SHAPES)
      for (const at of shape.kind === 'weekly' && shape.everyWeeks === 1
        ? TIMES
        : ['08:00', 'businessDayStart']) {
        const versions = calendar(zone, { businessDayBoundary: '02:00:00' });
        const rule = { pattern: shape, at, start };
        const occurrences = all(rule, versions, through).filter(
          (occurrence) => occurrence.key <= '2030-12-31',
        );
        const expected: string[] = [];
        for (let day = startDay; day <= lastDay; day += 1)
          if (oracleMatches(shape, startDay, day)) expected.push(keyOf(day));
        const label = `${zone} ${JSON.stringify(shape)} ${at}`;
        assert.deepEqual(
          occurrences.map((occurrence) => occurrence.key),
          expected,
          `${label}: exactly the matching civil days, ascending`,
        );
        const wanted = at === 'businessDayStart' ? '02:00' : at;
        for (const occurrence of occurrences) {
          const due = Date.parse(occurrence.dueAt);
          const shown = wall(due, zone);
          if (shown !== `${occurrence.key} ${wanted}`) {
            // Only a gap may move it: the wall time does not exist that day,
            // so it fires at the transition, which is later on the same day.
            assert.ok(
              shown.startsWith(occurrence.key) &&
                shown > `${occurrence.key} ${wanted}` &&
                wall(due - 1, zone) < `${occurrence.key} ${wanted}`,
              `${label} ${occurrence.key}: ${shown} is the first instant after a gap`,
            );
          }
          // A repeated wall time is the earlier instant.
          for (const back of [30, 60])
            assert.notEqual(
              wall(due - back * 60_000, zone),
              shown,
              `${label} ${occurrence.key}: the earlier of two ${shown}`,
            );
          checked += 1;
        }
      }
  assert.ok(checked > 10_000, `checked ${checked} occurrences`);
});

test('words: the rule in a line, the preview and the refusal sentences', () => {
  const weekly = {
    pattern: { kind: 'weekly', weekdays: [1], everyWeeks: 1 },
    at: '08:00',
    start: '2026-01-01',
  };
  assert.equal(
    calendarRecurrencePreview(weekly, TORONTO, '2026-12-11T04:04:00Z'),
    'Next: Mon 14 Dec 08:00, Mon 21 Dec 08:00, Mon 28 Dec 08:00',
  );
  assert.equal(
    calendarRecurrencePreview(weekly, TORONTO, '2026-12-25T04:04:00Z'),
    'Next: Mon 28 Dec 08:00, Mon 4 Jan 2027 08:00, Mon 11 Jan 2027 08:00',
  );
  assert.equal(
    calendarRecurrencePreview(
      { ...weekly, end: { until: '2026-06-30' } },
      TORONTO,
      '2026-12-11T04:04:00Z',
    ),
    'No more runs.',
  );
  assert.equal(
    calendarRecurrencePreview(weekly, [], '2026-12-11T04:04:00Z'),
    "Set your company's time zone before scheduling.",
  );
  assert.equal(
    describeCalendarRecurrence({
      pattern: { kind: 'monthly', day: 31, everyMonths: 3 },
      at: 'businessDayStart',
      start: '2027-01-31',
      end: { count: 4 },
    }),
    'Every 3 months on the 31st (the last day in shorter months) at the start of the business day from 2027-01-31, 4 times',
  );
  assert.equal(
    describeCalendarRecurrence({
      pattern: { kind: 'weekly', weekdays: [1, 4], everyWeeks: 2 },
      at: '07:00',
      start: '2027-01-04',
      end: { until: '2027-06-30' },
    }),
    'Every 2 weeks on Mon, Thu at 07:00 from 2027-01-04 until 2027-06-30',
  );
  assert.equal(calendarRecurrenceProblem(weekly), null);
  assert.equal(
    calendarRecurrenceProblem({
      ...weekly,
      pattern: { kind: 'weekly', weekdays: [], everyWeeks: 1 },
    }),
    'Pick at least one day.',
  );
  assert.equal(
    calendarRecurrenceProblem({ ...weekly, pattern: { kind: 'hourly' } }),
    'A schedule runs at most once a day.',
  );
  assert.equal(
    calendarRecurrenceProblem({ ...weekly, at: ['08:00', '17:00'] }),
    'A schedule runs at most once a day.',
  );
});

test('nothing running reads the rule yet: no production source outside canonical-model imports it', () => {
  // SCHED-1 adds a pure function only. Existing companies see no change
  // because no runtime, provider, API or web source calls it; SCHED-2a is
  // the first caller, and scheduled work stays off outside the local demo.
  const names = [
    'calendar-recurrence',
    'calendarRecurrence',
    'CalendarRecurrenceRuleSchema',
  ];
  const offenders = globSync('{packages,apps}/*/src/**/*.{ts,tsx,mts,mjs,js}')
    .filter((path) => !path.startsWith('packages/canonical-model/src/'))
    .filter((path) => {
      const text = readFileSync(path, 'utf8');
      return names.some((name) => text.includes(name));
    });
  assert.deepEqual(offenders, []);
  assert.equal(typeof canonicalModel.calendarRecurrence, 'function');
});
