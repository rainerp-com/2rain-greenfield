import type { LineStockFigures } from '../../../packages/canonical-model/src/line-stock.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml } from './html.js';

/**
 * LINE-OWED-1: the record page's table of what its stock lines ordered, took,
 * got back and are still owed. The figures come from the signed-in person's
 * own reads; when one is not theirs the table says so and shows no number.
 */
export type LineStockPositionGateway = (
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
) => Promise<readonly LineStockFigures[]>;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function renderLinePosition(
  positions: readonly LineStockFigures[] | undefined,
): string {
  return (positions ?? [])
    .map((position) => {
      const heading = `<h2>${escapeHtml(capital(position.noun))} taken and still owed</h2>`;
      if (position.status === 'withheld')
        return `<section class="panel" data-line-position="withheld">${heading}<p>Not shown to you.</p></section>`;
      if (!position.lines.length && !position.strays) return '';
      const billed = position.lines.some((line) => line.billed !== undefined);
      const rows = position.lines
        .map((line) => {
          const back = line.owed.startsWith('-');
          const cells = [
            line.ordered,
            line.taken,
            line.putBack,
            back ? `0 (${line.owed.slice(1)} to put back)` : line.owed,
            ...(billed ? [line.billed ?? 'Whole line'] : []),
          ];
          return `<tr><th scope="row">${escapeHtml(`Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`)}</th>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`;
        })
        .join('');
      const table = rows
        ? `<div class="data-table-wrap"><table><thead><tr><th scope="col">Line</th>${['Ordered', 'Taken', 'Put back', 'Still owed', ...(billed ? ['Billed by button'] : [])].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`
        : '';
      return `<section class="panel" data-line-position="ready">${heading}${table}${position.waiting === null ? '' : `<p>${escapeHtml(`${position.waiting || 'A slip'} is waiting to be confirmed and is not counted here.`)}</p>`}${position.strays ? '<p>Stock is out for a line that was removed or changed its item. Put that slip back.</p>' : ''}</section>`;
    })
    .join('');
}
