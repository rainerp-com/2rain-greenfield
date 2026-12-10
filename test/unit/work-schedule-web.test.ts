/**
 * SHIFTS slice 1: the page half — the pattern form, the Shifts list, My
 * shifts and the refusal sentences.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { shiftPatternFromForm } from '../../apps/web/src/customize-screen.js';
import {
  dayBefore,
  declaresSchedules,
  scheduleCode,
  scheduleLine,
  scheduleOtherRecord,
  scheduleSentence,
} from '../../apps/web/src/work-schedule.js';
import {
  renderMyShifts,
  renderShifts,
  topbarEnd,
  withMyShifts,
  withTimeClockIndicator,
} from '../../apps/web/src/surface-composition.js';
import { renderSurfaceRuntime } from '../../apps/web/src/surface-runtime.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  type LoadedRequestRuntimeDefinition,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { catalogRuntimeProjections } from '../fixtures/g2/catalog/compiler.js';
import { scheduleRelease } from '../helpers/work-schedule-fixture.js';

/** A view issued for the compiled Shifts release (Shifts, no time block). */
async function shiftsReleaseView(): Promise<RequestRuntimeView> {
  const { compiled } = parseCompiledApplication(scheduleRelease()).application;
  const identity = Object.freeze({
    environmentId: 'c2000000-0000-4000-8000-000000000002',
    principalId: 'c3000000-0000-4000-8000-000000000003',
    tenantId: 'c1000000-0000-4000-8000-000000000001',
  });
  const definition = {
    environmentId: identity.environmentId,
    pointer: { fence: 1, pointerId: 'c7000000-0000-4000-8000-000000000007' },
    projections: catalogRuntimeProjections(compiled),
    release: {
      contentHash: 'b'.repeat(64),
      releaseId: 'c8000000-0000-4000-8000-000000000008',
    },
    tenantId: identity.tenantId,
  } as unknown as LoadedRequestRuntimeDefinition;
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => identity),
    { load: async () => definition },
    {
      authorize: async () => ({
        decision: 'DENY' as const,
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'v',
      }),
      readCurrentVersion: async () => ({ policyVersion: 'v' }),
    },
  );
  let issued: RequestRuntimeView | undefined;
  await entry.run({}, (value) => {
    issued = value;
  });
  return issued!;
}

const view = {
  schedules: [
    {
      scheduleId: 's1',
      revision: 1,
      patternLabel: '4x10 Mon–Thu',
      effectiveFrom: '2031-03-03',
      effectiveTo: '2031-03-17',
      cycleStart: '2031-03-03',
      state: 'ended' as const,
    },
  ],
  changes: [
    {
      exceptionId: 'x1',
      civilDate: '2031-03-07',
      kind: 'extra' as const,
      start: '07:00',
      end: '12:00',
      unpaidBreakMinutes: 0,
      reason: '<b>Extra</b> Friday',
    },
  ],
  shifts: [
    {
      civilDate: '2031-03-03',
      startAt: '2031-03-03T06:00:00Z',
      endAt: '2031-03-03T16:30:00Z',
      text: 'Mon 3 Mar 06:00–16:30',
      label: null,
      source: 'pattern' as const,
      unpaidBreakMinutes: 30,
    },
  ],
};

test('the pattern form reads one shift per line and says what is wrong in plain words', () => {
  assert.deepEqual(
    shiftPatternFromForm({
      label: '4x10',
      cycleDays: '7',
      shifts: '1 06:00 16:30 30\r\n2 06:00 16:30 30 Early',
    }),
    {
      label: '4x10',
      cycleDays: 7,
      shifts: [
        { day: 1, start: '06:00', end: '16:30', unpaidBreakMinutes: 30 },
        {
          day: 2,
          start: '06:00',
          end: '16:30',
          unpaidBreakMinutes: 30,
          label: 'Early',
        },
      ],
    },
  );
  assert.match(
    String(
      shiftPatternFromForm({ label: 'x', cycleDays: '7', shifts: '1 6am 2pm' }),
    ),
    /Write each shift as/u,
  );
  assert.equal(
    shiftPatternFromForm({
      label: 'x',
      cycleDays: '7',
      shifts: '1 22:00 06:30 0\n2 06:00 14:00 0',
    }),
    'Day 1 22:00 overlaps Day 2 06:00.',
  );
});

test('the Shifts list shows schedules, the coming shifts and the changes, escaped', () => {
  const html = renderShifts({ label: 'Shifts', shifts: view });
  assert.match(html, /4x10 Mon–Thu from 2031-03-03 until 2031-03-16/u);
  assert.match(html, /Mon 3 Mar 06:00–16:30 · 30 min unpaid/u);
  assert.match(
    html,
    /Extra shift 07:00–12:00 · &lt;b&gt;Extra&lt;\/b&gt; Friday/u,
  );
  assert.doesNotMatch(html, /<b>/u);
  assert.match(
    renderShifts({ label: 'Shifts', shifts: null }),
    /could not be read/u,
  );
  assert.equal(dayBefore('2031-03-01'), '2031-02-28');
});

