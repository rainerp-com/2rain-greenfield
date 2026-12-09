import {
  applyResourceRowsRevision,
  resourceRowsMessage,
} from '../resource-rows-revision.js';
import type { BoardApplyProblem, BoardCheck } from '../board-revision.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** X17-S4 slice 4a: a resource-row calendar (docs/design-notes/X17-S4.md §1). */
export function addCalendarResourceRowsRevision(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addCalendarResourceRowsRevision' }
  >,
  previous: readonly SingleCustomizationPatch[],
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined },
): Outcome | null {
  const problem = applyResourceRowsRevision(
    authored,
    patch,
    previous,
    board.check,
  );
  return problem
    ? refusal('CUSTOMIZE_RESOURCE_ROWS_CONFLICT', resourceRowsMessage(problem))
    : null;
}
