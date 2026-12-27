/**
 * BOOKS-REPORT-1: a report over what an engine lists, made the way a person
 * makes it: the form is drawn, sent as a browser sends it, and drafted. A
 * ready-made report is opened from its link; nothing is written past the form.
 */
import assert from 'node:assert/strict';

import {
  sourceReportEditor,
  sourceReportSubmission,
} from '../../apps/web/src/customize-source-report.js';
import {
  READY_SOURCE_REPORTS,
  sourceReportTargets,
} from '../../packages/customization/src/index.js';
import { baseAuthored, type Json } from './monthly-books-designs.js';

const plain = (text: string) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
const of = (tag: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];

/** What a browser sends for a form as it was drawn. */
export function sentForm(html: string): Record<string, string> {
  const form: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<input[^>]*>/gu)) {
    const box = of(tag, 'type') === 'checkbox';
    if (!box || tag.includes(' checked'))
      form[of(tag, 'name')!] = box ? 'on' : plain(of(tag, 'value') ?? '');
  }
  for (const [all] of html.matchAll(/<select[\s\S]*?<\/select>/gu))
    form[of(all, 'name')!] = plain(
      /<option value="([^"]*)" selected/u.exec(all)?.[1] ??
        /<option value="([^"]*)"/u.exec(all)?.[1] ??
        '',
    );
  return form;
}

/** The change that adds a report beside `list`: from a ready-made one, or from
 * an empty form of `reads`, with what a person fills in. */
export function sourceReportPatch(
  authored: Json,
  list: string,
  start: { readonly ready: string } | { readonly reads: string },
  filled: Readonly<Record<string, string>> = {},
): Json {
  const targets = sourceReportTargets(
    authored as unknown as Parameters<typeof sourceReportTargets>[0],
  );
  const host = targets.hosts.find((one) => one.source.listSurfaceId === list);
  assert.ok(host, `${list} takes no report`);
  const ready =
    'ready' in start
      ? READY_SOURCE_REPORTS.find((one) => one.id === start.ready)
      : undefined;
  const reads = 'reads' in start ? start.reads : ready?.choices.sourceId;
  const source = targets.sources.of(reads ?? '');
  assert.ok(source, `${String(reads)} is not offered`);
  return sourceReportSubmission(targets, {
    ...sentForm(
      sourceReportEditor(host, source, {
        label: ready?.label ?? '',
        choices: ready?.choices,
      }),
    ),
    ...filled,
  }) as unknown as Json;
}

const JOURNALS = 'northstar.app:surface.bookkeeping_draft_list';
/** The ready-made cash flow statement, beside the journal drafts. */
export const cashFlowReport = (): Json =>
  sourceReportPatch(baseAuthored(), JOURNALS, { ready: 'cash_flow' });
/** The address of a report over the books, for one company and some days. */
export const booksReportUrl = (
  baseUrl: string,
  report: Json,
  company: string,
  days: Readonly<Record<string, string>> = {},
): string =>
  `${baseUrl}/?${new URLSearchParams({
    surface: String(report.reportId).replace(
      ':report.custom_',
      ':surface.custom_report_',
    ),
    'northstar.app:parameter.bookkeeping_draft_list_legal_entity_scope':
      company,
    ...days,
  }).toString()}`;
