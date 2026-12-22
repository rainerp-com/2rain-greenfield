/** RATE-CARD-1: what the engine prices on its own, in one wording for the
 * form, the preview, the approver and the drafter. It counts from the agreed
 * start (the service anchor), also when the hand-over is later. */
export const PRICING_WINDOW_WORDS = {
  month:
    'Each month from the agreed start is priced on its own; what is left of a week or of 4 weeks does not carry into the next month.',
  fourWeek:
    'Each 4 weeks from the agreed start are priced on their own; a week that crosses into the next 4 weeks is priced as two parts.',
} as const;
export const PRICE_LENGTH_WORDS =
  'A day is the time to the same clock time on the next day; a month runs from the agreed start to the same date of the next month.';
