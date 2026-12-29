/**
 * SCHED-SPREAD-1: Spread, the one pure calculation every schedule uses
 * (design note `docs/design-notes/REVREC-ASSETS.md` §2.1-§2.3, amended by its
 * design read: 7, 8 and the orchestrator ruling of 2026-12-11).
 *
 * Every method is written as a CUMULATIVE amount through line k, C_k, a
 * non-decreasing integer of minor units with C_0 = 0 and C_n = T. Rounding
 * happens once, on the cumulative, by floor; a line is C_k - C_(k-1). So the
 * lines sum to T by construction and replay is bit-identical (ADR-0093 §4).
 *
 * No database, no writer, no clock: (inputs) -> lines. A refused input throws
 * `ScheduleSpreadRefusal` with a stable code; nothing is ever clamped silently.
 */

export type ScheduleSpreadRefusalCode =
  | 'SPREAD_TOTAL_NEGATIVE'
  | 'SPREAD_AMOUNT_NOT_MINOR_UNITS'
  | 'SPREAD_TOTAL_ZERO'
  | 'SPREAD_PERIODS_NOT_POSITIVE'
  | 'SPREAD_PERIODS_TOO_MANY'
  | 'SPREAD_DATE_INVALID'
  | 'SPREAD_RANGE_EMPTY'
  | 'SPREAD_SALVAGE_NEGATIVE'
  | 'SPREAD_SALVAGE_NOT_BELOW_COST'
  | 'SPREAD_RATE_INVALID'
  | 'SPREAD_CONVENTION_UNSUPPORTED'
  | 'SPREAD_AMOUNT_NEGATIVE'
  | 'SPREAD_MANUAL_EMPTY'
  | 'SPREAD_MANUAL_SUM_MISMATCH'
  | 'SPREAD_DATES_NOT_INCREASING'
  | 'SPREAD_RELEASE_NOT_POSITIVE'
  | 'SPREAD_RELEASE_EXCEEDS_TOTAL';

export class ScheduleSpreadRefusal extends Error {
  readonly code: ScheduleSpreadRefusalCode;
  constructor(code: ScheduleSpreadRefusalCode, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ScheduleSpreadRefusal';
    this.code = code;
  }
}

const refuse = (code: ScheduleSpreadRefusalCode, message: string): never => {
  throw new ScheduleSpreadRefusal(code, message);
};

/** One line of a spread: the amount recognised through a civil day. */
export interface SpreadLine {
  readonly seq: number;
  /** Civil date `YYYY-MM-DD`, inclusive. */
  readonly through: string;
  readonly amountMinor: bigint;
  readonly cumulativeMinor: bigint;
}

/** A schedule is at most 100 years of monthly lines. */
export const SPREAD_MAX_LINES = 1200;

/** Owner settings (ruling 2026-12-11); the Recommended preset is first. */
export const DEPRECIATION_CONVENTIONS = ['fullMonth', 'actualDays'] as const;
export type DepreciationConvention = (typeof DEPRECIATION_CONVENTIONS)[number];
export const DEPRECIATION_CONVENTION_RECOMMENDED: DepreciationConvention =
  'fullMonth';
export const DECLINING_BALANCE_FORMULAS = [
  'yearlyOpeningValue',
  'monthlyCompound',
] as const;
export type DecliningBalanceFormula =
  (typeof DECLINING_BALANCE_FORMULAS)[number];
export const DECLINING_BALANCE_FORMULA_RECOMMENDED: DecliningBalanceFormula =
  'yearlyOpeningValue';

