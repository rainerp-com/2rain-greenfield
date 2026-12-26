import type {
  WorkMark,
  WorkNotPlanned,
  WorkPhase,
  WorkPlanLine,
  WorkPlanNames,
  WorkPlanPage,
} from '@north-star/canonical-model';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryResultEnvelope,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import type {
  RequestRuntimeView,
  ImmutableJsonValue,
} from '@north-star/runtime/request-runtime-view';
import type { CompiledSurfaceDefinition } from './surface-contract.js';
import type { SurfaceRuntimeGateways } from './surface-runtime.js';
import { surfaceHref } from './component-registry.js';
import { readDeclaredListState } from './list-declaration.js';
import { escapeHtml as h } from './html.js';

/** SHOP-PLAN-1: the page of a work plan. It shows and links; it saves nothing. */
const PHASES: Record<WorkPhase, string> = {
  quoted: 'Quoted',
  agreed: 'Agreed',
  started: 'Started',
};
const REASONS: Record<WorkNotPlanned, string> = {
  noHours: 'It has no hours. Fill in how many it needs.',
  noResource: 'Nobody and nothing you can see is chosen to do it.',
  resourceDown: 'What is chosen to do it cannot be used now.',
  circle: 'It waits for work that, in the end, waits for it.',
  waitsOutside:
    'What it waits for is not done and not in this plan, so nobody can say when it can start.',
  waitsUnplanned: 'What it waits for could not be planned.',
  togetherOutside:
    'What it starts together with is not done and not in this plan, so nobody can say when both can start.',
  togetherUnplanned: 'What it starts together with could not be planned.',
  togetherNever:
    'In the next 366 days no moment was found at which it and what it starts together with all have free hours.',
  togetherSamePlace:
    'It is to start together with other work on the same machine or person, which cannot do that many at once.',
  noRoom: 'There is no free time for it in the next 366 days.',
  placesNever:
    'In the next 366 days no moment was found at which all the machines and people it needs are free.',
  noWholeShift:
    'It is not to be stretched over the end of a shift, and in the next 366 days no shift has room for all of it.',
  nobodyCan: 'There are not enough machines or people that can do it now.',
  sameTwice: 'The same machine or person is chosen twice for it.',
};
const NO_PLAN: Record<NonNullable<WorkPlanPage['noPlan']>, string> = {
  tooMuchWork:
    'There is more open work than one plan can take (2,000). Finish or archive old work, or leave out quoted work.',
  tooManyBookings:
    'There are too many bookings, or too many machines and people with work, to read for one plan.',
  bookingsChanged:
    'Somebody was booking while the plan was being worked out. Open the page again.',
  tooManyChoices:
    'There are too many machines and people to choose from for this much work. Choose more of them by hand, or leave out quoted work.',
  bookingsHidden:
    'You may not see when this is booked, so booked time would look free.',
};
const MARKS: Record<WorkMark, string> = {
  hoursUsed: 'All its hours are used and it is not done',
  fixedPassed: 'Its fixed date has passed',
  earliestPassed: 'Its “not before” day has passed and nothing has begun',
  fixedMissed: 'It does not start on its fixed date',
  bookedTooEarly: 'It is booked before the work it waits for ends',
  bookedTwice:
    'It is booked at the same time as something else, and there is no room for both',
  bookedOutside: 'It is also booked for a time without working hours',
  bookedAlone: 'Not all it needs are free at its booked time',
};

