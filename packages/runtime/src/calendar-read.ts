import {
  isViewerBoundView,
  comparesValues,
  readsLinkedRecords,
} from '@north-star/canonical-model';
import type { SurfaceCalendar, SurfaceList } from '@north-star/canonical-model';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from './semantic-query-gateway.js';
import type { CalendarPeriod } from './calendar-window.js';

/** The page and the assistant resolve the same declared selections on each authorized read. */
export async function readCalendarSelection(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  surfaceId: string,
  calendar: SurfaceCalendar,
  owner: { list: SurfaceList; dataSourceQueryId: string },
  params: URLSearchParams,
  scope: Readonly<Record<string, ImmutableJsonValue>>,
  company: string | null,
) {
  const { body } = calendar;
  if (
    owner.dataSourceQueryId !== body.listQuery.queryId &&
    (await gateway.previewEligibility(
      view,
      owner.dataSourceQueryId,
      company,
    )) !== 'eligible'
  )
    throw new Error('Collection unavailable.');
  const saved = owner.list.views.find((v) => v.viewId === params.get('view'));
  if (
    saved &&
    (saved.open ||
      saved.supply ||
      saved.before ||
      saved.band ||
      isViewerBoundView(saved) ||
      readsLinkedRecords(saved) ||
      comparesValues(saved))
  )
    throw new Error('This saved view requires its List.');
  const filters = (saved?.filters ?? []).map((f) => ({
    fieldId: f.field,
    value: f.value,
  }));
  const pinned = new Set(filters.map((f) => f.fieldId));
  for (const f of [...owner.list.filters].sort(
    (a, b) => a.orderKey - b.orderKey || a.filterId.localeCompare(b.filterId),
  )) {
    const value = params.get(f.filterId);
    if (
      value !== null &&
      !pinned.has(f.field) &&
      f.options.some((o) => o.value === value)
    )
      filters.push({ fieldId: f.field, value });
  }
  const period = (params.get('period') ?? 'month') as CalendarPeriod,
    date = params.get('date'),
    cursor = params.get('entries');
  const result = await gateway.invoke(view, {
    queryId: body.listQuery.queryId,
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    arguments: {
      ...scope,
      calendarPage: {
        surfaceId,
        revisionId: calendar.revisionId,
        period,
        company,
        filters,
        ...(date === null ? {} : { date }),
        ...(cursor ? { cursor } : {}),
      },
    },
  });
  const coverage = result.calendarCoverage;
  if (
    result.outcome !== 'exact' ||
    !coverage ||
    coverage.revisionId !== calendar.revisionId
  )
    throw new Error('Calendar coverage unavailable.');
  return { period, coverage, records: result.records, filters };
}
