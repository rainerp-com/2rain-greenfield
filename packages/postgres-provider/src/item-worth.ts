/**
 * LOT-EXPIRY-1: what an item is worth on average, as its own list says it to
 * one person, and what so many of it are worth. The one place for both.
 */
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
} from '../../runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { display, exact, multiply } from './inventory-valuation.js';
import {
  itemValueListQuery,
  NOT_TOLD,
} from './inventory-valuation-read-model.js';

export interface ItemWorth {
  readonly average: string | null;
  readonly onHand: string;
  readonly whole: string;
  /** How many of it have no known cost; '0' when every one has. */
  readonly unvalued: string;
  /** Its cost is there and not this person's to see: never told as none. */
  readonly kept?: true;
}

/** What so many of an item are worth: all of it is exactly the item's value,
 * a part is that many at its average. Null in two currencies, or while some of
 * the item have no known cost: the average is that of the others, and which
 * lot those are in is not known. */
export function lotValue(
  worth: ItemWorth | undefined,
  quantity: string,
): string | null {
  const said = /^([A-Z]{3}) (\d+(?:\.\d+)?)$/u.exec(worth?.average ?? '');
  if (!worth || !said || worth.unvalued !== '0') return null;
  return worth.onHand === quantity && worth.whole.startsWith(`${said[1]!} `)
    ? worth.whole
    : `${said[1]!} ${display(multiply(exact(said[2]!), exact(quantity)), 2)}`;
}

/** What each item is worth on average, as the page "Inventory value" says
 * it to this person; null when they may not see it. */
export async function itemWorths(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  wanted: ReadonlySet<string>,
): Promise<ReadonlyMap<string, ItemWorth> | null> {
  const query = itemValueListQuery(view);
  if (!query) return null;
  const { queryId, legalEntityScope, readModel } = query;
  const worth = new Map<string, ItemWorth>();
  let cursor: string | null = null;
  try {
    do {
      const { records, listCoverage }: SemanticQueryResultEnvelope =
        await queries.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            includeArchived: true,
            [legalEntityScope.operand.parameterId]: company,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: 100,
              relationLabels: [],
              search: '',
              sort: [],
            },
          },
        });
      for (const { recordId, values } of records) {
        if (!wanted.has(recordId)) continue;
        const figure = (key: string) => values[readModel.resultFields[key]!];
        const average = figure('average_cost');
        // Left out of the answer: this person may not see it.
        if (average === undefined) return null;
        worth.set(recordId, {
          average: typeof average === 'string' ? average : null,
          onHand: String(figure('on_hand') ?? ''),
          whole: String(figure('inventory_value') ?? ''),
          unvalued: String(figure('unvalued_quantity') ?? ''),
          ...(figure('unvalued_quantity') === NOT_TOLD && { kept: true }),
        });
      }
      cursor =
        worth.size < wanted.size && listCoverage?.hasMore
          ? listCoverage.nextCursor
          : null;
    } while (cursor);
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
  return worth;
}
