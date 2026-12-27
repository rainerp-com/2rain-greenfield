/**
 * Customize patch application, popup (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  boundPopupOption,
  popupOptions,
  type PopupRevision,
} from '../../../canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../../canonical-model/src/layout.js';
import {
  canonicalize,
  normalizeApplicationPackage,
  CanonicalModelError,
} from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

export function addPopupActionRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addPopupActionRevision' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  if (patch.target.kind === 'workflowStart')
    return unsupported(
      'manually startable workflow',
      'This release does not provide a manually startable workflow operation.',
    );
  const surface = list(authored, 'surfaces').find(
    (s) => s.surfaceId === patch.surface,
  );
  const fail = (message: string) =>
    refusal('CUSTOMIZE_POPUP_CONFLICT', message);
  if (!surface) return fail('The record page is unavailable.');
  const { kind, ...revision } = patch;
  // Without its engine a button of its action is idle; it is never added so.
  if (
    revision.target.kind === 'engineAction' &&
    revision.status === 'active' &&
    !boundPopupOption(popupOptions(asDefinition(authored), surface), revision)
  )
    return fail('The engine action is not there for this page.');
  const revisions = (surface.popupActions ?? []) as PopupRevision[];
  const prior = revisions.find((r) => r.actionId === patch.actionId);
  if (
    (prior?.revisionId ?? null) !== patch.predecessor ||
    prior?.status === 'retired' ||
    (!prior && patch.status === 'retired') ||
    previous.some(
      (p) =>
        p.kind === kind &&
        (p.revisionId === patch.revisionId ||
          (p.actionId === patch.actionId && p.surface !== patch.surface)),
    )
  )
    return fail('The button revision is stale or its ID is already in use.');
  if (
    patch.status === 'retired' &&
    prior &&
    canonicalize({
      ...prior,
      predecessor: patch.predecessor,
      revisionId: patch.revisionId,
      status: 'retired',
    }) !== canonicalize(revision)
  )
    return fail('Retire the current version of the button.');
  surface.popupActions = [
    ...revisions.filter((r) => r.actionId !== patch.actionId),
    revision,
  ];
  try {
    normalizeApplicationPackage(authored);
  } catch (error) {
    return fail(
      error instanceof CanonicalModelError
        ? error.diagnostics.map((d) => d.rule).join('. ')
        : String(error),
    );
  }
  return null;
}

const asDefinition = (authored: Json) =>
  authored as unknown as LayoutDefinition;
