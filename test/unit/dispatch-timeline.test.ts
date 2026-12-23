import {
  CanonicalModelError,
  normalizeApplicationPackage,
  timelineDigest,
} from '../../packages/canonical-model/src/index.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  businesses,
  dispatchDefinition,
  dispatchRelease,
} from '../helpers/dispatch-definition.js';
import {
  BOOKING_TIMELINE_READER,
  RESOURCE_TIMELINE_READER,
  timelineReader,
} from '../../packages/canonical-model/src/resource-timeline.js';
import { BOOKING_WINDOW_QUERY_READER } from '../../packages/canonical-model/src/booking.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

for (const business of businesses)
  test(business.job + ' binds its own job, diary types and named slots', () => {
    const { authored, desk, ordinary } = dispatchDefinition(business);
    assert.equal(
      timelineReader(ordinary.calendarResourceRows.body),
      RESOURCE_TIMELINE_READER,
    );
    assert.equal(
      timelineReader(desk.calendarResourceRows.body),
      BOOKING_TIMELINE_READER,
    );
    const release = parseCompiledApplication(
      // LOT-SERIAL-2: without the later rung the shipped number inputs need.
      dispatchRelease(withoutNumberInputs(authored)),
    ).application;
    const requirements =
      release.compiled.bundle.releaseManifest.projections.map(
        (p) => p.requiredRuntimeCapability,
      );
    for (const [family, floor] of [
      ['surface-manifest', BOOKING_TIMELINE_READER],
      ['query-catalog', BOOKING_WINDOW_QUERY_READER],
    ] as const)
      assert.equal(
        requirements.find((r) => r.capabilityId.endsWith(family))
          ?.minimumVersion,
        floor,
      );
  });

test('a related interval refuses the same field at both endpoints', () => {
  const { ordinary, authored } = dispatchDefinition();
  const view = ordinary.calendarResourceRows;
  const source = view.body.sources[0];
  assert.ok(source?.kind === 'relatedInterval');
  source.interval.endConvention = 'exclusive';
  source.interval.end = source.interval.start;
  view.resultDigest = timelineDigest(view.body);
  assert.throws(
    () => normalizeApplicationPackage(authored),
    (error) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some((d) => d.objectId === source.interval.end.fieldId),
    'a disappearing same-field interval was admitted',
  );
});

test('dispatch compilation names the Q1 job collection it cannot execute', () => {
  const { ordinary, desk, authored } = dispatchDefinition();
  const jobList = desk.calendarResourceRows.body.listQuery.queryId;
  const q = (authored.queries as Record<string, unknown>[]).find(
    (q) => q.queryId === jobList,
  )!;
  q.tier = 'q1';
  q.filter = {
    kind: 'fieldComparisonPredicate',
    schemaVersion: 'v6',
    operator: 'equals',
    field: {
      kind: 'fieldReference',
      schemaVersion: 'v6',
      targetId: desk.calendarResourceRows.body.title.fieldId,
    },
    value: { kind: 'textValue', schemaVersion: 'v6', value: 'Open repair' },
  };
  for (const { calendarResourceRows: view } of [ordinary, desk]) {
    Object.assign(view.body.listQuery, { tier: 'q1' });
    view.resultDigest = timelineDigest(view.body);
  }
  assert.throws(
    () => normalizeApplicationPackage(authored),
    (error) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some((d) => d.objectId === jobList),
    'an unsupported dispatch collection was admitted',
  );
});
