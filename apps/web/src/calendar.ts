import {
  hasCondition,
  isViewerBoundView,
  readsLinkedRecords,
} from '@north-star/canonical-model';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';
import { readCalendarSelection } from '../../../packages/runtime/src/calendar-read.js';
import {
  formatRecordZone,
  SavedDateTimeSchema,
} from '@north-star/canonical-model';
import {
  calendarEntry,
  calendarWindow,
} from '../../../packages/runtime/src/calendar-window.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import type {
  RequestRuntimeView,
  ImmutableJsonValue,
} from '@north-star/runtime/request-runtime-view';
import type {
  CompiledSurfaceDefinition,
  RecordEdit,
} from './surface-contract.js';
import type { SurfaceRuntimeGateways } from './surface-runtime.js';
import {
  findRelatedSurface,
  surfaceHref,
  surfaceSupportsRuntimeIntent,
} from './component-registry.js';
import {
  formFieldIds,
  readCompiledSurfaceDataBinding,
} from './surface-contract.js';
import {
  barIndent,
  barSpan,
  barWarnings,
  dayWords,
  drawBar,
  moveParameters,
  percentDone,
  timelineAxis,
  timelineGrid,
  timelineScale,
  type IntervalSource,
  type TimelineBar,
} from './timeline-chart.js';
import { readDeclaredListState } from './list-declaration.js';
import { escapeHtml as h } from './html.js';
import { workPlanSlots } from './work-plan.js';

