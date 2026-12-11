import type { GroupedCell, GroupedRow } from '@north-star/canonical-model';
import {
  effectiveMeasures,
  type RegisteredReport,
} from '../../../packages/canonical-model/src/declared-report.js';
import {
  displayGroupKey,
  partitionLabel,
  type ReportPage,
} from '../../../packages/runtime/src/declared-report.js';
import { escapeHtml } from './html.js';

/** RB-1: a v4 page as one table. Each column of the axis shows every
 * measure, then the row's own total; subtotal rows follow the last row of
 * their first group on the page; the footer carries each column's total and
 * the grand total, one row per currency (partitions never merge). */
export function renderPivotTable(
  report: RegisteredReport,
  answer: ReportPage & { pivot: NonNullable<ReportPage['pivot']> },
) {
  const { pivot } = answer;
  const measures = effectiveMeasures(report);
  const isMoney = report.columns.some((c) => c.currency);
  const many = measures.length > 1;
  const measureHeads = (prefix: string) =>
    measures.map((m) => (many ? prefix + ' · ' + m.label : prefix));
  const headings = [
    ...answer.dimensionLabels,
    ...(isMoney ? ['Currency'] : []),
    ...pivot.columns.flatMap((c) => measureHeads(c.label)),
    ...(pivot.columns.length
      ? measureHeads('Total')
      : measures.map((m) => m.label)),
  ];
  const value = (label: string, c: GroupedCell, i: number) => {
    const m = measures[i]!;
    const coverage =
      c.recordsWithoutMeasure > 0 &&
      m.operator.kind !== 'count' &&
      m.operator.kind !== 'distinctTargets'
        ? ' <small>' +
          c.recordsWithoutMeasure +
          (c.recordsWithoutMeasure === 1
            ? ' record without '
            : ' records without ') +
          escapeHtml(m.label) +
          '</small>'
        : '';
    return (
      '<td data-label="' +
      escapeHtml(label) +
      '">' +
      // Tagged absence (an empty min, max or average) is never zero.
      escapeHtml(c.value ?? 'No value') +
      (c.unitId ? ' ' + escapeHtml(c.unitId) : '') +
      coverage +
      '</td>'
    );
  };
  const figures = (
    columns: readonly (readonly GroupedCell[])[],
    total: readonly GroupedCell[],
  ) =>
    columns
      .map((cells, c) =>
        cells
          .map((cell, i) =>
            value(measureHeads(pivot.columns[c]!.label)[i]!, cell, i),
          )
          .join(''),
      )
      .join('') +
    total
      .map((cell, i) =>
        value(
          pivot.columns.length ? measureHeads('Total')[i]! : measures[i]!.label,
          cell,
          i,
        ),
      )
      .join('');
  const keyCells = (r: GroupedRow, shown: number, first?: string) =>
    answer.dimensionLabels
      .map(
        (label, i) =>
          '<td data-label="' +
          escapeHtml(label) +
          '">' +
          escapeHtml(
            first !== undefined && i === 0
              ? first
              : i < shown
                ? displayGroupKey(
                    report,
                    i,
                    r.keys[i] ?? null,
                    r.keyLabels?.[i],
                  )
                : '',
          ) +
          '</td>',
      )
      .join('') +
    (isMoney
      ? '<td data-label="Currency">' + escapeHtml(partitionLabel(r)) + '</td>'
      : '');
  const sameFirst = (a: GroupedRow, b: GroupedRow) =>
    JSON.stringify([a.partition, a.keys[0]]) ===
    JSON.stringify([b.partition, b.keys[0]]);
  const body = answer.groups
    .map((r, i) => {
      const line =
        '<tr>' +
        keyCells(r, r.keys.length) +
        figures(pivot.rows[i] ?? [], r.cells) +
        '</tr>';
      const next = answer.groups[i + 1];
      if (next && sameFirst(r, next)) return line;
      const sub = pivot.subtotals.find((s) => sameFirst(s, r));
      return sub
        ? line +
            '<tr class="report-subtotal">' +
            keyCells(
              sub,
              1,
              displayGroupKey(
                report,
                0,
                sub.keys[0] ?? null,
                sub.keyLabels?.[0],
              ) + ' subtotal',
            ) +
            figures(sub.columns, sub.cells) +
            '</tr>'
        : line;
    })
    .join('');
  const foot = answer.totals
    .map(
      (t, i) =>
        '<tr>' +
        keyCells(t, 0, 'All groups') +
        figures(pivot.columnTotals[i] ?? [], t.cells) +
        '</tr>',
    )
    .join('');
  return (
    '<table class="grouped-report-table"><caption>' +
    escapeHtml(report.label) +
    (pivot.columnLabel ? ' · columns: ' + escapeHtml(pivot.columnLabel) : '') +
    '</caption><thead><tr>' +
    headings
      .map((label) => '<th scope="col">' + escapeHtml(label) + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    body +
    '</tbody><tfoot>' +
    foot +
    '</tfoot></table>'
  );
}
