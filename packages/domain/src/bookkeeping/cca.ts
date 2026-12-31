/**
 * CCA-1 — Canadian capital cost allowance, pool arithmetic only.
 *
 * A tax book, never a ledger: nothing here posts. Per class and tax year:
 *
 *   undepreciated = opening UCC + additions − deducted proceeds
 *   deducted proceeds = Σ min(capital cost, proceeds) per disposal
 *   base = undepreciated + Σ_group (factor_group − 1) × net additions_group
 *   maximum = min(floor(max(0, base) × rate × short-year fraction), undepreciated) in cents
 *   claim  = the person's figure, 0 ≤ claim ≤ maximum (optional: absent claims the maximum)
 *   closing UCC = undepreciated − claim
 *
 * Net additions per first-year group: deducted proceeds reduce the groups in
 * ascending factor order (the lowest factor first), so an accelerated group
 * keeps its additions the longest. Negative undepreciated is recapture (closing
 * 0, no claim); a class with no property left at year end and a positive
 * undepreciated amount is a terminal loss (closing 0, no claim).
 *
 * Rates, factors and their date ranges are catalog rows (`cca-catalog.ts`), each
 * accountant to confirm. Amounts are CAD minor units (bigint); all intermediate
 * arithmetic is exact rational; the only rounding is the floor of the maximum,
 * so a claim of the maximum never exceeds the exact allowance.
 */
import {
  CCA_CLASS_ROWS,
  CCA_LONGEST_TAX_YEAR_DAYS,
  CCA_REFUSED_CLASSES,
  CCA_SHORT_YEAR_DENOMINATOR_DAYS,
  type CcaClassRow,
  type CcaFirstYearFactor,
} from './cca-catalog.js';

export type CcaRefusalCode =
  | 'cca.currencyNotCad'
  | 'cca.classUnknownForDate'
  | 'cca.classRuleNotModelled'
  | 'cca.factorUnknownForDate'
  | 'cca.taxYearInvalid'
  | 'cca.dayOutsideTaxYear'
  | 'cca.dayInvalid'
  | 'cca.acquiredDayMissing'
  | 'cca.amountInvalid'
  | 'cca.claimExceedsMaximum'
  | 'cca.claimNotAllowed';

export class CcaRefusal extends Error {
  readonly code: CcaRefusalCode;
  constructor(code: CcaRefusalCode, detail: string) {
    super(`${code}: ${detail}`);
    this.code = code;
    this.name = 'CcaRefusal';
  }
}

export interface CcaAddition {
  readonly costMinor: bigint;
  /** Civil day the property became available for use (inside the tax year). */
  readonly availableForUseDay: string;
  /** Civil day it was acquired; a catalog that goes by it asks for it. */
  readonly acquiredDay?: string;
  /** The person marks the property ineligible for the accelerated treatment. */
  readonly acceleratedIneligible?: boolean;
}

export interface CcaDisposal {
  readonly proceedsMinor: bigint;
  /** The disposed property's capital cost; proceeds deduct at most this. */
  readonly capitalCostMinor: bigint;
  readonly day: string;
}

export interface CcaPoolYearInput {
  readonly classId: string;
  readonly currency: string;
  /** [start, end) civil days. */
  readonly taxYearStart: string;
  readonly taxYearEnd: string;
  readonly openingUccMinor: bigint;
  readonly additions: readonly CcaAddition[];
  readonly disposals: readonly CcaDisposal[];
  /** False when no property of the class is left at the end of the year. */
  readonly propertyRemainsAtYearEnd: boolean;
  /** Optional: the CCA the person claims. Absent claims the maximum. */
  readonly claimMinor?: bigint;
}