export async function calendarSlots(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: Readonly<Record<string, ImmutableJsonValue>>,
  company: string | null,
  gateways: SurfaceRuntimeGateways,
) {
  if (surface.calendarResourceRows)
    return resourceRowSlots(
      view,
      surface,
      surfaces,
      url,
      scope,
      company,
      gateways,
    );
  const calendar = surface.calendar!,
    body = calendar.body;
  const owner = surfaces.find(
      (s) => s.lifecycle === 'active' && s.surfaceId === body.listSurfaceId,
    ),
    record = surfaces.find(
      (s) => s.lifecycle === 'active' && s.surfaceId === body.recordSurfaceId,
    );
  if (!owner?.list || !record)
    throw new Error('Calendar collection unavailable.');
  const listState = readDeclaredListState(owner.list, url);
  const q = gateways.queryGateway;
  const { period, coverage, records } = await readCalendarSelection(
    view,
    q,
    surface.surfaceId,
    calendar,
    { list: owner.list, dataSourceQueryId: owner.dataSourceQueryId },
    url.searchParams,
    scope,
    company,
  );
  const w = calendarWindow(
    period,
    coverage.date,
    coverage.zone,
    coverage.boundary,
    Date.parse(coverage.readInstant),
  );
  const canRead =
    (await q.previewEligibility(view, body.getQueryId, company)) === 'eligible';
  const href = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams(url.search);
    params.delete('entries');
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    return '/?' + h(params.toString());
  };
  const link = (label: string, changes: Record<string, string | null>) =>
    `<a href="${href(changes)}">${h(label)}</a>`;
  const hidden = [...url.searchParams]
    .filter(([k]) => !['date', 'entries', 'period'].includes(k))
    .map(([k, v]) => `<input type="hidden" name="${h(k)}" value="${h(v)}">`)
    .join('');
  const nav = `<nav aria-label="Calendar period">${['day', 'week', 'month', 'unscheduled', 'diagnostics'].map((p) => link(p === 'diagnostics' ? 'Interval diagnostics' : p[0]!.toUpperCase() + p.slice(1), { period: p, date: w.date })).join(' ')}</nav><nav aria-label="Date navigation">${link('Previous', { date: w.previous })} ${link('Today', { date: null })} ${link('Next', { date: w.next })}<form method="get">${hidden}<input type="hidden" name="period" value="${h(period)}"><label>Go to date <input type="date" required name="date" value="${h(w.date)}"></label><button>Go</button></form></nav>`;
  const source = body.sources[0];
  const rows = records.map((r) => calendarEntry(r, source, w));
  const clock = new Intl.DateTimeFormat('en-CA', {
    timeZone: w.zone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'shortOffset',
    hourCycle: 'h23',
  });
  const when = (instant: string, entry: SemanticRecordDto, id: string) => {
    if (!Number.isFinite(Date.parse(instant))) return instant;
    const typed = SavedDateTimeSchema.safeParse(entry.values[id]);
    return (
      clock.format(Date.parse(instant)) +
      ' · ' +
      (typed.success ? formatRecordZone(typed.data) : instant)
    );
  };
  const formatValue = (v: ImmutableJsonValue | undefined) => {
    const typed = SavedDateTimeSchema.safeParse(v);
    return typed.success
      ? formatRecordZone(typed.data)
      : typeof v === 'object'
        ? ''
        : String(v ?? '');
  };
  const card = (e: (typeof rows)[number]) => {
    const r = e.record,
      label = formatValue(r.values[body.title.fieldId]) || r.recordId;
    const title = canRead
      ? `<a href="${h(surfaceHref(record, r.recordId, false, { view, legalEntitySelection: company ? [company] : [] }))}">${h(label)}</a>`
      : h(label);
    const endpoints = [
      e.start &&
        (e.allDay
          ? e.start
          : when(
              e.start,
              r,
              source.kind === 'pair' ? source.start.fieldId : source.fieldId,
            )),
      e.end &&
        source.kind === 'pair' &&
        (e.allDay ? e.end : when(e.end, r, source.end.fieldId)),
    ]
      .filter(Boolean)
      .join(' – ');
    const time = e.invalid
      ? 'Invalid interval · check the start and end on this record.'
      : e.missing
        ? 'Start date is missing.'
        : (e.allDay ? 'All day · ' : '') +
          endpoints +
          (source.kind === 'pair'
            ? ' (' +
              (source.endConvention === 'inclusiveCivil'
                ? 'inclusive end'
                : 'exclusive end') +
              ')'
            : '');
    const span = e.before
      ? '← Continues from before this window'
      : e.day !== e.lastDay
        ? '↔ Spans days'
        : '';
    const facts = body.facts
      .map(
        (f) =>
          `<div><dt>${h(surface.calendarFactLabels?.find((c) => c.fieldId === f.fieldId)?.label ?? f.fieldId)}</dt><dd>${h(formatValue(r.values[f.fieldId]))}</dd></div>`,
      )
      .join('');
    return `<li>${title}<span>${h(time)}</span>${span ? '<span>' + span + '</span>' : ''}${e.after ? '<span>Continues after this window →</span>' : ''}${facts ? '<dl>' + facts + '</dl>' : ''}</li>`;
  };
  const special = period === 'unscheduled' || period === 'diagnostics';
  const previousPage = coverage.continuation
    ? link('Earlier entries on the previous page', { date: w.date })
    : '';
  const groups = special
    ? `${previousPage}<ul>${rows.map(card).join('')}</ul>`
    : `<div class="calendar-grid" data-period="${period}">${w.dates
        .map((day) => {
          const entries = rows.filter((e) => e.day === day);
          const spanning = rows.some((e) => e.day < day && e.lastDay >= day);
          const incomplete =
            coverage.incompleteFrom && day >= coverage.incompleteFrom;
          const earlier =
            coverage.continuation?.throughDay &&
            day <= coverage.continuation.throughDay;
          return `<section class="calendar-day" data-empty="${!entries.length && !incomplete && !earlier}"><h3><time datetime="${day}">${day}</time></h3>${earlier ? previousPage : ''}${spanning ? '<span class="calendar-spanning">' + link('Continuing entries · Open day', { period: 'day', date: day }) + '</span>' : ''}${entries.length ? '<ul>' + entries.map(card).join('') + '</ul>' : ''}${incomplete ? link('Not fully loaded · Open day', { period: 'day', date: day }) : ''}</section>`;
        })
        .join('')}</div>`;
  const message = coverage.restart
    ? 'This page changed. Restart the Calendar window.'
    : coverage.partial
      ? 'Narrow the search. This window is partially loaded.'
      : coverage.continuation || rows.length
        ? ''
        : 'No entries in this selection.';
  return {
    listState,
    slots: {
      title: `<h1>${h(surface.label)}</h1>`,
      savedViews: calendarTabs(owner.list.views)
        .map((v) => link(v.label, { view: v.viewId }))
        .join(' '),
      dateNavigator: nav,
      calendarEntries: `<h2>${h(special ? (period === 'unscheduled' ? 'Unscheduled' : 'Interval diagnostics') : w.dates[0] + (w.dates.length > 1 ? ' – ' + w.dates.at(-1) : ''))}${coverage.continuation ? ' · Continuation' : ''}</h2><p>${h(w.zone)} · As of ${h(coverage.readInstant)}</p>${message ? '<p role="status">' + h(message) + '</p>' : ''}${coverage.restart ? link('Restart window', { date: w.date }) : groups}${coverage.nextPage ? link('Next page', { date: w.date, entries: coverage.nextPage }) : ''}`,
    },
  };
}

