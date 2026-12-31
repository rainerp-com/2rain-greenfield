import { timelineDigest } from '@north-star/canonical-model';

import { refusal } from '../apply/shared.js';
import {
  WorkPlanDraft,
  applyWorkPlanRevision,
  draftWorkPlan,
  workPlanMessage,
  workPlanOffers,
} from '../work-plan-revision.js';
import { defineChangeKind } from './descriptor.js';

/** SHOP-PLAN-1: the work of a type planned day by day on one resource. */
export const workPlanKind = defineChangeKind({
  kind: 'addWorkPlan',
  upgrade: true,
  takenOff: {
    holds: 'nothing',
    seal: (patch) => ({ ...patch, resultDigest: timelineDigest(patch.body) }),
  },
  boardRevision: true,
  replayBlockingId: { expected: (patch) => patch.revisionId },
  refusal: {
    code: 'CUSTOMIZE_WORK_PLAN_INVALID',
    repairable: true,
    rules: [
      'A work plan needs a record type with a List, stages, a number field for its hours and one single link to a machine or person whose working days and hours are set. A record type has one work plan. Each stage means one thing at most: at least one means done, and at least one means agreed or started.',
    ],
  },
  targets: { key: 'workPlans', offers: workPlanOffers },
  apply: (authored, patch, { previous, board }) => {
    const problem = applyWorkPlanRevision(
      authored,
      patch,
      previous,
      board.check,
    );
    return problem
      ? refusal('CUSTOMIZE_WORK_PLAN_INVALID', workPlanMessage(problem))
      : null;
  },
  drafter: {
    input: WorkPlanDraft,
    guidance:
      'Plan open work day by day from the hours it needs and the hours each machine or person has: what starts and ends when, what is late. Choose the record type by entity ID; relationId is the listed link to the machine or person (one with hasHours), neededFieldId a listed number of hours. Optional, only when the owner names them: afterRelationId (the work it waits for: it starts after that ends), withRelationId (another of the waitsFor links, never the same one: the work it starts together with), afterRowsRelationId (one of the listed lists: a list on the work whose rows each name one it waits for, when it waits for several), intoRelationId (one more of the waitsFor links: what this work goes into; that work then waits for all that go into it), passHoursFieldId (hours that must pass after the work before what follows may start, such as drying or cooling; the plan then shows times of day), with passWithinFieldId (hours within which what follows must start) and passSinceFieldId (a listed moment they count from once it is done), standsHow (at the top for the first link, or on an entry of also: also = the work stands there with it and after it, only = only after it, never for the first link; with standsHoursFieldId, how long, else the hours that must pass, and standsPlacesFieldId, how many places it takes; an entry with only has no hoursFieldId), earliestFieldId, fixedFieldId, dueFieldId, priorityFieldId (1 first), sinceFieldId (the date its age is counted from), resourceHoursFieldId (hours a day kept on the machine or person). Several at once: also lists up to five further links (relationId), each with hoursFieldId (hours from the start; leave out: as long as the work) and anyOf (a listed says of that link: where nobody is chosen the plan chooses one; it needs hoursFieldId); anyOf at the top says it for the first link; clockedBy also or all when several people clock on one record. whole is all, or a listed says of the record type: such work waits for a shift that holds it instead of going on over its end. startFieldId and endFieldId, from writtenDates only: the dates a person may have the plan write. Put listed stage IDs under quoted, agreed, started and done; leave out a stage that is none of these, such as cancelled. If no link hasHours, the working days and hours of that record type come first (declareResourceBlock with a plan). Naming an existing plan (surface) changes it; lifecycle retired removes it. It stores no dates, posts nothing and adds no permissions.',
    toMembers: ({ input, definitionAfter, prior }) => {
      const after = definitionAfter?.(prior);
      if (!after)
        throw new Error('A work plan is drafted against the published app.');
      return [draftWorkPlan(workPlanOffers(after), input)];
    },
  },
  builder: { reviewLabel: (label) => `Work plan “${label}”` },
});
