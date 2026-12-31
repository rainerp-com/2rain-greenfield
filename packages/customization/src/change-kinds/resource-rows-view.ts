import { timelineDigest } from '@north-star/canonical-model';

import { addCalendarResourceRowsRevision } from '../apply/resource-rows.js';
import {
  ResourceRowsDraft,
  draftResourceRowsRevision,
  resourceRowsTargets,
} from '../resource-rows-revision.js';
import { defineChangeKind } from './descriptor.js';

/** CHANGE-KIND-SCAFFOLD-1: a resource-row calendar (X17-S4 slice 4a). */
export const resourceRowsView = defineChangeKind({
  kind: 'addCalendarResourceRowsRevision',
  upgrade: true,
  takenOff: {
    holds: 'nothing',
    seal: (patch) => ({ ...patch, resultDigest: timelineDigest(patch.body) }),
  },
  boardRevision: true,
  replayBlockingId: { expected: (patch) => patch.revisionId },
  refusal: {
    code: 'CUSTOMIZE_RESOURCE_ROWS_CONFLICT',
    repairable: true,
    rules: [
      "A resource-row calendar shows 1 to 20 declared unit roles of one company-owned record type, on the company business calendar, with up to three facts from its List. To show a new role, revise the existing calendar; a calendar that a booking set uses to choose resources cannot be removed or lose that set's roles.",
    ],
  },
  targets: {
    key: 'resourceRows',
    offers: (definition) =>
      resourceRowsTargets(
        definition as unknown as Parameters<typeof resourceRowsTargets>[0],
      ),
  },
  apply: (authored, patch, { previous, board }) =>
    addCalendarResourceRowsRevision(authored, patch, previous, board),
  drafter: {
    input: ResourceRowsDraft,
    guidance:
      'A day timeline with one row per booked resource (unit, truck, person). Each owner record (a job, order or visit) has a bar for its agreed hours. Choose the owner by entity ID; slotIds are its declared booking roles (default: all). Declare the roles earlier in the same change set or before. To show a new role, revise the existing calendar (surface) rather than adding a second. lifecycle retired removes a listed calendar. Publishing adds no bookings and no permissions.',
    toMembers: ({ input, definitionAfter, prior }) => [
      draftResourceRowsRevision(
        definitionAfter?.(prior) ??
          (() => {
            throw new Error(
              'A resource-row calendar is drafted against the published app.',
            );
          })(),
        input,
      ),
    ],
  },
  builder: { reviewLabel: (label) => `Resource-row calendar “${label}”` },
});
