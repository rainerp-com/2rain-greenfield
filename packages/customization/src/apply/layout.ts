/**
 * Customize patch application, layout (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { applyLayoutRevision, type LayoutReplay } from '../layout-revision.js';
import type { LayoutDefinition } from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

export function addLayoutRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addLayoutRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  layoutReplay: LayoutReplay | undefined,
): Outcome | null {
  if (
    previous.some(
      (p) =>
        p.kind === 'addLayoutRevision' && p.revisionId === patch.revisionId,
    )
  )
    return refusal(
      'CUSTOMIZE_LAYOUT_CONFLICT',
      'This revision ID has already been used.',
    );
  const createdIds = new Set(
    patch.edits.filter((e) => e.kind === 'createSection').map((e) => e.id),
  );
  if (
    previous.some(
      (p) =>
        p.kind === 'addLayoutRevision' &&
        p.edits.some((e) => e.kind === 'createSection' && createdIds.has(e.id)),
    )
  )
    return refusal(
      'CUSTOMIZE_LAYOUT_CONFLICT',
      'A section already owns that ID.',
    );
  const problem = applyLayoutRevision(
    authored as unknown as LayoutDefinition,
    patch,
    layoutReplay,
  );
  return problem ? refusal('CUSTOMIZE_LAYOUT_CONFLICT', problem) : null;
}
