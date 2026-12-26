import {
  stepDeadlineProblem,
  type StepDeadline,
} from '../../../canonical-model/src/step-deadline.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
  version,
} from './shared.js';

/**
 * FIRST-PAGE-1: the day one stage of one record type must be done by, or that
 * day taken off. No permission, action, stored value or schedule is written.
 */
export function applyStepDeadline(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareStepDeadline' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_STEP_DEADLINE_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (one) => one.entityId === patch.entity && one.lifecycle !== 'retired',
  );
  if (!entity || !isTenantId(patch.entity))
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const all = (authored.stepDeadlines ?? []) as StepDeadline[];
  const before = all.find(
    (one) => one.entityId === patch.entity && one.stateId === patch.state,
  );
  const others = all.filter((one) => one !== before);
  if (patch.remove) {
    if (!before)
      return refuse('This stage has no day it must be done by to take off.');
    if (others.length) authored.stepDeadlines = others;
    else delete authored.stepDeadlines;
    return null;
  }
  const weekdays = [...new Set(patch.weekdays ?? [])].sort();
  if ((patch.dayField === undefined) === (patch.days === undefined))
    return refuse(
      'Choose the date it must be done by, or type a number of days after it began: one of the two.',
    );
  if (patch.dayField !== undefined && weekdays.length)
    return refuse(
      'Working days are for a number of days. A date is that date; leave the weekdays unticked.',
    );
  if ((patch.closedFrom ?? patch.closedTo) !== undefined && !weekdays.length)
    return refuse(
      'Tick the days you work, so that closed days can be left out of them.',
    );
  if (patch.closedTo !== undefined && patch.closedFrom === undefined)
    return refuse('Choose the date a closed day begins too.');
  const count = Number(patch.days);
  if (patch.days !== undefined && count > 366)
    return refuse('Type 366 days at most.');
  if (weekdays.length && count === 0)
    return refuse(
      'Type 1 working day or more. For the day it began, type 0 and tick no weekday.',
    );
  const closedType = list(authored, 'fields').find(
    (one) => one.fieldId === patch.closedFrom,
  )?.entity as Json | undefined;
  const by: StepDeadline['by'] =
    patch.dayField !== undefined
      ? { kind: 'field', fieldId: patch.dayField }
      : weekdays.length === 0
        ? { kind: 'days', count }
        : {
            kind: 'workingDays',
            count,
            weekdays: weekdays.map(Number),
            ...(patch.closedFrom !== undefined && {
              closed: {
                entityId: String(closedType?.targetId),
                fromFieldId: patch.closedFrom,
                ...(patch.closedTo !== undefined && {
                  toFieldId: patch.closedTo,
                }),
              },
            }),
          };
  if (before && JSON.stringify(before.by) === JSON.stringify(by))
    return refuse('This stage must be done by exactly that day already.');
  authored.stepDeadlines = [
    ...others,
    {
      schemaVersion: version,
      entityId: patch.entity,
      stateId: patch.state,
      by,
    },
  ];
  const problem = stepDeadlineProblem(authored);
  return problem ? refuse(problem.message) : null;
}
