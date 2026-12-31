import type {
  PlanDate,
  PlanDateStays,
  PlanDatesAnswer,
  PlanDatesAsk,
  PlanDatesReview,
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
  tooFewPlaces: 'It takes more places to stand afterwards than there are.',
  placeNever:
    'In the next 366 days no moment was found at which it can start and has a place to stand at its end.',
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
  tooManyLinks:
    'Open work waits for other work in more than 20,000 places. Finish or archive old work, or take off some of what it waits for.',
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
  noPlaceAfter:
    'No place is free for it afterwards. It has begun or is booked, so it does not wait for one',
  nobodyChosen:
    'Hours are filled in for somebody or something more, but nobody is chosen, so it is planned without',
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

/** SHOP-PLAN-2, "Use these dates": the reads and the write are
 * `postgres-provider/src/work-plan-dates.ts`; here are its page and words. */
export interface WorkPlanDatesGateway {
  offered(
    view: RequestRuntimeView,
    surfaceId: string,
    company: string,
  ): Promise<boolean>;
  use(
    view: RequestRuntimeView,
    ask: PlanDatesAsk,
    yes: { readonly digest: string; readonly follows: string } | null,
  ): Promise<PlanDatesAnswer>;
}
export const PLAN_DATES_STEP = 'planDates';
const PLAN_PICK = 'planPick:';
export const pickedWork = (
  submission: Readonly<Record<string, string | undefined>>,
): string[] =>
  Object.keys(submission)
    .filter((key) => key.startsWith(PLAN_PICK) && submission[key] === 'yes')
    .map((key) => key.slice(PLAN_PICK.length));
/** A day as people say it: `Fri 2026-11-06`. */
const said = (day: string) => `${weekday(day)} ${day}`;
const dueMissed = (due: string, end: string) =>
  `Due ${said(due)}, planned ${said(end)}`;

const STAYS: Record<Exclude<PlanDateStays, 'same'>, string> = {
  typed: 'it was typed or set by something else',
  closed: 'it cannot be edited in the stage it is in',
  begun: 'the work has begun',
  maybeBegun:
    'the work may have begun: time stands on what belongs to it, or you may not see it',
  timeUnseen:
    'you may not see its time, so it cannot be told here whether it has begun and how much is left',
  hoursUsed: 'all its hours are used and it is not done',
  held: 'an amount, a booking or another rule goes by this date. Change it on the record itself, or choose another date for the plan under Customize',
};
const stayWords = (one: PlanDate) =>
  one.stays === null
    ? `${one.from ? h(said(one.from)) : 'empty'} → <strong>${h(said(one.to))}</strong>`
    : one.stays === 'same'
      ? `${h(said(one.to))}, as it is`
      : `stays ${one.from ? h(said(one.from)) : 'empty'}: ${h(STAYS[one.stays])}` +
        (['begun', 'maybeBegun', 'timeUnseen', 'hoursUsed'].includes(one.stays)
          ? ''
          : ` (the plan says ${h(said(one.to))})`);

function datesTable(
  rows: PlanDatesReview['rows'],
  href: (recordId: string) => string,
): string {
  const cell = (label: string, value: string) =>
    `<td data-label="${label}">${value}</td>`;
  return `<table><thead><tr>${['Work', 'Start', 'End', 'Due']
    .map((x) => `<th scope="col">${x}</th>`)
    .join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr data-record="${h(row.recordId)}">` +
        cell(
          'Work',
          `<a href="${h(href(row.recordId))}">${h(row.label)}</a>` +
            (row.planned
              ? ''
              : '<p>It is not planned, so nothing is written</p>'),
        ) +
        cell('Start', row.start ? stayWords(row.start) : '–') +
        cell('End', row.end ? stayWords(row.end) : '–') +
        cell(
          'Due',
          row.due === null
            ? '–'
            : row.planned && row.spare !== null && row.spare < 0
              ? `<strong>${h(dueMissed(row.due, row.planned.end))}</strong><p>The due date stays</p>`
              : h(said(row.due)),
        ) +
        '</tr>',
    )
    .join('')}</tbody></table>`;
}

/** The page between the plan and the yes, and what was done after it. */
export function planDatesPage(
  answer: Exclude<PlanDatesAnswer, { status: 'notAllowed' }>,
  words: {
    readonly back: string;
    readonly href: (recordId: string) => string;
    readonly refusal: (error: unknown) => string;
  },
): string {
  const back = `<p><a href="${h(words.back)}">Back to the plan</a></p>`;
  const page = (body: string) =>
    `<section class="panel work-plan"><h1>Use these dates</h1>${body}${back}</section>`;
  const list = (sentences: readonly string[]) =>
    `<ul>${sentences.map((s) => `<li>${h(s)}</li>`).join('')}</ul>`;
  if (answer.status === 'tooMany')
    return page(
      '<p role="alert">One press writes the dates of 50 at most. Tick fewer.</p>',
    );
  if (answer.status === 'noPlan')
    return page(
      `<p role="alert">No plan can be shown now, so nothing was written. ${NO_PLAN[answer.plan.noPlan!]}</p>`,
    );
  const { review } = answer;
  const table = datesTable(review.rows, words.href);
  if (answer.status === 'written')
    return page(
      `<p role="status">Written on ${String(review.changes)} of them.</p>${table}${answer.told.length ? `<h2>What follows them</h2>${list(answer.told)}` : ''}`,
    );
  if (answer.status === 'refused')
    return page(
      `<p role="alert">Nothing was written. ${answer.label === null ? '' : h(answer.label) + ': '}${h(words.refusal(answer.error))}</p>${table}`,
    );
  const { follows } = answer.review;
  const changed =
    answer.status === 'changed'
      ? '<p role="alert">Something changed since you read this, so nothing was written. These are the dates now.</p>'
      : '';
  if (!review.rows.length)
    return page(`${changed}<p>Tick the work whose dates you want to use.</p>`);
  if (!review.changes)
    return page(`${changed}<p>There is nothing to write.</p>${table}`);
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${h(value)}">`;
  return page(
    `${changed}<p>Only what is marked with an arrow is written, all of it or none. Nothing is written yet.</p>${table}` +
      (follows.sentences.length
        ? `<h2>What follows them</h2>${list(follows.sentences)}`
        : '') +
      `<form method="post">${review.rows
        .map((row) => hidden(PLAN_PICK + row.recordId, 'yes'))
        .join(
          '',
        )}${hidden('planRead', review.digest)}${hidden('planFollows', follows.read)}<button type="submit" class="primary-action" name="${PLAN_DATES_STEP}" value="write">Write these dates on ${String(review.changes)}</button></form>`,
  );
}

