/**
 * Customize patch application, popup (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  boundPopupOption,
  checkEngineButton,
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
  // TICK-ACT-1: whether its action can be done there is asked when it is saved
  // (`newTickedButtonProblem`), never here: a recorded change always applies
  // again, and a button whose action went is idle.
  // A changed button of an engine's act or over ticked rows keeps its place in
  // the design. The buttons of Tasks went to the end when changed, and stored
  // designs hold that.
  surface.popupActions =
    prior &&
    (revision.target.kind === 'engineAction' ||
      revision.target.kind === 'tickedRows')
      ? revisions.map((r) => (r.actionId === patch.actionId ? revision : r))
      : [...revisions.filter((r) => r.actionId !== patch.actionId), revision];
  try {
    const model = normalizeApplicationPackage(authored);
    // A release holds what the company said of such a button and compiles
    // nothing from its entry. Where the entry went or changed since, the button
    // is idle: an upgrade that plays old changes again is not stopped by it. A
    // new one is refused as it is drafted (`engineButtonProblem`).
    if (
      revision.target.kind === 'engineAction' &&
      revision.status === 'active'
    ) {
      const problem = engineButtonProblem(
        model as unknown as LayoutDefinition,
        list(model as unknown as Json, 'surfaces').find(
          (one) => one.surfaceId === revision.surface,
        )!,
        revision,
      );
      if (problem && !problem.idle) return fail(problem.sentence);
    }
  } catch (error) {
    return fail(
      error instanceof CanonicalModelError
        ? error.diagnostics.map((d) => d.rule).join('. ')
        : String(error),
    );
  }
  return null;
}

/** Why a button of a catalogue's entry cannot be added as it is, or null. */
export function engineButtonProblem(
  definition: LayoutDefinition,
  surface: Json,
  revision: PopupRevision,
): { readonly sentence: string; readonly idle: boolean } | null {
  const options = popupOptions(definition, surface);
  const option = boundPopupOption(options, revision);
  if (
    !option ||
    option.idle ||
    option.target.contractVersion !== revision.target.contractVersion
  )
    return {
      sentence:
        'What this button does is not there for this page, or changed since. Open the button and choose again.',
      idle: true,
    };
  try {
    checkEngineButton(options, revision);
    return null;
  } catch (error) {
    return {
      sentence: error instanceof Error ? error.message : String(error),
      idle: false,
    };
  }
}
