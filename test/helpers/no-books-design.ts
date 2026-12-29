/** BOOKS-PARTS-1: the application as a new company starts with it, without one
 * thing of the books on a page, and what a company adds to it. */
import { asSaved } from './as-saved.js';
import { baseAuthored } from './monthly-books-designs.js';

type Design = Record<string, unknown>;

export function withoutBooks(): Design {
  const design = structuredClone(baseAuthored()) as Design;
  for (const surface of design.surfaces as Design[]) {
    const composition = surface.composition as Design | undefined;
    if (surface.surfaceId === 'northstar.app:surface.legal_entity_detail')
      surface.composition = { ...composition, actions: [] };
  }
  return { ...design, placedThings: [] };
}
/** Each change as Save writes it, one after the other. */
export const addTo = (design: Design, ...changes: readonly unknown[]): Design =>
  changes.reduce<Design>(asSaved, design);
export const partOn = (name: string, type: string, show = true) => ({
  kind: 'declareEnginePart',
  part: `northstar.ledger:part.${name}`,
  page: `northstar.app:surface.${type}_detail`,
  show,
});
