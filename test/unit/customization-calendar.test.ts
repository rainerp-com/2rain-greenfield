import assert from 'node:assert/strict';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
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
import { dateTimeConsumerRefusal } from '../../packages/canonical-model/src/date-time-field.js';
import { calendarBindingsProblem } from '../../packages/postgres-provider/src/calendar-admission.js';
import { calendarBinding } from '../../packages/postgres-provider/src/calendar-page.js';
import {
  calendarEntry,
  calendarWindow,
} from '../../packages/runtime/src/calendar-window.js';
import type {
  SemanticQueryExecutionRequest,
  SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { acknowledgementForBase } from '../helpers/reports-preceding-release.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  compileInSandbox,
  serializeRelease,
  parseSerializedRelease,
} from '../../packages/customization/src/index.js';
import { projectionPayload } from '../compiler/helpers.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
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
delete base.staffRoles;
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

test('the actual compiled Calendar admits its manifest and refuses an understated floor or a changed query selection', async (suite) => {
  const fieldId = 'northstar.app:field.location_status_changed_at';
  const t = calendarTargets(base).find((t) =>
    t.points.some((p) => p.point.fieldId === fieldId),
  )!;
  const patch = draftCalendarRevision(t, 'Changed', {
    startFieldId: fieldId,
    axis,
    factFieldIds: [],
  });
  const compiled = await compileInSandbox({
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    base: withoutNumberInputs(base),
    acknowledgement: acknowledgementForBase(base),
    chain: [patch],
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease('apps/web/release/app.compiled'),
      ).application,
    ),
  });
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
  const release = parseSerializedRelease(compiled.steps[0]!.release).compiled;
  const manifest = projectionPayload(
    release,
    PROJECTION_FAMILY_IDS.surfaceManifest,
  );
  const queries = projectionPayload<{
    queries: { queryId: string; selections: { fieldId: string }[] }[];
  }>(release, PROJECTION_FAMILY_IDS.queryCatalog);
  const floor = release.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(floor, CALENDAR_READER);
  assert.equal(calendarBindingsProblem(manifest, floor, queries), null);
  await suite.test(
    'Calendar binding refuses a company-list row restriction',
    () => {
      const request = {
        view: { projections: { surface: { payload: manifest } } },
        definition: queries.queries.find(
          (q) => q.queryId === patch.body.listQuery.queryId,
        ),
        arguments: {
          calendarPage: {
            surfaceId: patch.surfaceId,
            revisionId: patch.revisionId,
            period: 'month',
            company: null,
            filters: [],
          },
        },
      } as unknown as SemanticQueryExecutionRequest;
      assert.equal(calendarBinding(request).view.revisionId, patch.revisionId);
      assert.throws(
        () =>
          calendarBinding({
            ...request,
            companyListScope: { legalEntityIds: [], policyVersion: 'test' },
          }),
        /Calendar binding unavailable/u,
      );
    },
  );
  assert.match(calendarBindingsProblem(manifest, floor - 1, queries)!, /floor/);
  const tampered = structuredClone(queries);
  const list = tampered.queries.find(
    (q) => q.queryId === patch.body.listQuery.queryId,
  )!;
  list.selections = list.selections.filter((s) => s.fieldId !== fieldId);
  assert.match(
    calendarBindingsProblem(manifest, floor, tampered)!,
    /query bindings/,
  );
});
test('a repeated 01:30 business boundary assigns the second 01:15 to the new civil day', () => {
  const instant = Date.parse('2026-11-01T09:15:00Z');
  const w = calendarWindow('day', undefined, axis.zone, '01:30:00', instant);
  assert.equal(w.date, '2026-11-01');
  assert.equal(w.dayAt(instant), '2026-11-01');
});

test('a captured appointment is admitted as a typed Calendar point or a display fact, and refused as an ordinary endpoint', () => {
  const fieldId = 'northstar.app:field.custom_job_appointment';
  const ids = new Set([fieldId]);
  const consumer = (sources: unknown[], lifecycle = 'active') => ({
    surfaces: [
      {
        lifecycle,
        calendar: {
          body: {
            sources,
            facts: [{ fieldId, fieldType: 'dateTimeFieldType' }],
          },
        },
      },
    ],
  });
  assert.equal(
    dateTimeConsumerRefusal(consumer([{ kind: 'typedPoint', fieldId }]), ids),
    null,
  );
  assert.ok(
    dateTimeConsumerRefusal(consumer([{ kind: 'point', fieldId }]), ids),
  );
  assert.ok(
    dateTimeConsumerRefusal(
      consumer([{ kind: 'pair', start: { fieldId } }]),
      ids,
    ),
  );
  assert.equal(
    dateTimeConsumerRefusal(
      consumer([{ kind: 'point', fieldId }], 'retired'),
      ids,
    ),
    null,
  );
});
