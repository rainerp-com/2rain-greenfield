import { applyResourceRowsRevision, resourceRowsMessage, } from '../resource-rows-revision.js';
import { refusal } from './shared.js';
/** X17-S4 slice 4a: a resource-row calendar (docs/design-notes/X17-S4.md §1). */
export function addCalendarResourceRowsRevision(authored, patch, previous, board) {
    const problem = applyResourceRowsRevision(authored, patch, previous, board.check);
    return problem
        ? refusal('CUSTOMIZE_RESOURCE_ROWS_CONFLICT', resourceRowsMessage(problem))
        : null;
}
