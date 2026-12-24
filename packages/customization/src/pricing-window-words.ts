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
/** BILL-AT-CAP-1: billing a period as soon as its price is reached, in one
 * wording for the form, the preview, the approver and the drafter. */
export const PRICE_REACHED_WORDS =
  'As soon as the time so far costs what the whole period costs, its price can no longer change, and the whole period can be billed then instead of at its end, also before an agreed end. Coming back later in that period costs nothing more and gives nothing back. A period whose price is not reached earlier is billed when it ends. The first period begins at the agreed start. When a period is a number of days, one also ends each time that many days have been charged, counted from the first moment that is charged, so a late hand-over does not hold its price back.';
/** FEE-28-1: percentages of the time beside such prices, for the form and its
 * preview. */
export const PERCENTAGES_WORDS =
  'Each is charged on the time this rule charges, on the same invoice, and on nothing else on it. It is worked out on all the time since the start, rounded to the cent, less what is billed of it already. It counts as income in the same place as the time. The percentages are entered with the prices; a customer with 0 is not charged it.';
/** What a rule made again with other percentages leaves alone. */
export const PERCENTAGES_REMADE_WORDS =
  'If a rule of this name billed before with other percentages, or with none, records it has issued invoices for are not billed by it: void those invoices first, or bill the rest of those records by hand.';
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
