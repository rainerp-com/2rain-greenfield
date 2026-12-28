/**
 * Customize patch application, presentation (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  compilePresentation,
  PresentationProblem,
} from '../../../canonical-model/src/surface-presentation.js';
import {
  normalizeApplicationPackage,
  CanonicalModelError,
} from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

export function addPresentationRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addPresentationRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  identityOnly: boolean,
): Outcome | null {
  // UI-CUSTOM-1: one current revision per surface, edited and retired by
  // its predecessor; normalization compiles it (an active one only).
  const surface = list(authored, 'surfaces').find(
    (s) => s.surfaceId === patch.surface,
  );
  const fail = (message: string) =>
    refusal('CUSTOMIZE_PRESENTATION_CONFLICT', message);
  if (
    !surface ||
    !(
      (surface.archetype === 'list' && surface.list) ||
      (surface.archetype === 'record' && surface.surfaceRole === 'record')
    )
  )
    return fail('Choose a list or a record page to present.');
  const { kind, ...revision } = patch;
  const prior = surface.presentation as
    { revisionId: string; status: string } | undefined;
  const stalePresentation = (prior?.revisionId ?? null) !== patch.predecessor;
  // A retired presentation is followed by a new one (a list has only one
  // presentation); only retiring what is not active is refused.
  if (
    stalePresentation ||
    (prior?.status !== 'active' && patch.status === 'retired') ||
    previous.some((p) => p.kind === kind && p.revisionId === patch.revisionId)
  )
    return fail(
      'The presentation revision is stale or its ID is already in use.',
    );
  surface.presentation = revision;
  // A superseded revision is replayed by identity only; its successor,
  // checked in full, replaces it.
  if (identityOnly) return null;
  try {
    // The authoring gates run here, on the authoring base only.
    const model = normalizeApplicationPackage(authored) as unknown as {
      surfaces: Json[];
    };
    compilePresentation(
      model as unknown as Parameters<typeof compilePresentation>[0],
      model.surfaces.find((s) => s.surfaceId === patch.surface)!,
      'authoring',
    );
  } catch (error) {
    if (error instanceof PresentationProblem) return fail(error.message);
    return fail(
      error instanceof CanonicalModelError
        ? error.diagnostics.map((d) => d.rule).join('. ')
        : String(error),
    );
  }
  return null;
}