// ---------------------------------------------------------------------------
// Civil days (proleptic Gregorian, no time zone: a schedule line is a day).
// ---------------------------------------------------------------------------

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthLength = (y: number, m: number) =>
  m === 2 ? (isLeap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;

interface Civil {
  readonly y: number;
  readonly m: number;
  readonly d: number;
}

function parseCivil(value: string, label: string): Civil {
  const match = typeof value === 'string' ? DATE_PATTERN.exec(value) : null;
  if (!match)
    return refuse('SPREAD_DATE_INVALID', `${label} must be YYYY-MM-DD`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > monthLength(y, m))
    return refuse('SPREAD_DATE_INVALID', `${label} ${value} is not a day`);
  return { y, m, d };
}

/** Days since 1970-01-01 (days-from-civil). */
function dayNumber({ y, m, d }: Civil): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');
const format = ({ y, m, d }: Civil) => `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
const monthEnd = (y: number, m: number): Civil => ({
  y,
  m,
  d: monthLength(y, m),
});
const shiftMonth = (y: number, m: number, by: number) => {
  const index = y * 12 + (m - 1) + by;
  return { y: Math.floor(index / 12), m: (index % 12) + 1 };
};
const previousDay = (c: Civil): Civil =>
  c.d > 1
    ? { ...c, d: c.d - 1 }
    : (() => {
        const p = shiftMonth(c.y, c.m, -1);
        return monthEnd(p.y, p.m);
      })();

/** The same day `months` later, clamped to the month's length (Jan 31 + 1 = Feb 28/29). */
export function addCivilMonths(date: string, months: number): string {
  const c = parseCivil(date, 'date');
  const t = shiftMonth(c.y, c.m, months);
  return format({ ...t, d: Math.min(c.d, monthLength(t.y, t.m)) });
}

/**
 * The v1 period grid (§2.2): every calendar-month end inside [start, end),
 * then the schedule's last day (end - 1) when that is not a month end.
 */
export function monthEndGrid(start: string, endExclusive: string): string[] {
  const s = parseCivil(start, 'start');
  const e = parseCivil(endExclusive, 'end');
  if (dayNumber(e) <= dayNumber(s))
    return refuse('SPREAD_RANGE_EMPTY', 'end must be after start');
  const last = previousDay(e);
  const lastDay = dayNumber(last);
  const grid: string[] = [];
  for (let k = 0; ; k += 1) {
    const t = shiftMonth(s.y, s.m, k);
    const end = monthEnd(t.y, t.m);
    const through = dayNumber(end) < lastDay ? end : last;
    grid.push(format(through));
    if (grid.length > SPREAD_MAX_LINES)
      return refuse('SPREAD_PERIODS_TOO_MANY', `more than ${SPREAD_MAX_LINES}`);
    if (dayNumber(through) === lastDay) return grid;
  }
}

/** The end of each of `periods` calendar months, starting with the month of `start` (full-month convention). */
export function fullMonthGrid(start: string, periods: number): string[] {
  const s = parseCivil(start, 'start');
  checkPeriods(periods);
  return Array.from({ length: periods }, (_, k) => {
    const t = shiftMonth(s.y, s.m, k);
    return format(monthEnd(t.y, t.m));
  });
}

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

function checkTotal(total: bigint, label = 'total'): void {
  if (typeof total !== 'bigint')
    refuse(
      'SPREAD_AMOUNT_NOT_MINOR_UNITS',
      `${label} must be integer minor units`,
    );
  if (total < 0n) refuse('SPREAD_TOTAL_NEGATIVE', `${label} is negative`);
  if (total === 0n) refuse('SPREAD_TOTAL_ZERO', `${label} is zero`);
}

function checkPeriods(periods: number): void {
  if (!Number.isSafeInteger(periods) || periods <= 0)
    refuse('SPREAD_PERIODS_NOT_POSITIVE', 'periods must be a positive integer');
  if (periods > SPREAD_MAX_LINES)
    refuse('SPREAD_PERIODS_TOO_MANY', `more than ${SPREAD_MAX_LINES}`);
}

function checkDepreciable(cost: bigint, salvage: bigint): bigint {
  checkTotal(cost, 'cost');
  if (typeof salvage !== 'bigint')
    refuse(
      'SPREAD_AMOUNT_NOT_MINOR_UNITS',
      'salvage must be integer minor units',
    );
  if (salvage < 0n) refuse('SPREAD_SALVAGE_NEGATIVE', 'salvage is negative');
  if (salvage >= cost)
    refuse('SPREAD_SALVAGE_NOT_BELOW_COST', 'salvage must be below cost');
  return cost - salvage;
}

// ---------------------------------------------------------------------------
// The one rounding rule: C_k = floor(T * numerator_k / denominator).
// ---------------------------------------------------------------------------

function linesFromCumulative(
  cumulatives: readonly bigint[],
  throughs: readonly string[],
): SpreadLine[] {
  let previous = 0n;
  return cumulatives.map((cumulative, index) => {
    const line: SpreadLine = {
      seq: index + 1,
      through: throughs[index]!,
      amountMinor: cumulative - previous,
      cumulativeMinor: cumulative,
    };
    previous = cumulative;
    return line;
  });
}

function floorCumulatives(
  total: bigint,
  numerators: readonly bigint[],
  denominator: bigint,
): bigint[] {
  return numerators.map((numerator) => (total * numerator) / denominator);
}

/** Equal periods: C_k = floor(T*k/n). Every line is floor(T/n) or floor(T/n)+1. */
export function equalPeriodAmounts(total: bigint, periods: number): bigint[] {
  checkTotal(total);
  checkPeriods(periods);
  const numerators = Array.from({ length: periods }, (_, k) => BigInt(k + 1));
  return floorCumulatives(total, numerators, BigInt(periods)).map(
    (cumulative, k, all) => cumulative - (k === 0 ? 0n : all[k - 1]!),
  );
}

/** Equal periods over whole calendar months starting with the month of `start`. */
export function spreadEqualPeriods(input: {
  readonly totalMinor: bigint;
  readonly start: string;
  readonly periods: number;
}): SpreadLine[] {
  checkTotal(input.totalMinor);
  const throughs = fullMonthGrid(input.start, input.periods);
  const numerators = throughs.map((_, k) => BigInt(k + 1));
  return linesFromCumulative(
    floorCumulatives(input.totalMinor, numerators, BigInt(input.periods)),
    throughs,
  );
}

/**
 * Daily (ADR-0093 §4): D = days in [start, end); C_k = floor(T * elapsed_k / D)
 * with elapsed_k the days from start through line k's day inclusive.
 */
export function spreadDaily(input: {
  readonly totalMinor: bigint;
  readonly start: string;
  readonly endExclusive: string;
}): SpreadLine[] {
  checkTotal(input.totalMinor);
  const throughs = monthEndGrid(input.start, input.endExclusive);
  const startDay = dayNumber(parseCivil(input.start, 'start'));
  const days = dayNumber(parseCivil(input.endExclusive, 'end')) - startDay;
  const numerators = throughs.map((through) =>
    BigInt(dayNumber(parseCivil(through, 'through')) - startDay + 1),
  );
  return linesFromCumulative(
    floorCumulatives(input.totalMinor, numerators, BigInt(days)),
    throughs,
  );
}

/**
 * Straight line over the depreciable base cost - salvage and `lifeMonths`.
 * fullMonth (Recommended): the month placed in service counts whole; equal
 * periods on month ends. actualDays: daily over [inService, inService + life).
 */
export function spreadStraightLine(input: {
  readonly costMinor: bigint;
  readonly salvageMinor: bigint;
  readonly lifeMonths: number;
  readonly inService: string;
  readonly convention: DepreciationConvention;
}): SpreadLine[] {
  const base = checkDepreciable(input.costMinor, input.salvageMinor);
  checkPeriods(input.lifeMonths);
  if (input.convention === 'fullMonth')
    return spreadEqualPeriods({
      totalMinor: base,
      start: input.inService,
      periods: input.lifeMonths,
    });
  if (input.convention === 'actualDays')
    return spreadDaily({
      totalMinor: base,
      start: input.inService,
      endExclusive: addCivilMonths(input.inService, input.lifeMonths),
    });
  return refuse('SPREAD_CONVENTION_UNSUPPORTED', String(input.convention));
}

/** A yearly rate as an exact fraction from a decimal ("0.30"); 0 < rate <= 1. */
export function parseYearlyRate(rate: string): {
  readonly numerator: bigint;
  readonly denominator: bigint;
} {
  const match =
    typeof rate === 'string' ? /^(\d+)(?:\.(\d{1,9}))?$/u.exec(rate) : null;
  if (!match) return refuse('SPREAD_RATE_INVALID', 'rate must be a decimal');
  const fraction = match[2] ?? '';
  const denominator = 10n ** BigInt(fraction.length);
  const numerator = BigInt(match[1]!) * denominator + BigInt(fraction || '0');
  if (numerator <= 0n || numerator > denominator)
    refuse('SPREAD_RATE_INVALID', 'rate must be above 0 and at most 1');
  return { numerator, denominator };
}

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

/**
 * Declining balance, full-month convention, `lifeMonths` lines.
 * yearlyOpeningValue (Recommended, ruling 2026-12-11): each month of asset
 * year y is rate x (cost - C at the year's start) / 12, as a floored
 * cumulative within the year. monthlyCompound (design §2.1 as written):
 * C_k = floor(cost - cost x (1 - rate/12)^k).
 * Never crosses salvage; the last month takes the remainder to salvage. With
 * `switchToStraightLine`, from the first month where straight line over the
 * remaining life exceeds the declining amount, the rest is equal periods.
 */
export function spreadDecliningBalance(input: {
  readonly costMinor: bigint;
  readonly salvageMinor: bigint;
  readonly lifeMonths: number;
  readonly inService: string;
  readonly yearlyRate: string;
  readonly formula: DecliningBalanceFormula;
  readonly switchToStraightLine: boolean;
  readonly convention?: DepreciationConvention;
}): SpreadLine[] {
  const cost = input.costMinor;
  const depreciable = checkDepreciable(cost, input.salvageMinor);
  checkPeriods(input.lifeMonths);
  const convention = input.convention ?? 'fullMonth';
  if (convention !== 'fullMonth')
    refuse(
      'SPREAD_CONVENTION_UNSUPPORTED',
      'declining balance is computed by whole months only',
    );
  if (!DECLINING_BALANCE_FORMULAS.includes(input.formula))
    refuse('SPREAD_CONVENTION_UNSUPPORTED', String(input.formula));
  const { numerator: rn, denominator: rd } = parseYearlyRate(input.yearlyRate);
  const n = input.lifeMonths;
  const throughs = fullMonthGrid(input.inService, n);
  const cumulatives: bigint[] = [];
  let previous = 0n;
  let yearStart = 0n;
  let switchedAt = 0;
  let switchBase = 0n;
  // monthlyCompound: remaining value B_k = cost * keep^k / (12 rd)^k.
  let keepNumerator = cost;
  let keepDenominator = 1n;
  for (let k = 1; k <= n; k += 1) {
    if ((k - 1) % 12 === 0) yearStart = previous;
    let cumulative: bigint;
    if (switchedAt > 0) {
      cumulative =
        switchBase +
        ((depreciable - switchBase) * BigInt(k - switchedAt + 1)) /
          BigInt(n - switchedAt + 1);
    } else {
      if (input.formula === 'yearlyOpeningValue') {
        const month = BigInt(((k - 1) % 12) + 1);
        cumulative = yearStart + ((cost - yearStart) * rn * month) / (rd * 12n);
      } else {
        keepNumerator *= 12n * rd - rn;
        keepDenominator *= 12n * rd;
        cumulative = cost - ceilDiv(keepNumerator, keepDenominator);
      }
      if (cumulative > depreciable) cumulative = depreciable;
      const remaining = depreciable - previous;
      const remainingMonths = BigInt(n - k + 1);
      if (
        input.switchToStraightLine &&
        remaining > (cumulative - previous) * remainingMonths
      ) {
        switchedAt = k;
        switchBase = previous;
        cumulative = previous + remaining / remainingMonths;
      }
    }
    if (k === n) cumulative = depreciable;
    cumulatives.push(cumulative);
    previous = cumulative;
  }
  return linesFromCumulative(cumulatives, throughs);
}

/**
 * WEAR-1: half in the first year, over any way. `amounts` works out a way from
 * a value down to its salvage in so many months. The first financial year has
 * `monthsLeft` months for it (1 to 12), which share half of what the way gives
 * in its first twelve: C_j = floor(year x j / (2 x monthsLeft)). From the next
 * month the way starts again on what is left, over the life less six months.
 * The register works out the same in SQL (`wear_months`, `ways_of_wear`).
 */
export function halfFirstYear(
  amounts: (
    costMinor: bigint,
    salvageMinor: bigint,
    months: number,
  ) => readonly bigint[],
  input: {
    readonly costMinor: bigint;
    readonly salvageMinor: bigint;
    readonly lifeMonths: number;
    readonly monthsLeft: number;
  },
): bigint[] {
  const { costMinor, salvageMinor, lifeMonths, monthsLeft } = input;
  checkDepreciable(costMinor, salvageMinor);
  checkPeriods(lifeMonths);
  if (
    lifeMonths < 12 ||
    !Number.isSafeInteger(monthsLeft) ||
    monthsLeft < 1 ||
    monthsLeft > 12
  )
    refuse(
      'SPREAD_CONVENTION_UNSUPPORTED',
      'half in the first year needs a life of 12 months or more and 1 to 12 months in that year',
    );
  const year = amounts(costMinor, salvageMinor, lifeMonths)
    .slice(0, 12)
    .reduce((sum, amount) => sum + amount, 0n);
  const through = (j: number) => (year * BigInt(j)) / (2n * BigInt(monthsLeft));
  return [
    ...Array.from(
      { length: monthsLeft },
      (_, j) => through(j + 1) - through(j),
    ),
    ...amounts(costMinor - year / 2n, salvageMinor, lifeMonths - 6),
  ];
}

/**
 * Milestone / progress release (§2.3): each occurrence releases `numerator/q`
 * more of T; C_i = floor(T * released_i / q); the point that reaches q
 * releases exactly T. Occurrences are passed in the order they happened.
 */
export function spreadReleases(input: {
  readonly totalMinor: bigint;
  readonly denominator: bigint;
  readonly releases: readonly {
    readonly through: string;
    readonly numerator: bigint;
  }[];
}): SpreadLine[] {
  checkTotal(input.totalMinor);
  if (typeof input.denominator !== 'bigint' || input.denominator <= 0n)
    refuse('SPREAD_RELEASE_NOT_POSITIVE', 'release denominator must be > 0');
  if (input.releases.length > SPREAD_MAX_LINES)
    refuse('SPREAD_PERIODS_TOO_MANY', `more than ${SPREAD_MAX_LINES}`);
  let released = 0n;
  let lastDay = -Infinity;
  const numerators = input.releases.map((release, index) => {
    if (typeof release.numerator !== 'bigint' || release.numerator <= 0n)
      refuse('SPREAD_RELEASE_NOT_POSITIVE', `release ${index + 1} is not > 0`);
    released += release.numerator;
    if (released > input.denominator)
      refuse('SPREAD_RELEASE_EXCEEDS_TOTAL', 'releases exceed the whole');
    const day = dayNumber(parseCivil(release.through, 'through'));
    if (day < lastDay)
      refuse('SPREAD_DATES_NOT_INCREASING', `release ${index + 1} is earlier`);
    lastDay = day;
    return released;
  });
  return linesFromCumulative(
    floorCumulatives(input.totalMinor, numerators, input.denominator),
    input.releases.map((release) => release.through),
  );
}

/** Manual amounts: the person states each line; they must sum exactly to T. */
export function spreadManual(input: {
  readonly totalMinor: bigint;
  readonly lines: readonly {
    readonly through: string;
    readonly amountMinor: bigint;
  }[];
}): SpreadLine[] {
  checkTotal(input.totalMinor);
  if (input.lines.length === 0)
    refuse('SPREAD_MANUAL_EMPTY', 'a manual schedule needs at least one line');
  if (input.lines.length > SPREAD_MAX_LINES)
    refuse('SPREAD_PERIODS_TOO_MANY', `more than ${SPREAD_MAX_LINES}`);
  let cumulative = 0n;
  let lastDay = -Infinity;
  const cumulatives = input.lines.map((line, index) => {
    if (typeof line.amountMinor !== 'bigint')
      refuse(
        'SPREAD_AMOUNT_NOT_MINOR_UNITS',
        `line ${index + 1} must be integer minor units`,
      );
    if (line.amountMinor < 0n)
      refuse('SPREAD_AMOUNT_NEGATIVE', `line ${index + 1} is negative`);
    const day = dayNumber(parseCivil(line.through, 'through'));
    if (day <= lastDay)
      refuse('SPREAD_DATES_NOT_INCREASING', `line ${index + 1} is not later`);
    lastDay = day;
    cumulative += line.amountMinor;
    return cumulative;
  });
  if (cumulative !== input.totalMinor)
    refuse('SPREAD_MANUAL_SUM_MISMATCH', 'lines must sum exactly to the total');
  return linesFromCumulative(
    cumulatives,
    input.lines.map((line) => line.through),
  );
}

/**
 * Full-month convention at disposal: the month of disposal counts none, so
 * the lines that stand are those through a day before the disposal month.
 * Any other convention is refused: cutting an actual-days schedule at a
 * month boundary would silently drop the days before the disposal day.
 */
export function linesBeforeDisposal(
  lines: readonly SpreadLine[],
  disposal: string,
  convention: DepreciationConvention,
): SpreadLine[] {
  if (convention !== 'fullMonth')
    refuse(
      'SPREAD_CONVENTION_UNSUPPORTED',
      `disposal is cut by whole months only, not ${String(convention)}`,
    );
  const d = parseCivil(disposal, 'disposal');
  const monthStart = dayNumber({ y: d.y, m: d.m, d: 1 });
  return lines.filter(
    (line) => dayNumber(parseCivil(line.through, 'through')) < monthStart,
  );
}

/** One entry point for previews: the method is data. */
export type ScheduleSpreadInput =
  | ({ readonly method: 'daily' } & Parameters<typeof spreadDaily>[0])
  | ({ readonly method: 'equalPeriods' } & Parameters<
      typeof spreadEqualPeriods
    >[0])
  | ({ readonly method: 'straightLine' } & Parameters<
      typeof spreadStraightLine
    >[0])
  | ({ readonly method: 'decliningBalance' } & Parameters<
      typeof spreadDecliningBalance
    >[0])
  | ({ readonly method: 'releases' } & Parameters<typeof spreadReleases>[0])
  | ({ readonly method: 'manual' } & Parameters<typeof spreadManual>[0]);

export function spreadSchedule(input: ScheduleSpreadInput): SpreadLine[] {
  switch (input.method) {
    case 'daily':
      return spreadDaily(input);
    case 'equalPeriods':
      return spreadEqualPeriods(input);
    case 'straightLine':
      return spreadStraightLine(input);
    case 'decliningBalance':
      return spreadDecliningBalance(input);
    case 'releases':
      return spreadReleases(input);
    case 'manual':
      return spreadManual(input);
    default:
      return refuse(
        'SPREAD_CONVENTION_UNSUPPORTED',
        `unknown method ${String((input as { method?: unknown }).method)}`,
      );
  }
}
