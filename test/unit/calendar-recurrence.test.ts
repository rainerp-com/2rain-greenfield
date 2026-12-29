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
      calendarId: 'default',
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

/**
 * Finding 1: 0073 numbers versions per calendar, so the tenant default's v1 and
 * a company override's v1 arrive in one list. The override takes effect in
 * March 2027 in Vancouver, with a Sunday week start.
 */
const OVERRIDE_V1: CalendarVersion = {
  calendarId: 'override',
  version: 1,
  effectiveFrom: '2027-03-01T08:00:00Z',
  timeZone: 'America/Vancouver',
  businessDayBoundary: '00:00',
  weekStart: 7,
};
const DEFAULT_AND_OVERRIDE: CalendarVersion[] = [...TORONTO, OVERRIDE_V1];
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
      fired.push({
        key: result.refused,
        dueAt: '',
        calendarId: '',
        calendarVersion: 0,
      });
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
  // Finding 1: a company override saved for March, numbered v1 like the
  // default, must not move January's weeks. Parity is the default's
  // (Monday weeks, governing the start), with or without the override.
  const sundays = {
    pattern: { kind: 'weekly', weekdays: [7], everyWeeks: 2 },
    at: '09:00',
    start: '2027-01-02',
  };
  const alone = all(sundays, TORONTO, '2027-02-05T00:00:00Z');
  const withOverride = all(
    sundays,
    DEFAULT_AND_OVERRIDE,
    '2027-02-05T00:00:00Z',
  );
  assert.deepEqual(
    alone.map((occurrence) => occurrence.key),
    ['2027-01-03', '2027-01-17', '2027-01-31'],
  );
  assert.deepEqual(
    withOverride.map((occurrence) => occurrence.key),
    ['2027-01-03', '2027-01-17', '2027-01-31'],
    'a future override numbered v1 never shifts the running parity',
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
      calendarId: 'default',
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
      calendarId: 'default',
      calendarVersion: 1,
    },
    {
      key: '2027-06-02',
      dueAt: '2027-06-02T15:00:00.000Z',
      calendarId: 'default',
      calendarVersion: 2,
    },
    {
      key: '2027-06-03',
      dueAt: '2027-06-03T15:00:00.000Z',
      calendarId: 'default',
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
  // Finding 1 (c): default v1 and override v1 are told apart by calendarId.
  const across = ok(
    calendarRecurrence(
      daily('08:00', '2027-02-28'),
      DEFAULT_AND_OVERRIDE,
      null,
      '2027-03-02T23:00:00Z',
      400,
    ),
  ).occurrences;
  assert.deepEqual(
    across.map((occurrence) => [
      occurrence.key,
      wall(
        occurrence.dueAt,
        occurrence.calendarId === 'override'
          ? 'America/Vancouver'
          : 'America/Toronto',
      ),
      occurrence.calendarId,
      occurrence.calendarVersion,
    ]),
    [
      ['2027-02-28', '2027-02-28 08:00', 'default', 1],
      ['2027-03-01', '2027-03-01 08:00', 'override', 1],
      ['2027-03-02', '2027-03-02 08:00', 'override', 1],
    ],
    'each occurrence names its governing (calendarId, version)',
  );
});

test('F1: a repeated (calendarId, version) is refused; the same number in two calendars is not', () => {
  const rule = daily('08:00', '2027-01-01');
  assert.deepEqual(
    calendarRecurrence(
      rule,
      [...TORONTO, { ...OVERRIDE_V1, calendarId: 'default' }],
      null,
      '2027-01-02T00:00:00Z',
      10,
    ),
    { refused: 'calendar.invalid' },
    'a calendar version is identified by (calendarId, version)',
  );
  assert.ok(
    !(
      'refused' in
      calendarRecurrence(
        rule,
        DEFAULT_AND_OVERRIDE,
        null,
        '2027-01-02T00:00:00Z',
        10,
      )
    ),
  );
});

