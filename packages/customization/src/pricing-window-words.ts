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
  /** PRICE-DAYS-1: a price per month alone. */
  calendarMonth:
    'A price per month alone goes by the calendar: a whole month costs exactly its price, whichever month it is, and a month that is not whole costs its started days out of the days of that month. A day runs from the time of day of the first charged moment to the same time on the next day, and belongs to the month in which it begins. A new price counts from the next month on.',
} as const;
/** PRICE-DAYS-1: what the calendar month comes to, and what happens to a rule
 * approved before; both for the form, the preview and the approver. */
export const CALENDAR_PRICE_WORDS = {
  example:
    'For example, at 930.00 a month, out from 11 June to 1 August: June is 20 of 30 days, 620.00, and July is whole, 930.00, together 1,550.00.',
  remade:
    'A rule approved before, in which a month ran from the day it began, goes on as it is; made again it goes by the calendar for new records, and what it billed before never changes: such a record is billed on only after its invoices are voided, or by hand.',
} as const;
/** PRICE-DAYS-1: a share of a longer price, for the approver and the drafter. */
export const STARTED_DAYS_WORDS =
  'A share of a price counts started days, never the time to the minute: 8 days and 12 hours are 9 days, which at 350.00 a week cost 450.00, a week and two sevenths. A rule approved before, which counted the time used, goes on as it is; made again it counts started days for new records, and what it billed before never changes: such a record is billed on only after its invoices are voided, or by hand.';
/** TIME-PRICE-1: a price for a block of hours, in one wording for the form, the
 * preview, the approver and the drafter. */
export const HOUR_BLOCK_WORDS =
  'A price for a block of hours buys that many hours that follow each other, also over midnight. A block that has started is charged whole, and the cheapest mix of blocks, hours and the longer prices is charged. For example, at 30.00 an hour, 80.00 for 4 hours and 140.00 a day: 3 hours are 80.00, 5 hours 110.00 and 9 hours 140.00.';
/** The other choice of the price form, beside the words of its window. */
export const EACH_PERIOD_WORDS =
  'New prices then count from the next month, or the next 4 weeks, on; the total can be higher than the cheapest combination of the whole time.';
/** BILL-AT-CAP-1: billing a period as soon as its price is reached, in one
 * wording for the form, the preview, the approver and the drafter. */
/** FEE-AT-28-1: a fee charged once that goes with its time (`orWith`). */
export const FIRST_TIME_BILL_WORDS =
  'The amount is billed once for each record, on the same invoice as the first bill of the time it belongs to, whenever that is made: when a longer price is reached, when a period has ended, ahead, or at the end. That time is every price for time, and every amount that repeats, that the same Generate charges bills for the record; for a record that is billed with its lines, also that of any of its lines. The fee never makes a bill of its own before the time has ended; when nothing is charged for the time, it is billed at the end. A credit does not bring it back; after an invoice is voided it is billed again with the time.';
export const PRICE_REACHED_WORDS =
  'As soon as the time so far costs what the whole period costs, its price can no longer change, and the whole period can be billed then instead of at its end, also before an agreed end. Coming back later in that period costs nothing more and gives nothing back. A period whose price is not reached earlier is billed when it ends. The first period begins at the agreed start. When a period is a number of days, one also ends each time that many days have been charged, counted from the first moment that is charged, so a late hand-over does not hold its price back.';
/** FEE-28-1: percentages of the time beside such prices, for the form and its
 * preview. */
export const PERCENTAGES_WORDS =
  'Each is charged on the time this rule charges, on the same invoice, and on nothing else on it. It is worked out on all the time since the start, rounded to the cent, less what is billed of it already. It counts as income in the same place as the time. The percentages are entered with the prices; a customer with 0 is not charged it.';
/** What a rule made again with other percentages leaves alone. */
export const PERCENTAGES_REMADE_WORDS =
  'If a rule of this name billed before with other percentages, or with none, records it has issued invoices for are not billed by it: void those invoices first, or bill the rest of those records by hand.';
/** FORM-GAPS-1: billing cut at the calendar month, in one wording for the
 * form, the preview, the approver and the drafter. Each sentence is true of
 * some plans only: `calendarMonthWords` says which a plan gets. */
