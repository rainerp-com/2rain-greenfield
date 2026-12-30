/**
 * Customize patch application, layout (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { applyLayoutRevision } from '../layout-revision.js';
import { refusal } from './shared.js';
export function addLayoutRevision(authored, patch, previous, layoutReplay) {
    if (previous.some((p) => p.kind === 'addLayoutRevision' && p.revisionId === patch.revisionId))
        return refusal('CUSTOMIZE_LAYOUT_CONFLICT', 'This revision ID has already been used.');
    const createdIds = new Set(patch.edits.filter((e) => e.kind === 'createSection').map((e) => e.id));
    if (previous.some((p) => p.kind === 'addLayoutRevision' &&
        p.edits.some((e) => e.kind === 'createSection' && createdIds.has(e.id))))
        return refusal('CUSTOMIZE_LAYOUT_CONFLICT', 'A section already owns that ID.');
    const problem = applyLayoutRevision(authored, patch, layoutReplay);
    return problem ? refusal('CUSTOMIZE_LAYOUT_CONFLICT', problem) : null;
}
