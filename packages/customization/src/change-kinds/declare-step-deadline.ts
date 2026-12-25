import { z } from 'zod';
import { clockStageOwners } from '../../../canonical-model/src/clock-stages.js';
import { sourceTitleFieldId } from '../../../canonical-model/src/due-again-title.js';
import {
  companyListOf,
  stepDeadlinesOf,
} from '../../../canonical-model/src/step-deadline.js';
import { applyStepDeadline } from '../apply/declare-step-deadline.js';
import { isTenantId } from '../apply/shared.js';
import { WEEKDAY_NAMES, deadlineWords } from '../first-page-words.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A record type the company built, with its stages and dates. */
export interface StepDeadlineOffer {
  readonly entityId: string;
  readonly label: string;
  /** Never a stage in which the record is over. */
  readonly states: readonly Choice[];
  readonly dates: readonly Choice[];
  /** Dates of other record types: a day the company is closed. */
  readonly closedDates: readonly Choice[];
  /** What is said now, in words. */
  readonly now: readonly string[];
}

/**
 * FIRST-PAGE-1. The persisted member, and the drafter's input as it is: one
 * stage of one record type, and the day it must be done by.
 */
export const StepDeadlinePatch = z.strictObject({
  kind: z.literal('declareStepDeadline'),
  entity: draftId,
  state: draftId,
  /** The day itself is this date of the record. */
  dayField: draftId.optional(),
  /** Or so many days after the stage began. */
  days: z
    .string()
    .regex(/^\d{1,3}$/u)
    .optional(),
  /** Count only these days, Monday (1) to Sunday (7); none counts them all. */
  weekdays: z
    .array(z.enum(['1', '2', '3', '4', '5', '6', '7']))
    .max(7)
    .optional(),
  closedFrom: draftId.optional(),
  closedTo: draftId.optional(),
  remove: z.literal('yes').optional(),
});

type Row = Readonly<Record<string, unknown>>;
const rows = (def: Row, key: string) => (def[key] ?? []) as readonly Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);

export function stepDeadlineOffers(definition: Row): StepDeadlineOffer[] {
  const types = rows(definition, 'entities').flatMap((entity) => {
    const id = String(entity.entityId);
    return isTenantId(id) && companyListOf(definition, id)
      ? [{ id, label: String(entity.label) }]
      : [];
  });
  const dates = types.map((type) => ({
    ...type,
    dates: rows(definition, 'fields')
      .filter(
        (f) =>
          f.lifecycle !== 'retired' &&
          ref(f.entity) === type.id &&
          (f.fieldType as Row).kind === 'dateFieldType',
      )
      .map((f) => ({ value: String(f.fieldId), label: String(f.label) })),
  }));
  const said = stepDeadlinesOf(definition);
  return dates
    .filter(({ id }) => sourceTitleFieldId(rows(definition, 'fields'), id))
    .map((type) => ({
      entityId: type.id,
      label: type.label,
      states: (
        clockStageOwners(definition, type.id).find(
          (owner) => owner.entityId === type.id,
        )?.stages ?? []
      )
        .filter((stage) => !stage.over)
        .map((stage) => ({ value: stage.id, label: stage.label })),
      dates: type.dates,
      closedDates: dates
        .filter((other) => other.id !== type.id)
        .flatMap((other) =>
          other.dates.map((date) => ({
            value: date.value,
            label: `${other.label}: ${date.label}`,
          })),
        ),
      now: said
        .filter((one) => one.entityId === type.id)
        .map((one) => deadlineWords(definition, one)),
    }))
    .filter((offer) => offer.states.length > 0)
    .sort((a, b) => a.label.localeCompare(b.label));
}

const pick = (key: 'states' | 'dates' | 'closedDates') => (offer: unknown) =>
  (offer as StepDeadlineOffer)[key];

export const stepDeadlineKind = defineChangeKind({
  kind: 'declareStepDeadline',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_STEP_DEADLINE_INVALID',
    repairable: true,
    rules: [
      'declareStepDeadline names a listed record type and one of its listed stages; a stage in which the record is over is not listed. Give dayField (a listed date of that record) or days (0 to 366 after the stage began), not both. weekdays goes with days only and needs at least 1 day; closedFrom and closedTo go with weekdays only and are two dates of one other listed record type, closedTo alone is refused. remove: "yes" takes the day of that stage off again, unless a first page would then show nothing under Late. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'stepDeadlineOffers', offers: stepDeadlineOffers },
  apply: applyStepDeadline,
  drafter: {
    input: StepDeadlinePatch,
    guidance:
      'Use declareStepDeadline when the owner says by when something must be done ("a quote goes out within 2 working days", "a job must be finished by its promised date"). entity and state are listed; the stage is the one the record waits in until it is done. dayField: the record’s own date. days: so many days after the stage began, written as text. weekdays: only when the owner counts working days, for example ["1","2","3","4","5"]; closedFrom, with closedTo for stretches, names the date on a record type that lists holidays; if there is none, add that record type first. Stating a stage again changes its day; remove: "yes" takes it off. What is late is worked out when somebody looks; nothing is sent, moved or stored, and publishing adds no permissions. To show it on a role’s first page add the part late with declareFirstPage.',
    examples: [
      {
        kind: 'declareStepDeadline',
        entity: 'northstar.app:entity.custom_example',
        state: 'northstar.app:state.custom_example_open',
        days: '2',
        weekdays: ['1', '2', '3', '4', '5'],
        closedFrom: 'northstar.app:field.custom_closed_days_from',
      },
    ],
  },
  builder: {
    reviewLabel: () => 'When a stage is late',
    fields: [
      {
        name: 'state',
        label: 'This stage must be done',
        control: 'select',
        required: true,
        options: pick('states'),
      },
      {
        name: 'dayField',
        label: 'by the date in',
        control: 'select',
        options: pick('dates'),
      },
      {
        name: 'days',
        label: 'or so many days after it began (a number)',
        control: 'text',
        maxLength: 3,
      },
      {
        name: 'weekdays',
        label:
          'Count only the days you work (none ticked: every day of the week counts)',
        control: 'checkboxes',
        options: () =>
          WEEKDAY_NAMES.map((label, at) => ({ value: String(at + 1), label })),
      },
      {
        name: 'closedFrom',
        label: 'and not the days you are closed: the date in',
        control: 'select',
        options: pick('closedDates'),
      },
      {
        name: 'closedTo',
        label: 'up to and including the date in (if you are closed for longer)',
        control: 'select',
        options: pick('closedDates'),
      },
      {
        name: 'remove',
        label: 'Take the day of this stage off instead',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
      },
    ],
    offerInput: (offer) => ({ entity: (offer as StepDeadlineOffer).entityId }),
    offerLabel: (offer) => {
      const { label, now } = offer as StepDeadlineOffer;
      return `${label}${now.length ? ` (now: ${now.join('; ')})` : ''}`;
    },
    listed: true,
  },
});
