import { z } from 'zod';
import {
  DUE_AMOUNT,
  METER_NAME,
  meterReadingsOf,
} from '../../../canonical-model/src/due-again.js';
import { applyDue } from '../apply/declare-due.js';
import { dueCatalog, type DueChoice } from '../due-again-offers.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type that can be due again, and one record type that does it. */
export interface DueOffer {
  readonly entityId: string;
  readonly label: string;
  /** The follow-up's link to the record that is due. */
  readonly followUp: string;
  readonly followUpLabel: string;
  readonly abouts: readonly DueChoice[];
  readonly wholes: readonly DueChoice[];
  readonly numbers: readonly DueChoice[];
  readonly days: readonly DueChoice[];
  readonly doneStates: readonly DueChoice[];
  readonly doneDays: readonly DueChoice[];
  /** Meters the follow-up records a reading of. */
  readonly meters: readonly string[];
  /** Rules it already has, by name. */
  readonly rules: readonly string[];
}

const whole = z.string().regex(/^\d{1,4}$/u);

/**
 * The persisted member, and the drafter input. A rule is known by its name on
 * the record type: naming one again changes it, `remove` takes it off.
 */
export const DuePatch = z.strictObject({
  kind: z.literal('declareDue'),
  entity: draftId,
  /** The link from the record that does it to the record that is due. */
  followUp: draftId,
  label: z.string().trim().min(1).max(60),
  remove: z.literal('yes').optional(),
  about: draftId.optional(),
  every: whole.optional(),
  everyField: draftId.optional(),
  unit: z.enum(['day', 'month']).optional(),
  soonDays: whole.optional(),
  meter: METER_NAME.optional(),
  useAmount: DUE_AMOUNT.optional(),
  useField: draftId.optional(),
  useSoon: DUE_AMOUNT.optional(),
  doneStates: z.array(draftId).max(12).optional(),
  doneDay: draftId.optional(),
  startDay: draftId.optional(),
  startReading: draftId.optional(),
});
export type DuePatch = z.infer<typeof DuePatch>;

export function dueOffers(
  definition: Readonly<Record<string, unknown>>,
): DueOffer[] {
  const catalog = dueCatalog(definition);
  const readings = meterReadingsOf(definition);
  const rules = (definition.dueRules ?? []) as readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  return catalog.links
    .filter(
      (l) =>
        l.from !== l.to &&
        catalog.own(l.from) &&
        catalog.own(l.to) &&
        catalog.named(l.from) &&
        catalog.named(l.to),
    )
    .map((l) => ({
      entityId: l.to,
      label: catalog.types.get(l.to)!,
      followUp: l.relationId,
      followUpLabel: catalog.types.get(l.from)!,
      abouts: catalog.links
        .filter((a) => a.from === l.to && a.to !== l.to && catalog.named(a.to))
        .map((a) => ({ value: a.relationId, label: a.label })),
      wholes: catalog.fields(l.to, 'whole'),
      numbers: catalog.fields(l.to, 'number'),
      days: catalog.fields(l.to, 'date'),
      doneStates: catalog.laterStates(l.from),
      doneDays: catalog.fields(l.from, 'date'),
      meters: [
        ...new Set(
          readings.filter((r) => r.entityId === l.from).map((r) => r.meter),
        ),
      ],
      rules: rules.filter((r) => r.entityId === l.to).map((r) => r.label),
    }))
    .filter((offer) => offer.doneStates.length && offer.doneDays.length)
    .sort((a, b) =>
      `${a.label} ${a.followUpLabel}`.localeCompare(
        `${b.label} ${b.followUpLabel}`,
      ),
    );
}

const pick =
  (key: 'abouts' | 'wholes' | 'numbers' | 'days' | 'doneStates' | 'doneDays') =>
  (offer: unknown) =>
    (offer as DueOffer)[key];

