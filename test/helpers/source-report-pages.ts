/**
 * REPORT-TWO-1: a report over a source in a world without a web server: asked
 * through the gateway a page asks, and drawn by the page's own component.
 */
import assert from 'node:assert/strict';

import {
  sourceReportHtml,
  sourceReportParameters,
} from '../../apps/web/src/source-report.js';
import {
  reportQueryId,
  type RegisteredReport,
} from '../../packages/canonical-model/src/declared-report.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../packages/runtime/src/semantic-query-gateway.js';
import { reportRows } from './source-report-designs.js';
import { withoutTags } from './visible-text.js';

export async function readReportPage(
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  report: Readonly<Record<string, unknown>>,
  company: string,
  /** What an address asks: days, or a figure to open. */
  asked: Readonly<Record<string, string>> | URLSearchParams = {},
) {
  const queryId = reportQueryId(String(report.reportId));
  const { groupedReports } = view.projections.query.payload as unknown as {
    groupedReports?: readonly RegisteredReport[];
  };
  const registered = groupedReports?.find((one) => one.queryId === queryId);
  assert.ok(registered, `${queryId} is not in this release`);
  const engine = await gateway.sourceReport(view as never, registered);
  const url = new URL(
    `http://localhost/?${new URLSearchParams(asked as never).toString()}`,
  );
  const answer = await gateway.invokeGrouped(view as never, {
    company,
    queryId,
    parameters: sourceReportParameters(engine, url),
    pageSize: 50,
  });
  if (answer.kind === 'unavailable')
    return { kind: answer.kind, html: '', rows: [], text: '' };
  assert.ok(answer.kind !== 'csv' && answer.kind !== 'xlsx');
  const html = sourceReportHtml(registered, engine, url, '', answer, false);
  return {
    kind: answer.kind,
    html,
    rows: reportRows(html),
    text: withoutTags(html),
  };
}
/** What a link of the page asks for. */
export const askedBy = (href: string): URLSearchParams =>
  new URL(href.replaceAll('&amp;', '&'), 'http://localhost').searchParams;
