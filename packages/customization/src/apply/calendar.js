import { applyCalendarRevision } from '../calendar-revision.js';
import { refusal } from './shared.js';
export function addCalendarViewRevision(authored, patch, previous, board) {
    const problem = previous.some((p) => p.kind === 'addCalendarViewRevision' && p.revisionId === patch.revisionId)
        ? {
            message: 'This Calendar revision ID has already been used.',
            conflicts: [],
        }
        : applyCalendarRevision(authored, patch, board.check);
    if (problem)
        board.problem = problem;
    return problem
        ? refusal('CUSTOMIZE_CALENDAR_CONFLICT', problem.message)
        : null;
}
