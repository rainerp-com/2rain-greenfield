/**
 * REPORT-TWO-1: the page of a report with two sides: both figures, what is
 * worked out between them, a bar for each row, and the rows behind a figure.
 * One component for every pair of sources; the names in it are the company's.
 */
import type {
  BesideCell,
  BesidePair,
  Side,
} from '../../../packages/canonical-model/src/source-beside-read.js';
import {
  besideColumns,
  type BesideColumn,
} from '../../../packages/canonical-model/src/source-beside-read.js';
import type { SourceReport } from '../../../packages/canonical-model/src/source-report-body.js';
import type { SourceRecord } from '../../../packages/canonical-model/src/source-report-read.js';
import { sourceColumnLabel } from '../../../packages/canonical-model/src/source-report-words.js';
import {
  besideCountWords,
  figureAsked,
  noFigureWords,
  OPENED_ROWS,
  type OpenedFigureRows,
  type SourceReportPage,
} from '../../../packages/runtime/src/source-report.js';
import {
  MOST_BARS,
  type ReportChart,
} from '../../../packages/runtime/src/report-chart.js';
import type { SourceExplained } from '../../../packages/canonical-model/src/source-explain.js';
import { changedMark } from './source-explain.js';
import { figureText } from './figure-text.js';
import { escapeHtml as h } from './html.js';

export type RecordHref = (record: SourceRecord) => string | null;
export type ChartHtml = (chart: ReportChart, table: string) => string;
type Beside = NonNullable<SourceReportPage['beside']>;

/** What an address asks of such a report beside its days. */
export const BESIDE_ASKS = ['more'] as const;
export const BESIDE_OPENS = ['open', 'openFrom'] as const;
export const besideParameters = ({ choices }: SourceReport) =>
  choices.beside
    ? [...BESIDE_OPENS, ...(choices.beside.differs ? ['more'] : [])]
    : [];

/** The box for "only what differs by more than", and the way to all of it. */
export function besideInputs(
  { choices }: SourceReport,
  kept: URLSearchParams,
): string[] {
  const { differs } = choices.beside ?? {};
  if (!differs) return [];
  const asked = kept.get('more');
  return [
    `<label>Only what differs by more than${differs.by === 'amount' ? '' : ' (percent)'} <input name="more" value="${h(asked ?? differs.more)}" maxlength="22"> <small class="form-hint">Type all for every row.</small></label>`,
  ];
}

const cellHtml = (label: string, html: string) =>
  `<td data-label="${h(label)}">${html}</td>`;
const amounts = (one: BesideCell, percent: boolean) =>
  one.amounts.map(
    ({ per, value }) =>
      `${figureText(value)}${percent ? '%' : ''}${per ? ` ${per}` : ''}`,
  );

/** Bars of one figure of every row, the largest first; the rest is in the
 * table, for a difference of several rows says nothing. */
function chartOf(engine: SourceReport, part: Beside): ReportChart | null {
  const { figures, beside } = engine.choices;
  const drawn = beside?.chart;
  if (!drawn || part.partly.length) return null;
  const by = new Map<
    string,
    { label: string; value: string; size: number }[]
  >();
  let without = 0;
  for (const row of part.rows) {
    const cell = row.pairs[0]![drawn];
    if (!cell.amounts.length) without += 1;
    for (const { per, value } of cell.amounts)
      by.set(per ?? '', [
        ...(by.get(per ?? '') ?? []),
        {
          label: row.keys.map((key) => key ?? 'Not given').join(' · '),
          value,
          size: Math.abs(Number(value)),
        },
      ]);
  }
  if (!by.size) return null;
  return {
    shape: 'bars',
    measure:
      drawn === 'ours'
        ? figures[0]!.label
        : drawn === 'theirs'
          ? beside.pairs[0]!.label
          : (beside.pairs[0]!.difference ?? 'Difference'),
    parts: [...by].map(([partition, all]) => {
      const sorted = all.toSorted((a, b) => b.size - a.size);
      const left = sorted.length - MOST_BARS;
      return {
        partition,
        points: sorted
          .slice(0, MOST_BARS)
          .map(({ label, value }) => ({ label, value })),
        notes: [
          ...(left > 0
            ? [
                `The ${String(MOST_BARS)} largest are drawn. The other ${String(left)} are in the table.`,
              ]
            : []),
          ...(without
            ? [
                `${String(without)} without a figure ${without === 1 ? 'is' : 'are'} in the table only.`,
              ]
            : []),
        ],
      };
    }),
  };
}

const address = (kept: URLSearchParams, change: Record<string, string>) => {
  const to = new URLSearchParams(kept);
  for (const [name, value] of Object.entries(change)) to.set(name, value);
  return `/?${to.toString()}`;
};

