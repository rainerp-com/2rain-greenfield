import { timelineDigest } from '@north-star/canonical-model';

import { addTimelineViewRevision } from '../apply/timeline-view.js';
import {
  TimelineViewDraft,
  draftTimelineViewFromInput,
  timelineViewTargets,
} from '../timeline-view-revision.js';
import { defineChangeKind } from './descriptor.js';

/** CHANGE-KIND-SCAFFOLD-1: a timeline grouped by a link (TIMELINE-VIEW-S1). */
export const timelineView = defineChangeKind({
  kind: 'addTimelineViewRevision',
  upgrade: true,
  takenOff: {
    holds: 'nothing',
    seal: (patch) => ({ ...patch, resultDigest: timelineDigest(patch.body) }),
  },
  boardRevision: true,
  replayBlockingId: { expected: (patch) => patch.revisionId },
  refusal: {
    code: 'CUSTOMIZE_TIMELINE_VIEW_CONFLICT',
    repairable: true,
    rules: [
      'A timeline shows the records of a type with a List, one row per record a single link of that type points to, and a bar from a start to a finish field of the same kind, with up to three facts from its List. It may also show a number from the List as percent done, a single link to the type itself as what a record waits for, and a warning when bars in one row overlap.',
    ],
  },
  targets: {
    key: 'timelines',
    offers: (definition) =>
      timelineViewTargets(
        definition as unknown as Parameters<typeof timelineViewTargets>[0],
      ),
  },
  apply: (authored, patch, { previous, board }) =>
    addTimelineViewRevision(authored, patch, previous, board),
  drafter: {
    input: TimelineViewDraft,
    guidance:
      'Show the records of a type as bars from a start to a finish (a Gantt or project timeline). There is one row per record a single link of that type points to (a project, site or customer). Choose the type by entity ID; relationId is one of its listed links (default: the first); start and finish are two listed dates, or two listed date and times (default: the first two). Up to three facts. Optional: progressFieldId, a listed number read as percent done; afterRelationId, one of its listed links to itself, saying what a record waits for; warnOverlap true says when two bars in one row overlap (use it when a row is one machine, unit or person). Naming an existing timeline (surface) revises it; lifecycle retired removes it. Publishing adds no permissions and changes no records.',
    toMembers: ({ input, definitionAfter, prior }) => [
      draftTimelineViewFromInput(
        definitionAfter?.(prior) ??
          (() => {
            throw new Error('A timeline is drafted against the published app.');
          })(),
        input,
      ),
    ],
  },
  builder: { reviewLabel: (label) => `Timeline “${label}”` },
});
