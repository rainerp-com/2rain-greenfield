/**
 * BOOKS-PARTS-1: the application of a company that added every part of every
 * engine to the page of its company, by the ordinary change and by nothing else.
 */
import { engineParts } from '../../packages/canonical-model/src/engine-parts.js';
import '../../packages/canonical-model/src/books-acts.js';
import { asSaved } from './as-saved.js';

type Design = Record<string, unknown>;

export const COMPANY_PAGE = 'northstar.app:surface.legal_entity_detail';
export const withAllParts = (design: Design): Design => ({
  ...engineParts().reduce<Design>(
    (now, { partId }) =>
      asSaved(now, {
        kind: 'declareEnginePart',
        part: partId,
        page: COMPANY_PAGE,
        show: true,
      }),
    design,
  ),
  // Still ours: the tests boot it as the application itself.
  package: design.package,
});
