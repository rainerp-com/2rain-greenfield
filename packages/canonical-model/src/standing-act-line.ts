/**
 * STANDING-YES-1: the line of the catalogue an act stands on, as a digest. An
 * owner signs what the act is by that line; where we change what such an act may do,
 * the line changes, and every yes that rests on it ends.
 */
import { canonicalizeAndHash } from './canonicalize.js';
import { STEP_CATALOG, type ActNature } from './step-catalog.js';

const LINES: Readonly<Record<string, ActNature | undefined>> = {
  transitionStateEffect: STEP_CATALOG.move.nature,
  updateRecordEffect: STEP_CATALOG.setField.nature,
  registeredCapabilityEffect: STEP_CATALOG.makeRecord.nature,
};
export const standingActLine = (effect: { readonly kind: string }): string =>
  canonicalizeAndHash({
    effect: effect.kind,
    nature: LINES[effect.kind] ?? null,
  } as never).contentHash;
