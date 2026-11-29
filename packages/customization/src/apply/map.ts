/**
 * Customize patch application, map (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { applyMapRevision } from '../map-revision.js';
import type { BoardApplyProblem, BoardCheck } from '../board-revision.js';
import type { BoardSource } from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  namespaceOf,
  refusal,
} from './shared.js';

export function addMapPlacement(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addMapPlacement' }>,
): Outcome | null {
  if (
    !isTenantId(patch.placementId) ||
    !patch.placementId.startsWith(namespaceOf(authored) + ':placement.')
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use a tenant map placement ID.',
    );
  const { schemaVersion, placementId, sectionId, surfaceId, fieldId } = patch;
  const placement = {
    schemaVersion,
    placementId,
    sectionId,
    surfaceId,
    fieldId,
  };
  authored.mapPlacements = [
    ...((authored.mapPlacements as Json[]) ?? []),
    placement,
  ];
  return null;
}

export function addMapViewRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addMapViewRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined },
): Outcome | null {
  if (
    previous.some(
      (p) =>
        p.kind === 'addMapViewRevision' && p.revisionId === patch.revisionId,
    )
  )
    return refusal(
      'CUSTOMIZE_MAP_CONFLICT',
      'This Map revision ID has already been used.',
    );
  const problem = applyMapRevision(
    authored as unknown as BoardSource & { surfaces: Json[] },
    patch,
    board.check,
  );
  if (problem) board.problem = problem;
  return problem ? refusal('CUSTOMIZE_MAP_CONFLICT', problem.message) : null;
}
