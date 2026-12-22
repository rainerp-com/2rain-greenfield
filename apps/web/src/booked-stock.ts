import type { BookedStock } from '../../../packages/canonical-model/src/booked-stock.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml } from './html.js';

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

export function renderBookedStock(stock: BookedStock | undefined): string {
  if (!stock) return '';
  const section = (body: string) =>
    `<section class="panel" data-booked-stock="${stock.status}"><h2>Held by bookings</h2>${body}</section>`;
  if (stock.status !== 'ready')
    return section(`<p>${WITHHELD[stock.status]}</p>`);
  if (!stock.rows.length) return '';
  const cell = (value: string) => `<td>${escapeHtml(value)}</td>`;
  const rows = stock.rows
    .map(
      (row) =>
        `<tr><th scope="row">${escapeHtml(row.item)}</th>${[
          row.place,
          row.onHand,
          row.booked,
          row.free,
          row.units
            .map(({ name, out }) => `${name || 'Unit'}${out ? ' (out)' : ''}`)
            .join(', '),
        ]
          .map(cell)
          .join('')}</tr>`,
    )
    .join('');
  return section(
    `<div class="data-table-wrap"><table><thead><tr>${['Item', 'Place', 'On hand', 'Booked', 'Free to take', 'Units'].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div><p>A booked unit stays on hand until it is handed over. It cannot be shipped or taken until it is returned or its booking is cancelled.</p>`,
  );
}
