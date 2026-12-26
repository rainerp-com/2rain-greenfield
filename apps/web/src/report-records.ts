/**
 * REPORT-OPENS-1: a figure of a report opens the records it adds up, and a
 * report of money says what it does with void papers.
 */
import { z } from 'zod';
import {
  effectiveMeasures,
  reportDimensionLabel,
  type RegisteredReport,
} from '../../../packages/canonical-model/src/declared-report.js';
import {
  displayColumnKey,
  displayGroupKey,
  partitionLabel,
  voidPapersLeftOut,
  type ReportFigure,
  type ReportRecordsResult,
  type ReportRequest,
} from '../../../packages/runtime/src/declared-report.js';
import { escapeHtml as h } from './html.js';

export const RECORDS_PER_PAGE = 25;
const key = z.union([
  z.string().max(600),
  z.null(),
  z.strictObject({ restricted: z.literal(true) }),
]);
const FigureSchema = z.strictObject({
  partition: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('currency'),
      code: z.string().regex(/^[A-Z]{3}$/u),
    }),
    z.strictObject({ kind: z.literal('noCurrency') }),
    z.strictObject({ kind: z.literal('unitless') }),
  ]),
  keys: z.array(key).max(4),
  column: key.optional(),
});

/** The figure an address asks for; null when it names none that can be read. */
export function openedFigure(
  url: URL,
): { figure: ReportFigure; offset: number } | null {
  const offset = Number(url.searchParams.get('openFrom') ?? '0');
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10_000)
    return null;
  try {
    const parsed = FigureSchema.safeParse(
      JSON.parse(url.searchParams.get('open') ?? ''),
    );
    return parsed.success
      ? { figure: parsed.data as ReportFigure, offset }
      : null;
  } catch {
    return null;
  }
}

const address = (url: URL, change: Record<string, string | null>) => {
  const to = new URLSearchParams(url.search);
  for (const gone of ['after', 'export', 'result', 'open', 'openFrom'])
    to.delete(gone);
  for (const [name, value] of Object.entries(change))
    if (value === null) to.delete(name);
    else to.set(name, value);
  return '/?' + to.toString();
};

/** The figure as a link to its records. */
export const figureLink = (url: URL, figure: ReportFigure, text: string) =>
  `<a data-report-figure href="${h(address(url, { open: JSON.stringify(figure) }))}">${h(text)}</a>`;

/** What stands beside the figures. A report of before counts void papers: it
 * keeps its figures and says so. */
export function voidPapersNote(
  report: RegisteredReport,
  request: Pick<ReportRequest, 'parameters' | 'voidPapers'>,
  url: URL,
  /** This list is of papers, or their lines, that can be void. */
  papers: boolean,
): string {
  if (!papers || !report.columns.some((c) => c.currency)) return '';
  const said = (words: string, link = '') =>
    `<p data-void-papers>${words}${link}</p>`;
  if (!report.voidPapers)
    return said(
      'Void papers are counted in these figures. To leave them out, save this report again in Customize.',
    );
  if (voidPapersLeftOut(report, request))
    return said(
      'Void papers are left out. ',
      `<a href="${h(address(url, { voidPapers: 'counted' }))}">Count them too</a>`,
    );
  return said(
    'Void papers are counted, because you asked for them. ',
    request.voidPapers
      ? `<a href="${h(address(url, { voidPapers: null }))}">Leave them out</a>`
      : '',
  );
}

export interface OpenedRecord {
  readonly href: string | null;
  /** Null: this one record is not shown to the person. */
  readonly title: string | null;
}

export function reportRecordsHtml(
  report: RegisteredReport,
  url: URL,
  asked: { figure: ReportFigure; offset: number } | null,
  answer: ReportRecordsResult,
  names: readonly OpenedRecord[],
  note: string,
): string {
  const back = `<p><a href="${h(address(url, {}))}">Back to ${h(report.label)}</a></p>`;
  if (!asked || answer.kind !== 'records')
    return `${back}<p role="status">${
      answer.kind === 'recordsHidden'
        ? 'You may read this figure, but not the records it adds up.'
        : answer.kind === 'narrow'
          ? 'These records cannot be listed as asked. Go back and narrow the filter.'
          : 'View not available'
    }</p>`;
  const { figure, offset } = asked;
  const measures = effectiveMeasures(report);
  // Only what a record adds has a column: a count adds one for each row.
  const shown = measures.flatMap((m, i) =>
    ['sum', 'average', 'min', 'max'].includes(m.operator.kind) ? [i] : [],
  );
  const groups = [
    ...figure.keys.map(
      (value, i) =>
        `${reportDimensionLabel(report, i)}: ${displayGroupKey(report, i, value, answer.keyLabels[i])}`,
    ),
    ...(figure.column === undefined
      ? []
      : [displayColumnKey(report, figure.column)]),
  ];
  const currency = partitionLabel({
    partition: figure.partition,
    keys: [],
    cells: [],
  });
  const count = answer.recordCount;
  const what = (report.links ?? []).some((l) => l.required) ? 'line' : 'record';
  const cell = (label: string, text: string) =>
    `<td data-label="${h(label)}">${text}</td>`;
  const total = answer.figure
    .map((c, i) =>
      shown.includes(i)
        ? ''
        : `<p>${h(measures[i]!.label)}: ${h(c.value ?? 'No value')}</p>`,
    )
    .join('');
  const next = offset + answer.records.length;
  return `${back}${note}<table class="grouped-report-table" data-report-records><caption>${h(`${report.label}: ${groups.join(' · ') || 'All groups'}${currency ? ' · ' + currency : ''}`)}</caption><thead><tr><th scope="col">Record</th>${shown.map((i) => `<th scope="col">${h(measures[i]!.label)}</th>`).join('')}</tr></thead><tbody>${answer.records
    .map((r, at) => {
      const name = names[at];
      const text = h(name?.title ?? 'Not shown to you');
      return `<tr>${cell('Record', name?.href && name.title !== null ? `<a href="${h(name.href)}">${text}</a>` : text)}${shown.map((i) => cell(measures[i]!.label, h(r.values[i] ?? 'No value'))).join('')}</tr>`;
    })
    .join(
      '',
    )}</tbody><tfoot><tr>${cell('Record', h(`${String(count)} ${what}${count === 1 ? '' : 's'}`))}${shown.map((i) => cell(measures[i]!.label, h(answer.figure[i]!.value ?? 'No value'))).join('')}</tr></tfoot></table>${total}${
    next < count && answer.records.length
      ? `<a rel="next" href="${h(address(url, { open: JSON.stringify(figure), openFrom: String(next) }))}">Next page</a>`
      : ''
  }`;
}
