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
      dispatchRelease(authored),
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
