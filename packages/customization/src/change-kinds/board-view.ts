import { boardDigest } from '@north-star/canonical-model';
import { z } from 'zod';
import { addBoardViewRevision } from '../apply/board.js';
import {
  boardTargets,
  defaultBoardChoices,
  draftBoardRevision,
} from '../board-revision.js';
import type { CustomizationTargets } from '../targets.js';
import { defineChangeKind } from './descriptor.js';
import { draftId, draftName, sameLabel } from './draft-ids.js';

/** CHANGE-KIND-SCAFFOLD-1: a board view of a list (ADR-0086). */
export const boardView = defineChangeKind({
  kind: 'addBoardViewRevision',
  upgrade: true,
  takenOff: {
    holds: 'nothing',
    seal: (patch) => ({ ...patch, resultDigest: boardDigest(patch.body) }),
  },
  boardRevision: true,
  refusal: {
    code: 'CUSTOMIZE_BOARD_CONFLICT',
    repairable: true,
    rules: [
      "A board groups a list by its record type's lifecycle: choose stages from that lifecycle, moves between the chosen stages and at most three facts.",
    ],
  },
  targets: {
    key: 'boards',
    offers: (definition) =>
      boardTargets(definition as unknown as Parameters<typeof boardTargets>[0]),
  },
  apply: (authored, patch, { previous, board }) =>
    addBoardViewRevision(authored, patch, previous, board),
  drafter: {
    input: z.strictObject({
      kind: z.literal('addBoardViewRevision'),
      surface: draftId.optional(),
      entity: draftId.optional(),
      label: draftName,
      stageIds: z.array(draftId).min(1).max(64).optional(),
      operationIds: z.array(draftId).max(64).optional(),
      factFieldIds: z.array(draftId).max(3).optional(),
    }),
    guidance:
      "A board view of a list grouped by lifecycle stage. Name a listed board collection by its list surface ID, or, inside a change set, name a record type created earlier in it (with its lifecycle declared earlier too) by its entity ID. stageIds (state IDs or state labels) default to every stage; operationIds and factFieldIds default to the builder's offer.",
    selection: true,
    toMembers: ({ req, local }) => [boardMember(req, local())],
  },
  builder: { reviewLabel: () => 'Board view revision' },
});

/** Moved verbatim from ai-draft.ts (convertMember). */
function boardMember(
  req: Record<string, unknown>,
  targets: CustomizationTargets,
) {
  const target = targets.boards?.find(
    (t) =>
      !t.retireOnly &&
      ((req.surface !== undefined && t.frame.listSurfaceId === req.surface) ||
        (req.surface === undefined &&
          req.entity !== undefined &&
          t.frame.entityId === req.entity)),
  );
  const ids = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((id) => typeof id === 'string');
  if (
    !target ||
    typeof req.label !== 'string' ||
    (req.stageIds !== undefined && !ids(req.stageIds)) ||
    (req.operationIds !== undefined && !ids(req.operationIds)) ||
    (req.factFieldIds !== undefined && !ids(req.factFieldIds))
  )
    throw new Error(
      'Choose a listed board collection (or a record type created earlier in this change set, with its lifecycle declared earlier too) and its lifecycle stages.',
    );
  const stateIds = ids(req.stageIds)
    ? req.stageIds.map((wanted) => {
        const stage = target.stages.find(
          (s) => s.stateId === wanted || sameLabel(s.label, wanted),
        );
        if (!stage)
          throw new Error(
            `There is no stage "${wanted}"; choose from ${target.stages.map((s) => s.label).join(', ')}.`,
          );
        return stage.stateId;
      })
    : target.stages.map((s) => s.stateId);
  // The drafter may leave moves or facts to the builder's default offer; the
  // patch still records the resulting explicit IDs.
  const offered = defaultBoardChoices(target, stateIds);
  return draftBoardRevision(target, req.label, {
    stateIds,
    operationIds: ids(req.operationIds)
      ? req.operationIds
      : offered.operationIds,
    factFieldIds: ids(req.factFieldIds)
      ? req.factFieldIds
      : offered.factFieldIds,
  });
}