export const CALENDAR_MONTH_WORDS = {
  /** When the bills are cut. */
  cut: 'Billed by calendar month: each bill ends at midnight at the start of the first day of a month, in the time zone of the rule, and charges the time up to then. The first bill can cover less than a month, and so can the last one, which ends when the time ends. This sets when it is billed, not what a month costs.',
  /** The same beside `PRICE_REACHED_WORDS`: a bill can come earlier. */
  cutOrReached:
    'The periods are calendar months: each ends at midnight at the start of the first day of a month, in the time zone of the rule, and the last one when the time ends. The first period can be shorter than a month. Each is billed when it ends, or earlier, as soon as its price is reached. This sets when it is billed, not what a month costs.',
  /** The same for time billed before it is used. */
  cutInAdvance:
    'Billed by calendar month, in advance: each period is billed when it begins, the first at the agreed start. A period ends at midnight at the start of the first day of a month, in the time zone of the rule, or at the agreed end. Time used after the agreed end is billed afterwards. This sets when it is billed, not what a month costs.',
  /** What a month costs, where a started one is charged whole. */
  whole:
    'Where a price per month is charged, it runs from the day it begins to the same date of the next month, or to the last day of a shorter month, and it is charged whole, also when the time ends before that.',
  /** Where a month partly used is charged for that part. */
  share:
    'Where a price per month is charged, a month that is only partly used costs its share of that price: the time used out of the days of the month.',
  /** The same in started days (PRICE-DAYS-1). */
  shareDays:
    'Where a price per month is charged, a month that is only partly used costs its share of that price: its started days out of the days of the month.',
  /** A price per month inside a shorter pricing window. */
  within: {
    day: 'Each day from the agreed start is priced on its own: a price per month covers at most that one day here, not a calendar month, and the time after it is priced again.',
    week: 'Each week from the agreed start is priced on its own: a price per month covers at most that one week here, not a calendar month, and the time after it is priced again.',
    fourWeek:
      'Each 4 weeks from the agreed start are priced on their own: a price per month covers at most those 4 weeks here, not a calendar month, and the time after them is priced again.',
  },
  together:
    'Together the bills charge for the time what one bill at the end would charge.',
} as const;

/** What the sentences read of a plan, as it is written or as it is stored. */
interface TimePlan {
  readonly schedule: {
    readonly kind: string;
    readonly boundaryMinutes?: number | undefined;
    /** Its months end with this day; the words for whole months are not true. */
    readonly closingDay?: number | undefined;
    readonly orWhen?: string | undefined;
  };
  readonly pricingWindow?: string | undefined;
}
interface TimeTerms {
  readonly rates?: object | undefined;
  readonly combination?:
    | { readonly rule: string; readonly capAtNextTier?: boolean | undefined }
    | undefined;
  readonly partial?: Readonly<Record<string, string | undefined>> | undefined;
  readonly partialTime?: string | undefined;
  readonly partialBy?: string | undefined;
  readonly cap?: unknown;
  readonly minimumMoney?: unknown;
  readonly minimumDuration?: unknown;
  readonly discount?: unknown;
  readonly timing?: { readonly when: string } | undefined;
}
const LONGEST_FIRST = ['month', 'fourWeek', 'week', 'day', 'hourBlock', 'hour'];
/** Whether a price is charged for the part used of its last period, as the
 * engine decides it (`prorates` in cover.ts). */
const chargesShare = (time: TimeTerms, period: string) =>
  period !== 'hourBlock' &&
  (time.partial?.[period]
    ? time.partial[period] === 'prorate'
    : time.combination?.rule === 'prorate' ||
      (time.partialTime === 'prorateShortestTail' &&
        period ===
          LONGEST_FIRST.filter((one) => one in (time.rates ?? {})).at(-1)));

/** RHYTHM-CUSTOMER-1: a month that ends with a day of its own. */
export const closingDayWords = (day: number): string =>
  `every month through day ${String(day)}, or its last day in a shorter month`;

/** What is true of this plan's time when it is billed by calendar month;
 * nothing for a plan billed another way. */
export function calendarMonthWords(plan: TimePlan, time: TimeTerms): string[] {
  const { schedule, pricingWindow: window = 'month' } = plan;
  if (
    schedule.kind !== 'calendarMonth' ||
    schedule.boundaryMinutes !== 0 ||
    schedule.closingDay !== undefined
  )
    return [];
  const words = CALENDAR_MONTH_WORDS;
  const rule = time.combination?.rule ?? 'bestPrice';
  const advance = time.timing?.when === 'advance';
  const monthly = 'month' in (time.rates ?? {});
  const within =
    window in words.within
      ? words.within[window as keyof typeof words.within]
      : undefined;
  const share = chargesShare(time, 'month');
  return [
    advance
      ? words.cutInAdvance
      : schedule.orWhen
        ? words.cutOrReached
        : words.cut,
    ...(monthly && within ? [within] : []),
    // By the calendar the price's own words say it (`monthCountWords`).
    ...(monthly && share && window !== 'calendarMonth'
      ? [time.partialBy ? words.shareDays : words.share]
      : []),
    // A cap can charge less than the whole month, and a ladder charges what
    // is left after whole months by the shorter prices.
    ...(monthly && !share && !within && !time.cap && rule !== 'ladder'
      ? [words.whole]
      : []),
    // Another way of adding up can cost less for more time, and what is paid
    // in advance is kept.
    ...(rule === 'bestPrice' && !advance ? [words.together] : []),
  ];
}

