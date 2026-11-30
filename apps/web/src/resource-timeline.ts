import {
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import { CivilCalendar } from '../../../packages/canonical-model/src/civil-calendar.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { SurfaceRuntimeGateways } from './surface-runtime.js';
import type { CompiledSurfaceDefinition } from './surface-contract.js';
import { escapeHtml as h } from './html.js';
import { surfaceHref } from './component-registry.js';
import { readDeclaredListState } from './list-declaration.js';

export async function timelineSlots(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: Readonly<Record<string, ImmutableJsonValue>>,
  company: string | null,
  gateways: SurfaceRuntimeGateways,
) {
  if (!company) throw new Error('Choose a working company.');
  const declaration = surface.timeline!,
    body = declaration.body;
  const owner = surfaces.find(
    (s) => s.lifecycle === 'active' && s.surfaceId === body.listSurfaceId,
  );
  const record = surfaces.find(
    (s) => s.lifecycle === 'active' && s.surfaceId === body.recordSurfaceId,
  );
  if (!owner?.list || !record)
    throw new Error('Timeline collection unavailable.');
  const params = url.searchParams,
    saved = owner.list.views.find((v) => v.viewId === params.get('view'));
  if (saved && (saved.open || saved.band || saved.supply || saved.before))
    throw new Error('Open this saved view on the List.');
  const filters = Object.fromEntries(
    (saved?.filters ?? []).map((f) => [f.field, f.value]),
  );
  for (const f of owner.list.filters) {
    const v = params.get(f.filterId);
    if (
      !(f.field in filters) &&
      v !== null &&
      f.options.some((o) => o.value === v)
    )
      filters[f.field] = v;
  }
  const scopeQuery = owner.dataSourceQueryId;
  if (
    scopeQuery !== body.listQuery.queryId &&
    (await gateways.queryGateway.previewEligibility(
      view,
      scopeQuery,
      company,
    )) !== 'eligible'
  )
    throw new Error('Timeline collection unavailable.');
  const date = params.get('date'),
    cursor = params.get('entries'),
    kind = params.get('resourceType'),
    id = params.get('resourceId');
  const days = Number(
    params.get('days') ?? (body.sources[0]?.kind === 'bookingSlot' ? 1 : 7),
  );
  const result = await gateways.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: body.listQuery.queryId,
    arguments: {
      ...scope,
      timelinePage: {
        surfaceId: surface.surfaceId,
        revisionId: declaration.revisionId,
        company,
        days,
        filters,
        ...(date ? { date } : {}),
        ...(cursor ? { cursor } : {}),
        ...(kind || id ? { resource: { entityId: kind, recordId: id } } : {}),
      },
    },
  });
  const page = result.timelinePage;
  if (!page || result.outcome !== 'exact')
    throw new Error('Timeline coverage unavailable.');
  const href = (changes: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    p.delete('entries');
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    return h('/?' + p.toString());
  };
  const link = (label: string, changes: Record<string, string | null>) =>
    '<a href="' + href(changes) + '">' + h(label) + '</a>';
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: page.zone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'shortOffset',
  });
  const when = (s: string) => (s.length === 10 ? s : fmt.format(Date.parse(s)));
  const nav =
    '<nav aria-label="Timeline dates">' +
    link('Previous', { date: page.previous }) +
    link('Today', { date: null }) +
    link('Next', { date: page.nextDate }) +
    '<form method="get">' +
    [...params]
      .filter(([k]) => !['date', 'entries', 'days'].includes(k))
      .map(
        ([k, v]) =>
          '<input type="hidden" name="' + h(k) + '" value="' + h(v) + '">',
      )
      .join('') +
    '<label>Starting day <input type="date" required name="date" value="' +
    h(page.date) +
    '"></label><label>Days <input type="number" min="1" max="31" name="days" value="' +
    days +
    '"></label><button>Go</button></form></nav>';
  const rangeStart = Date.parse(page.start),
    rangeEnd = Date.parse(page.end);
  const civilAxis = new CivilCalendar(page.zone);
  const boundaryOffset = Date.parse('1970-01-01T' + page.boundary + 'Z');
  const position = (instant: number) =>
    Math.max(
      0,
      Math.min(1000, (1000 * (instant - rangeStart)) / (rangeEnd - rangeStart)),
    );
  const rectangle = (start: number, end: number, occupied = false) => {
    if (end <= rangeStart || start >= rangeEnd || end <= start) return '';
    const left = position(start);
    return (
      '<rect x="' +
      left +
      '" width="' +
      Math.max(1, position(end) - left) +
      '" y="' +
      (occupied ? 6 : 0) +
      '" height="' +
      (occupied ? 3 : 6) +
      '"/>'
    );
  };
  const role = new Map(
    body.sources.flatMap((s) =>
      s.kind === 'bookingSlot' ? [[s.slotId, s.roleLabel] as const] : [],
    ),
  );
  const rows = page.rows
    .map((row) => {
      const resourceLink = link(row.label ?? row.recordId, {
        date: page.date,
        resourceType: row.entityId,
        resourceId: row.recordId,
      });
      const bars = row.entries
        .map((entry) => {
          const busy = entry.kind === 'busy',
            label = busy
              ? 'Busy'
              : (entry.facts[body.title.fieldId] ?? entry.ownerId);
          const civil = entry.kind === 'interval' && entry.allDay;
          const start = civil
            ? civilAxis.resolveBoundary(
                Date.parse(entry.start + 'T00:00:00Z') + boundaryOffset,
              )
            : Date.parse(entry.start);
          const source = body.sources[0];
          const inclusive =
            civil &&
            source?.kind === 'relatedInterval' &&
            source.interval.endConvention === 'inclusiveCivil';
          const end = civil
            ? civilAxis.resolveBoundary(
                Date.parse(entry.end + 'T00:00:00Z') +
                  boundaryOffset +
                  (inclusive ? 86400000 : 0),
              )
            : Date.parse(entry.end);
          const occupiedRange =
            entry.kind === 'booking' &&
            entry.occupiedStart &&
            (entry.overdue ||
              entry.occupiedStart !== entry.start ||
              entry.occupiedEnd !== entry.end)
              ? rectangle(
                  Date.parse(entry.occupiedStart),
                  entry.occupiedEnd ? Date.parse(entry.occupiedEnd) : rangeEnd,
                  true,
                )
              : '';
          const bar =
            '<svg class="timeline-track" viewBox="0 0 1000 9" preserveAspectRatio="none" aria-hidden="true">' +
            rectangle(start, end) +
            occupiedRange +
            '</svg>';
          const details = busy
            ? ''
            : entry.kind === 'booking'
              ? ' · ' +
                h(role.get(entry.slotId) ?? entry.slotId) +
                ' · ' +
                h(entry.state)
              : '';
          const title = busy
            ? bar + h(label)
            : '<a class="timeline-assignment" href="' +
              h(
                surfaceHref(record, entry.ownerId, false, {
                  view,
                  legalEntitySelection: [company],
                }),
              ) +
              '">' +
              bar +
              '<span>' +
              h(label) +
              '</span></a>';
          const sourceZone =
            entry.kind === 'booking' && typeof entry.calendar.zone === 'string'
              ? entry.calendar.zone
              : null;
          const captured =
            sourceZone && sourceZone !== page.zone && entry.kind === 'booking'
              ? '<span>Booked in ' +
                h(sourceZone) +
                ' · ' +
                h(String(entry.entered.start ?? '')) +
                ' – ' +
                h(String(entry.entered.end ?? '')) +
                '</span>'
              : '';
          const occupied =
            entry.kind === 'booking' &&
            entry.occupiedStart &&
            (entry.overdue ||
              entry.occupiedStart !== entry.start ||
              entry.occupiedEnd !== entry.end)
              ? '<span>Occupied ' +
                h(when(entry.occupiedStart)) +
                ' – ' +
                (entry.occupiedEnd
                  ? h(when(entry.occupiedEnd))
                  : 'Overdue · still in use') +
                '</span>'
              : '';
          const facts = busy
            ? ''
            : body.facts
                .flatMap((f) =>
                  entry.facts[f.fieldId] ? [h(entry.facts[f.fieldId]!)] : [],
                )
                .join(' · ');
          return (
            '<li data-kind="' +
            entry.kind +
            '">' +
            '<div>' +
            title +
            details +
            '<span>' +
            h(when(entry.start)) +
            ' – ' +
            h(when(entry.end)) +
            '</span>' +
            captured +
            occupied +
            (facts ? '<span>' + facts + '</span>' : '') +
            '</div></li>'
          );
        })
        .join('');
      return (
        '<section class="timeline-row" data-resource-type="' +
        h(row.entityId) +
        '" data-resource-id="' +
        row.recordId +
        '"><h3>' +
        resourceLink +
        '</h3><div>' +
        (row.capacity === 'blocked'
          ? '<p>Resource blocked</p>'
          : row.capacity === 'unavailable'
            ? '<p>Unavailable for this window</p>'
            : '') +
        (bars
          ? '<ul>' + bars + '</ul>'
          : row.incompleteFrom || page.continuation
            ? ''
            : '<p>No displayed assignments</p>') +
        (row.incompleteFrom
          ? '<p>Not loaded from ' + h(when(row.incompleteFrom)) + '</p>'
          : '') +
        '</div></section>'
      );
    })
    .join('');
  const notice = page.restart
    ? 'The timeline changed. Restart this window.'
    : page.partial
      ? 'Not fully loaded. Narrow the window or select a resource.'
      : page.continuation
        ? 'Continuation of this window.'
        : '';
  return {
    listState: readDeclaredListState(owner.list, url),
    slots: {
      title: '<h1>' + h(surface.label) + '</h1>',
      savedViews: owner.list.views
        .filter((v) => !v.open && !v.band && !v.supply && !v.before)
        .map((v) => link(v.label, { view: v.viewId }))
        .join(' '),
      dateNavigator: nav,
      resourceRows:
        '<h2>' +
        h(page.date) +
        ' · ' +
        h(page.zone) +
        '</h2><p>As of ' +
        h(when(page.readInstant)) +
        '</p>' +
        (id
          ? link('All resources', { resourceId: null, resourceType: null })
          : '') +
        (notice ? '<p role="status">' + h(notice) + '</p>' : '') +
        (page.restart
          ? link('Restart window', { date: page.date })
          : '<div class="timeline-axis" aria-label="Time axis"><time>' +
            h(when(page.start)) +
            '</time><time>' +
            h(when(page.end)) +
            '</time></div>' +
            rows +
            (!rows && !page.partial
              ? '<p>No resources in this selection.</p>'
              : '') +
            (page.cursor
              ? link('Next page', { entries: page.cursor, date: page.date })
              : '')),
    },
  };
}
