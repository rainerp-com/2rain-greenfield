/**
 * Customize patch application, popup (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  boundPopupOption,
  checkButtonShape,
  checkEngineButton,
  type PopupOption,
  type PopupRevision,
} from '../../../canonical-model/src/popup-actions.js';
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
    normalizeApplicationPackage(authored);
    // A release holds what the company said of a button of an engine's act and
    // compiles nothing from its entry. Here only its shape is asked: what the
    // entry or a field says is asked while it is drafted
    // (`engineButtonsProblem`), so a changed entry, or one that went, leaves the
    // button idle and stops no later change and no upgrade.
    if (revision.target.kind === 'engineAction')
      checkButtonShape(surface, revision);
  } catch (error) {
    return fail(
      error instanceof CanonicalModelError
        ? error.diagnostics.map((d) => d.rule).join('. ')
        : String(error),
    );
  }
  return null;
}

/** Why a button of a catalogue's entry cannot be drafted as it is, or null. */
export function engineButtonProblem(
  options: readonly PopupOption[],
  revision: PopupRevision,
): string | null {
  const option = boundPopupOption(options, revision);
  if (
    !option ||
    option.idle ||
    option.target.contractVersion !== revision.target.contractVersion
  )
    return 'What this button does is not there for this page, or changed since. Open the button and choose again.';
  try {
    checkEngineButton(options, revision);
    // A part that was taken off since leaves its button idle, as a removed
    // entry does.
    return revision.part === undefined ||
      option.parts?.some(({ id }) => id === revision.part)
      ? null
      : 'The part this button stands in is not on the page, or does not show what the button acts on. Choose another place.';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
