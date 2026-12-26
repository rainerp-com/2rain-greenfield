import {
  RHYTHM_FIELDS,
  type RhythmFields,
  rhythmOrderWords,
} from '../../canonical-model/src/billing-rhythm.js';

/**
 * RHYTHM-CUSTOMER-1: what the author of a price rule, and who approves it, read
 * about how often it is billed when the customer or a record may say it.
 */
export const RHYTHM_CHOICE =
  'How often it is billed follows the record, then its customer, then this rule';
export const RHYTHM_AHEAD_CHOICE =
  'A customer or a record can also be billed ahead; time that was not used is given back';

export function rhythmSentences(
  rhythm: {
    readonly records: readonly RhythmFields[];
    readonly customer: RhythmFields;
  },
  billed: string,
  /** It bills from the hand-over of something booked to its return. */
  booked: boolean,
  /** The schedule of the rule itself. */
  schedule: {
    readonly kind: string;
    readonly days?: number;
    readonly orWhen?: string | undefined;
  },
): readonly string[] {
  const { days, day, done, ahead } = RHYTHM_FIELDS;
  const own = rhythm.records.map(({ name }) => name).join(' or ');
  return [
    `How often it is billed is asked in this order: ${rhythmOrderWords(rhythm)}, which is the schedule of this rule. Each says one thing or nothing: “${days}”, “${day}” (31 is the last day of every month) or “${done}”. Fields that are not there are made.`,
    ...(rhythm.customer.aheadFieldId === undefined
      ? []
      : [
          `“${ahead}” beside it bills each period on its first day; left empty it is not billed ahead, also where this rule is. After an early end, time that was billed ahead and not used is given back, also when it is not billed ahead any more. Time billed ahead counts from the agreed start, time billed afterwards from the hand-over, so after a late hand-over billing ahead can come to more.`,
        ]),
    ...(schedule.orWhen === undefined
      ? []
      : [
          `Whoever says the ${String(schedule.days)} days of this rule is billed as this rule says, also as soon as the price is reached. Any other answer takes its place, so it can be billed later than every ${String(schedule.days)} days.`,
        ]),
    `What a ${rhythm.customer.name} says holds for each of the ${billed} agreed after it was typed: one is agreed when ${booked ? 'its booking is confirmed' : 'it is made'}. One that runs already keeps what was agreed, until a person types another answer on the ${own}. That then holds for all of its time that is not billed yet. No day is billed twice or left out, and no price changes.`,
  ];
}
