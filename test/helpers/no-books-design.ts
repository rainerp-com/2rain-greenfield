/** BOOKS-PARTS-1: the application as a new company starts with it, without one
 * thing of the books on a page, and what a company adds to it. */
import { asSaved } from './as-saved.js';
import { shippedApplication } from './design-in-use.js';

type Design = Record<string, unknown>;

export const withoutBooks = (): Design => shippedApplication();
/** Each change as Save writes it, one after the other. */
export const addTo = (design: Design, ...changes: readonly unknown[]): Design =>
  changes.reduce<Design>(asSaved, design);
export const partOn = (name: string, type: string, show = true) => ({
  kind: 'declareEnginePart',
  part: `northstar.ledger:part.${name}`,
  page: `northstar.app:surface.${type}_detail`,
  show,
});