/** Hours and minutes: `7 h 30 min`; a part of a minute counts as one. */
export function planHours(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  const [whole, part] = [Math.floor(minutes / 60), minutes % 60];
  return part === 0
    ? `${String(whole)} h`
    : `${whole ? String(whole) + ' h ' : ''}${String(part)} min`;
}
const weekday = (day: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(Date.parse(day + 'T00:00:00Z'));
const count = (days: number, word: string) =>
  `${String(days)} calendar day${days === 1 ? '' : 's'} ${word}`;
export const planSpare = (spare: number) =>
  spare < 0
    ? count(-spare, 'late')
    : spare === 0
      ? 'Just in time'
      : count(spare, 'to spare');

/** PLAN-DATES-1: names as links, and that there are others without a name. */
const namesIn = (
  names: WorkPlanNames,
  href: (recordId: string) => string,
  link = true,
) =>
  [
    ...names.work.map((w) =>
      link ? `<a href="${h(href(w.recordId))}">${h(w.label)}</a>` : h(w.label),
    ),
    ...(names.other ? ['other work'] : []),
  ].join(', ');
const some = (names: WorkPlanNames) => names.work.length > 0 || names.other;

/** Which of the days decided, who else starts then, and how late that is. */
export function planStart(
  line: WorkPlanLine,
  href: (recordId: string) => string,
): string[] {
  const { begins: b, together: t } = line;
  if (!b) return [];
  const said: string[] = [];
  const others = (names: WorkPlanNames) => ({
    ...names,
    work: names.work.filter((w) => w.recordId !== line.recordId),
  });
  /** Whether a cause lies with this very work, at least also. */
  const itself = (names: WorkPlanNames | undefined) =>
    !names || names.work.some((w) => w.recordId === line.recordId);
  const day = b.fixed ? 'fixed date' : '“not before” day';
  if (t) {
    if (some(t.begun))
      said.push(`Starts with ${namesIn(t.begun, href)}: already begun`);
    const missed = new Set(
      [...t.apart.work, ...t.unheld.work].map((w) => w.recordId),
    );
    const joined = {
      work: t.names.work.filter((w) => !missed.has(w.recordId)),
      other: t.names.other && !t.apart.other,
    };
    if (some(joined))
      said.push(
        t.at
          ? `Starts together with ${namesIn(joined, href)}, at ${h(t.at)}`
          : `Is to start together with ${namesIn(joined, href)}`,
      );
    if (some(t.apart))
      said.push(
        `<strong>Does not start together with ${namesIn(t.apart, href)}</strong>` +
          (t.apart.other ? '' : ', for a booking is not moved'),
      );
    if (t.unheld.work.length)
      said.push(
        `<strong>Does not start together with ${namesIn(t.unheld, href)}</strong>: ` +
          (line.phase === 'quoted'
            ? 'this is a quote, and a quote never holds agreed work'
            : 'a quote never holds agreed work'),
      );
  }
  const on = b.on ? ` (${h(b.on)})` : '';
  const whose = t ? namesIn(others(t.of), href, false) : '';
  const free = b.waited ? ', then no free hours' : '';
  const until =
    free &&
    (t && some(others(t.room))
      ? ` for ${itself(t.room) ? 'this work and ' : ''}${namesIn(others(t.room), href, false)}`
      : t && some(t.names)
        ? ' for this work'
        : '') + ` until ${h(line.start!)}${t?.at ? ' ' + h(t.at) : ''}`;
  if (b.by === 'today') {
    if (free) said.push(`No free hours${until}`);
  } else
    said.push(
      'Decided by ' +
        (b.by === 'partner'
          ? (whose || 'other work') + on
          : itself(t?.of)
            ? {
                day: `its ${day}`,
                before: 'the work before it',
                booked: 'its own booking',
              }[b.by] + on
            : {
                day: `the day asked for ${whose}`,
                before: `the work before ${whose}`,
                booked: `the booking of ${whose}`,
              }[b.by] + on) +
        free +
        until,
    );
  if (b.asked && b.late > 0)
    said.push(
      `<strong>${count(b.late, 'later than asked')}</strong> (${day} ${h(b.asked)})` +
        (b.behind.length ? ': agreed work goes before a quote' : ''),
    );
  if (b.asked && b.early > 0)
    said.push(
      `<strong>Its booking stands ${count(b.early, 'before')} its ${day}</strong> (${h(b.asked)})`,
    );
  if (b.gaveWay)
    said.push(
      `<strong>Its fixed date ${h(b.gaveWay)} is not kept</strong>: its “not before” day is later`,
    );
  return said;
}

export function workPlanBody(
  plan: WorkPlanPage,
  words: { readonly resource: string },
  href: (recordId: string) => string,
): string {
  if (plan.noPlan)
    return `<p role="status">No plan can be shown. ${NO_PLAN[plan.noPlan]} Nothing is planned here, so that a part is never taken for the whole.</p>`;
  const link = (line: WorkPlanLine) =>
    `<a href="${h(href(line.recordId))}">${h(line.label)}</a>`;
  const lines = new Map(plan.lines.map((l) => [l.recordId, l]));
  const resource = (id: string | null) => {
    const row = plan.rows.find((r) => r.recordId === id);
    return row ? row.label : '–';
  };
  const after = (line: WorkPlanLine) =>
    !line.after
      ? '–'
      : line.after.recordId !== null
        ? `<a href="${h(href(line.after.recordId))}">${h(line.after.label ?? '')}</a>` +
          (line.after.end ? ` (ends ${h(line.after.end)})` : '') +
          (line.after.quoted
            ? '<p><strong>Not agreed yet</strong>: this work waits for a quote</p>'
            : '')
        : 'Other work';
  const cell = (label: string, value: string) =>
    `<td data-label="${h(label)}">${value}</td>`;
  const planned = plan.lines.filter((l) => l.notPlanned === null);
  const refused = plan.lines.filter((l) => l.notPlanned !== null);
  const late = planned.filter((l) => l.spare !== null && l.spare < 0).length;
  const heads = (names: readonly string[]) =>
    '<thead><tr>' +
    names.map((n) => `<th scope="col">${h(n)}</th>`).join('') +
    '</tr></thead>';
  const columns = [
    'Work',
    words.resource,
    'Stage',
    'Start',
    'End',
    'Hours left',
    'Waits for',
    'Due',
    'Late or to spare',
  ];
  const list = planned
    .map(
      (l) =>
        `<tr data-record="${h(l.recordId)}">` +
        cell(
          columns[0]!,
          link(l) + l.marks.map((m) => `<p>${h(MARKS[m])}</p>`).join(''),
        ) +
        cell(columns[1]!, h(resource(l.resourceId))) +
        cell(columns[2]!, PHASES[l.phase]) +
        cell(
          columns[3]!,
          h(l.start!) +
            planStart(l, href)
              .map((s) => `<p>${s}</p>`)
              .join(''),
        ) +
        cell(columns[4]!, h(l.end!)) +
        cell(columns[5]!, h(planHours(l.remaining!))) +
        cell(columns[6]!, after(l)) +
        cell(columns[7]!, h(l.due ?? '–')) +
        cell(
          columns[8]!,
          l.spare === null
            ? '–'
            : l.spare < 0
              ? `<strong>${planSpare(l.spare)}</strong>` +
                (l.after?.label
                  ? `<p>It waits for ${h(l.after.label)}</p>`
                  : '')
              : planSpare(l.spare),
        ) +
        '</tr>',
    )
    .join('');
  const days = plan.rows
    .map((row) => {
      const body = row.days
        .map((day, n) => {
          const used = day.work.reduce((sum, w) => sum + w.seconds, day.other);
          const both = day.twice && [
            ...day.twice.work.map(
              (w) => `<a href="${h(href(w.recordId))}">${h(w.label)}</a>`,
            ),
            ...(day.twice.other ? ['something not shown here'] : []),
          ];
          const what = [
            ...day.work.map(
              (w) => `${link(lines.get(w.recordId)!)} ${planHours(w.seconds)}`,
            ),
            ...(day.other ? [`Other work ${planHours(day.other)}`] : []),
          ].join('<br>');
          return (
            `<tr data-day="${plan.days[n]!}">` +
            cell('Day', `${weekday(plan.days[n]!)} ${plan.days[n]!}`) +
            cell(
              'Work',
              what ||
                (day.total ? 'Free' : row.down ? 'Down' : 'No working hours'),
            ) +
            cell(
              'Planned',
              (day.total
                ? `${planHours(used)} of ${planHours(day.total)}`
                : '–') +
                (both
                  ? `<p><strong>Booked twice at the same time</strong>: ${both.join(', ')}</p>`
                  : used > day.total
                    ? '<p><strong>More than its hours</strong></p>'
                    : ''),
            ) +
            '</tr>'
          );
        })
        .join('');
      return `<section data-plan-resource="${h(row.recordId)}"><h3>${h(row.label)}</h3><table>${heads(['Day', 'Work', 'Planned'])}<tbody>${body}</tbody></table></section>`;
    })
    .join('');
  return `<div class="work-plan">${[
    `<p role="status">${String(planned.length)} planned · ${String(late)} late · ${String(refused.length)} not planned</p>`,
    plan.quotedLeftOut ? '<p>Quoted work is left out.</p>' : '',
    plan.fullHours
      ? '<p>For some work you may not see the hours already clocked. It is planned with its full hours, so dates may be later than needed.</p>'
      : '',
    plan.clocked
      ? '<p>A clock that is still running is not taken off.</p>'
      : '',
    plan.someBookingsHidden
      ? '<p>Some booked time here has no name you may see. Work that is itself booked in that time counts twice, so dates may be later than needed.</p>'
      : '',
    plan.outside.count
      ? `<p>${plan.outside.more ? 'More than ' : ''}${
          plan.outside.count === 1
            ? '1 record stands in a stage that is'
            : `${String(plan.outside.count)} records stand in stages that are`
        } not in this plan. The hours of such work are not counted.</p>`
      : '',
    refused.length
      ? `<section aria-label="Not planned"><h2>Not planned</h2><ul>${refused
          .map(
            (l) =>
              `<li data-record="${h(l.recordId)}">${link(l)}: ${h(REASONS[l.notPlanned!])}${l.stoppedBy && some(l.stoppedBy) ? ` ${l.notPlanned === 'circle' ? 'In the circle: ' : 'It is about: '}${namesIn(l.stoppedBy, href)}.` : ''}</li>`,
          )
          .join('')}</ul></section>`
      : '',
    `<section aria-label="Work"><h2>Work</h2>${
      list
        ? `<table>${heads(columns)}<tbody>${list}</tbody></table>`
        : '<p>No open work is planned.</p>'
    }</section>`,
    `<section aria-label="Day by day"><h2>Day by day</h2>${days || `<p>No ${h(words.resource)} to show.</p>`}${plan.unlisted ? `<p>${h(words.resource)}: ${String(plan.unlisted)} more without work ${plan.unlisted === 1 ? 'is' : 'are'} not listed.</p>` : ''}</section>`,
    `<p>Worked out now from the hours needed, the working hours and the bookings of the next 366 days. Nothing here is saved.</p>`,
  ].join('')}</div>`;
}

export async function workPlanSlots(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: Readonly<Record<string, ImmutableJsonValue>>,
  company: string,
  gateways: SurfaceRuntimeGateways,
) {
  const declaration = surface.calendarResourceRows!;
  const { body } = declaration;
  const live = (id: string) =>
    surfaces.find((s) => s.lifecycle === 'active' && s.surfaceId === id);
  const owner = live(body.listSurfaceId);
  const record = live(body.recordSurfaceId);
  const source = body.sources[0];
  if (!owner?.list || !record || source?.kind !== 'plannedWork')
    throw new Error('Work plan collection unavailable.');
  if (
    owner.dataSourceQueryId !== body.listQuery.queryId &&
    (await gateways.queryGateway.previewEligibility(
      view,
      owner.dataSourceQueryId,
      company,
    )) !== 'eligible'
  )
    throw new Error('Work plan collection unavailable.');
  const params = url.searchParams;
  const leaveOut = params.get('quoted') === 'out';
  const date = params.get('date');
  const days = Number(params.get('days') ?? 14);
  const result: SemanticQueryResultEnvelope =
    await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: body.listQuery.queryId,
      arguments: {
        ...scope,
        timelinePage: {
          surfaceId: surface.surfaceId,
          revisionId: declaration.revisionId,
          company,
          days,
          filters: {},
          ...(date ? { date } : {}),
          ...(leaveOut ? { withoutQuoted: true } : {}),
        },
      },
    });
  const page = result.timelinePage;
  if (!page?.plan || result.outcome !== 'exact')
    throw new Error('Work plan unavailable.');
  const go = (label: string, changes: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    return `<a href="${h('/?' + p.toString())}">${h(label)}</a>`;
  };
  // The booking calendar of the same machines or people, where there is one.
  const diary = surfaces.find(
    (s) =>
      s.lifecycle === 'active' &&
      s.calendarResourceRows?.body.sources.some(
        (x) =>
          x.kind === 'bookingSlot' &&
          x.resourceEntityId === source.resourceEntityId,
      ),
  );
  const resource =
    surfaces.find(
      (s) =>
        s.lifecycle === 'active' &&
        s.archetype === 'list' &&
        s.dataSourceQueryId === source.resourceListQueryId,
    )?.label ?? 'machine or person';
  return {
    listState: readDeclaredListState(owner.list, url),
    slots: {
      title: '<h1>' + h(surface.label) + '</h1>',
      savedViews: [
        ...(source.stages.quoted.length
          ? [
              leaveOut
                ? go('Plan quoted work too', { quoted: null })
                : go('Leave out quoted work', { quoted: 'out' }),
            ]
          : []),
        ...(diary
          ? [
              `<a href="${h('/?' + new URLSearchParams({ surface: diary.surfaceId, date: page.date }).toString())}">Bookings of this day</a>`,
            ]
          : []),
      ].join(' '),
      dateNavigator:
        '<nav aria-label="Plan dates">' +
        (page.date > page.plan.today
          ? go('Previous', { date: page.previous })
          : '') +
        go('Today', { date: null }) +
        go('Next', { date: page.nextDate }) +
        '<form method="get">' +
        [...params]
          .filter(([k]) => !['date', 'days'].includes(k))
          .map(
            ([k, v]) => `<input type="hidden" name="${h(k)}" value="${h(v)}">`,
          )
          .join('') +
        `<label>Starting day <input type="date" required name="date" value="${h(page.date)}"></label><label>Days <input type="number" min="1" max="31" name="days" value="${String(days)}"></label><button>Go</button></form></nav>`,
      calendarEntries: workPlanBody(page.plan, { resource }, (recordId) =>
        surfaceHref(record, recordId, false, {
          view,
          legalEntitySelection: [company],
        }),
      ),
    },
  };
}
