import { applyCalendarRevision } from '../calendar-revision.js';
import { type BoardApplyProblem, type BoardCheck } from '../board-revision.js';
import type { BoardSource } from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

export function addCalendarViewRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addCalendarViewRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined },
): Outcome | null {
  const problem = previous.some(
    (p) =>
      p.kind === 'addCalendarViewRevision' && p.revisionId === patch.revisionId,
  )
    ? {
        message: 'This Calendar revision ID has already been used.',
        conflicts: [],
      }
    : applyCalendarRevision(
        authored as unknown as BoardSource & { surfaces: Json[] },
        patch,
        board.check,
      );
  if (problem) board.problem = problem;
  return problem
    ? refusal('CUSTOMIZE_CALENDAR_CONFLICT', problem.message)
    : null;
}
