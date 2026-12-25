/**
 * READ-SCOPE-1, part 3: the jobs, parts and mark-ups of LOOKUP-KEEP-1 with a
 * role that may read all of them and never what an item costs.
 */
import {
  hide,
  permission,
  shopOf,
  technicianRole,
} from './role-reads-fixture.js';
import {
  BANDS,
  field,
  ITEM_PRICE,
  ITEM_STEPS,
  PARTS,
  STARTING_RULES,
  STARTING_SETUP,
} from './starting-values-fixture.js';

type Row = Record<string, unknown>;
export const PERCENT = field(`${BANDS}_percent`);
export const UP_TO = field(`${BANDS}_cost_up_to`);
export const LOOKED_UP = `${ITEM_PRICE}_looked_up`;
export const COMES_FROM = `${ITEM_PRICE}_comes_from`;
/** Customers and items are read by everybody who reads a job. */
export const readsJobs = (authored: Row) =>
  technicianRole(authored, [permission('party_read'), permission('item_read')]);
/** The tick: the price of an item on a part, without its cost. */
export const showItemPrice = { ...hide(PARTS), shownPrices: [ITEM_PRICE] };

export const priceShop = (...changes: readonly unknown[]) =>
  shopOf(
    [...STARTING_SETUP, ...ITEM_STEPS.slice(0, 1)].map((s) => s.draft()),
    readsJobs,
    ...[...STARTING_RULES, ...ITEM_STEPS.slice(1)].map((s) => s.draft()),
    ...changes,
  );
