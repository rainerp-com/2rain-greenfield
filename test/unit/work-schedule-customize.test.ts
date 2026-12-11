/**
 * SHIFTS slice 1: the Customize members `declareShiftPattern` and
 * `addWorkSchedule`, the pattern checks of §4.1 with the design read's A9
 * wrap check, and the compiler's declaration check.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  shiftPatternPreview,
  shiftPatternProblem,
  workScheduleDeclarationProblem,
  type ShiftPatternChoices,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftShiftPattern,
  draftWorkSchedule,
  workScheduleChangeSentences,
  workScheduleTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  authoredOf,
  crewId,
  daysAndNights,
  fourTens,
  readApp,
  scheduleAuthored,
  scheduleChain,
  scheduleTypes,
  SHIFT_NS,
  technicianId,
} from '../helpers/work-schedule-fixture.js';

type Row = Record<string, unknown>;
const base = readApp();
const shift = (
  day: number,
  start: string,
  end: string,
  unpaidBreakMinutes = 0,
  label?: string,
) => ({ day, start, end, unpaidBreakMinutes, ...(label ? { label } : {}) });
const pattern = (
  cycleDays: number,
  shifts: ShiftPatternChoices['shifts'],
): ShiftPatternChoices => ({ label: 'P', cycleDays, shifts });

test('§4.1: a pattern is refused for a day past its cycle, an overlap, a short shift or a break as long as the shift', () => {
  assert.equal(shiftPatternProblem(fourTens), null);
  assert.equal(shiftPatternProblem(daysAndNights), null);
  assert.equal(
    shiftPatternProblem(pattern(7, [shift(8, '06:00', '14:00')])),
    'Day 8 is past the end of a 7-day cycle.',
  );
  assert.equal(
    shiftPatternProblem(
      pattern(7, [
        shift(3, '22:00', '06:30', 0, 'Night'),
        shift(4, '06:00', '14:00', 0, 'Day'),
      ]),
    ),
    'Day 3 Night overlaps Day 4 Day.',
  );
  assert.equal(
    shiftPatternProblem(pattern(7, [shift(1, '06:00', '06:10')])),
    'Day 1 06:00 is shorter than 15 minutes.',
  );
  assert.equal(
    shiftPatternProblem(pattern(7, [shift(1, '06:00', '07:00', 60)])),
    'The unpaid break of Day 1 06:00 is as long as the shift.',
  );
  // Equal start and end is a 24-hour shift.
  assert.equal(
    shiftPatternProblem(pattern(2, [shift(1, '07:00', '07:00', 60)])),
    null,
  );
});

test('A9: the last cycle day running into day 1 of the next cycle is an overlap', () => {
  assert.equal(
    shiftPatternProblem(
      pattern(14, [
        shift(1, '06:00', '14:00', 0, 'Day'),
        shift(14, '22:00', '06:30', 0, 'Night'),
      ]),
    ),
    'Day 1 Day overlaps Day 14 Night.',
  );
  assert.equal(
    shiftPatternProblem(
      pattern(14, [
        shift(1, '07:00', '15:00', 0, 'Day'),
        shift(14, '22:00', '06:30', 0, 'Night'),
      ]),
    ),
    null,
  );
});

test('the preview names the hours in plain words', () => {
  assert.equal(
    shiftPatternPreview(fourTens),
    '4x10 Mon–Thu: day 1 06:00–16:30, 30 minutes unpaid; day 2 06:00–16:30, 30 minutes unpaid; day 3 06:00–16:30, 30 minutes unpaid; day 4 06:00–16:30, 30 minutes unpaid (40.00 paid hours a week).',
  );
});

test('declareShiftPattern adds, changes and retires a pattern; a retired one cannot change and a stale revision is refused', () => {
  const add = draftShiftPattern(base, SHIFT_NS, fourTens);
  assert.equal(add.patternId, `${SHIFT_NS}:shift_pattern.custom_n4x10_mon_thu`);
  const added = authoredOf(base, [add] as never);
  assert.equal((added.shiftPatterns as Row[]).length, 1);
  const changed = draftShiftPattern(
    added,
    SHIFT_NS,
    { ...fourTens, label: '4x10 early' },
    add.patternId,
  );
  const twice = authoredOf(base, [add, changed] as never);
  assert.equal((twice.shiftPatterns as Row[])[0]!.label, '4x10 early');
  const retire = draftShiftPattern(twice, SHIFT_NS, null, add.patternId);
  const retired = authoredOf(base, [add, changed, retire] as never);
  assert.equal((retired.shiftPatterns as Row[])[0]!.retired, true);
  const again = applyCustomizationPatches(base, [
    add,
    changed,
    retire,
    draftShiftPattern(retired, SHIFT_NS, fourTens, add.patternId),
  ] as never);
  assert.equal(again.status, 'refused');
  assert.match(JSON.stringify(again), /is no longer offered/u);
  const stale = applyCustomizationPatches(base, [
    { ...add, revision: `${SHIFT_NS}:revision.sp_stale` },
  ] as never);
  assert.equal(stale.status, 'refused');
  assert.throws(
    () => draftShiftPattern(added, SHIFT_NS, fourTens),
    /already exists/u,
  );
  // LOW 9: a new pattern's id is minted in the package's own namespace; the
  // Customize targets carry it, so the form never guesses one.
  const foreign = applyCustomizationPatches(base, [
    draftShiftPattern(base, 'other.app', fourTens),
  ] as never);
  assert.equal(foreign.status, 'refused');
  assert.match(JSON.stringify(foreign), /belongs to this application/u);
  assert.equal(
    customizationTargets(base as never).shiftPatternNamespace,
    SHIFT_NS,
  );
});

test('addWorkSchedule mints four operations, two permissions, the Shifts read and four Tasks with the live patterns', () => {
  const authored = scheduleAuthored(base);
  const ops = (authored.operations as Row[]).filter(
    (op) => (op.workSchedule as Row | undefined)?.entityId === technicianId,
  );
  assert.deepEqual(ops.map((op) => (op.workSchedule as Row).operation).sort(), [
    'addException',
    'endSchedule',
    'setSchedule',
    'voidException',
  ]);
  for (const op of ops) {
    assert.equal(op.tier, 'o1');
    assert.equal(op.confirmation, 'none');
    assert.equal(
      (op.permission as Row).targetId,
      `${SHIFT_NS}:permission.custom_technician_shifts_manage`,
    );
    assert.equal(
      (op.workSchedule as Row).workerRelationId,
      `${SHIFT_NS}:relation.custom_technician_person`,
    );
  }
  const read = (authored.queries as Row[]).find(
    (q) => q.queryId === `${SHIFT_NS}:query.custom_technician_shifts`,
  )!;
  assert.equal(read.tier, 'q2');
  const page = (authored.surfaces as Row[]).find(
    (s) => s.surfaceId === `${SHIFT_NS}:surface.custom_technician_detail`,
  )!;
  const actions = (page.composition as Row).actions as Row[];
  const set = actions.find(
    (a) => a.actionId === `${SHIFT_NS}:action.custom_technician_shift_set`,
  )!;
  const patternInput = (set.inputs as Row[])[0]!;
  assert.deepEqual(
    ((patternInput.presentation as Row).options as Row[]).map((o) => o.label),
    ['4x10 Mon–Thu', 'Days and nights'],
  );
  assert.equal(
    actions.filter((a) => String(a.actionId).includes('_shift_')).length,
    4,
  );
  // A pattern added later is offered by every Set schedule Task.
  const later = draftShiftPattern(authored, SHIFT_NS, {
    label: 'Weekends',
    cycleDays: 7,
    shifts: [shift(6, '08:00', '16:00', 30), shift(7, '08:00', '16:00', 30)],
  });
  const refreshed = authoredOf(base, [...scheduleChain(base), later]);
  const options = (
    (
      (
        (
          (refreshed.surfaces as Row[]).find(
            (s) => s.surfaceId === page.surfaceId,
          )!.composition as Row
        ).actions as Row[]
      ).find((a) => a.actionId === set.actionId)!.inputs as Row[]
    )[0]!.presentation as Row
  ).options as Row[];
  assert.deepEqual(
    options.map((o) => o.label),
    ['4x10 Mon–Thu', 'Days and nights', 'Weekends'],
  );
});

test('Shifts are offered only on a record type you built with a link to the workers, once, after a pattern exists', () => {
  const types = authoredOf(base, scheduleTypes);
  assert.deepEqual(
    workScheduleTargets(types as never)
      .map((t) => t.entityId)
      .sort(),
    [crewId, technicianId].sort(),
  );
  // No pattern yet: the apply refuses.
  const early = applyCustomizationPatches(base, [
    ...scheduleTypes,
    draftWorkSchedule(types as never, { entityId: technicianId }),
  ] as never);
  assert.equal(early.status, 'refused');
  assert.match(JSON.stringify(early), /Add a shift pattern first/u);
  // A record type with no link to the workers is not offered.
  const plain = authoredOf(base, [
    {
      kind: 'addRecordType',
      label: 'Truck',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  ] as unknown as CustomizationPatch[]);
  assert.throws(
    () =>
      draftWorkSchedule(plain as never, {
        entityId: `${SHIFT_NS}:entity.custom_truck`,
      }),
    /link to your workers/u,
  );
  const authored = scheduleAuthored(base);
  assert.throws(
    () => draftWorkSchedule(authored as never, { entityId: technicianId }),
    /already has shifts/u,
  );
});

test('the change summary names new patterns and new Shifts in plain words', () => {
  const authored = scheduleAuthored(base);
  const lines = workScheduleChangeSentences(base as never, authored as never);
  assert.ok(lines.some((l) => l.startsWith('4x10 Mon–Thu: day 1 06:00–16:30')));
  assert.ok(
    lines.includes(
      'Adds to the Technician page: Set schedule, End schedule, Add shift change, Remove shift change and a Shifts list.',
    ),
  );
});

test('the compiler refuses an invalid pattern and a block that lost one of its four commands', () => {
  const authored = scheduleAuthored(base);
  const normalized = normalizeApplicationPackage(authored as never);
  assert.equal(workScheduleDeclarationProblem(normalized), null);
  const overlapping = structuredClone(authored);
  ((overlapping.shiftPatterns as Row[])[0]!.shifts as Row[]).push(
    shift(1, '10:00', '12:00'),
  );
  assert.match(
    workScheduleDeclarationProblem(
      normalizeApplicationPackage(overlapping as never),
    )?.rule ?? '',
    /overlaps/u,
  );
  // Past the schema (a Task still names it): the compiler's own check.
  const partial = structuredClone(normalized) as unknown as Row;
  partial.operations = (partial.operations as Row[]).filter(
    (op) => (op.workSchedule as Row | undefined)?.operation !== 'voidException',
  );
  assert.equal(
    workScheduleDeclarationProblem(partial as never)?.rule,
    'Shifts need one schedule block on a worker record type you built, with its four actions.',
  );
});
