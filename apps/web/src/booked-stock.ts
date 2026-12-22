import type { BookedStock } from '../../../packages/canonical-model/src/booked-stock.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

/**
 * BOOKED-STOCK-1: the table of stock a booking holds, on an item's page and
 * under the two stock Lists. The figures come from the person's own reads.
 */
export type BookedStockGateway = (
  view: RequestRuntimeView,
  company: string,
  itemId: string | null,
) => Promise<BookedStock | null>;

const LISTS = new Set(['item_stock_list', 'posted_stock_balance_list']);
export const showsBookedStock = (queryId: string | undefined) =>
  LISTS.has(queryId?.split(':query.')[1] ?? '');

const WITHHELD = {
  withheld: 'Whether bookings hold some of this stock is not shown to you.',
  tooMany:
    'There are more bookable units than this page can add up. Open an item to see what its bookings hold.',
} as const;

export interface BookedStockWords {
  readonly status: BookedStock['status'];
  readonly heading: string;
  readonly columns: readonly string[];
  /** The item first, then one cell for each other column. */
  readonly rows: readonly (readonly [string, ...string[]])[];
  readonly note: string;
}

/** The table's words (`renderBookedStock` in the component registry shows
 * them); null when bookings hold nothing here. */
export function bookedStockWords(
  stock: BookedStock | undefined,
): BookedStockWords | null {
  if (!stock) return null;
  const { status } = stock;
  const heading = 'Held by bookings';
  if (status !== 'ready')
    return { status, heading, columns: [], rows: [], note: WITHHELD[status] };
  if (!stock.rows.length) return null;
  return {
    status,
    heading,
    columns: ['Item', 'Place', 'On hand', 'Booked', 'Free to take', 'Units'],
    rows: stock.rows.map((row) => [
      row.item,
      row.place,
      row.onHand,
      row.booked,
      row.free,
      row.units
        .map(({ name, out }) => `${name || 'Unit'}${out ? ' (out)' : ''}`)
        .join(', '),
    ]),
    note: 'A booked unit stays on hand until it is handed over. It cannot be shipped or taken until it is returned or its booking is cancelled.',
  };
}
