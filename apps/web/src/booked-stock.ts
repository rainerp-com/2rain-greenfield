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

const NOT_SHOWN = {
  withheld: 'Whether bookings hold some of this stock is not shown to you.',
  failed:
    'What bookings hold of this stock could not be worked out here. The other figures on this page leave bookings out.',
} as const;
const counted = (n: number, one: string, many: string) =>
  `${String(n)} ${n === 1 ? one : many}`;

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
  if (stock.status !== 'ready')
    return {
      status,
      heading,
      columns: [],
      rows: [],
      note: NOT_SHOWN[stock.status],
    };
  const { rows, morePlaces, uncounted } = stock;
  if (!rows.length && !uncounted.count) return null;
  const notes = rows.length
    ? [
        'A booked unit stays on hand until it is handed over. It cannot be shipped, taken or reserved until it is returned or its booking is cancelled. Free to take is on hand less booked and less reserved for orders.',
      ]
    : [];
  if (morePlaces)
    notes.push(
      `${counted(morePlaces, 'more place holds', 'more places hold')} booked stock and ${morePlaces === 1 ? 'is' : 'are'} not in this table. Open an item to see its own.`,
    );
  if (uncounted.count) {
    const more = uncounted.count - uncounted.names.length;
    const names = [
      ...uncounted.names,
      ...(more && uncounted.names.length ? [`${String(more)} more`] : []),
    ];
    notes.push(
      `${counted(uncounted.count, 'booked unit has', 'booked units have')} no item or place and ${uncounted.count === 1 ? 'is' : 'are'} not counted${names.length ? `: ${names.join(', ')}` : ''}.`,
    );
  }
  return {
    status,
    heading,
    columns: rows.length
      ? [
          'Item',
          'Place',
          'On hand',
          'Booked',
          'Reserved for orders',
          'Free to take',
          'Units',
        ]
      : [],
    rows: rows.map((row) => [
      row.item,
      row.place,
      row.onHand,
      row.booked,
      row.reserved ?? 'Not shown to you',
      row.free ?? 'Not shown to you',
      [
        ...row.units.map(({ name, out }) => `${name}${out ? ' (out)' : ''}`),
        ...(row.moreUnits
          ? [
              row.units.length
                ? `${String(row.moreUnits)} more`
                : counted(row.moreUnits, 'unit', 'units'),
            ]
          : []),
      ].join(', '),
    ]),
    note: notes.join(' '),
  };
}
