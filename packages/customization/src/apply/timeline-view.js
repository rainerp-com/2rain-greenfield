import { applyTimelineViewRevision, timelineViewMessage, } from '../timeline-view-revision.js';
import { refusal } from './shared.js';
/** TIMELINE-VIEW slice 1: a timeline grouped by a link (docs/design-notes/TIMELINE-VIEW.md §3.1). */
export function addTimelineViewRevision(authored, patch, previous, board) {
    const problem = applyTimelineViewRevision(authored, patch, previous, board.check);
    return problem
        ? refusal('CUSTOMIZE_TIMELINE_VIEW_CONFLICT', timelineViewMessage(problem))
        : null;
}
