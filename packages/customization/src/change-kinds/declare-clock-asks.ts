import { z } from 'zod';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import {
  clockAskFields,
  clockAsksOf,
  plannedHoursFields,
  secondsAsHours,
} from '../../../canonical-model/src/clock-asks.js';
import { clockOperations } from '../../../canonical-model/src/clock-starts.js';
import type { ClockAsks } from '../../../canonical-model/src/time-clock.js';
import {
  applyClockAsks,
  LATE_WORDS,
  OVER_WORDS,
} from '../apply/declare-clock-asks.js';
import { hasTimeCorrections } from '../apply/declare-time-corrections.js';
import { isTenantId } from '../apply/shared.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly id: string;
  readonly label: string;
}
/** A record type people clock on, and what its clock can ask. */
export interface ClockAsksOffer {
  readonly entityId: string;
  readonly label: string;
  /** Texts, choices and files of the type: what may be asked at the end. */
  readonly fields: readonly Choice[];
  /** Its numbers: which of them may be the hours planned. A whole day has none. */
  readonly planned: readonly Choice[];
  /** Somebody may correct its time, so hours can be approved. */
  readonly corrected: boolean;
  /** What is chosen now. */
  readonly now?: ClockAsks;
}

const typed = (most: number) => z.string().trim().min(1).max(most);
/** TIME-RULES-1: the persisted member (and the drafter input: the model emits
 * it as is). It states the whole choice of one type; what is left out is off. */
