/**
 * Customize patch application, board (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  applyBoardRevision,
  type BoardApplyProblem,
  type BoardCheck,
} from '../board-revision.js';
import type { BoardSource } from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

export function addBoardViewRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addBoardViewRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined },
): Outcome | null {
  const problem = previous.some(
    (p) =>
      p.kind === 'addBoardViewRevision' && p.revisionId === patch.revisionId,
  )
    ? {
        message: 'This Board revision ID has already been used.',
        conflicts: [],
      }
    : applyBoardRevision(
        authored as unknown as BoardSource & { surfaces: Json[] },
        patch,
        board.check,
      );
  if (problem) board.problem = problem;
  return problem ? refusal('CUSTOMIZE_BOARD_CONFLICT', problem.message) : null;
}
