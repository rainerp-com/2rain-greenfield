/**
 * BILL-CONTROL-1: the lines of a record that are above their limit, each with
 * both figures, wherever they are told: on the record, before the action that
 * waits for them, and to whoever lets them through.
 */
import type { LineOver } from '../../../packages/canonical-model/src/approval-lines.js';
import { escapeHtml as h } from './html.js';

const figure = (value: string | null, currency: string | null, none: string) =>
  value === null
    ? none
    : `${currency ? `${currency} ` : ''}${grouped(value, currency !== null)}`;

/** Exact, with thousands; an amount has its cents. */
function grouped(value: string, money: boolean): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return value;
  const part = (match[3] ?? '').replace(/0+$/u, '');
  const cents = money ? part.padEnd(2, '0') : part;
  return `${match[1]!}${match[2]!.replace(/\B(?=(?:\d{3})+$)/gu, ',')}${cents && `.${cents}`}`;
}

/** Why a line that cannot be compared stands in the list. */
function because(one: LineOver): string {
  if (one.value === null) return 'This line has no such figure yet.';
  if (one.limit === null)
    return 'It names no such record, or that record has no such figure.';
  return one.currency !== one.theirCurrency
    ? 'The currencies differ, so they are not compared.'
    : '';
}

export function linesOverHtml(
  over: {
    readonly count: number;
    readonly rows?: readonly LineOver[] | undefined;
  },
  lead: string,
): string {
  if (!over.count) return '';
  if (!over.rows)
    return `<section data-lines-over><p role="note">${h(lead)} You may not read what these lines are compared with, so the figures are not shown to you: ${String(over.count)}.</p></section>`;
  return (
    `<section data-lines-over><p role="note">${h(lead)}</p>` +
    '<div class="data-table-wrap"><table><thead><tr><th>Line</th><th>What</th><th>Here</th><th>Compared with</th><th>There</th></tr></thead><tbody>' +
    over.rows
      .map((one) => {
        const why = because(one);
        return (
          `<tr data-line-over><td>${h(one.line)}</td>` +
          `<td>${h(one.what)}${one.together ? ' (all lines that name the same record)' : ''}</td>` +
          `<td>${h(figure(one.value, one.currency, 'None'))}</td>` +
          `<td>${h(one.against)}${why ? `. ${h(why)}` : ''}</td>` +
          `<td>${h(figure(one.limit, one.theirCurrency, 'None'))}</td></tr>`
        );
      })
      .join('') +
    '</tbody></table></div></section>'
  );
}
