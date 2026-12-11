import {
  applyShiftPattern,
  applyWorkSchedule,
  scheduleMessage,
} from '../work-schedule.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** SHIFTS slice 1: one release-wide shift pattern (§4.1). */
export function declareShiftPattern(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareShiftPattern' }>,
): Outcome | null {
  const problem = applyShiftPattern(authored, patch);
  return problem
    ? refusal(
        'CUSTOMIZE_SHIFTS_INVALID',
        scheduleMessage(problem.cause, problem.words),
      )
    : null;
}

/** SHIFTS slice 1: the schedule block on a worker record type (§4.2). */
export function addWorkSchedule(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addWorkSchedule' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const problem = applyWorkSchedule(authored, patch, previous);
  return problem
    ? refusal(
        'CUSTOMIZE_SHIFTS_INVALID',
        scheduleMessage(problem.cause, problem.words),
      )
    : null;
}
