import { readCalendarSelection } from '../../../packages/runtime/src/calendar-read.js';
import {
  formatRecordZone,
  SavedDateTimeSchema,
} from '@north-star/canonical-model';
import {
  calendarEntry,
  calendarWindow,
} from '../../../packages/runtime/src/calendar-window.js';
import { type SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type {
  RequestRuntimeView,
  ImmutableJsonValue,
} from '@north-star/runtime/request-runtime-view';
import type { CompiledSurfaceDefinition } from './surface-contract.js';
import type { SurfaceRuntimeGateways } from './surface-runtime.js';
import { surfaceHref } from './component-registry.js';
import { readDeclaredListState } from './list-declaration.js';
import { escapeHtml as h } from './html.js';

export async function calendarSlots(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: Readonly<Record<string, ImmutableJsonValue>>,
  company: string | null,
  gateways: SurfaceRuntimeGateways,
) {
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
      savedViews: owner.list.views
        .filter((v) => !v.open && !v.band && !v.supply && !v.before)
        .map((v) => link(v.label, { view: v.viewId }))
        .join(' '),
      dateNavigator: nav,
      calendarEntries: `<h2>${h(special ? (period === 'unscheduled' ? 'Unscheduled' : 'Interval diagnostics') : w.dates[0] + (w.dates.length > 1 ? ' – ' + w.dates.at(-1) : ''))}${coverage.continuation ? ' · Continuation' : ''}</h2><p>${h(w.zone)} · As of ${h(coverage.readInstant)}</p>${message ? '<p role="status">' + h(message) + '</p>' : ''}${coverage.restart ? link('Restart window', { date: w.date }) : groups}${coverage.nextPage ? link('Next page', { date: w.date, entries: coverage.nextPage }) : ''}`,
    },
  };
}