export function workPlanBody(
  plan: WorkPlanPage,
  words: {
    readonly resource: string;
    /** What all rows are called, where they are of several kinds. */
    readonly all?: string;
  },
  href: (recordId: string) => string,
  /** SHOP-PLAN-2: this person may have the plan write its dates. */
  mayWrite = false,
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
  /** SHOP-PLAN-3: the time that must pass after it. */
  const moment = ({ day, at }: { day: string; at: string }) =>
    h(`${said(day)} ${at}`);
  const passing = (p: NonNullable<WorkPlanLine['after']>['passes']) =>
    !p
      ? ''
      : p.unsure
        ? `<p>All its hours are used and it is not done, so nobody can tell from when ${h(planHours(p.seconds))} must pass. They are counted from now, until ${moment(p.until)}</p>`
        : `<p>${p.done ? `Done ${moment(p.done)}, then` : 'Then'} ${h(planHours(p.seconds))} must pass, until ${moment(p.until)}</p>`;
  const startsLate = (l: WorkPlanLine) =>
    (l.tooLate ?? [])
      .map(
        (x) =>
          `<p><strong>It must start within ${h(planHours(x.within))} after <a href="${h(href(x.recordId))}">${h(x.label)}</a>, and starts ${h(planHours(x.after))} after it</strong></p>`,
      )
      .join('');
  /** SHOP-PLAN-3: beside the one that decided: how many, and that others are. */
  const others = ({ waits, quotes }: WorkPlanLine) =>
    (waits && waits.count > 1
      ? `<p>The last of ${String(waits.count)} it waits for${waits.other ? ', and other work' : ''}</p>`
      : waits?.count && waits.other
        ? '<p>And other work</p>'
        : '') +
    (quotes && some(quotes)
      ? `<p>${namesIn(quotes, href)}: not agreed yet, so it does not hold this work</p>`
      : '');
  const after = (line: WorkPlanLine) => waitsFor(line) + others(line);
  const waitsFor = (line: WorkPlanLine) =>
    !line.after
      ? '–'
      : line.after.recordId !== null
        ? `<a href="${h(href(line.after.recordId))}">${h(line.after.label ?? '')}</a>` +
          (line.after.end ? ` (ends ${h(line.after.end)})` : '') +
          (line.after.quoted
            ? '<p><strong>Not agreed yet</strong>: this work waits for a quote</p>'
            : '') +
          passing(line.after.passes)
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
  const unfit = plan.lines.filter((l) => l.written && !l.written.fits);
  /** What stands on the work, where the plan says something else. */
  const wrote = (l: WorkPlanLine, key: 'start' | 'end') => {
    const is = l.written?.[key];
    return is &&
      is !== l[key] &&
      !l.written!.used &&
      l.written!.begun !== 'unseen' &&
      !(key === 'start' && l.written!.begun)
      ? `<p><strong>Written: ${h(said(is))}</strong>, which no longer fits</p>`
      : '';
  };
  const label = (id: string) => h(resource(id));
  /** SHOP-PLAN-2: who does it at once, and for whom it waited. */
  const crew = (l: WorkPlanLine) => {
    const p = l.places;
    if (!p) return '';
    const plural = (n: number) =>
      n === 1 ? 'one it needs has nobody' : `${String(n)} it needs have nobody`;
    return [
      ...(p.chosen ? ['Chosen by the plan'] : []),
      ...p.also.map(
        (a) =>
          `with ${label(a.resourceId)}, ${h(planHours(a.seconds))}${a.chosen ? ' (chosen by the plan)' : ''}`,
      ),
      ...(p.missing.length
        ? [`<strong>not free then: ${p.missing.map(label).join(', ')}</strong>`]
        : []),
      ...(p.short ? [`<strong>${plural(p.short)} free then</strong>`] : []),
    ]
      .map((s) => `<p>${s}</p>`)
      .join('');
  };
  /** SHOP-PLAN-3: where it stands afterwards. */
  const stays = (l: WorkPlanLine) =>
    (l.stands?.at ?? [])
      .map(
        (s) =>
          `<p>Afterwards at ${label(s.resourceId)}${s.chosen ? ' (chosen by the plan)' : ''}${s.places > 1 ? `, ${String(s.places)} places` : ''}, until ${moment(s.until)}</p>`,
      )
      .join('');
  const held = (l: WorkPlanLine) =>
    !l.places?.waited
      ? ''
      : l.places.heldBy.length
        ? `<p>It waits until ${l.places.heldBy.map(label).join(' and ')} ${l.places.heldBy.length === 1 ? 'is' : 'are'} free</p>`
        : '<p>Before, all it needs were never free at one time</p>';
  const pick = (l: WorkPlanLine) =>
    mayWrite && l.written && !l.written.closed
      ? `<input type="checkbox" name="${PLAN_PICK}${h(l.recordId)}" value="yes" aria-label="Use the dates of ${h(l.label)}"> `
      : '';
  const list = planned
    .map(
      (l) =>
        `<tr data-record="${h(l.recordId)}">` +
        cell(
          columns[0]!,
          pick(l) +
            link(l) +
            l.marks.map((m) => `<p>${h(MARKS[m])}</p>`).join(''),
        ) +
        cell(columns[1]!, h(resource(l.resourceId)) + crew(l) + stays(l)) +
        cell(columns[2]!, PHASES[l.phase]) +
        cell(
          columns[3]!,
          h(l.start!) +
            (l.places ? ' ' + h(l.places.startsAt) : '') +
            planStart(l, href)
              .map((s) => `<p>${s}</p>`)
              .join('') +
            held(l) +
            (l.stands?.waited
              ? '<p>It starts so that a place is free for it at its end</p>'
              : '') +
            startsLate(l) +
            wrote(l, 'start'),
        ) +
        cell(
          columns[4]!,
          h(l.end!) +
            (l.places ? ' ' + h(l.places.endsAt) : '') +
            wrote(l, 'end'),
        ) +
        cell(columns[5]!, h(planHours(l.remaining!))) +
        cell(columns[6]!, after(l)) +
        cell(columns[7]!, h(l.due ?? '–')) +
        cell(
          columns[8]!,
          l.spare === null
            ? '–'
            : l.spare < 0
              ? `<strong>${planSpare(l.spare)}</strong><p>${h(dueMissed(l.due!, l.end!))}</p>` +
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
            ...(day.stands
              ? [`Stands here: ${namesIn(day.stands, href)}`]
              : []),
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
      ? '<p>Time on a clock that is still running is taken off up to now.</p>'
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
    plan.standing?.length
      ? `<section aria-label="Still in its place"><h2>Done, and still in its place</h2><ul>${plan.standing
          .map(
            (s) =>
              `<li><a href="${h(href(s.recordId))}">${h(s.label)}</a>: ${
                s.unknown
                  ? 'nobody wrote down in which place it stands' +
                    (s.resourceId
                      ? `, so the plan counts it at ${label(s.resourceId)}`
                      : ', and none has room for it')
                  : label(s.resourceId!)
              }, until ${moment(s.until)}</li>`,
          )
          .join('')}</ul></section>`
      : '',
    unfit.length
      ? `<section aria-label="Dates that no longer fit"><h2>Written dates that no longer fit</h2><ul>${unfit
          .map(
            (l) =>
              `<li>${link(l)}: ${[l.written!.start, l.written!.end]
                .flatMap((d) => (d ? [h(said(d))] : []))
                .join(
                  ' to ',
                )} is written, ${l.notPlanned === null ? `the plan says ${h(said(l.start!))}${l.end === l.start ? '' : ` to ${h(said(l.end!))}`}` : 'and it cannot be planned now'}</li>`,
          )
          .join('')}</ul></section>`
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
        ? (mayWrite ? '<form method="post">' : '') +
          `<table>${heads(columns)}<tbody>${list}</tbody></table>` +
          (mayWrite
            ? `<p>Tick the work whose planned start and end are to be written on it. Next you read old and new dates.</p><button type="submit" name="${PLAN_DATES_STEP}" value="review">Use these dates</button></form>`
            : '')
        : '<p>No open work is planned.</p>'
    }</section>`,
    `<section aria-label="Day by day"><h2>Day by day</h2>${days || `<p>No ${h(words.resource)} to show.</p>`}${plan.unlisted ? `<p>${h(words.all ?? words.resource)}: ${String(plan.unlisted)} more without work ${plan.unlisted === 1 ? 'is' : 'are'} not listed.</p>` : ''}</section>`,
    `<p>Worked out now from the hours needed, the working hours and the bookings of the next 366 days. ${mayWrite ? 'Nothing here is saved until you use its dates.' : 'Nothing here is saved.'}</p>`,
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
        !s.list?.source &&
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
      calendarEntries: workPlanBody(
        page.plan,
        { resource, ...(source.also && { all: 'Machines and people' }) },
        (recordId) =>
          surfaceHref(record, recordId, false, {
            view,
            legalEntitySelection: [company],
          }),
        !!(source.startFieldId ?? source.endFieldId) &&
          (await gateways.workPlanDates?.offered(
            view,
            surface.surfaceId,
            company,
          )) === true,
      ),
    },
  };
}