export interface CcaPoolYearResult {
  readonly classId: string;
  readonly catalogVersion: number;
  readonly rate: string;
  readonly openingUccMinor: bigint;
  readonly additionsMinor: bigint;
  readonly deductedProceedsMinor: bigint;
  /** Proceeds above capital cost: a capital gain, never in the pool. Memo. */
  readonly proceedsAboveCostMinor: bigint;
  /** Σ (factor − 1) × net additions, exact, as "n/d". */
  readonly firstYearAdjustment: string;
  /** days / denominator, or "1". */
  readonly shortYearFraction: string;
  readonly maximumMinor: bigint;
  readonly claimMinor: bigint;
  readonly claimSource: 'person' | 'maximum';
  readonly recaptureMinor: bigint;
  readonly terminalLossMinor: bigint;
  readonly closingUccMinor: bigint;
  readonly confirmation: 'accountantToConfirm';
}

// ---- exact rationals (bigint numerator / positive denominator) -------------

interface Ratio {
  readonly n: bigint;
  readonly d: bigint;
}
const abs = (v: bigint) => (v < 0n ? -v : v);
function ratio(n: bigint, d = 1n): Ratio {
  if (d <= 0n) throw new Error('CCA ratio denominator must be positive');
  let a = abs(n);
  let b = d;
  while (b) [a, b] = [b, a % b];
  return a === 0n ? { n: 0n, d: 1n } : { n: n / a, d: d / a };
}
const add = (x: Ratio, y: Ratio) => ratio(x.n * y.d + y.n * x.d, x.d * y.d);
const mul = (x: Ratio, y: Ratio) => ratio(x.n * y.n, x.d * y.d);
const text = (x: Ratio) => (x.d === 1n ? String(x.n) : `${x.n}/${x.d}`);
function floorOf(x: Ratio): bigint {
  const q = x.n / x.d;
  return x.n < 0n && q * x.d !== x.n ? q - 1n : q;
}
function decimal(value: string): Ratio {
  const match = /^(0|[1-9]\d{0,6})(?:\.(\d{1,9}))?$/u.exec(value);
  if (!match) throw new Error(`CCA catalog decimal is malformed: ${value}`);
  const fraction = match[2] ?? '';
  return ratio(BigInt(match[1]! + fraction), 10n ** BigInt(fraction.length));
}

// ---- civil days ---------------------------------------------------------------

function dayNumber(
  day: string,
  what: string,
  code: 'cca.taxYearInvalid' | 'cca.dayInvalid',
): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(day);
  const value = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : Number.NaN;
  if (!match || new Date(value).toISOString().slice(0, 10) !== day)
    throw new CcaRefusal(code, `${what} ${day} is not a civil day`);
  return value / 86_400_000;
}
const within = (day: string, from: string | null, to: string | null) =>
  (from === null || day >= from) && (to === null || day < to);

// ---- catalog lookups ----------------------------------------------------------

/** The class row for a tax year starting on `taxYearStart`, or a named refusal. */
export function ccaClassFor(
  classId: string,
  taxYearStart: string,
  rows: readonly CcaClassRow[] = CCA_CLASS_ROWS,
): CcaClassRow {
  const refused = CCA_REFUSED_CLASSES.find(
    (entry) => entry.classId === classId,
  );
  if (refused)
    throw new CcaRefusal(
      'cca.classRuleNotModelled',
      `class ${classId}: ${refused.rule}`,
    );
  const matches = rows.filter(
    (row) =>
      row.classId === classId &&
      within(taxYearStart, row.effectiveFrom, row.effectiveTo),
  );
  if (matches.length !== 1)
    throw new CcaRefusal(
      'cca.classUnknownForDate',
      `class ${classId} has ${matches.length} catalog rows for a tax year starting ${taxYearStart}`,
    );
  return matches[0]!;
}

