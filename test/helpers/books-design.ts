/**
 * BOOKS-PARTS-1: the application of a company that added every part of every
 * engine there is room for to the page of its company, by the ordinary change and by nothing else.
 */
import { engineParts } from '../../packages/canonical-model/src/engine-parts.js';
import '../../packages/canonical-model/src/books-acts.js';
import { asSaved } from './as-saved.js';

type Design = Record<string, unknown>;

export const COMPANY_PAGE = 'northstar.app:surface.legal_entity_detail';
/** BATCH-301: with every part the page of the company is full. A test that puts
 * buttons of its own there takes off the one part it is not about. */
export const NO_OTHER_CURRENCIES = {
  kind: 'declareEnginePart',
  part: 'northstar.ledger:part.other_currencies',
  page: COMPANY_PAGE,
  show: false,
} as const;
/** RULE-ACCOUNT-1: so the one after that has no room there; its tests put its
 * button on a page of their own. */
const NO_ROOM: readonly string[] = ['northstar.ledger:part.which_account'];
export const withAllParts = (design: Design): Design => ({
  ...engineParts()
    .filter(({ partId }) => !NO_ROOM.includes(partId))
    .reduce<Design>(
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