export function besideHtml(
  engine: SourceReport,
  part: Beside,
  name: string,
  kept: URLSearchParams,
  hrefOf: RecordHref,
  chartHtml: ChartHtml,
  explained?: SourceExplained,
): string {
  const { choices, source } = engine;
  const { rows, beside, total } = choices;
  if (rows.kind !== 'by' || !beside) return '';
  const names = rows.columns.map(
    (c) => c.label ?? sourceColumnLabel(source, c.columnId),
  );
  const columns = besideColumns(choices);
  const figure = (
    { of, pair, label }: BesideColumn,
    pairs: readonly BesidePair[],
    keys: readonly (string | null)[] | null,
    apart: string,
  ) => {
    const one = pairs[pair]![of];
    const percent = of === 'ofOurs' || of === 'ofTheirs';
    const said = amounts(one, percent).map(h).join('<br>');
    const more = one.unknown
      ? `${said ? ' <small>' : ''}${said ? `${String(one.unknown)} not known</small>` : 'Not known'}`
      : one.none
        ? `<small data-no-figure="${one.none}">${h(noFigureWords(one, beside))}</small>`
        : '';
    const shown = `${said}${more}`;
    // A figure opens the rows behind it, of its own side.
    const opened =
      (of === 'ours' || of === 'theirs') && (one.amounts.length || one.unknown)
        ? `<a data-report-figure href="${h(address(kept, { open: figureAsked({ side: of, pair, keys, apart }) }))}">${shown}</a>`
        : shown;
    return cellHtml(label, keys ? opened : `<strong>${opened}</strong>`);
  };
  const body = part.rows.map(
    (row, at) =>
      `<tr data-report-line="group">${row.keys
        .map((key, i) => {
          const record = row.opens?.[i];
          const href = record && hrefOf(record);
          const said = h(key ?? 'Not given');
          return cellHtml(
            names[i]!,
            `${href ? `<a href="${h(href)}">${said}</a>` : said}${i ? '' : changedMark(explained, 0, at)}`,
          );
        })
        .join(
          '',
        )}${columns.map((column) => figure(column, row.pairs, row.raw, row.apart)).join('')}</tr>`,
  );
  const foot = part.total
    ? `<tfoot><tr data-report-line="total">${names
        .map((label, i) =>
          cellHtml(label, `<strong>${i ? '' : h(total ?? '')}</strong>`),
        )
        .join(
          '',
        )}${columns.map((column) => figure(column, part.total!, null, '')).join('')}</tr></tfoot>`
    : '';
  const table = `<table class="grouped-report-table"><caption>${h(`${name}: ${beside.ours} beside ${beside.theirs}`)}</caption><thead><tr>${[
    ...names,
    ...columns.map((c) => c.label),
  ]
    .map((label) => `<th scope="col">${h(label)}</th>`)
    .join('')}</tr></thead><tbody>${body.join('')}</tbody>${foot}</table>`;
  const chart = chartOf(engine, part);
  return `${besideCountWords(choices, part)
    .map((one) => `<p data-beside-count>${h(one)}</p>`)
    .join('')}${
    !body.length ? '<p>Nothing differs by more than that.</p>' : ''
  }${chart ? chartHtml(chart, table) : table}`;
}

/** The rows behind one figure, and what they make together. */
export function openedRowsHtml(
  engine: SourceReport,
  page: SourceReportPage,
  opened: OpenedFigureRows,
  kept: URLSearchParams,
  hrefOf: RecordHref,
): string {
  const { choices } = engine;
  const { beside, figures } = choices;
  if (!beside) return '';
  const { at, rows, all, sums } = opened;
  const side: Side = at.side;
  const source = side === 'ours' ? engine.source : engine.theirs!;
  const label =
    side === 'ours' ? figures[at.pair]!.label : beside.pairs[at.pair]!.label;
  const names = opened.columns.map((id) => sourceColumnLabel(source, id));
  const said = (value: string | null, per: string | null) =>
    value === null
      ? 'Not known'
      : `${figureText(value)}${per ? ` ${per}` : ''}`;
  const period = page.times[0];
  const next = at.from + rows.length;
  return `<p><a href="${h(`/?${kept.toString()}`)}">Back to the report</a></p><div data-report-opened><h2>${h(`${beside[side]}: the rows behind ${label}`)}</h2>${
    period
      ? `<p>${h(`${period.from} to ${period.through}`)}</p>`
      : `<p>${h(`As it is on ${page.today}`)}</p>`
  }${page.said.map((one) => `<p>${h(one)}</p>`).join('')}${
    rows.length
      ? `<table class="grouped-report-table"><thead><tr>${[...names, label]
          .map((one) => `<th scope="col">${h(one)}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map((row) => {
            const [typeId, recordId] = row.record?.split(' ') ?? [];
            const href =
              typeId && recordId ? hrefOf({ typeId, recordId }) : null;
            return `<tr data-report-line="group">${row.cells
              .map((one, i) => {
                const text = h(one ?? 'Not given');
                return cellHtml(
                  names[i]!,
                  !i && href ? `<a href="${h(href)}">${text}</a>` : text,
                );
              })
              .join('')}${cellHtml(label, h(said(row.value, row.per)))}</tr>`;
          })
          .join('')}</tbody><tfoot><tr data-report-line="total">${names
          .map((one, i) =>
            cellHtml(
              one,
              i
                ? ''
                : `<strong>${String(all)} ${all === 1 ? 'row' : 'rows'}</strong>`,
            ),
          )
          .join(
            '',
          )}${cellHtml(label, `<strong>${sums.map((one) => h(said(one.value, one.per))).join('<br>')}</strong>`)}</tr></tfoot></table>`
      : '<p>There is nothing to list for this.</p>'
  }${
    next < all && rows.length === OPENED_ROWS
      ? `<a rel="next" href="${h(address(kept, { open: figureAsked(at), openFrom: String(next) }))}">Next page</a>`
      : ''
  }</div>`;
}