function factorFor(row: CcaClassRow, addition: CcaAddition): Ratio {
  const { acquiredDay } = addition;
  if (acquiredDay !== undefined)
    dayNumber(acquiredDay, 'acquired day', 'cca.dayInvalid');
  // Without the day nobody can say which row counts: asked, never assumed.
  else if (
    row.firstYearFactors.some((one) => one.acquiredFrom ?? one.acquiredTo)
  )
    throw new CcaRefusal(
      'cca.acquiredDayMissing',
      `class ${row.classId} goes by the day acquired in catalog version ${row.catalogVersion}`,
    );
  const matches = row.firstYearFactors.filter(
    (factor: CcaFirstYearFactor) =>
      within(addition.availableForUseDay, factor.from, factor.to) &&
      (acquiredDay === undefined ||
        within(
          acquiredDay,
          factor.acquiredFrom ?? null,
          factor.acquiredTo ?? null,
        )),
  );
  if (matches.length !== 1)
    throw new CcaRefusal(
      'cca.factorUnknownForDate',
      `class ${row.classId} has ${matches.length} first-year factors for ${addition.availableForUseDay}`,
    );
  const match = matches[0]!;
  return decimal(
    addition.acceleratedIneligible ? match.ineligibleFactor : match.factor,
  );
}

// ---- one pool year --------------------------------------------------------------

function nonNegative(value: bigint, what: string) {
  if (typeof value !== 'bigint' || value < 0n)
    throw new CcaRefusal(
      'cca.amountInvalid',
      `${what} must be a nonnegative minor-unit bigint`,
    );
}

/** One year of one class by the table the caller names: until a person confirmed
 * version 2 that is version 1, and an asset worked out keeps the one it had. */
