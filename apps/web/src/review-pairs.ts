import { escapeHtml } from './html.js';

/**
 * NARROW-SCREENS-1, BATCH-254: the rows a person reads before Confirm. A
 * table on a wide screen; on a phone each row reads as label and value pairs
 * (`table.review-pairs` in ledger-styles.ts), so no figure is out of view. The
 * roles are written out because a table shown as blocks loses its own.
 */
export const reviewPairs = (
  columns: readonly string[],
  rows: readonly (readonly string[])[],
): string =>
  `<table class="review-pairs" role="table"><thead role="rowgroup"><tr role="row">${columns.map((c) => `<th scope="col" role="columnheader">${escapeHtml(c)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.map((row) => `<tr role="row">${row.map((cell, at) => `<td role="cell" data-column-label="${escapeHtml(columns[at] ?? '')}">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