test('F3: calendar rows read from PostgreSQL are accepted; a malformed row is calendar.invalid, never calendar.undeclared', () => {
  const rule = daily('businessDayStart', '2027-01-04');
  const through = '2027-01-05T00:00:00Z';
  const fractional = calendarRecurrence(
    rule,
    calendar('Etc/UTC', { businessDayBoundary: '06:00:00.5' }),
    null,
    through,
    10,
  );
  assert.equal(
    'refused' in fractional
      ? fractional.refused
      : fractional.occurrences[0]?.dueAt,
    '2027-01-04T06:00:00.500Z',
    'a fractional time boundary (0073 column type time) is accepted',
  );
  assert.equal(
    ok(
      calendarRecurrence(
        rule,
        calendar('Etc/UTC', { businessDayBoundary: '06:00:00.123456' }),
        null,
        through,
        10,
      ),
    ).occurrences[0]?.dueAt,
    '2027-01-04T06:00:00.123Z',
  );
  for (const malformed of [
    { effectiveFrom: '2027-01-01 00:00:00+00' },
    { effectiveFrom: '2027-02-30T00:00:00Z' },
    { effectiveFrom: new Date('2026-01-01T00:00:00Z') as unknown as string },
    { businessDayBoundary: '24:00' },
    { weekStart: 0 },
    { version: 0 },
    { calendarId: '' },
  ])
    assert.deepEqual(
      calendarRecurrence(
        rule,
        calendar('Etc/UTC', malformed),
        null,
        through,
        10,
      ),
      { refused: 'calendar.invalid' },
      `a malformed calendar row is calendar.invalid: ${JSON.stringify(malformed)}`,
    );
  assert.deepEqual(
    calendarRecurrence(rule, [], null, through, 10),
    { refused: 'calendar.undeclared' },
    'no calendar at all is still undeclared',
  );
});

test('F7: the caller cuts the tenant default at the override (0073 business_calendar_at); the list is taken as given', () => {
  // Default v2 (2027-01-01, Toronto) after the override's first version
  // (2026-06-01, Vancouver): 0073 gives February 2027 to the override.
  const defaultV2: CalendarVersion = {
    ...TORONTO[0]!,
    version: 2,
    effectiveFrom: '2027-01-01T05:00:00Z',
  };
  const override: CalendarVersion = {
    ...OVERRIDE_V1,
    effectiveFrom: '2026-06-01T07:00:00Z',
  };
  const rule = daily('08:00', '2027-02-10');
  const through = '2027-02-10T23:00:00Z';
  // Cut as 0073 does: the default's versions before the override's first.
  const cut = ok(
    calendarRecurrence(rule, [TORONTO[0]!, override], null, through, 10),
  ).occurrences[0]!;
  assert.deepEqual(
    [cut.calendarId, wall(cut.dueAt, 'America/Vancouver')],
    ['override', '2027-02-10 08:00'],
    'the cut list resolves February 2027 as 0073 does: the override, 08:00 Vancouver',
  );
  // Uncut, the default's later version governs: the function does no cut.
  const uncut = ok(
    calendarRecurrence(
      rule,
      [TORONTO[0]!, defaultV2, override],
      null,
      through,
      10,
    ),
  ).occurrences[0]!;
  assert.deepEqual([uncut.calendarId, uncut.calendarVersion], ['default', 2]);
  const source = readFileSync(
    'packages/canonical-model/src/calendar-recurrence.ts',
    'utf8',
  );
  assert.match(
    source,
    /THE CALLER CUTS THE LIST \(0073 `business_calendar_at`\)/u,
    'the CalendarVersion contract states the caller’s cut',
  );
});

test('F5: monthly rules read years 0001-0099 as themselves, never as 1900-1999', () => {
  const keys = ok(
    calendarRecurrence(
      {
        pattern: { kind: 'monthly', day: 1, everyMonths: 1 },
        at: '08:00',
        start: '0050-01-01',
      },
      calendar('Etc/UTC'),
      null,
      '0050-03-02T00:00:00Z',
      10,
    ),
  ).occurrences.map((occurrence) => occurrence.key);
  assert.deepEqual(
    keys,
    ['0050-01-01', '0050-02-01', '0050-03-01'],
    'a monthly rule in year 50 stays in year 50',
  );
});

