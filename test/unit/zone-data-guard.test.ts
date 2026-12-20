/**
 * TIME-ZONE-DATA-1. British Columbia stays on UTC-7 (IANA 2026b) and Alberta
 * on UTC-6 (2026c) after 2026-11-01. The pinned Node 22.22.2 carries 2025c and
 * reads the vendored 2026f ICU files when ICU_TIMEZONE_FILES_DIR names
 * zone-data/icu (CI sets it). These tests fail when this process's data is
 * older than the recorded release, and pin the instants the product computes
 * for Edmonton and Vancouver in January 2027, a schedule across 2026-11-01 and
 * the time clock over midnight; America/Toronto still changes its clocks.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import {
  ObservabilityMetrics,
  StructuredLogger,
} from '../../packages/observability/src/index.js';
import {
  calendarRecurrence,
  type CalendarVersion,
} from '../../packages/canonical-model/src/calendar-recurrence.js';
import {
  formatRecordZone,
  resolveTypedEntry,
} from '../../packages/canonical-model/src/date-time-field.js';
import {
  ZONE_DATA_FLOOR,
  ZONE_DATA_PROBES,
  ZONE_DATA_RELEASE,
  assertZoneDataCurrent,
  nodeZoneDataProblem,
  postgresZoneDataProblem,
} from '../../packages/postgres-provider/src/zone-data-guard.js';
import {
  dateTimeFromForm,
  displayInstant,
} from '../../apps/web/src/date-time-field.js';
import { wallDay, wallTime } from '../../apps/web/src/time-clock.js';
import { createHealthServer } from '../../apps/web/observability/health-server.js';

test('the vendored ICU zone files are the hash-listed release', () => {
  const sums = readFileSync('zone-data/icu/SHA256SUMS', 'utf8')
    .trim()
    .split('\n')
    .map((line) => line.split(/\s+/u) as [string, string]);
  assert.deepEqual(
    sums.map(([, name]) => name).sort(),
    readdirSync('zone-data/icu')
      .filter((name) => name.endsWith('.res'))
      .sort(),
  );
  for (const [sum, name] of sums)
    assert.equal(
      createHash('sha256')
        .update(readFileSync(`zone-data/icu/${name}`))
        .digest('hex'),
      sum,
      `zone-data/icu/${name} differs from SHA256SUMS`,
    );
  assert.match(
    readFileSync('zone-data/README.md', 'utf8'),
    new RegExp(`\\*\\*${ZONE_DATA_RELEASE}\\*\\*`, 'u'),
  );
});

test('this Node carries zone data no older than the recorded release', () => {
  const version = process.versions.tz;
  assert.ok(
    version !== undefined && version >= ZONE_DATA_RELEASE,
    `Node ${process.version} carries zone data ${String(version)}, older than the recorded ${ZONE_DATA_RELEASE}: set ICU_TIMEZONE_FILES_DIR to zone-data/icu (zone-data/README.md)`,
  );
  assert.ok(ZONE_DATA_FLOOR <= ZONE_DATA_RELEASE);
  assert.equal(nodeZoneDataProblem(), null);
});

test('2025c-shaped data is refused with one plain operator sentence', async () => {
  // 2025c: Edmonton falls back to UTC-7 and Vancouver to UTC-8 on 2026-11-01.
  const old = (zone: string, ms: number) =>
    ms >= Date.parse('2026-11-01T09:00:00Z') &&
    ms < Date.parse('2027-03-14T09:00:00Z')
      ? zone === 'America/Edmonton'
        ? -25_200
        : zone === 'America/Vancouver'
          ? -28_800
          : ZONE_DATA_PROBES.find(
              (p) => p.zone === zone && Date.parse(p.at) === ms,
            )!.offsetMinutes * 60
      : ZONE_DATA_PROBES.find(
          (p) => p.zone === zone && Date.parse(p.at) === ms,
        )!.offsetMinutes * 60;
  assert.equal(
    nodeZoneDataProblem('2025c', old),
    `Time-zone data is out of date: Node ${process.version} (zone data 2025c) gives America/Edmonton UTC-07:00 at 2026-12-15T12:00:00.000Z where IANA 2026c and later give UTC-06:00, so times typed there would be stored an hour off. Start Node with ICU_TIMEZONE_FILES_DIR set to the repository directory zone-data/icu and run the pinned PostgreSQL image (zone-data/README.md).`,
  );
  // Right offsets but an older version label is still refused.
  assert.match(
    nodeZoneDataProblem(
      '2026a',
      (zone, ms) =>
        ZONE_DATA_PROBES.find(
          (p) => p.zone === zone && Date.parse(p.at) === ms,
        )!.offsetMinutes * 60,
    )!,
    /older than IANA 2026c/u,
  );
  // PostgreSQL answering with the 2026b image's Edmonton rule.
  const rows = ZONE_DATA_PROBES.map((p) => ({
    offset_minutes:
      p.zone === 'America/Edmonton' && p.at.startsWith('2026-12')
        ? -420
        : p.offsetMinutes,
  }));
  const stale = { query: async () => ({ rows }) } as never;
  const problem = await postgresZoneDataProblem(stale);
  assert.ok(problem, 'PostgreSQL data with the 2026b Edmonton rule passed');
  assert.match(
    problem,
    /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00 at 2026-12-15T12:00:00.000Z/u,
  );
  await assert.rejects(assertZoneDataCurrent(stale), {
    name: 'ZoneDataOutOfDate',
  });
  const current = {
    query: async () => ({
      rows: ZONE_DATA_PROBES.map((p) => ({ offset_minutes: p.offsetMinutes })),
    }),
  } as never;
  assert.equal(await postgresZoneDataProblem(current), null);
});

test('a booking typed in January 2027 resolves to the current offsets and reads back unchanged', () => {
  const cases = [
    // [zone, typed, instant, offsetSeconds, record-zone text]
    [
      'America/Edmonton',
      '2027-01-15T10:00',
      '2027-01-15T16:00:00.000Z',
      -21_600,
      'January 15, 2027, 10:00 UTC−06:00 America/Edmonton',
    ],
    [
      'America/Vancouver',
      '2027-01-15T10:00',
      '2027-01-15T17:00:00.000Z',
      -25_200,
      'January 15, 2027, 10:00 UTC−07:00 America/Vancouver',
    ],
    // Control: Toronto still falls back (EST in January, EDT in July).
    [
      'America/Toronto',
      '2027-01-15T10:00',
      '2027-01-15T15:00:00.000Z',
      -18_000,
      'January 15, 2027, 10:00 UTC−05:00 America/Toronto',
    ],
    [
      'America/Toronto',
      '2027-07-15T10:00',
      '2027-07-15T14:00:00.000Z',
      -14_400,
      'July 15, 2027, 10:00 UTC−04:00 America/Toronto',
    ],
  ] as const;
  for (const [zone, typed, instant, offsetSeconds, text] of cases) {
    // The page posts the typed civil text; it converts nothing itself.
    const posted = dateTimeFromForm('when', { when: typed, 'when:zone': zone });
    if (posted.kind !== 'set') throw new Error('the form posted nothing');
    assert.deepEqual(posted.value, {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: typed,
      zone,
    });
    const resolved = resolveTypedEntry(String(posted.value.civil), zone);
    assert.deepEqual(resolved, {
      status: 'resolved',
      civil: `${typed}:00.000`,
      instant,
      offsetSeconds,
    });
    assert.equal(
      formatRecordZone({
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${typed}:00.000`,
        zone,
        offsetSeconds,
        instant,
        tzdbVersion: ZONE_DATA_RELEASE,
      } as never),
      text,
    );
    // The rendered page shows the same wall time, and names no abbreviation.
    assert.match(displayInstant(instant, zone), / 10:00\s?AM$/u);
  }
});

test('a daily 09:00 schedule across 2026-11-01 runs once a day at 09:00 local', () => {
  const calendar = (timeZone: string): CalendarVersion[] => [
    {
      calendarId: 'default',
      version: 1,
      effectiveFrom: null,
      timeZone,
      businessDayBoundary: '00:00:00',
      weekStart: 1,
    },
  ];
  const rule = {
    pattern: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5, 6, 7], everyWeeks: 1 },
    at: '09:00',
    start: '2026-10-30',
  };
  const due = (zone: string) => {
    const result = calendarRecurrence(
      rule,
      calendar(zone),
      null,
      '2026-11-03T23:59:59Z',
      400,
    );
    assert.ok(!('refused' in result));
    return result.occurrences.map((o) => [o.key, o.dueAt]);
  };
  // Edmonton stays on UTC-6: every 09:00 is 15:00Z (2025c gave 16:00Z from
  // November 2), one occurrence per civil day, none repeated or skipped.
  assert.deepEqual(due('America/Edmonton'), [
    ['2026-10-30', '2026-10-30T15:00:00.000Z'],
    ['2026-10-31', '2026-10-31T15:00:00.000Z'],
    ['2026-11-01', '2026-11-01T15:00:00.000Z'],
    ['2026-11-02', '2026-11-02T15:00:00.000Z'],
    ['2026-11-03', '2026-11-03T15:00:00.000Z'],
  ]);
  assert.deepEqual(
    due('America/Vancouver').map(([, at]) => at!.slice(11, 16)),
    ['16:00', '16:00', '16:00', '16:00', '16:00'],
  );
  // Control: Toronto falls back on 2026-11-01.
  assert.deepEqual(
    due('America/Toronto').map(([, at]) => at!.slice(11, 16)),
    ['13:00', '13:00', '14:00', '14:00', '14:00'],
  );
});

test('the time clock dates a shift over midnight by the current offset', () => {
  // 23:30 to 01:15 in Edmonton (2025c would show 22:30 to 00:15, both on Jan 14).
  const started = '2027-01-15T05:30:00.000Z';
  const ended = '2027-01-15T07:15:00.000Z';
  assert.deepEqual(
    [
      wallTime(started, 'America/Edmonton'),
      wallDay(started, 'America/Edmonton'),
    ],
    ['23:30', '2027-01-14'],
  );
  assert.deepEqual(
    [wallTime(ended, 'America/Edmonton'), wallDay(ended, 'America/Edmonton')],
    ['01:15', '2027-01-15'],
  );
  assert.deepEqual(
    [
      wallTime(started, 'America/Vancouver'),
      wallDay(started, 'America/Vancouver'),
    ],
    ['22:30', '2027-01-14'],
  );
});

test('readiness reports out-of-date zone data by name, with the operator sentence', async () => {
  const rows = ZONE_DATA_PROBES.map((p) => ({
    offset_minutes: p.zone === 'America/Edmonton' ? -420 : p.offsetMinutes,
  }));
  const metrics = new ObservabilityMetrics();
  const server = createHealthServer({
    logger: new StructuredLogger({ sink: () => undefined }),
    metrics,
    postgres: {
      check: () =>
        assertZoneDataCurrent({ query: async () => ({ rows }) } as never),
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${String(port)}/readyz`);
    assert.equal(response.status, 503);
    const body = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(body.checks, { postgres: 'up', zoneData: 'out_of_date' });
    assert.match(
      String(body.reason),
      /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00/u,
    );
    assert.match(
      metrics.renderPrometheus(),
      /north_star_errors_total\{code="readiness\.zone_data_out_of_date"\} 1/u,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('every Node that CI or the product starts reads the vendored zone data', () => {
  for (const workflow of [
    '.github/workflows/ci.yml',
    '.github/workflows/evidence.yml',
    '.github/workflows/main-evidence.yml',
  ])
    assert.match(
      readFileSync(workflow, 'utf8'),
      /^env:\n(?: {2}.*\n)*? {2}ICU_TIMEZONE_FILES_DIR: \$\{\{ github\.workspace \}\}\/zone-data\/icu\n/mu,
      `${workflow} does not point the pinned Node at zone-data/icu`,
    );
  const scripts = (path: string) =>
    (
      JSON.parse(readFileSync(path, 'utf8')) as {
        scripts: Record<string, string>;
      }
    ).scripts;
  assert.match(
    scripts('package.json').start!,
    /^ICU_TIMEZONE_FILES_DIR=zone-data\/icu /u,
  );
  assert.match(
    scripts('apps/api/package.json').dev!,
    /^ICU_TIMEZONE_FILES_DIR=\.\.\/\.\.\/zone-data\/icu /u,
  );
});
