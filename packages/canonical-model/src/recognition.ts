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
 * Straight line by month: period k of n is the k-th calendar month from the
 * start date's month. The amount recognized through period k is the line's
 * minor units times k/n, rounded half to even; each period's share is the
 * difference from the period before, so every share is non-negative, shares
 * differ by at most one minor unit, and the last period ends exactly at the
 * line amount (it absorbs the remainder).
 */

/** A runtime below this rung would post a declared deferral as revenue. */
export const RECOGNITION_OPERATION_READER = 127;

/** The most periods one line may be recognized over (ten years). */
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

function monthStart(y: number, m: number, offset: number): [number, number] {
  const index = y * 12 + (m - 1) + offset;
  return [Math.floor(index / 12), (index % 12) + 1];
}

function lastDay(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Half-to-even rounding of numerator / denominator, both non-negative. */
export function roundHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n || numerator < 0n)
    throw new RangeError('roundHalfEven takes a non-negative fraction');
  const quotient = numerator / denominator;
  const twice = (numerator % denominator) * 2n;
  if (twice > denominator) return quotient + 1n;
  if (twice < denominator) return quotient;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

/** The number of calendar months from the start's month to the end's month,
 * both included. */
export function recognitionMonths(start: string, end: string): number {
  const a = civil(start);
  const b = civil(end);
  if (end < start) throw new RangeError('the end precedes the start');
  return (b.y - a.y) * 12 + (b.m - a.m) + 1;
}

/**
 * The frozen schedule of one line: `amount` minor units from `start` over
 * `periods` calendar months, booked no earlier than `issueDay`.
 */
export function straightLineSchedule(
  amount: bigint,
  start: string,
  periods: number,
  issueDay: string,
): readonly RecognitionPeriod[] {
  if (amount < 0n) throw new RangeError('a recognized amount is not negative');
  if (
    !Number.isInteger(periods) ||
    periods < 1 ||
    periods > RECOGNITION_MAXIMUM_PERIODS
  )
    throw new RangeError('periods must be 1 to 120');
  const { y, m } = civil(start);
  civil(issueDay);
  const n = BigInt(periods);
  const rows: RecognitionPeriod[] = [];
  let before = 0n;
  for (let k = 1; k <= periods; k += 1) {
    const through = roundHalfEven(amount * BigInt(k), n);
    const [py, pm] = monthStart(y, m, k - 1);
    const end = `${pad(py, 4)}-${pad(pm)}-${pad(lastDay(py, pm))}`;
    rows.push({
      index: k,
      month: `${pad(py, 4)}-${pad(pm)}-01`,
      date: end < issueDay ? issueDay : end,
      amount: through - before,
    });
    before = through;
  }
  return rows;
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** True when any open-item posting rule declares recognition over time. */
export function declaresRecognition(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItemPostings) &&
    definition.openItemPostings.some(
      (rule) =>
        isRecord(rule) &&
        isRecord(rule.counterRole) &&
        rule.counterRole.recognition !== undefined,
    )
  );
}