test('F6: an impossible through instant is refused', () => {
  assert.deepEqual(
    calendarRecurrence(
      daily('08:00', '2027-01-01'),
      TORONTO,
      null,
      '2027-02-30T00:00:00Z',
      10,
    ),
    { refused: 'recurrence.invalid' },
    'through 2027-02-30 is not rolled into March',
  );
  assert.deepEqual(
    calendarRecurrence(
      daily('08:00', '2027-01-01'),
      TORONTO,
      null,
      '2027-01-02T24:00:00Z',
      10,
    ),
    { refused: 'recurrence.invalid' },
  );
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
  // The last working day, and the last Friday.
  { kind: 'monthly', day: { lastOf: [1, 2, 3, 4, 5] }, everyMonths: 1 },
  { kind: 'monthly', day: { lastOf: [5] }, everyMonths: 2 },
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
  const isoOf = (one: number) =>
    ((new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), one),
    ).getUTCDay() +
      6) %
      7) +
    1;
  const { day: asked } = shape;
  const wanted =
    typeof asked === 'object'
      ? Array.from({ length: last }, (_, at) => last - at).find((one) =>
          (asked.lastOf as readonly number[]).includes(isoOf(one)),
        )
      : asked === 'last'
        ? last
        : Math.min(asked, last);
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
  // Finding 1 (b): default v1 and override v1 together; before March the
  // preview shows the default's 08:00 Toronto, the hour the worker fires.
  assert.equal(
    calendarRecurrencePreview(
      daily('08:00', '2027-01-01'),
      DEFAULT_AND_OVERRIDE,
      '2027-02-25T20:00:00Z',
    ),
    'Next: Fri 26 Feb 08:00, Sat 27 Feb 08:00, Sun 28 Feb 08:00',
    'the preview shows the governing version’s wall time',
  );
  assert.equal(
    calendarRecurrencePreview(
      weekly,
      [{ ...TORONTO[0]!, weekStart: 9 }],
      '2026-12-11T04:04:00Z',
    ),
    "Check your company's calendar settings before scheduling.",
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

test('F4: the preview refuses exactly when calendarRecurrence would: a day before every version', () => {
  const versions = calendar('America/Vancouver', {
    effectiveFrom: '2026-06-01T00:00:00Z',
  });
  const rule = daily('08:00', '2026-05-30');
  assert.deepEqual(
    calendarRecurrence(rule, versions, null, '2026-06-10T00:00:00Z', 10),
    { refused: 'calendar.undeclared' },
  );
  for (const now of ['2026-05-29T12:00:00Z', '2026-06-05T12:00:00Z'])
    assert.equal(
      calendarRecurrencePreview(rule, versions, now),
      "Set your company's time zone before scheduling.",
      `the preview promises no runs the worker refuses (now ${now})`,
    );
  // From the first declared day on, both agree on the runs.
  assert.equal(
    calendarRecurrencePreview(
      daily('08:00', '2026-06-01'),
      versions,
      '2026-06-05T12:00:00Z',
    ),
    'Next: Fri 5 Jun 08:00, Sat 6 Jun 08:00, Sun 7 Jun 08:00',
  );
});

test('F6: the preview count is clamped to 1-10', () => {
  const rule = daily('08:00', '2027-01-01');
  const preview = (count: number) =>
    calendarRecurrencePreview(rule, TORONTO, '2027-01-01T00:00:00Z', count);
  assert.equal(
    preview(0),
    'Next: Fri 1 Jan 2027 08:00',
    'count 0 shows one run, never "No more runs."',
  );
  assert.equal(preview(-5), 'Next: Fri 1 Jan 2027 08:00');
  assert.equal(preview(50).split(', ').length, 10, 'count above 10 shows ten');
  assert.equal(preview(Number.NaN).split(', ').length, 3);
});

test('import guard: a namespace import of the package is an import', () => {
  for (const importing of [
    "import * as model from '@north-star/canonical-model';",
    "export * as model from '@north-star/canonical-model';",
    "import type * as model from '@north-star/canonical-model';",
  ])
    assert.equal(importsCalendarRecurrence(importing), true, importing);
  assert.equal(
    importsCalendarRecurrence("import * as p from 'node:path';"),
    false,
    'a namespace import of another module is not one',
  );
});

test('import guard: a default plus named import of the package is an import', () => {
  for (const importing of [
    "import model, { Money } from '@north-star/canonical-model';",
    "import model, * as all from '@north-star/canonical-model';",
  ])
    assert.equal(importsCalendarRecurrence(importing), true, importing);
});

test('import guard: require() of the module or the package is an import', () => {
  for (const importing of [
    "const m = require('@north-star/canonical-model');",
    "const { calendarRecurrence } = require('../../canonical-model/src/calendar-recurrence.js');",
  ])
    assert.equal(importsCalendarRecurrence(importing), true, importing);
  assert.equal(
    importsCalendarRecurrence("const fs = require('node:fs');"),
    false,
    'require() of another module is not one',
  );
});

test('import guard: a type-only import of CalendarVersion is allowed, any other use is not', () => {
  for (const allowed of [
    "import type { CalendarVersion } from '@north-star/canonical-model';",
    "import { type CalendarVersion } from '@north-star/canonical-model';",
    "import type { CalendarVersion } from '../../canonical-model/src/calendar-recurrence.js';",
  ])
    assert.equal(importsCalendarRecurrence(allowed), false, allowed);
  for (const refused of [
    "import { CalendarVersion } from '@north-star/canonical-model';",
    "import type { CalendarVersion, CalendarRecurrenceRule } from '@north-star/canonical-model';",
    "import { type CalendarVersion, calendarRecurrence } from '@north-star/canonical-model';",
  ])
    assert.equal(importsCalendarRecurrence(refused), true, refused);
});

test('three sources outside canonical-model read the rule: the daily run that prepares bills, and the clocks of a workflow', () => {
  // REPEAT-BILL-1 was the first caller, JOURNAL-READY-1 the second. Existing companies see no change: only
  // the local demo may start its run (test/unit/daily-work.test.ts, off 1).
  // Finding 2: an import is matched, not text, so SCHED-2a's parameter named
  // calendarRecurrence and its comments do not red this.
  assert.equal(
    importsCalendarRecurrence(
      [
        '/** TypeScript computes keys through `calendarRecurrence` (SCHED-1). */',
        'export function scheduleRecurrenceFrom<Instant>(',
        '  calendarRecurrence: CalendarRecurrenceSignature<Instant>,',
        ') { return calendarRecurrence; }',
      ].join('\n'),
    ),
    false,
    'a parameter named calendarRecurrence is not an import',
  );
  for (const importing of [
    "import { calendarRecurrence } from '@north-star/canonical-model';",
    "import {\n  type CalendarVersion,\n  calendarRecurrencePreview as preview,\n} from '@north-star/canonical-model';",
    "import { parseCalendarRecurrence } from '../../canonical-model/src/calendar-recurrence.js';",
    "export * from '@north-star/canonical-model/src/calendar-recurrence';",
    "const m = await import('../calendar-recurrence.js');",
  ])
    assert.equal(importsCalendarRecurrence(importing), true, importing);
  const offenders = globSync('{packages,apps}/*/src/**/*.{ts,tsx,mts,mjs,js}')
    .filter((path) => !path.startsWith('packages/canonical-model/src/'))
    .filter((path) => importsCalendarRecurrence(readFileSync(path, 'utf8')));
  assert.deepEqual(offenders, [
    'packages/postgres-provider/src/daily-items.ts',
    'packages/postgres-provider/src/workflow-clock-acts.ts',
    'packages/postgres-provider/src/workflow-clocks.ts',
  ]);
  assert.equal(typeof canonicalModel.calendarRecurrence, 'function');
});

/** The calendar-recurrence module's exported names (value and type). */
const MODULE_NAMES = new Set(
  Array.from(
    readFileSync(
      'packages/canonical-model/src/calendar-recurrence.ts',
      'utf8',
    ).matchAll(/^export (?:const|function|type|interface) (\w+)/gmu),
    (match) => match[1]!,
  ),
);

/** Names a caller may import as a type only: the contract SCHED-2a's adapter fills. */
const TYPE_ONLY_NAMES = new Set(['CalendarVersion']);

/**
 * Whether a source imports the calendar-recurrence module: an import, export-from,
 * dynamic import or require() of its path, or an import of the whole canonical-model
 * package (namespace, default, default plus named, require()) or of one of the
 * module's exports from it. A type-only import of CalendarVersion is allowed.
 * Text that merely mentions a name is not an import.
 */
function importsCalendarRecurrence(source: string): boolean {
  const text = source
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\/\/[^\n]*/gu, '');
  const FORMS =
    /\b(?:import|export)\s+(type\s+)?([\w\s,{}*$]*?)\s*\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/gu;
  const isModulePath = (specifier: string): boolean =>
    /(?:^|\/)calendar-recurrence(?:\.[cm]?[jt]s)?$/u.test(specifier);
  for (const match of text.matchAll(FORMS)) {
    const [
      ,
      typeKeyword,
      clause,
      fromSpecifier,
      dynamicSpecifier,
      requireSpecifier,
    ] = match;
    if (dynamicSpecifier !== undefined && isModulePath(dynamicSpecifier))
      return true;
    if (requireSpecifier !== undefined)
      if (
        isModulePath(requireSpecifier) ||
        requireSpecifier === '@north-star/canonical-model'
      )
        return true;
    if (fromSpecifier === undefined) continue;
    const fromPath = isModulePath(fromSpecifier);
    if (!fromPath && fromSpecifier !== '@north-star/canonical-model') continue;
    const braces = /\{([^}]*)\}/u.exec(clause!);
    // Anything outside the braces is a namespace or a default: the whole module.
    const outside = clause!.replace(/\{[^}]*\}/u, '').replace(/[\s,]/gu, '');
    if (outside.startsWith('*')) return true; // namespace
    if (/^[\w$]/u.test(outside)) return true; // default, alone or with named
    const names = (braces?.[1] ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '')
      .map((part) => ({
        name: part.replace(/^type\s+/u, '').split(/\s+as\s+/u)[0]!,
        typeOnly: typeKeyword !== undefined || /^type\s/u.test(part),
      }));
    const allowed = ({ name, typeOnly }: (typeof names)[number]): boolean =>
      typeOnly && TYPE_ONLY_NAMES.has(name);
    if (fromPath && !(names.length > 0 && names.every(allowed))) return true;
    if (names.some((n) => MODULE_NAMES.has(n.name) && !allowed(n))) return true;
  }
  return false;
}
