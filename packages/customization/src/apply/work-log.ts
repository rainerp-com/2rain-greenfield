import { applyWorkLog, workLogMessage } from '../work-log.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** WORK-LOG slice 1: the block on a record type (§5.1). */
export function addWorkLog(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addWorkLog' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const problem = applyWorkLog(authored, patch, previous);
  return problem
    ? refusal(
        'CUSTOMIZE_WORK_LOG_INVALID',
        workLogMessage(problem.cause, problem.words),
      )
    : null;
}
