import {
  applyTimelineViewRevision,
  timelineViewMessage,
} from '../timeline-view-revision.js';
import type { BoardApplyProblem, BoardCheck } from '../board-revision.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** TIMELINE-VIEW slice 1: a timeline grouped by a link (docs/design-notes/TIMELINE-VIEW.md §3.1). */
export function addTimelineViewRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addTimelineViewRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined },
): Outcome | null {
  const problem = applyTimelineViewRevision(
    authored,
    patch,
    previous,
    board.check,
  );
  return problem
    ? refusal('CUSTOMIZE_TIMELINE_VIEW_CONFLICT', timelineViewMessage(problem))
    : null;
}
