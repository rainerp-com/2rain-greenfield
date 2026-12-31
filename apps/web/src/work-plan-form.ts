import { canonicalizeAndHash } from '@north-star/canonical-model';
import {
  WORK_PHASES,
  WORK_PLAN_ALSO,
  WORK_PLAN_OPTIONS,
  workPlanChoices,
  type WorkPlanDraftInput,
  type WorkPlanOffer,
} from '../../../packages/customization/src/index.js';
import { escapeHtml as h } from './html.js';

/** SHOP-PLAN-1: the Customize form of a work plan, script-free. */
type Submission = Readonly<Record<string, string | undefined>>;
const PHASE_WORDS: Record<(typeof WORK_PHASES)[number], string> = {
  quoted: 'Quoted: not agreed yet',
  agreed: 'Agreed: to be done',
  started: 'Started',
  done: 'Done',
};
const token = (offer: WorkPlanOffer) => canonicalizeAndHash(offer).contentHash;

export function workPlanForm(offer: WorkPlanOffer): string {
  const live = offer.plan && offer.plan.lifecycle !== 'retired';
  const was = live ? workPlanChoices(offer.plan.body) : undefined;
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${h(value)}">`;
  const select = (
    name: string,
    label: string,
    choices: readonly { id: string; label: string }[],
    chosen: string | undefined,
    empty: string,
  ) =>
    `<label>${h(label)} <select name="${name}"><option value="">${h(empty)}</option>${choices
      .map(
        (c) =>
          `<option value="${h(c.id)}"${c.id === chosen ? ' selected' : ''}>${h(c.label)}</option>`,
      )
      .join('')}</select></label>`;
  // Nothing is chosen for the owner: a guess would read as an answer.
  const optional = (
    key: (typeof WORK_PLAN_OPTIONS)[number],
    label: string,
    choices: readonly { id: string; label: string }[],
  ) =>
    choices.length
      ? select(key, label, choices, was?.[key] as string | undefined, 'None')
      : '';
  const without = offer.links.filter((l) => !l.hasHours);
  const meaning = (stateId: string) =>
    WORK_PHASES.find((phase) => was?.stages[phase].includes(stateId));
  const resourceHours = offer.links
    .filter((l) => l.hasHours)
    .flatMap((l) =>
      l.hours.map((f) => ({
        id: f.id,
        label: `${l.resourceLabel}: ${f.label}`,
      })),
    );
  // SHOP-PLAN-2: what it needs beside the first one, one box for each.
  const ready = offer.links.filter((l) => l.hasHours);
  const boxes = Array.from(
    { length: Math.min(WORK_PLAN_ALSO, ready.length - 1) },
    (_, n) => {
      const one = was?.also?.[n];
      const box = (key: string) => `also${String(n)}:${key}`;
      const of = (list: 'hours' | 'says') =>
        ready.flatMap((l) =>
          l[list].map((c) => ({
            id: c.id,
            label: `${l.resourceLabel}: ${c.label}`,
          })),
        );
      const once = (choices: { id: string; label: string }[]) =>
        choices.filter(
          (c, at) => choices.findIndex((x) => x.id === c.id) === at,
        );
      return (
        `<fieldset><legend>It also needs, at the same time (${String(n + 1)})</legend>` +
        select(
          box('relationId'),
          'Which machine or person',
          ready.map((l) => ({
            id: l.id,
            label: `${l.label} (${l.resourceLabel})`,
          })),
          one?.relationId,
          'None',
        ) +
        select(
          box('hoursFieldId'),
          'For how many hours, from the start',
          offer.hours,
          one?.hoursFieldId,
          'As long as the work',
        ) +
        select(
          box('anyOf'),
          'Nobody chosen: the plan chooses one of',
          once(of('says')),
          one?.anyOf,
          'Then none is needed',
        ) +
        select(
          box('resourceHoursFieldId'),
          'Its own hours a day',
          once(of('hours')),
          one?.resourceHoursFieldId,
          'None',
        ) +
        '</fieldset>'
      );
    },
  );
  const firstSays = ready.flatMap((l) =>
    l.says.map((c) => ({ id: c.id, label: `${l.resourceLabel}: ${c.label}` })),
  );
  // SHOP-PLAN-3: what most companies do not need stands folded.
  const several = [
    offer.lists.length
      ? select(
          'afterRowsRelationId',
          'A list of what it waits for',
          offer.lists,
          was?.afterRowsRelationId,
          'None',
        )
      : '',
    optional('intoRelationId', 'What it goes into', offer.waits),
    offer.hours.length
      ? select(
          'passHoursFieldId',
          'Hours that must pass after it',
          offer.hours,
          was?.passHoursFieldId,
          'None',
        ) +
        select(
          'passWithinFieldId',
          'Hours within which what follows must start',
          offer.hours,
          was?.passWithinFieldId,
          'None',
        )
      : '',
    offer.moments.length
      ? select(
          'passSinceFieldId',
          'Once it is done, its hours count from',
          offer.moments,
          was?.passSinceFieldId,
          'The moment it was moved to done',
        )
      : '',
    // Where the work stands afterwards, for the first one and each further one.
    ...(offer.hours.length
      ? [
          { box: '', at: 'the first machine or place', was },
          ...boxes.map((_, n) => ({
            box: `also${String(n)}:`,
            at: `the other one (${String(n + 1)})`,
            was: was?.also?.[n],
          })),
        ].map(
          ({ box, at, was: one }) =>
            `<fieldset><legend>${h(`After the work, at ${at}`)}</legend>` +
            select(
              box + 'standsHow',
              'The work is there',
              [
                { id: 'also', label: 'With it and after it' },
                ...(box ? [{ id: 'only', label: 'Only after it' }] : []),
              ],
              one?.standsHow,
              'Only while it is worked on',
            ) +
            select(
              box + 'standsHoursFieldId',
              'For how many hours after it',
              offer.hours,
              one?.standsHoursFieldId,
              'The hours that must pass after it',
            ) +
            (offer.numbers.length
              ? select(
                  box + 'standsPlacesFieldId',
                  'How many places it takes',
                  offer.numbers,
                  one?.standsPlacesFieldId,
                  'One',
                )
              : '') +
            '</fieldset>',
        )
      : []),
  ].join('');
  const more = several
    ? `<details><summary>More: waiting and places</summary>${several}</details>`
    : '';
  return (
    `<form method="post" class="panel">${hidden('action', 'draft')}${hidden('kind', 'addWorkPlan')}${hidden('entity', offer.entityId)}${hidden('source', token(offer))}` +
    `<label>Name <input name="label" required maxlength="240" value="${h(live ? offer.plan.label : offer.label + ' work plan')}"></label>` +
    select(
      'relationId',
      'Which machine or person does it',
      offer.links
        .filter((l) => l.hasHours)
        .map((l) => ({ id: l.id, label: `${l.label} (${l.resourceLabel})` })),
      was?.relationId,
      'Choose…',
    ) +
    without
      .map(
        (l) =>
          `<p>${h(l.label)} (${h(l.resourceLabel)}) cannot be chosen yet: set the working days and hours of ${h(l.resourceLabel)} first, under bookings.</p>`,
      )
      .join('') +
    select(
      'neededFieldId',
      'How many hours it needs',
      offer.hours,
      was?.neededFieldId,
      'Choose…',
    ) +
    `<p>${offer.clocked ? 'Hours done come from its clock.' : `${h(offer.label)} records no time, so no hours are taken off while it is being done.`}</p>` +
    offer.links
      .flatMap((l) =>
        l.found
          ? [
              `<p>${h(l.resourceLabel)} works from ${h(l.found)}, and all of it is planned, breaks included. If it does less, choose a field under “Its own hours a day”.</p>`,
            ]
          : [],
      )
      .join('') +
    optional('afterRelationId', 'What it waits for', offer.waits) +
    optional('withRelationId', 'What it starts together with', offer.waits) +
    optional('earliestFieldId', 'Not before', offer.dates) +
    optional('fixedFieldId', 'Fixed date', offer.dates) +
    optional('dueFieldId', 'Due date', offer.dates) +
    optional('priorityFieldId', 'Priority (1 goes first)', offer.numbers) +
    optional('sinceFieldId', 'Date its age is counted from', offer.dates) +
    optional('resourceHoursFieldId', 'Its own hours a day', resourceHours) +
    (firstSays.length
      ? select(
          'anyOf',
          'No machine or person chosen: the plan chooses one of',
          firstSays.filter(
            (c, at) => firstSays.findIndex((x) => x.id === c.id) === at,
          ),
          was?.anyOf,
          'It is not planned then',
        )
      : '') +
    boxes.join('') +
    (boxes.length && offer.clocked
      ? select(
          'clockedBy',
          'Whose hours its clock adds up',
          [
            { id: 'also', label: 'All it needs beside the first one' },
            { id: 'all', label: 'All it needs' },
          ],
          was?.clockedBy,
          'One at a time',
        )
      : '') +
    select(
      'whole',
      'Work that does not fit before the end of a shift',
      [
        { id: 'all', label: 'Waits for the next shift that holds it' },
        ...offer.says.map((c) => ({
          id: c.id,
          label: `Waits where ${c.label}, else goes on over it`,
        })),
      ],
      was?.whole,
      'Goes on over it',
    ) +
    optional(
      'startFieldId',
      '“Use these dates” writes the start into',
      offer.written,
    ) +
    optional(
      'endFieldId',
      '“Use these dates” writes the end into',
      offer.written,
    ) +
    `<fieldset><legend>What each stage means</legend>${offer.stages
      .map((s) =>
        select(
          'stage:' + s.id,
          s.label,
          WORK_PHASES.map((phase) => ({
            id: phase,
            label: PHASE_WORDS[phase],
          })),
          meaning(s.id),
          'Not in the plan',
        ),
      )
      .join('')}</fieldset>` +
    more +
    '<button class="primary-action" name="lifecycle" value="active">Draft work plan</button>' +
    (live
      ? '<button name="lifecycle" value="retired">Draft removal</button>'
      : '') +
    '</form>'
  );
}

