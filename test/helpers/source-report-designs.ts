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
  customPermissionBindings,
  READY_SOURCE_REPORTS,
  sourceReportTargets,
} from '../../packages/customization/src/index.js';
import {
  baseAuthored,
  booksAuthored,
  type Json,
} from './monthly-books-designs.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { withoutTags } from './visible-text.js';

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
  start:
    | { readonly ready: string }
    /** `beside`: the source the second side of the form is opened with. */
    | { readonly reads: string; readonly beside?: string },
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
  const other = 'beside' in start ? start.beside : undefined;
  const beside = other === undefined ? undefined : targets.sources.of(other);
  assert.equal(beside?.sourceId, other, `${String(other)} is not offered`);
  return sourceReportSubmission(targets, {
    ...sentForm(
      sourceReportEditor(host, source, {
        label: ready?.label ?? '',
        choices: ready?.choices,
        ...(beside && { beside }),
        layouts: targets.layouts,
      }),
    ),
    ...filled,
  }) as unknown as Json;
}

const JOURNALS = 'northstar.app:surface.bookkeeping_draft_list';
/** The ready-made cash flow statement, beside the journal drafts. */
export const cashFlowReport = (): Json =>
  sourceReportPatch(baseAuthored(), JOURNALS, { ready: 'cash_flow' });
/** The address of a report beside `list`, for one company and what is asked. */
export const sourceReportUrl = (
  baseUrl: string,
  report: Json,
  list: string,
  company: string,
  asked: Readonly<Record<string, string>> = {},
): string =>
  `${baseUrl}/?${new URLSearchParams({
    surface: String(report.reportId).replace(
      ':report.custom_',
      ':surface.custom_report_',
    ),
    [`${list.replace(':surface.', ':parameter.')}_legal_entity_scope`]: company,
    ...asked,
  }).toString()}`;
export const booksReportUrl = (
  baseUrl: string,
  report: Json,
  company: string,
  asked: Readonly<Record<string, string>> = {},
): string => sourceReportUrl(baseUrl, report, JOURNALS, company, asked);

export const STOCK_LIST = 'northstar.app:surface.item_stock_list';
/** The ready-made "Lots that run out soon", beside the list of stock. */
export const lotsReport = (): Json =>
  sourceReportPatch(baseAuthored(), STOCK_LIST, { ready: 'lots_running_out' });
/** The ready-made "Pick list", beside the list of stock. */
export const pickListReport = (): Json =>
  sourceReportPatch(baseAuthored(), STOCK_LIST, { ready: 'pick_list' });
/** The rows of a report's tables as a person reads them, headings left out. */
export const reportRows = (html: string): string[][] =>
  [...html.matchAll(/<tr[^>]*data-report-line[^>]*>([\s\S]*?)<\/tr>/gu)].map(
    ([, row]) =>
      [...row!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) =>
        withoutTags(cell!).trim(),
      ),
  );

/** The shipped application with these reports, as one installed release. */
export function servedWith(...reports: readonly Json[]) {
  const authored = booksAuthored(reports);
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as Json,
    authored,
    customPermissionBindings(authored),
  );
}