test('My shifts: unlinked, no schedule, and the person’s own shifts', () => {
  assert.match(
    renderMyShifts({ linked: false, people: [] }),
    /not linked to a worker/u,
  );
  assert.match(
    renderMyShifts({ linked: true, people: [] }),
    /No schedule names you yet/u,
  );
  assert.match(
    renderMyShifts({ linked: true, people: [view] }),
    /Mon 3 Mar 06:00–16:30/u,
  );
});

test('refusal sentences are plain, and a refusal across companies never names a pattern (A10)', () => {
  assert.equal(
    scheduleSentence('schedule.overlapsExisting', { name: 'Bea Kovač' }),
    'Bea Kovač already has a schedule in that period. End it first (one that has not started is withdrawn), or start this one after it.',
  );
  // Ruling 6b: the other record of the same person, named only when readable.
  assert.equal(
    scheduleSentence('schedule.personHasSchedule', {
      name: 'Bea Kovač',
      other: 'crew member Bea K.',
    }),
    'Bea Kovač already has a schedule in that period as crew member Bea K.. One person has one schedule: end that one first.',
  );
  assert.match(
    scheduleSentence('schedule.personHasSchedule', { name: 'Bea Kovač' }),
    /on another record/u,
  );
  assert.equal(
    scheduleOtherRecord({
      message: 'x',
      cause: {
        message: 'schedule.personHasSchedule',
        scheduleOther: {
          entityId: 'a:entity.b',
          recordId: 'r',
          companyId: null,
        },
      },
    })?.recordId,
    'r',
  );
  assert.equal(
    scheduleLine({
      ...view.schedules[0]!,
      state: 'withdrawn',
      effectiveTo: '2031-03-03',
    }),
    '4x10 Mon–Thu from 2031-03-03, withdrawn before it started',
  );
  assert.equal(
    scheduleSentence('schedule.cycleStartInvalid'),
    'A weekly pattern starts on a Monday.',
  );
  assert.equal(
    scheduleSentence('schedule.somethingNew'),
    'The shifts could not be saved. Try again.',
  );
  assert.equal(
    scheduleCode({ message: 'x', cause: { message: 'schedule.dateInvalid' } }),
    'schedule.dateInvalid',
  );
  assert.equal(scheduleCode(new Error('other')), null);
});

test('FIX 1: the real shell of a release with Shifts and no time block offers My shifts', async () => {
  const view = await shiftsReleaseView();
  const shell = renderSurfaceRuntime(view, '/');
  assert.equal(shell.statusCode, 200);
  assert.doesNotMatch(shell.html, /data-time-clock/u);
  const gateway = {
    myShifts: async () => ({ linked: true, people: [] }),
  };
  const home = await withMyShifts(
    shell,
    new URL('http://x/'),
    gateway,
    (read) => read(view),
  );
  assert.match(
    home.html,
    /href="\/\?myShifts=1">My shifts</u,
    'My shifts was unreachable without a time block',
  );
  // The time clock still finds only its own marker.
  let clockReads = 0;
  await withTimeClockIndicator(
    shell,
    new URL('http://x/'),
    {
      myOpenEntries: () => {
        clockReads += 1;
        return Promise.resolve({
          name: null,
          flagOpenAfterHours: 12,
          entries: [],
        });
      },
      ownClockOut: () => Promise.resolve({ refused: 'x' }),
    } as never,
    (read) => read(view),
  );
  assert.equal(clockReads, 0);
  assert.equal(
    topbarEnd(
      '<header class="topbar" data-time-clock data-my-shifts></header>',
      'data-time-clock',
    ),
    topbarEnd(
      '<header class="topbar" data-time-clock data-my-shifts></header>',
      'data-my-shifts',
    ),
  );
  assert.equal(
    topbarEnd(
      '<header class="topbar" data-my-shifts-x></header>',
      'data-my-shifts',
    ),
    -1,
  );
});

test('My shifts is linked from the top bar only when the release declares shifts, and read only on its page', async () => {
  const shell = {
    statusCode: 200,
    html: '<header class="topbar" data-my-shifts><nav></nav></header><main id="surface-content" tabindex="-1"><p>Home</p></main>',
  };
  const declared = {
    projections: {
      operation: {
        payload: { operations: [{ workSchedule: {}, lifecycle: 'active' }] },
      },
    },
  };
  const none = { projections: { operation: { payload: { operations: [] } } } };
  let reads = 0;
  const gateway = {
    myShifts: async () => {
      reads += 1;
      return { linked: true, people: [view] };
    },
  };
  const home = await withMyShifts(
    shell,
    new URL('http://x/'),
    gateway,
    (read) => read(declared),
  );
  assert.match(home.html, /href="\/\?myShifts=1">My shifts/u);
  assert.equal(reads, 0);
  const mine = await withMyShifts(
    shell,
    new URL('http://x/?myShifts=1'),
    gateway,
    (read) => read(declared),
  );
  assert.match(
    mine.html,
    /<main id="surface-content" tabindex="-1"><section class="panel my-shifts"/u,
  );
  assert.equal(reads, 1);
  const plain = await withMyShifts(
    shell,
    new URL('http://x/?myShifts=1'),
    gateway,
    (read) => read(none),
  );
  assert.equal(plain.html, shell.html);
  assert.equal(declaresSchedules(null), false);
});
