import {
  applyTimeClockRules,
  applyTimeEntries,
  timeClockMessage,
} from '../time-clock.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** TIME-CLOCK slice 1: the block on a record type (§5.1). */
export function addTimeEntries(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addTimeEntries' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const problem = applyTimeEntries(authored, patch, previous);
  return problem
    ? refusal(
        'CUSTOMIZE_TIME_CLOCK_INVALID',
        timeClockMessage(problem.cause, problem.words),
      )
    : null;
}

/** TIME-CLOCK slice 1: the business's tenant-wide rules (§5.2). */
export function setTimeClockRules(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'setTimeClockRules' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const problem = applyTimeClockRules(authored, patch, previous);
  return problem
    ? refusal(
        'CUSTOMIZE_TIME_CLOCK_INVALID',
        timeClockMessage(problem.cause, problem.words),
      )
    : null;
}