/** How this plan counts a month; nothing where no month of a price is whole.
 * `lengthSaid`: `PRICE_LENGTH_WORDS` stands beside it. */
export function monthCountWords(
  plan: TimePlan,
  time: TimeTerms,
  lengthSaid = false,
): string[] {
  const { schedule, pricingWindow: window = 'month' } = plan;
  if (window === 'calendarMonth')
    return [
      PRICING_WINDOW_WORDS.calendarMonth,
      CALENDAR_PRICE_WORDS.example,
      CALENDAR_PRICE_WORDS.remade,
    ];
  if (
    !('month' in (time.rates ?? {})) ||
    (window !== 'month' && window !== 'serviceTerm')
  )
    return [];
  const said =
    lengthSaid ||
    calendarMonthWords(plan, time).includes(CALENDAR_MONTH_WORDS.whole);
  return [
    ...(said ? [] : [MONTH_COUNT_WORDS.own]),
    ...(window === 'serviceTerm' ? [MONTH_COUNT_WORDS.stopped] : []),
    ...(schedule.kind === 'calendarMonth' &&
    schedule.boundaryMinutes === 0 &&
    schedule.closingDay === undefined &&
    !schedule.orWhen &&
    Object.keys(time.rates!).length === 1 &&
    chargesShare(time, 'month') &&
    !time.cap &&
    !time.minimumMoney &&
    !time.minimumDuration &&
    !time.discount &&
    time.timing?.when !== 'advance'
      ? [MONTH_COUNT_WORDS.example]
      : []),
  ];
}

/** How the prices of a time charge add up and what a part of a period costs,
 * for the approver. */
export function combinationWords(
  time: TimeTerms,
  window?: string,
): {
  readonly lead: string;
  readonly tail: string;
} {
  const rule = time.combination?.rule;
  const lead =
    rule === 'ladder'
      ? 'Whole periods of the longest price first, then of the shorter ones,'
      : rule === 'prorate'
        ? 'The longest price of which one whole period fits (else the shortest), for all the time,'
        : 'Best price';
  const kept = time.combination?.capAtNextTier
    ? 'The shorter prices never cost more than one more period of the price above them. '
    : '';
  return {
    lead,
    tail:
      time.partial || rule === 'prorate'
        ? `${kept}A period only partly used: ${LONGEST_FIRST.filter(
            (period) => period in (time.rates ?? {}),
          )
            // A ladder leaves only its shortest price a part of a period.
            .slice(rule === 'ladder' ? -1 : 0)
            .map(
              (period) =>
                `${period} ${chargesShare(time, period) ? (time.partialBy ? 'charged for its started days' : 'charged for the part used') : 'charged whole'}`,
            )
            .join(
              ', ',
            )}.${time.partialBy && window !== 'calendarMonth' ? ` ${STARTED_DAYS_WORDS}` : ''}`
        : `${kept}Tail policy ${time.partialTime ?? 'wholeStarted'}.${time.partialBy ? ` ${STARTED_DAYS_WORDS}` : ''}`,
  };
}
/** HIRE-FAULTS-2: how a month of a price per month is counted (ADR-0083, "How
 * a line earns its amount", 2), for the preview and the approver. */
export const MONTH_COUNT_WORDS = {
  own: 'A month of the price per month runs from the day it begins to the same date of the next month, or to the last day of a shorter month, not by the calendar.',
  /** One stretch counts a month in the days it charges (`continuousMonths`). */
  stopped:
    'Days that are not charged, such as days on which the charge is stopped, are not counted: a month then ends that much later.',
  /** Only where a month partly used is charged for its share, nothing else is
   * charged for the time, and it is billed by calendar month. */
  example:
    'So a bill for one whole calendar month can differ from the price of a month: at 930.00 a month, 11 June to 1 August is one month (930.00) and 21 of 31 days (630.00), together 1,560.00, billed as 620.00 for June and 940.00 for July.',
} as const;
export const PRICE_LENGTH_WORDS =
  'A day is the time to the same clock time on the next day; a month runs from the day it begins to the same date of the next month, or to the last day of a shorter month, not by the calendar.';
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
            : window === 'calendarMonth'
              ? 'the first of each month'
              : window === 'fourWeek'
                ? 'every 4 weeks'
                : `every ${window}`
        }.`;
