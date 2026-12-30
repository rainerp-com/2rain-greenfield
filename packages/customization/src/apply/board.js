/**
 * Customize patch application, board (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { applyBoardRevision, } from '../board-revision.js';
import { refusal } from './shared.js';
export function addBoardViewRevision(authored, patch, previous, board) {
    const problem = previous.some((p) => p.kind === 'addBoardViewRevision' && p.revisionId === patch.revisionId)
        ? {
            message: 'This Board revision ID has already been used.',
            conflicts: [],
        }
        : applyBoardRevision(authored, patch, board.check);
    if (problem)
        board.problem = problem;
    return problem ? refusal('CUSTOMIZE_BOARD_CONFLICT', problem.message) : null;
}
