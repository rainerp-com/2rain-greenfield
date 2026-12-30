/**
 * Customize patch application, map (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { applyMapRevision } from '../map-revision.js';
import { isTenantId, namespaceOf, refusal, } from './shared.js';
export function addMapPlacement(authored, patch) {
    if (!isTenantId(patch.placementId) ||
        !patch.placementId.startsWith(namespaceOf(authored) + ':placement.'))
        return refusal('CUSTOMIZE_TARGET_NOT_FOUND', 'Use a tenant map placement ID.');
    const { schemaVersion, placementId, sectionId, surfaceId, fieldId } = patch;
    const placement = {
        schemaVersion,
        placementId,
        sectionId,
        surfaceId,
        fieldId,
    };
    authored.mapPlacements = [
        ...(authored.mapPlacements ?? []),
        placement,
    ];
    return null;
}
export function addMapViewRevision(authored, patch, previous, board) {
    if (previous.some((p) => p.kind === 'addMapViewRevision' && p.revisionId === patch.revisionId))
        return refusal('CUSTOMIZE_MAP_CONFLICT', 'This Map revision ID has already been used.');
    const problem = applyMapRevision(authored, patch, board.check);
    if (problem)
        board.problem = problem;
    return problem ? refusal('CUSTOMIZE_MAP_CONFLICT', problem.message) : null;
}
