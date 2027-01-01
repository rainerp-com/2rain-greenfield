/**
 * REPORT-OPENS-1: a figure of a report opens the records it adds up, and a
 * report of money says what it does with void papers.
 */
import { ReportFigureSchema } from '@north-star/canonical-model';
import type { RegisteredReport } from '../../../packages/canonical-model/src/declared-report.js';
import {
  voidPapersLeftOut,
  type ReportFigure,
  type ReportRequest,
} from '../../../packages/runtime/src/declared-report.js';
import { escapeHtml as h } from './html.js';

export const RECORDS_PER_PAGE = 25;

/** The figure an address asks for; null when it names none that can be read. */
export function openedFigure(
  url: URL,
): { figure: ReportFigure; offset: number } | null {
  const offset = Number(url.searchParams.get('openFrom') ?? '0');
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10_000)
    return null;
  try {
    const parsed = ReportFigureSchema.safeParse(
      JSON.parse(url.searchParams.get('open') ?? ''),
    );
    return parsed.success
      ? { figure: parsed.data as ReportFigure, offset }
      : null;
  } catch {
    return null;
  }
}

/** The address of a report, with some of its parameters changed. */
export const reportAddress = (
  url: URL,
  change: Record<string, string | null>,
) => {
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
  `<a data-report-figure href="${h(reportAddress(url, { open: JSON.stringify(figure) }))}">${h(text)}</a>`;

/** What stands beside the figures. A report of before counts void papers: it
 * keeps its figures and says so. */
export function voidPapersNote(
  report: RegisteredReport,
  request: Pick<ReportRequest, 'parameters' | 'voidPapers'>,
  url: URL,
  /** The field with the state of these papers; undefined for other records. */
  stateFieldId: string | undefined,
): string {
  if (!stateFieldId || !report.columns.some((c) => c.currency)) return '';
  const said = (words: string, link = '') =>
    `<p data-void-papers>${words}${link}</p>`;
  if (!report.voidPapers)
    // Somebody who chose states has said which papers count.
    return Object.keys(request.parameters).some((id) =>
      id.endsWith(stateFieldId),
    )
      ? ''
      : said(
          'Void papers are counted in these figures. To leave them out, open this report in Customize and untick “Count void papers too”.',
        );
  if (voidPapersLeftOut(report, request))
    return said(
      'Void papers are left out. ',
      `<a href="${h(reportAddress(url, { voidPapers: 'counted' }))}">Count them too</a>`,
    );
  return said(
    'Void papers are counted, because you asked for them. ',
    request.voidPapers
      ? `<a href="${h(reportAddress(url, { voidPapers: null }))}">Leave them out</a>`
      : '',
  );
}

export interface OpenedRecord {
  readonly href: string | null;
  /** Null: this one record is not shown to the person. */
  readonly title: string | null;
  /** NEXT-STEP-1: one that stands at 1 was only just made. */
  readonly revision?: number | null;
}