/** SERVICE-DUE-1 descriptor: one schema for the form and the drafter. */
export const dueKind = defineChangeKind({
  kind: 'declareDue',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_DUE_INVALID',
    repairable: false,
    rules: [
      'What is due again is a record type you built that belongs to a company and has a name; the record type that does it links to it and has stages and a date. Give an interval (a number or a whole-number field, in days or months), an amount of use of a meter (a number or a number field), or both. Use needs a meter reading declared on the record type that does it, on the same date field. A button that creates it must be usable every time, not once. Two rules of one record type may not be done by the same link in the same stages: one finished record would count for both.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'dueOffers', offers: dueOffers },
  apply: applyDue,
  drafter: {
    input: DuePatch,
    guidance:
      'Use declareDue when something has to be done again after a time or an amount of use. Whichever comes first counts (a service every 250 hours or 6 months, an inspection every year). One finished record does one kind of work: for several kinds use a plan line for each. `entity` is the record that becomes due: the thing itself, or a plan line that links to it (`about`), one record per kind of work. `followUp` is the link from the record that does the work back to `entity`. Time: `every` (a number) or `everyField` (a whole number on the record), with `unit` day or month, and `soonDays` for how long before it counts as due soon. Use: `meter` with `useAmount` or `useField`, and `useSoon`; the meter is one the follow-up records with addMeterReading, on the record named by `about`, or on `entity` when there is no `about`. `doneStates` are the stages of the follow-up that mean it is done and `doneDay` its date. `startDay` and `startReading` are fields on the record for when it was last done before this was used. Numbers are written as text. Naming the same `label` again changes that rule; `remove: "yes"` takes it off. Nothing is created, sent or refused by itself: what is due is worked out when somebody looks. To create the follow-up with one press add declareDocumentGeneration with repeat eachPress; it waits while the last one is not finished.',
    examples: [
      {
        kind: 'declareDue',
        entity: 'northstar.app:entity.custom_example_plan',
        followUp: 'northstar.app:relation.custom_example_job_plan',
        label: 'Yearly check',
        every: '12',
        unit: 'month',
        soonDays: '30',
        doneStates: ['northstar.app:state.custom_example_job_done'],
        doneDay: 'northstar.app:field.custom_example_job_done_on',
      },
    ],
  },
  builder: {
    listed: true,
    reviewLabel: () => 'Due again',
    fields: [
      {
        name: 'label',
        label: 'What is due, for example Yearly check',
        control: 'text',
        required: true,
        maxLength: 60,
      },
      {
        name: 'about',
        label: 'The record it is about, if it is not this one',
        control: 'select',
        options: pick('abouts'),
      },
      {
        name: 'every',
        label: 'Again after how many days or months (a number)',
        control: 'text',
        maxLength: 4,
      },
      {
        name: 'everyField',
        label: 'or the number in',
        control: 'select',
        options: pick('wholes'),
      },
      {
        name: 'unit',
        label: 'Counted in',
        control: 'select',
        options: () => [
          { value: 'day', label: 'Days' },
          { value: 'month', label: 'Months' },
        ],
      },
      {
        name: 'soonDays',
        label: 'Due soon this many days before',
        control: 'text',
        maxLength: 4,
      },
      {
        name: 'meter',
        label: 'Again after an amount of use of this meter',
        control: 'select',
        options: (offer) =>
          (offer as DueOffer).meters.map((m) => ({ value: m, label: m })),
      },
      {
        name: 'useAmount',
        label: 'Amount of use (a number)',
        control: 'text',
        maxLength: 14,
      },
      {
        name: 'useField',
        label: 'or the number in',
        control: 'select',
        options: pick('numbers'),
      },
      {
        name: 'useSoon',
        label: 'Due soon this much use before',
        control: 'text',
        maxLength: 14,
      },
      {
        name: 'doneStates',
        label: 'It is done when the record that does it is',
        control: 'checkboxes',
        options: pick('doneStates'),
      },
      {
        name: 'doneDay',
        label: 'on this date',
        control: 'select',
        options: pick('doneDays'),
      },
      {
        name: 'startDay',
        label: 'Last done before you used this: the date in',
        control: 'select',
        options: pick('days'),
      },
      {
        name: 'startReading',
        label: 'Last done before you used this: the reading in',
        control: 'select',
        options: pick('numbers'),
      },
      {
        name: 'remove',
        label: 'Take the one with this name off instead',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as DueOffer).entityId,
      followUp: (offer as DueOffer).followUp,
    }),
    offerLabel: (offer) => {
      const { label, followUpLabel, rules } = offer as DueOffer;
      return `${label}, done by a ${followUpLabel}${rules.length ? ` (now: ${rules.join(', ')})` : ''}`;
    },
  },
});