export function ccaPoolYear(
  input: CcaPoolYearInput,
  rows: readonly CcaClassRow[],
): CcaPoolYearResult {
  if (input.currency !== 'CAD')
    throw new CcaRefusal(
      'cca.currencyNotCad',
      `CCA tracks CAD cost only; got ${input.currency}`,
    );
  const start = dayNumber(
    input.taxYearStart,
    'tax year start',
    'cca.taxYearInvalid',
  );
  const end = dayNumber(input.taxYearEnd, 'tax year end', 'cca.taxYearInvalid');
  const days = end - start;
  if (days < 1 || days > CCA_LONGEST_TAX_YEAR_DAYS)
    throw new CcaRefusal(
      'cca.taxYearInvalid',
      `a tax year runs 1 to ${CCA_LONGEST_TAX_YEAR_DAYS} days; got ${days}`,
    );
  const row = ccaClassFor(input.classId, input.taxYearStart, rows);
  nonNegative(input.openingUccMinor, 'opening UCC');
  const inYear = (day: string, what: string) => {
    const at = dayNumber(day, what, 'cca.dayInvalid');
    if (at < start || at >= end)
      throw new CcaRefusal(
        'cca.dayOutsideTaxYear',
        `${what} ${day} is outside [${input.taxYearStart}, ${input.taxYearEnd})`,
      );
  };

  // Additions grouped by first-year factor.
  const groups = new Map<string, { factor: Ratio; cost: bigint }>();
  let additionsMinor = 0n;
  for (const addition of input.additions) {
    nonNegative(addition.costMinor, 'addition cost');
    inYear(addition.availableForUseDay, 'available-for-use day');
    const factor = factorFor(row, addition);
    const key = text(factor);
    const group = groups.get(key) ?? { factor, cost: 0n };
    group.cost += addition.costMinor;
    groups.set(key, group);
    additionsMinor += addition.costMinor;
  }

  // Proceeds deduct the lesser of capital cost and proceeds.
  let deductedProceedsMinor = 0n;
  let proceedsAboveCostMinor = 0n;
  for (const disposal of input.disposals) {
    nonNegative(disposal.proceedsMinor, 'disposal proceeds');
    nonNegative(disposal.capitalCostMinor, 'disposal capital cost');
    inYear(disposal.day, 'disposal day');
    const deducted =
      disposal.proceedsMinor < disposal.capitalCostMinor
        ? disposal.proceedsMinor
        : disposal.capitalCostMinor;
    deductedProceedsMinor += deducted;
    proceedsAboveCostMinor += disposal.proceedsMinor - deducted;
  }

  // Net additions per group: proceeds reduce the lowest factor first.
  let unabsorbed = deductedProceedsMinor;
  let firstYearAdjustment = ratio(0n);
  const ascending = [...groups.values()].sort((a, b) =>
    a.factor.n * b.factor.d < b.factor.n * a.factor.d ? -1 : 1,
  );
  for (const group of ascending) {
    const absorbed = unabsorbed < group.cost ? unabsorbed : group.cost;
    unabsorbed -= absorbed;
    const net = group.cost - absorbed;
    firstYearAdjustment = add(
      firstYearAdjustment,
      mul(add(group.factor, ratio(-1n)), ratio(net)),
    );
  }

  const undepreciated =
    input.openingUccMinor + additionsMinor - deductedProceedsMinor;
  const shortYear =
    row.prorateShortYear && days < CCA_SHORT_YEAR_DENOMINATOR_DAYS
      ? ratio(BigInt(days), BigInt(CCA_SHORT_YEAR_DENOMINATOR_DAYS))
      : ratio(1n);

  const base = add(ratio(undepreciated), firstYearAdjustment);
  const recapture = undepreciated < 0n ? -undepreciated : 0n;
  const terminalLoss =
    !input.propertyRemainsAtYearEnd && undepreciated > 0n ? undepreciated : 0n;
  const ended = recapture > 0n || terminalLoss > 0n;
  // The allowance never exceeds what is left to depreciate, whatever the row's
  // rate and factor (a 100% class under a 1.5 factor would otherwise go negative).
  const allowance =
    ended || base.n <= 0n
      ? 0n
      : floorOf(mul(mul(base, decimal(row.rate)), shortYear));
  const cap = undepreciated > 0n ? undepreciated : 0n;
  const maximumMinor = allowance < cap ? allowance : cap;

  let claimMinor = maximumMinor;
  let claimSource: 'person' | 'maximum' = 'maximum';
  if (input.claimMinor !== undefined) {
    nonNegative(input.claimMinor, 'claim');
    if (ended && input.claimMinor > 0n)
      throw new CcaRefusal(
        'cca.claimNotAllowed',
        'no CCA is claimed in a year with recapture or a terminal loss',
      );
    if (input.claimMinor > maximumMinor)
      throw new CcaRefusal(
        'cca.claimExceedsMaximum',
        `claim ${input.claimMinor} exceeds the maximum ${maximumMinor}`,
      );
    claimMinor = input.claimMinor;
    claimSource = 'person';
  }

  return Object.freeze({
    classId: row.classId,
    catalogVersion: row.catalogVersion,
    rate: row.rate,
    openingUccMinor: input.openingUccMinor,
    additionsMinor,
    deductedProceedsMinor,
    proceedsAboveCostMinor,
    firstYearAdjustment: text(firstYearAdjustment),
    shortYearFraction: text(shortYear),
    maximumMinor,
    claimMinor,
    claimSource,
    recaptureMinor: recapture,
    terminalLossMinor: terminalLoss,
    closingUccMinor: ended ? 0n : undepreciated - claimMinor,
    confirmation: 'accountantToConfirm',
  });
}

/**
 * Consecutive tax years of one class: each year's opening UCC is the previous
 * year's closing UCC. The first year's `openingUccMinor` is the input's.
 */
export function ccaPoolSchedule(
  years: readonly Omit<CcaPoolYearInput, 'openingUccMinor'>[],
  rows: readonly CcaClassRow[],
  openingUccMinor = 0n,
): readonly CcaPoolYearResult[] {
  const results: CcaPoolYearResult[] = [];
  let opening = openingUccMinor;
  let previous: Omit<CcaPoolYearInput, 'openingUccMinor'> | undefined;
  for (const year of years) {
    if (previous && previous.taxYearEnd !== year.taxYearStart)
      throw new CcaRefusal(
        'cca.taxYearInvalid',
        `tax years must be consecutive: ${previous.taxYearEnd} then ${year.taxYearStart}`,
      );
    if (previous && previous.classId !== year.classId)
      throw new CcaRefusal('cca.taxYearInvalid', 'a schedule covers one class');
    const result = ccaPoolYear({ ...year, openingUccMinor: opening }, rows);
    results.push(result);
    opening = result.closingUccMinor;
    previous = year;
  }
  return Object.freeze(results);
}
