/**
 * LOT-SERIAL-2 part C: the words of "Where did this number go", every movement
 * of one lot or serial number with its documents, supplier and customer. The
 * reader's own rights decided every row and every name before it came here.
 */
import { escapeHtml as h } from './html.js';

interface TracedRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string;
  readonly open: boolean;
}

export interface StockNumberTraceView {
  readonly found: readonly {
    readonly company: string;
    readonly item: TracedRecord;
    readonly number: string;
    readonly movements: readonly {
      readonly day: string;
      readonly what: string;
      readonly quantity: string;
      readonly place: string;
      readonly document: TracedRecord | null;
      readonly about: TracedRecord | null;
      readonly party: TracedRecord | null;
    }[];
    readonly onHand: readonly {
      readonly place: string;
      readonly quantity: string;
    }[];
  }[];
  readonly withheld: readonly string[];
  readonly more: boolean;
}

export type StockNumberTraceGateway = (
  view: never,
  asked: {
    readonly number: string;
    readonly itemId: string | null;
    readonly companies: readonly string[];
  },
) => Promise<StockNumberTraceView>;

export const STOCK_NUMBER_PARAMETER = 'stockNumber';
export const STOCK_NUMBER_ITEM_PARAMETER = 'item';
export const STOCK_NUMBER_TITLE = 'Where did this number go';

/** The page of one item's numbers, from the item's own page. */
export const stockNumberHref = (itemId: string) =>
  `/?${new URLSearchParams({ [STOCK_NUMBER_PARAMETER]: '', [STOCK_NUMBER_ITEM_PARAMETER]: itemId }).toString()}`;

export function renderStockNumberTrace(
  asked: { readonly number: string; readonly itemId: string | null },
  companies: ReadonlyMap<string, string>,
  trace: StockNumberTraceView | null,
  hrefOf: (record: TracedRecord, company: string) => string | null,
): string {
  const form = `<form class="panel" method="get" data-stock-number-search>${asked.itemId ? `<input type="hidden" name="${STOCK_NUMBER_ITEM_PARAMETER}" value="${h(asked.itemId)}">` : ''}<label>Lot or serial number <input name="${STOCK_NUMBER_PARAMETER}" value="${h(asked.number)}" maxlength="80" autocomplete="off" required></label> <button type="submit">Find</button></form>`;
  if (!asked.number) return form;
  if (trace === null)
    return `${form}<p class="panel" role="alert">This number could not be read. Try again.</p>`;
  const name = (record: TracedRecord | null, company: string) => {
    if (!record) return '';
    const href = record.open ? hrefOf(record, company) : null;
    return href
      ? `<a href="${h(href)}">${h(record.label)}</a>`
      : h(record.label);
  };
  const sections = trace.found
    .map((one) => {
      const rows = one.movements
        .map(
          (m) =>
            `<tr><td>${h(m.day)}</td><td>${h(m.what)}</td><td data-cell-kind="number">${h(m.quantity.startsWith('-') ? m.quantity : `+${m.quantity}`)}</td><td>${h(m.place)}</td><td>${name(m.document, one.company)}</td><td>${name(m.about, one.company)}</td><td>${name(m.party, one.company)}</td></tr>`,
        )
        .join('');
      const now = one.onHand.length
        ? `On hand now: ${one.onHand.map(({ place, quantity }) => `${quantity} at ${place}`).join(', ')}.`
        : 'None of it is on hand now.';
      return `<section class="panel" data-stock-number-trace="${h(one.number)}"><h2>${name(one.item, one.company)} · ${h(one.number)}</h2>${companies.size > 1 ? `<p>${h(companies.get(one.company) ?? '')}</p>` : ''}<p data-stock-number-now>${h(trace.more ? 'It has more movements than are listed here, so what is on hand now is not worked out.' : now)}</p><div class="table-scroll"><table><thead><tr><th scope="col">Day</th><th scope="col">What happened</th><th scope="col">Quantity</th><th scope="col">Place</th><th scope="col">Document</th><th scope="col">For</th><th scope="col">Supplier or customer</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
    })
    .join('');
  const withheld = trace.withheld.length
    ? `<p class="panel" data-stock-number-withheld>${h(`You may not see the stock movements of ${trace.withheld.map((id) => companies.get(id) ?? 'a company').join(', ')}.`)}</p>`
    : '';
  const none =
    trace.found.length || trace.withheld.length === companies.size
      ? ''
      : `<p class="panel" data-stock-number-none>${h(`No stock ever moved under ${asked.number}${asked.itemId ? ' for this item' : ''}.`)}</p>`;
  return `${form}${none}${sections}${withheld}${trace.more ? '<p class="panel">Only the first 500 movements are listed.</p>' : ''}`;
}
