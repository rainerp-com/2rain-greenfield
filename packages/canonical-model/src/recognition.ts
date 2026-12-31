import { buttonNamed, whereButton } from './button-words.js';

/**
 * DEFERRED-REVENUE-1: recognize an invoice line over time.
 *
 * A line of an owner-built receivable invoice whose posting rule declares
 * `counterRole.recognition` and whose "recognize from" date is set posts its
 * amount to the company's deferred revenue account instead of the line's own
 * income role. A schedule of calendar-month periods is frozen in the issue
 * transaction, and a period run (a separate, confirmed ledger operation)
 * moves each period's share from deferred revenue to the line's income role
 * exactly once.
 *
 * This module is the one statement of the arithmetic. The SQL in the ledger
 * migration computes the same rows; the PostgreSQL test compares both.
 *
 * By days, exactly as ADR-0093 §4 states it: over the range [start, end)
 * (end exclusive: the day after "recognize until", or `periods` whole months
 * after the start), the amount earned through day D is
 * floor(amount x (D - start) / (end - start)) in BigInt. Period k is the k-th
 * calendar month the range touches; its share is the earned amount at the
 * month's end (or at the range's end) less the earned amount at its start,
 * so every share is non-negative and the last period takes the remainder:
 * the shares sum exactly to the line amount.
 */

/** A runtime below this rung would post a declared deferral as revenue. */
export const RECOGNITION_OPERATION_READER = 133;

/**
 * PREPAID-SPREAD-1: a runtime below this rung cannot read a bill's rule that
 * names the asset its dated lines wait on. Provisional: the integrator renumbers.
 */
export const COST_SPREAD_OPERATION_READER = 219;

/** The existing asset roles a cost paid ahead may wait on. */
export const COST_HOLDING_ROLES = [
  'northstar.ledger:role.other_current_asset',
  'northstar.ledger:role.prepaid_expense',
] as const;

/**
 * BILL-CONTROL-1: the accounts money paid to a supplier before the bill may
 * stand on. The ledger's own for it is a supplier's account, so no other
 * document may use it as its counter side (0396).
 */
export const SUPPLIER_PREPAYMENTS_ROLE =
  'northstar.ledger:role.supplier_prepayments' as const;
export const PAID_AHEAD_ROLES = [
  SUPPLIER_PREPAYMENTS_ROLE,
  ...COST_HOLDING_ROLES,
] as const;

/** The most calendar months one line may be recognized over (ten years). */
export const RECOGNITION_MAXIMUM_PERIODS = 120;

export interface RecognitionPeriod {
  /** 1-based period number. */
  readonly index: number;
  /** The first day of the period's calendar month, YYYY-MM-DD. */
  readonly month: string;
  /** The day the period's share is booked: the month's last day, or the
   * issue day when that is later. */
  readonly date: string;
  /** Minor units recognized in this period. */
  readonly amount: bigint;
}

const CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/u;

