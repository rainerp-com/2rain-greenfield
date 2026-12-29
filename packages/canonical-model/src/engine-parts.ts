/**
 * BOOKS-PARTS-1: what belongs together of what engines offer. An engine names a
 * part once; an entry of `step-catalog.ts`, a source of `engine-sources.ts`, a
 * fact of `engine-facts.ts` or `record-fact.ts` may say which part it is of. A
 * company adds a part to its pages and takes it off; what is of no part is
 * offered as before.
 *
 * No part is ever "on": it is there while one of its buttons, or a list over its
 * rows, stands in the design (`placed-parts.ts`). No reader names a part.
 */
import { compareCodeUnits } from './diagnostics.js';

const CANONICAL_ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:part\.[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u;

export interface EnginePart {
  readonly partId: string;
  readonly label: string;
  /** What it is for, for whoever adds it: a whole sentence. */
  readonly about: string;
  /** What stays, and what then waits, once it is taken off; read before the yes. */
  readonly takenOff: readonly string[];
  /** What it does by the clock, and what of that stops when it is taken off.
   * `none` where nothing of it runs without a person. */
  readonly clock: 'none' | { readonly takenOff: string };
}

const parts = new Map<string, EnginePart>();
const whole = (text: string) => /^\S.*[.!?]$/su.test(text);

export function registerEnginePart(part: EnginePart): void {
  const prior = parts.get(part.partId);
  if (prior && prior !== part)
    throw new Error(`Engine part ${part.partId} is registered twice`);
  if (
    !CANONICAL_ID.test(part.partId) ||
    part.partId.length > 180 ||
    !part.label.trim() ||
    !part.takenOff.length ||
    ![
      part.about,
      ...part.takenOff,
      ...(part.clock === 'none' ? [] : [part.clock.takenOff]),
    ].every(whole)
  )
    throw new Error(`Engine part ${part.partId} is not well formed`);
  parts.set(part.partId, part);
}

export const enginePart = (partId: string): EnginePart | undefined =>
  parts.get(partId);
/** Every part there is, by its ID: no locale orders a canonical contract. */
export const engineParts = (): readonly EnginePart[] =>
  [...parts.values()].sort((a, b) => compareCodeUnits(a.partId, b.partId));
