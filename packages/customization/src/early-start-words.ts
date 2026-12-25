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
    'If it goes out earlier than agreed, it is charged from the hand-over: the customer pays for time before the agreed start, and the billing periods, a minimum term and a start fee count from the hand-over.',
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

/** What a person reads before holding or handing over from before the agreed
 * start: whether that time costs money. It names no amount. */
export function earlyHoursWords(
  early: 'agreedStart' | 'handOver',
  at: { readonly out: number; readonly agreed: number },
  zone: string,
): string {
  const [day, agreedDay] = [reading(zone)(at.out), reading(zone)(at.agreed)];
  const said = (instant: number) => {
    const full = reading(zone, true)(instant);
    return day === agreedDay ? full.split(', ')[1]! : full;
  };
  return `The contract starts at ${said(at.agreed)}. ${
    early === 'handOver'
      ? `This time is charged from ${said(at.out)}.`
      : 'It is charged from then: the time before is not charged.'
  }`;
}
