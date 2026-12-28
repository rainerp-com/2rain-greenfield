/**
 * CLOCK-FIX-1: the clock of a person's whole day, as the form, the assistant,
 * the approver and the compiler see it. What of a day is on jobs is worked out by
 * the list “Whole days” (`test/postgres/time-sources.test.ts`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  documentGenerationProblems,
  normalizeApplicationPackage,
  timeClockDeclarationProblem,
} from '../../packages/canonical-model/src/index.js';
import { CLOCK_STAGE_OPERATION_READER } from '../../packages/canonical-model/src/clock-stages.js';
import { timeTotalRead } from '../../packages/canonical-model/src/time-totals.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import * as customization from '../../packages/customization/src/index.js';
import { dayClockKind } from '../../packages/customization/src/change-kinds/index.js';
import { labourCostHosts } from '../../packages/customization/src/apply/declare-labour-cost.js';
import {
  BEFORE_BUTTONS,
  JOB,
  timeBillingAuthored,
  VISIT,
} from '../helpers/time-billing-fixture.js';
import { DAY, DAY_STEPS } from '../helpers/time-corrections-fixture.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const DAY_ID = `${NS}:entity.${DAY}`;
const before = timeBillingAuthored(undefined, DAY_STEPS.slice(0, 1))
  .authored as Json;
const after = timeBillingAuthored(undefined, DAY_STEPS.slice(0, 2))
  .authored as Json;
const normal = (design: Json) =>
  normalizeApplicationPackage(structuredClone(design) as never);
const targetsOf = (design: Json) =>
  customization.customizationTargets(normal(design) as never);
const refusal = (design: Json, patch: unknown) => {
  const outcome = customization.applyCustomizationPatches(design, [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
  assert.equal(outcome.status, 'refused');
  return (outcome as { message: string }).message;
};
const clocks = (design: Json) =>
  (design.operations as Json[]).filter(
    (one) => (one.timeClock as Json | undefined)?.entityId === DAY_ID,
  );

test('both clock operations carry the mark, and only then the new reader is asked for', () => {
  assert.deepEqual(
    clocks(after).map((one) => [one.label, (one.timeClock as Json).day]),
    [
      ['Start the day', true],
      ['End the day', true],
    ],
  );
  const floors = (design: Json) => postingOperationReaderFloors(normal(design));
  assert.ok(floors(after).includes(CLOCK_STAGE_OPERATION_READER));
  assert.ok(!floors(before).includes(CLOCK_STAGE_OPERATION_READER));
  assert.ok(!JSON.stringify(before).includes('"day"'));
});

test('it is offered beside a clock on jobs, on a record type of its own', () => {
  const offers = targetsOf(before).dayClockOffers!.map((one) => one.label);
  assert.ok(offers.includes('Work day'), offers.join());
  assert.ok(!offers.includes('Jobs') && !offers.includes('Work lines'));
  assert.ok(
    !targetsOf(after).dayClockOffers!.some((o) => o.entityId === DAY_ID),
  );
  assert.match(
    refusal(before, { kind: 'declareDayClock', entity: `${NS}:entity.${JOB}` }),
    /has no time entries yet/u,
  );
  const alone = structuredClone(before);
  delete alone.timeClockRules;
  assert.match(
    refusal(alone, { kind: 'declareDayClock', entity: DAY_ID }),
    /Add time entries to the record type people work on first/u,
  );
});

test('a day is no job’s hours: nothing bills it, costs it or totals it', () => {
  const targets = targetsOf(after);
  const offer = targets.timeEntries!.find((one) => one.entityId === DAY_ID)!;
  assert.equal(offer.day, true);
  // A visit has a customer and a rate, so its time is billed; the same visit
  // is offered on no bill, and compiles with no button, once its clock is a day.
  const asDay = (design: Json) => {
    const marked = structuredClone(design);
    for (const one of marked.operations as Json[]) {
      const clock = one.timeClock as Json | undefined;
      if (clock?.entityId === `${NS}:entity.${VISIT}`) clock.day = true;
    }
    return marked;
  };
  const billable = (design: Json) =>
    customization
      .timeBillingTargets(normal(design))
      .some((one) => one.mapping.includes(`${NS}:entity.${VISIT}`));
  const unbilled = timeBillingAuthored(BEFORE_BUTTONS).authored as Json;
  assert.ok(billable(unbilled));
  assert.ok(
    !billable(asDay(unbilled)),
    'the time of a day is offered on a bill',
  );
  const problem = (design: Json) =>
    documentGenerationProblems(normal(design) as never)
      .map((one) => one.message)
      .join();
  assert.equal(problem(after), '');
  assert.match(
    problem(asDay(after)),
    /Add time entries to Visits before billing its time/u,
    'a button that bills the time of a day compiles',
  );
  assert.ok(!labourCostHosts(after).some((one) => one.entityId === DAY_ID));
  // The compiler asks this for every total of clocked time, and for a total
  // of those totals over linked records.
  assert.ok(timeTotalRead(normal(after) as never, `${NS}:entity.${JOB}`));
  assert.equal(
    timeTotalRead(normal(after) as never, DAY_ID),
    null,
    'the time of a day can be totalled as hours',
  );
});

test('the compiler refuses half a mark, pay rates on a day and a day on lines', () => {
  const said = (change: (design: Json) => void) => {
    const design = structuredClone(after);
    change(design);
    return timeClockDeclarationProblem(normal(design) as never)?.rule ?? '';
  };
  assert.equal(
    said(() => undefined),
    '',
  );
  assert.match(
    said((design) => {
      delete (clocks(design)[1]!.timeClock as Json).day;
    }),
    /A clock for the whole day/u,
    'a day could be ended by the clock of a job',
  );
  assert.match(
    said((design) => {
      for (const one of design.operations as Json[]) {
        const clock = one.timeClock as Json | undefined;
        if (
          clock?.entityId === `${NS}:entity.${JOB}` &&
          clock.operation !== 'setRate'
        )
          clock.day = true;
      }
    }),
    /A clock for the whole day/u,
    'a job with pay rates became a day',
  );
});

test('the approver reads what a day is and what it is not', () => {
  const read = JSON.stringify(
    customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from: before as never,
      storage: [],
      to: after as never,
    }),
  );
  for (const sentence of [
    'Adds to the Work day page: Start the day, End the day and a Time list.',
    'it can run while they are clocked in on a job, and one person has one day at a time.',
    'it is not billed, costed or totalled.',
    'New permissions: Clock in on Work days; See Work day time.',
  ])
    assert.ok(read.includes(sentence), `${sentence}\n---\n${read}`);
});

test('the form and the assistant propose the same change', async () => {
  const targets = targetsOf(before);
  const offer = targets.dayClockOffers!.find((o) => o.entityId === DAY_ID)!;
  const input = customization.changeKindFormInput(dayClockKind, offer, {});
  assert.deepEqual(input, { kind: 'declareDayClock', entity: DAY_ID });
  const [built] = customization.changeKindMembers(dayClockKind, input, targets);
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareDayClock'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'day-clock',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'I want to see when people arrive and leave, beside their time on jobs',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 400),
  );
  assert.deepEqual(drafted.patch, built);
});