type SavedView = NonNullable<
  CompiledSurfaceDefinition['list']
>['views'][number];
/** The list's views a Calendar can read; another one would end in an error. */
export const calendarTabs = (views: readonly SavedView[]) =>
  views.filter(
    (v) =>
      !v.open &&
      !v.band &&
      !v.supply &&
      !v.before &&
      !readsLinkedRecords(v) &&
      !hasCondition(v),
  );

async function resourceRowSlots(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: Readonly<Record<string, ImmutableJsonValue>>,
  company: string | null,
  gateways: SurfaceRuntimeGateways,
) {
  if (!company) throw new Error('Choose a working company.');
  const declaration = surface.calendarResourceRows!,
    body = declaration.body;
  if (body.sources[0]?.kind === 'plannedWork')
    return workPlanSlots(
      view,
      surface,
      surfaces,
      url,
      scope,
      company,
      gateways,
    );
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
  if (
    saved &&
    (saved.open ||
      saved.band ||
      saved.supply ||
      saved.before ||
      isViewerBoundView(saved) ||
      readsLinkedRecords(saved) ||
      hasCondition(saved))
  )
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
  const options: Intl.DateTimeFormatOptions = {
    timeZone: page.zone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'shortOffset',
  };
  const fmt = new Intl.DateTimeFormat('en-CA', options);
  const seconds = new Intl.DateTimeFormat('en-CA', {
    ...options,
    second: '2-digit',
  });
  const when = (s: string) => {
    if (s.length === 10) return s;
    const instant = Date.parse(s);
    const clock = /T\d{2}:\d{2}:(\d{2})(?:\.(\d+))?/u.exec(s);
    const fraction = clock?.[2]?.replace(/0+$/u, '') ?? '';
    if (!fraction && (!clock || clock[1] === '00')) return fmt.format(instant);
    return seconds
      .formatToParts(instant)
      .map((part) =>
        part.type === 'second' && fraction
          ? part.value + '.' + fraction
          : part.value,
      )
      .join('');
  };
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
  const scale = timelineScale(page);
  const now = Date.parse(page.readInstant);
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
  const grid = timelineGrid(scale, now);
  const bars = body.sources[0];
  const context = { view, legalEntitySelection: company ? [company] : [] };
  const changeDates =
    bars?.kind === 'relatedInterval'
      ? await dateForm(view, surfaces, record, bars, company, gateways)
      : null;
  const factLabel = (fieldId: string) =>
    owner.list!.columns.find((c) => c.field === fieldId)?.label;
  const intervals = (row: (typeof page.rows)[number]) => {
    if (bars?.kind !== 'relatedInterval') return '';
    const drawn = row.entries.flatMap((entry): TimelineBar[] =>
      entry.kind === 'interval'
        ? [
            {
              entry,
              label: entry.facts[body.title.fieldId] || entry.ownerId,
              ...barSpan(scale, bars, entry),
            },
          ]
        : [],
    );
    return drawn
      .map((bar) => {
        const { entry, label } = bar;
        const done = percentDone(bars, entry.facts);
        const warnings = barWarnings(bars, bar, drawn);
        const early = warnings.some((w) => w.startsWith('Starts before'));
        const { after } = entry;
        const move = changeDates
          ? surfaceHref(changeDates, entry.ownerId, false, context) +
            moveParameters(surface.surfaceId, page.date)
          : null;
        const length = Math.max(
          1,
          Math.round(
            (Date.parse(entry.end) - Date.parse(entry.start)) / 86400000,
          ) + (bars.interval.endConvention === 'inclusiveCivil' ? 1 : 0),
        );
        const facts = body.facts.flatMap((f) => {
          const value = entry.facts[f.fieldId];
          if (!value) return [];
          const name = factLabel(f.fieldId);
          return [`<span>${name ? h(name) + ': ' : ''}${h(value)}</span>`];
        });
        const dates = entry.allDay
          ? `${dayWords(entry.start)} – ${dayWords(entry.end)}`
          : `${when(entry.start)} – ${when(entry.end)}`;
        return (
          `<li data-kind="interval" data-gantt-id="${h(entry.ownerId)}"` +
          (after && after !== 'hidden'
            ? ` data-gantt-after="${h(after.recordId)}"${early ? ' data-gantt-early' : ''}`
            : '') +
          (move
            ? ` data-gantt-move="${h(move)}" data-gantt-length="${String(length)}"`
            : '') +
          `><a class="timeline-assignment" href="${h(surfaceHref(record, entry.ownerId, false, context))}">` +
          drawBar(scale, bar, done, warnings.length > 0, move !== null) +
          `<span>${h(label)}</span></a>` +
          (warnings.length
            ? `<p class="gantt-warning">${barIndent(scale, bar)}<span>${warnings.map(h).join('. ')}.</span></p>`
            : '') +
          `<div class="gantt-detail"><strong aria-hidden="true">${h(label)}</strong><span>${h(dates)}</span>` +
          (done === null ? '' : `<span>${String(done)} % done</span>`) +
          (after
            ? `<span>Waits for ${after === 'hidden' ? 'a record you may not open' : h(after.label) + (after.archived ? ', which is archived' : after.end ? '' : ', which has no finish')}</span>`
            : '') +
          facts.join('') +
          (move
            ? `<a href="${h(move)}" aria-label="Change dates: ${h(label)}">Change dates</a>`
            : '') +
          '</div></li>'
        );
      })
      .join('');
  };
  const rows = page.rows
    .map((row) => {
      const resourceLink = link(row.label ?? row.recordId, {
        date: page.date,
        resourceType: row.entityId,
        resourceId: row.recordId,
      });
      const drawn =
        row.entries
          .map((entry) => {
            if (entry.kind === 'interval') return '';
            const busy = entry.kind === 'busy',
              label = busy
                ? 'Busy'
                : (entry.facts[body.title.fieldId] ?? entry.ownerId);
            const start = Date.parse(entry.start),
              end = Date.parse(entry.end);
            const occupiedRange =
              entry.kind === 'booking' &&
              entry.occupiedStart &&
              (entry.overdue ||
                entry.occupiedStart !== entry.start ||
                entry.occupiedEnd !== entry.end)
                ? rectangle(
                    Date.parse(entry.occupiedStart),
                    entry.occupiedEnd
                      ? Date.parse(entry.occupiedEnd)
                      : rangeEnd,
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
                  h(entry.place ?? entry.state)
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
              entry.kind === 'booking' &&
              typeof entry.calendar.zone === 'string'
                ? entry.calendar.zone
                : null;
            const captured =
              sourceZone && sourceZone !== page.zone && entry.kind === 'booking'
                ? '<span>Booked in ' +
                  h(sourceZone) +
                  ' · ' +
                  // Moved later, its hours were written in the zone of that day.
                  h(
                    entry.entered.kind === 'date'
                      ? String(entry.entered.start ?? '')
                      : zoned(entry.start, sourceZone),
                  ) +
                  ' – ' +
                  h(
                    entry.entered.kind === 'date'
                      ? String(entry.entered.end ?? '')
                      : zoned(entry.end, sourceZone),
                  ) +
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
                    : entry.place
                      ? h(entry.place)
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
          .join('') + intervals(row);
      return (
        '<section class="timeline-row" data-resource-type="' +
        h(row.entityId) +
        '" data-resource-id="' +
        row.recordId +
        '"><h3>' +
        resourceLink +
        '</h3><div class="timeline-lane">' +
        grid +
        (row.capacity === 'blocked'
          ? '<p>Resource blocked</p>'
          : row.capacity === 'unavailable'
            ? '<p>Unavailable for this window</p>'
            : '') +
        (drawn
          ? '<ul>' + drawn + '</ul>'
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
      savedViews: calendarTabs(owner.list.views)
        .map((v) => link(v.label, { view: v.viewId }))
        .join(' '),
      dateNavigator: nav,
      calendarEntries:
        '<h2>' +
        h(dayWords(page.date)) +
        (scale.days.length > 1 ? ' – ' + h(dayWords(scale.days.at(-1)!)) : '') +
        '</h2><p class="timeline-asof">' +
        h(page.zone) +
        ' · as of ' +
        h(when(page.readInstant.replace(/\.\d+Z$/u, 'Z'))) +
        '</p>' +
        (id
          ? link('All resources', { resourceId: null, resourceType: null })
          : '') +
        (notice ? '<p role="status">' + h(notice) + '</p>' : '') +
        (page.restart
          ? link('Restart window', { date: page.date })
          : '<p class="sr-only">From ' +
            h(when(page.start)) +
            ' to ' +
            h(when(page.end)) +
            '</p>' +
            (changeDates && rows
              ? '<p class="gantt-hint">Drag a bar to move it, or an end to make it longer or shorter. You save on the next page.</p>'
              : '') +
            '<div class="gantt" data-gantt="' +
            String(scale.days.length) +
            '">' +
            (rows ? timelineAxis(scale, page.zone, now) : '') +
            rows +
            '<svg class="gantt-links" data-gantt-links aria-hidden="true"></svg></div>' +
            (!rows && !page.partial
              ? '<p>No resources in this selection.</p>'
              : '') +
            (page.cursor
              ? link('Next page', { entries: page.cursor, date: page.date })
              : '')),
    },
  };
}

/** SCREENS-UPGRADE-1: the bar's Edit form, when it holds both its dates. */
async function dateForm(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  record: CompiledSurfaceDefinition,
  source: IntervalSource,
  company: string | null,
  gateways: SurfaceRuntimeGateways,
): Promise<CompiledSurfaceDefinition | null> {
  if (source.interval.start.granularity !== 'date') return null;
  const edit = await recordEdit(view, surfaces, record, company, gateways);
  return edit &&
    [source.interval.start.fieldId, source.interval.end.fieldId].every((id) =>
      edit.fieldIds.has(id),
    )
    ? edit.form
    : null;
}

/**
 * SCREENS-UPGRADE-1: the Edit form beside a surface, when this person may use
 * it. A timeline bar and a list row change a record only through it, so they
 * need no write binding or permission of their own.
 */
export async function recordEdit(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  beside: CompiledSurfaceDefinition,
  company: string | null,
  gateways: SurfaceRuntimeGateways,
): Promise<RecordEdit | null> {
  const form = findRelatedSurface(view, beside, surfaces, 'form');
  if (!form || !surfaceSupportsRuntimeIntent(view, form, surfaces, 'update'))
    return null;
  const operation = readCompiledSurfaceDataBinding(view, form).operations.find(
    (o) => o.intent === 'update',
  );
  if (!operation) return null;
  const allowed = await gateways.operationGateway
    .previewTaskEligibility(view, [operation.operationId], company)
    .catch(() => 'ineligible');
  if (allowed !== 'eligible') return null;
  return {
    form,
    operation,
    fieldIds: new Set(
      formFieldIds(form).filter(
        (id) =>
          operation.inputFields === null ||
          operation.inputFields.some((f) => f.fieldId === id),
      ),
    ),
  };
}