function civil(value: string): { y: number; m: number; d: number } {
  const match = CIVIL.exec(value);
  if (!match) throw new RangeError(`not a calendar date: ${value}`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  )
    throw new RangeError(`not a calendar date: ${value}`);
  return { y, m, d };
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const DAY = 86_400_000;
const dayNumber = (value: string) => {
  const { y, m, d } = civil(value);
  return Date.UTC(y, m - 1, d) / DAY;
};
const civilOf = (day: number) => {
  const date = new Date(day * DAY);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

function lastDay(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** `periods` whole months after `start`, the day clamped to the month's end. */
export function addMonths(start: string, periods: number): string {
  const { y, m, d } = civil(start);
  const index = y * 12 + (m - 1) + periods;
  const [ny, nm] = [Math.floor(index / 12), (index % 12) + 1];
  return `${pad(ny, 4)}-${pad(nm)}-${pad(Math.min(d, lastDay(ny, nm)))}`;
}

/**
 * The exclusive end of a line's range: the day after `until`, or `periods`
 * whole months after `start`.
 */
export function recognitionEnd(
  start: string,
  through: { readonly until: string } | { readonly periods: number },
): string {
  if ('until' in through) {
    if (through.until < start)
      throw new RangeError('the end precedes the start');
    return civilOf(dayNumber(through.until) + 1);
  }
  if (
    !Number.isInteger(through.periods) ||
    through.periods < 1 ||
    through.periods > RECOGNITION_MAXIMUM_PERIODS
  )
    throw new RangeError('periods must be 1 to 120');
  return addMonths(start, through.periods);
}

/** The calendar months the range [start, end) touches. */
export function recognitionMonths(start: string, end: string): number {
  const a = civil(start);
  if (end <= start) throw new RangeError('the end does not follow the start');
  const b = civil(civilOf(dayNumber(end) - 1));
  return (b.y - a.y) * 12 + (b.m - a.m) + 1;
}

/**
 * The frozen schedule of one line: `amount` minor units earned by days over
 * [start, end), one period per calendar month, booked no earlier than
 * `issueDay`.
 */
export function recognitionSchedule(
  amount: bigint,
  start: string,
  end: string,
  issueDay: string,
): readonly RecognitionPeriod[] {
  if (amount < 0n) throw new RangeError('a recognized amount is not negative');
  const months = recognitionMonths(start, end);
  if (months > RECOGNITION_MAXIMUM_PERIODS)
    throw new RangeError('a line spans at most 120 calendar months');
  civil(issueDay);
  const first = dayNumber(start);
  const total = BigInt(dayNumber(end) - first);
  const earned = (day: number) =>
    (amount *
      BigInt(Math.max(0, Math.min(day, first + Number(total)) - first))) /
    total;
  const { y, m } = civil(start);
  const rows: RecognitionPeriod[] = [];
  for (let k = 1; k <= months; k += 1) {
    const index = y * 12 + (m - 1) + (k - 1);
    const [py, pm] = [Math.floor(index / 12), (index % 12) + 1];
    const monthStart = Date.UTC(py, pm - 1, 1) / DAY;
    const nextStart = Date.UTC(py, pm, 1) / DAY;
    const close = `${pad(py, 4)}-${pad(pm)}-${pad(lastDay(py, pm))}`;
    rows.push({
      index: k,
      month: `${pad(py, 4)}-${pad(pm)}-01`,
      date: close < issueDay ? issueDay : close,
      amount: earned(nextStart) - earned(Math.max(monthStart, first)),
    });
  }
  return rows;
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const recognitions = (definition: unknown): readonly unknown[] =>
  isRecord(definition) && Array.isArray(definition.openItemPostings)
    ? definition.openItemPostings.flatMap((rule) =>
        isRecord(rule) &&
        isRecord(rule.counterRole) &&
        rule.counterRole.recognition !== undefined
          ? [rule.counterRole.recognition]
          : [],
      )
    : [];

/** True when any open-item posting rule declares recognition over time. */
export function declaresRecognition(definition: unknown): boolean {
  return recognitions(definition).length > 0;
}

/** True when any bill's posting rule spreads its dated lines over months. */
export function declaresCostSpread(definition: unknown): boolean {
  return recognitions(definition).some(
    (rule) => isRecord(rule) && rule.holdingRoleId !== undefined,
  );
}

/** The ledger's recognition run and its reversal (DEFERRED-REVENUE-1). */
export const LEDGER_RECOGNITION_RUN_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_recognition_run' as const;
export const LEDGER_RECOGNITION_REVERSE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_recognition_reverse' as const;

/**
 * True for an operation the ledger reviews before a person confirms it: the
 * run (the due moves and their digest) and the reversal (the latest run).
 */
export function reviewsRecognition(definition: {
  readonly effect: { readonly kind: string };
}): boolean {
  const effect = definition.effect as {
    readonly kind: string;
    readonly capability?: { readonly targetId?: unknown };
  };
  return (
    effect.kind === 'registeredCapabilityEffect' &&
    (effect.capability?.targetId === LEDGER_RECOGNITION_RUN_CAPABILITY_ID ||
      effect.capability?.targetId === LEDGER_RECOGNITION_REVERSE_CAPABILITY_ID)
  );
}

const LINE_BELOW_ZERO =
  'A line with an amount below zero cannot be booked on this document. Correct the amount. Nothing was changed.';

/**
 * PREPAID-SPREAD-1: the ledger's refusals about costs spread over months, in
 * words, and those that revenue over time shares with them. Each names only the
 * document the person is on: its own months, days and amounts. Any other
 * message is null.
 */
export function costSpreadSentence(message: string): string | null {
  const booked = /^recognition\.costsBooked: (.+)$/u.exec(message)?.[1];
  if (booked) {
    const entries = booked.split(', ');
    const shown = entries.slice(0, 12);
    const more = entries.length - shown.length;
    return `This bill cannot be voided while months of its cost are in the books: ${shown.join(', ')}${more > 0 ? ` and ${String(more)} more, the last ${entries.at(-1)!}` : ''}. Undo them first with ${buttonNamed('reverseRecognized')}, the latest first, then void the bill. Nothing was changed. ${whereButton('reverseRecognized')}`;
  }
  // Income names the line by its ID behind the refusal; no page shows it.
  if (/^recognition\.lineNegative(?::|$)/u.test(message))
    return LINE_BELOW_ZERO;
  return (
    (
      {
        // ROLE-SHARED-1: what a role's tick does not cover.
        'rolePress.costEnd':
          'Your role books the months that are due. Ending a cost early books months that are not due yet, so ask the owner to do that. Nothing was changed.',
        'rolePress.revenue':
          'Revenue is due in the same run, and your role books only costs. Ask the owner to book this run. Nothing was changed.',
        'recognition.nothingDue':
          'No month is due to be booked now. A month can be booked from its last day. Nothing was changed.',
        'recognition.nothingScheduled':
          'This company has no cost and no revenue that is booked month by month. Nothing was changed.',
        'recognition.costLineNegative': LINE_BELOW_ZERO,
        'recognition.totalMismatch':
          'The monthly shares do not add up to the amount that waits for them, so nothing was booked. Check the amounts of the lines that run over several months, then try again.',
        'recognition.costLineTaxed':
          'A line with tax that cannot be claimed back cannot be spread over months. Clear its first month and its number of months to book the whole cost at once. Nothing was changed.',
        'recognition.costLineIncomplete':
          'A line with a cost over several months needs both the first month and the number of months. Fill in both, or clear both to book the cost at once.',
        'recognition.costMonthsInvalid':
          'The number of months of a line must be a whole number from 1 to 120.',
        'recognition.costLineRole':
          'Only a cost can be spread over months. Choose an expense for the line, or clear its first month and its number of months.',
        'recognition.costEndUnavailable':
          'This bill has no months left to book. Nothing was changed.',
        // JOB-MARK-1: a line that names a record which collects costs.
        'recognition.creditRecord':
          'The months of this invoice belong to one record or more, and the lines of the credit note do not all name that same one. Give every line of the credit note the record of the invoice; if that record is archived, restore it first and archive it again afterwards. If the lines have no field for a record, the owner can add it to the lines of this credit note. Or void the invoice and issue it again. Nothing was changed.',
        'ledger.costObjectUnavailable':
          'A line names a record that is archived, that you may not read, or that is not in this company. Restore the record, ask for access to it, or choose another one, then try again. Nothing was booked.',
        'openItemPost.costObjectRole':
          'Only a line of income or cost can name a record that collects costs. Choose such an account for the line, or clear its record. Nothing was booked.',
        // SHOP-RESULT-1A: the company's own kinds, whatever it calls them.
        'openItemPost.dimensionRole':
          'A line names a shop, department or place, and its amount is neither income nor cost: goods, a machine or money paid ahead stand in the balance and belong to none. Clear it on that line, or choose an income or cost account. Nothing was booked.',
        'ledger.dimensionRole':
          'A line names a shop, department or place, and its account is neither income nor cost. Clear it on that line, or choose such an account. Nothing was booked.',
        'ledger.dimensionUnavailable':
          'A line names a shop, department or place that is archived, that you may not read, or that is not in this company. Restore it, ask for access to it, or choose another one, then try again. Nothing was booked.',
      } as Readonly<Record<string, string>>
    )[message] ?? null
  );
}
