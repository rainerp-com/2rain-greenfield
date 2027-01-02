/**
 * APP-QUALITY-1: the bar (`canonical-model/src/app-quality.ts`) as the
 * assistant is held to it: told before it drafts, and what its own change
 * brings is mended once before anybody sees the draft.
 */
import {
  APP_QUALITY_LIMITS,
  appQualityFindings,
  type AppQualityFinding,
} from '../../canonical-model/src/app-quality.js';

import { applyCustomizationPatches } from './apply.js';
import type { CustomizationPatch } from './patch.js';

type Design = Readonly<Record<string, unknown>>;

const keyOf = ({ code, on, says }: AppQualityFinding) =>
  JSON.stringify([code, on, code === 'menuTooLong' ? '' : says]);

/** What a change would bring that was not there before it, in words. */
export function appQualityOfChange(
  before: Design,
  change: CustomizationPatch,
): readonly AppQualityFinding[] {
  const applied = applyCustomizationPatches(before, [change]);
  if (!('authored' in applied)) return [];
  const stood = new Set(appQualityFindings(before).map(keyOf));
  return appQualityFindings(applied.authored).filter(
    (one) => !stood.has(keyOf(one)),
  );
}

/** The bar as it is told to the assistant before it drafts anything. */
export const APP_QUALITY_RULES: readonly string[] = [
  'When the person’s business transports, hires out, delivers or works at another place, design the destination/site and fulfilment or pickup method using their actual field/link blocks. Make the booked equipment or resource and the relevant site visible on the record and useful in the worklist. A stock depot is not a customer’s destination. Do not invent locations, book a resource by name only, or add these fields to unrelated businesses.',

  `Make screens a person can read at a glance. A new record asks at most ${String(APP_QUALITY_LIMITS.boxes)} things that must be filled in; the rest is optional, starts by itself or comes from a linked record. Never ask one amount once for each currency: the record has one currency.`,
  `Names are short and plain, as the person says them: at most ${String(APP_QUALITY_LIMITS.labelLetters)} letters for a box, ${String(APP_QUALITY_LIMITS.chipLetters)} for a stage or a view, ${String(APP_QUALITY_LIMITS.buttonLetters)} for a button. No computer words, no IDs, no underscores. At most ${String(APP_QUALITY_LIMITS.stages)} stages.`,
  'At the end of a new setup, for a wide list choose a first unfiltered All saved view with at most seven useful columns, and an All columns view with them all. Preserve any views the company already chose.',
  'Give every new record type the word for one of them in one (“Rental order” for “Rental orders”), so that its button says what it makes.',
];