/** SHOP-PLAN-3: whether, how long and on how many places it stands there. */
const stands = (said: (key: string) => string | undefined) => ({
  standsHow: (said('standsHow') ?? '') as '' | 'also' | 'only',
  standsHoursFieldId: said('standsHoursFieldId') ?? '',
  standsPlacesFieldId: said('standsPlacesFieldId') ?? '',
});

/** What the form says, as the drafter's own input (`draftWorkPlan`). */
export function workPlanSubmission(
  offers: readonly WorkPlanOffer[],
  form: Submission,
): WorkPlanDraftInput {
  const offer = offers.find((o) => o.entityId === form.entity);
  if (!offer || token(offer) !== form.source)
    throw new Error('The record type changed. Reopen the work plan.');
  const live = offer.plan && offer.plan.lifecycle !== 'retired';
  return {
    kind: 'addWorkPlan',
    label: form.label ?? '',
    entity: offer.entityId,
    ...(live ? { surface: offer.plan.surfaceId } : {}),
    relationId: form.relationId ?? '',
    neededFieldId: form.neededFieldId ?? '',
    ...Object.fromEntries(WORK_PLAN_OPTIONS.map((k) => [k, form[k] ?? ''])),
    afterRowsRelationId: form.afterRowsRelationId ?? '',
    ...stands((key) => form[key]),
    passHoursFieldId: form.passHoursFieldId ?? '',
    passWithinFieldId: form.passWithinFieldId ?? '',
    passSinceFieldId: form.passSinceFieldId ?? '',
    anyOf: form.anyOf ?? '',
    whole: form.whole ?? '',
    clockedBy: (form.clockedBy ?? '') as '' | 'also' | 'all',
    also: Array.from({ length: WORK_PLAN_ALSO }, (_, n) => n).flatMap((n) => {
      const said = (key: string) => form[`also${String(n)}:${key}`];
      const relationId = said('relationId');
      return relationId
        ? [
            {
              relationId,
              hoursFieldId: said('hoursFieldId') ?? '',
              anyOf: said('anyOf') ?? '',
              resourceHoursFieldId: said('resourceHoursFieldId') ?? '',
              ...stands(said),
            },
          ]
        : [];
    }),
    stages: Object.fromEntries(
      WORK_PHASES.map((phase) => [
        phase,
        offer.stages
          .filter((s) => form['stage:' + s.id] === phase)
          .map((s) => s.id),
      ]),
    ),
    lifecycle: form.lifecycle === 'retired' ? 'retired' : 'active',
  };
}
