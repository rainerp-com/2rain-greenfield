import { canonicalizeAndHash } from '@north-star/canonical-model';
import {
  WORK_PHASES,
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
    '<button class="primary-action" name="lifecycle" value="active">Draft work plan</button>' +
    (live
      ? '<button name="lifecycle" value="retired">Draft removal</button>'
      : '') +
    '</form>'
  );
}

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
