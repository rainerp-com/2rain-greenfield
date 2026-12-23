import { days, reading } from '../../canonical-model/src/billing-refusals.js';

/**
 * EARLY-OUT-1: a price rule's one choice for a hand-over before the agreed
 * start, in one wording for the form, the preview, the approver, the drafter
 * and the invoice line. `ask` is what every rule did before there was a
 * choice: it is stored as nothing, so those rules keep their bytes.
 */
export const EARLY_STARTS = ['agreedStart', 'handOver', 'ask'] as const;
export type EarlyStart = (typeof EARLY_STARTS)[number];
export const isEarlyStart = (value: unknown): value is EarlyStart =>
  EARLY_STARTS.some((early) => early === value);
export const EARLY_START_WORDS: Record<EarlyStart, string> = {
  agreedStart: 'Charge from the agreed start',
  handOver: 'Charge from the hand-over',
  ask: 'Ask for the start to be changed first',
};
/** What each choice does, for the person who makes it and who approves it. */
export const EARLY_START_EFFECTS: Record<EarlyStart, string> = {
  agreedStart:
    'If it goes out earlier than agreed, it is charged from the agreed start: the time before is not charged.',
  handOver:
    'If it goes out earlier than agreed, it is charged from the hand-over: the customer pays for time before the agreed start, which they did not agree to, and the billing periods count from the hand-over.',
  ask: 'If it goes out earlier than agreed, nothing can be billed until the start is changed, however long it is out.',
};

/** What the line of a charge says of an early hand-over. */
export function earlyChargeWords(
  early: {
    readonly out: string;
    readonly agreed: string;
    readonly from: 'agreedStart' | 'handOver';
  },
  zone: string,
): string {
  const at = reading(zone, true);
  const [outDay, agreedDay] = [
    reading(zone)(early.out),
    reading(zone)(early.agreed),
  ];
  const agreed =
    outDay === agreedDay
      ? days(zone, early.out, early.agreed)[1]!.split(', ')[1]!
      : `start on ${at(early.agreed)}`;
  return early.from === 'agreedStart'
    ? `Out since ${at(early.out)}, charged from the agreed ${agreed}.`
    : `Out since ${at(early.out)}, charged from then, before the agreed ${agreed}.`;
}