export const ClockAsksPatch = z.strictObject({
  kind: z.literal('declareClockAsks'),
  entity: draftId,
  atEnd: z.array(draftId).max(6).optional(),
  breakName: typed(24).optional(),
  breakPressed: z.literal('yes').optional(),
  breakAfter: typed(5).optional(),
  breakOff: typed(5).optional(),
  lateAfter: typed(5).optional(),
  lateWords: typed(80).optional(),
  overField: draftId.optional(),
  overWords: typed(80).optional(),
  approveEvery: z.enum(['week', 'twoWeeks', 'month']).optional(),
  approveFrom: typed(10).optional(),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
type ClockAsksPatch = z.infer<typeof ClockAsksPatch>;

export function clockAsksOffers(
  definition: Readonly<Record<string, unknown>>,
): ClockAsksOffer[] {
  const entities = (definition.entities ?? []) as readonly Record<
    string,
    unknown
  >[];
  return clockOperations(definition)
    .filter(
      ({ clock }) =>
        clock.operation === 'clockIn' && isTenantId(clock.entityId),
    )
    .map(({ clock: { entityId, day } }) => {
      const now = clockAsksOf(definition, entityId);
      return {
        entityId,
        label: String(
          entities.find((one) => one.entityId === entityId)?.label ?? entityId,
        ),
        fields: clockAskFields(definition, entityId).map(({ id, label }) => ({
          id,
          label,
        })),
        planned: day ? [] : plannedHoursFields(definition, entityId),
        corrected: hasTimeCorrections(definition, entityId),
        ...(now && { now }),
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

const of = (offer: unknown) => offer as ClockAsksOffer;
const options = (choices: readonly Choice[]) =>
  choices.map(({ id, label }) => ({ value: id, label }));
const EVERY = [
  { value: 'week', label: 'A week' },
  { value: 'twoWeeks', label: 'Two weeks' },
  { value: 'month', label: 'A month' },
];

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const clockAsksKind = defineChangeKind({
  kind: 'declareClockAsks',
  upgrade: true,
  takenOff: { holds: ['check', 'money'] },
  refusal: {
    code: 'CUSTOMIZE_CLOCK_ASKS_INVALID',
    repairable: true,
    rules: [
      'declareClockAsks names a listed record type and states everything its clock asks; what is left out is taken off, and it is refused when it changes nothing. atEnd takes listed `fields`. breakAfter and breakOff stand together, hours with at most two decimals, and the break is shorter than the time before it. lateAfter is a time of the day, 07:00. overField is one of the listed `planned`. approveEvery and approveFrom stand together, only where `corrected` is true; approveFrom is a day, YYYY-MM-DD, on which such a period begins, for a month one of its first 28 days.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'clockAsksOffers', offers: clockAsksOffers },
  brings: (patch: ClockAsksPatch, design) => {
    const corrected = hasTimeCorrections(design, patch.entity);
    return {
      entityId: patch.entity,
      acts: [
        ...(patch.atEnd?.length || patch.lateAfter || patch.overField
          ? [{ action: 'fillInTime' as const }]
          : []),
        ...(corrected && (patch.breakPressed || patch.breakAfter)
          ? [{ action: 'putBreakBack' as const }]
          : []),
        ...(patch.approveEvery
          ? [
              { action: 'approveHours' as const },
              { action: 'takeHoursBack' as const },
            ]
          : []),
      ],
    };
  },
  apply: applyClockAsks,
  drafter: {
    input: ClockAsksPatch.omit({ buttons: true }),
    guidance:
      'Use declareClockAsks for clock-out questions, breaks, late reasons and approved hours. It is about one listed record type, in any mix. (1) "Nobody clocks out without saying what was done": atEnd lists fields of that type (a text, a choice, a place for pictures; add the field first when there is none). Left empty, the clock runs on and the page says what is missing. The answer is kept with the time, not on the record. (2) "Breaks are unpaid": breakPressed "yes" lets people start and end a break; breakAfter "5.00" with breakOff "0.50" takes half an hour off each clocked time that ran longer than five hours. With both, the longer one counts, never both. breakName is the company’s word for it. A break is in no cost and on no bill. (3) "Ask why they start late" or "ask why a job takes longer than planned": lateAfter "07:00", and overField, the listed number with the planned hours; lateWords and overWords are the questions. A reason never stops the work. (4) "Approve the hours each week": approveEvery and approveFrom, a day on which such a period begins. Whoever may correct time approves; approved hours can no longer be added, changed or removed until the approval is taken back with a reason. It gives nobody a right. The change states everything asked of that type, so repeat what is chosen now and shall stay.',
    examples: [
      {
        kind: 'declareClockAsks',
        entity: 'northstar.app:entity.custom_example',
        atEnd: ['northstar.app:field.custom_example_done'],
        breakAfter: '5.00',
        breakOff: '0.50',
        lateAfter: '07:00',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `What the clock asks on “${label}”` : 'What the clock asks',
    fields: [
      {
        name: 'atEnd',
        label:
          'What a person answers before their clock ends. Left empty, the clock runs on and the page says what is missing.',
        control: 'checkboxes',
        options: (offer) => options(of(offer).fields),
        chosen: (offer) =>
          of(offer).now?.atEnd?.map((one) => one.fieldId) ?? [],
        shown: (offer) => of(offer).fields.length > 0,
      },
      {
        name: 'breakPressed',
        label: 'People start and end a break themselves',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes' }],
        now: (offer) => (of(offer).now?.breaks?.pressed ? 'yes' : ''),
      },
      {
        name: 'breakAfter',
        label:
          'Take a break off each clocked time that ran longer than so many hours, for example 5.00. With a break people started themselves the longer one counts, never both.',
        control: 'text',
        maxLength: 5,
        now: (offer) => {
          const rule = of(offer).now?.breaks?.rule;
          return rule ? secondsAsHours(rule.afterSeconds) : '';
        },
      },
      {
        name: 'breakOff',
        label: 'Hours that break takes, for example 0.50',
        control: 'text',
        maxLength: 5,
        now: (offer) => {
          const rule = of(offer).now?.breaks?.rule;
          return rule ? secondsAsHours(rule.offSeconds) : '';
        },
      },
      {
        name: 'breakName',
        label: 'Your word for a break',
        control: 'text',
        maxLength: 24,
        now: (offer) => of(offer).now?.breaks?.name ?? '',
      },
      {
        name: 'lateAfter',
        label:
          'Ask for a reason when the first clock of a person’s day starts later than, for example 07:00. It never stops the work.',
        control: 'text',
        maxLength: 5,
        now: (offer) => of(offer).now?.late?.after ?? '',
      },
      {
        name: 'lateWords',
        label: `How that is asked (left empty: “${LATE_WORDS}”)`,
        control: 'text',
        maxLength: 80,
        now: (offer) => of(offer).now?.late?.words ?? '',
      },
      {
        name: 'overField',
        label:
          'Ask for a reason when the hours pass the hours planned in this field. It never stops the work.',
        control: 'select',
        options: (offer) => options(of(offer).planned),
        now: (offer) => of(offer).now?.over?.fieldId ?? '',
        shown: (offer) => of(offer).planned.length > 0,
      },
      {
        name: 'overWords',
        label: `How that is asked (left empty: “${OVER_WORDS}”)`,
        control: 'text',
        maxLength: 80,
        now: (offer) => of(offer).now?.over?.words ?? '',
        shown: (offer) => of(offer).planned.length > 0,
      },
      {
        name: 'approveEvery',
        label:
          'Hours are approved for. Whoever may correct time approves them; then nothing of them changes.',
        control: 'select',
        options: () => EVERY,
        now: (offer) => of(offer).now?.approve?.every ?? '',
        shown: (offer) => of(offer).corrected,
      },
      {
        name: 'approveFrom',
        label: 'A day on which such a period begins, YYYY-MM-DD',
        control: 'text',
        maxLength: 10,
        now: (offer) => of(offer).now?.approve?.from ?? '',
        shown: (offer) => of(offer).corrected,
      },
    ],
    offerInput: (offer) => ({ entity: of(offer).entityId }),
    offerLabel: (offer) =>
      `${of(offer).label}${of(offer).now ? ' (asks something now)' : ''}`,
    listed: true,
  },
});
