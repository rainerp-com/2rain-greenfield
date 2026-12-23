/** RATE-CARD-1: what the engine prices on its own, in one wording for the
 * form, the preview, the approver and the drafter. Months and 4 weeks count
 * from the agreed start (the service anchor), also when the hand-over is
 * later; the one stretch (RATE-START-1) from the first charged moment. */
export const PRICING_WINDOW_WORDS = {
  serviceTerm:
    'The whole time is priced as one stretch from the first moment that is charged: the hand-over when the actual time counts, else the agreed start. Each week or month in it runs from the day it begins. The prices are those of the day the stretch begins and stay until its end, also when new prices are published meanwhile.',
  month:
    'Each month from the agreed start is priced on its own; what is left of a week or of 4 weeks does not carry into the next month.',
  fourWeek:
    'Each 4 weeks from the agreed start are priced on their own; a week that crosses into the next 4 weeks is priced as two parts.',
} as const;
/** The other choice of the price form, beside the words of its window. */
export const EACH_PERIOD_WORDS =
  'New prices then count from the next month, or the next 4 weeks, on; the total can be higher than the cheapest combination of the whole time.';
export const PRICE_LENGTH_WORDS =
  'A day is the time to the same clock time on the next day; a month runs from the day it begins to the same date of the next month.';
/** When a new price reaches time that is already charged, per rule: on the
 * prices page and in each publish confirmation. */
export const priceReachWords = (
  window: string,
  chargesTime: boolean,
): string | null =>
  !chargesTime
    ? null
    : window === 'serviceTerm'
      ? 'Time that began before that day keeps the prices it started with until it ends, and so does time already billed under this form of the rule. Time that begins on or after that day gets the new price.'
      : `Time that opened before that day keeps the earlier price until its next pricing period opens: ${
          window === 'month'
            ? 'each month'
            : window === 'fourWeek'
              ? 'every 4 weeks'
              : `every ${window}`
        }.`;
