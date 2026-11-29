import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  applyCustomizationPatches,
  calendarTargets,
  draftCalendarRevision,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import {
  calendarBindingConflicts,
  calendarDigest,
  calendarSelfProblem,
  CALENDAR_READER,
  type CalendarSource,
  type CalendarModel,
} from '../../packages/canonical-model/src/index.js';
import { calendarBindingsProblem } from '../../packages/postgres-provider/src/calendar-admission.js';
import {
  calendarEntry,
  calendarWindow,
} from '../../packages/runtime/src/calendar-window.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
const axis = { kind: 'iana', zone: 'America/Vancouver' } as const;
const dates = (record: Record<string, string | null>) =>
  ({
    recordId: '00000000-0000-4000-8000-000000000001',
    revision: 1,
    archived: false,
    values: record,
  }) as SemanticRecordDto;
const day = (date: string) =>
  calendarWindow('day', date, axis.zone, '00:00:00.000', 0);
const pair: CalendarSource = {
  kind: 'pair',
  start: { fieldId: 'start', granularity: 'date' },
  end: { fieldId: 'end', granularity: 'date' },
  endConvention: 'inclusiveCivil',
  boundaryRule: 'ADR-0083-A1',
};
test('Toronto March 8 leave keeps its entered civil date on a Vancouver axis, through inclusive, exclusive and spanning endpoints', () => {
  const row = dates({ start: '2026-03-08', end: '2026-03-08' });
  for (const date of ['2026-03-07', '2026-03-08', '2026-03-09'])
    assert.equal(
      calendarEntry(row, pair, day(date)).selected,
      date === '2026-03-08',
    );
  const exclusive = { ...pair, endConvention: 'exclusive' } as const;
  assert.equal(calendarEntry(row, exclusive, day('2026-03-08')).invalid, true);
  assert.equal(
    calendarEntry(
      dates({ start: '2026-03-07', end: '2026-03-08' }),
      exclusive,
      day('2026-03-08'),
    ).selected,
    false,
  );
  const span = calendarEntry(
    dates({ start: '2026-03-04', end: '2026-03-17' }),
    exclusive,
    day('2026-03-08'),
  );
  assert.ok(span.selected && span.before && span.after);
  assert.equal(span.start, '2026-03-04');
  assert.equal(span.end, '2026-03-17');
  assert.ok(
    calendarEntry(dates({ start: null, end: null }), pair, day('2026-03-08'))
      .missing,
  );
  assert.ok(
    calendarEntry(
      dates({ start: '2026-03-08', end: null }),
      pair,
      day('2026-03-08'),
    ).invalid,
  );
});
test('point dates and UTC Status changed instants obey half-open windows, Monday weeks and the 42-day month budget', () => {
  const w = day('2026-03-08');
  assert.equal(w.endInstant - w.startInstant, 23 * 3600000);
  for (const [instant, expected] of [
    ['2026-03-08T07:59:59Z', false],
    ['2026-03-08T08:00:00Z', true],
    ['2026-03-09T06:59:59Z', true],
    ['2026-03-09T07:00:00Z', false],
  ] as const)
    assert.equal(
      calendarEntry(
        dates({ changed: instant }),
        { kind: 'point', granularity: 'instant', fieldId: 'changed' },
        w,
      ).selected,
      expected,
    );
  assert.equal(
    calendarEntry(
      dates({ due: '2026-03-08' }),
      { kind: 'point', granularity: 'date', fieldId: 'due' },
      w,
    ).selected,
    true,
  );
  assert.equal(
    calendarWindow('week', '2026-03-08', axis.zone, '00:00:00', 0).start,
    '2026-03-02',
  );
  assert.equal(
    calendarWindow('month', '2026-03-08', axis.zone, '00:00:00', 0).dates
      .length,
    42,
  );
  assert.throws(() => day('2026-02-30'));
});
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
);
test('Calendar records stable choices, typed contracts and exactly one source; labels replay and a changed source is diagnosed', () => {
  const fieldId = 'northstar.app:field.location_status_changed_at';
  const target = calendarTargets(base).find((t) =>
    t.points.some((p) => p.point.fieldId === fieldId),
  );
  assert.ok(target, 'Location Status changed is selectable');
  const revision = draftCalendarRevision(target, 'Location changes', {
    startFieldId: fieldId,
    axis,
    factFieldIds: [],
  });
  assert.equal(calendarSelfProblem(revision), null);
  assert.deepEqual(calendarBindingConflicts(base, revision.body), []);
  assert.equal(revision.resultDigest, calendarDigest(revision.body));
  assert.equal(
    CustomizationPatchSchema.safeParse({ ...revision, unknown: true }).success,
    false,
  );
  assert.equal(
    CustomizationPatchSchema.safeParse({
      ...revision,
      body: { ...revision.body, sources: [] },
    }).success,
    false,
  );
  const result = applyCustomizationPatches(base, [revision]);
  assert.equal(result.status, 'applied');
  const renamed: CalendarModel = structuredClone(base);
  const f = renamed.fields!.find((f) => f.fieldId === fieldId)!;
  f.label = 'Last change';
  assert.deepEqual(calendarBindingConflicts(renamed, revision.body), []);
  const typed = {
    ...renamed,
    dateTimeFields: [
      {
        schemaVersion: 'v6',
        entityId: revision.body.entityId,
        fieldId,
        logicalType: 'dateTime',
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
      },
    ],
  };
  assert.ok(
    calendarBindingConflicts(typed, revision.body).some(
      (c) => c.subject === fieldId && c.code === 'INCOMPATIBLE_TYPE',
    ),
  );
  const offered = calendarTargets(typed).find(
    (t) => t.frame.listSurfaceId === target.frame.listSurfaceId,
  )!;
  const typedPatch = draftCalendarRevision(offered, 'Local appointment', {
    startFieldId: fieldId,
    axis,
    factFieldIds: [],
  });
  assert.equal(typedPatch.body.sources[0].kind, 'typedPoint');
  assert.deepEqual(calendarBindingConflicts(typed, typedPatch.body), []);
  f.lifecycle = 'retired';
  assert.ok(
    calendarBindingConflicts(renamed, revision.body).some(
      (c) => c.subject === fieldId && c.code === 'RETIRED_TARGET',
    ),
  );
  const manifest = {
    surfaces: [
      {
        surfaceId: revision.surfaceId,
        archetype: 'calendar',
        calendar: revision,
      },
    ],
  };
  assert.match(
    calendarBindingsProblem(manifest, CALENDAR_READER - 1, {})!,
    /floor/,
  );
  assert.match(
    calendarBindingsProblem({ surfaces: [] }, CALENDAR_READER, {})!,
    /floor/,
  );
});
