/**
 * CCA-1 — the Canadian capital cost allowance catalog, as versioned data.
 *
 * NOTHING HERE IS STATED AS LAW. Every rate, class, first-year factor and date
 * range below is a data row with `confirmation: 'accountantToConfirm'`
 * (REVREC-ASSETS design read, orchestrator ruling 2026-12-11, Q7). The arithmetic
 * in `cca.ts` reads these rows and names none of them. A changed figure is a new
 * catalog version with an appended row, never an edited one.
 *
 * Classes with their own rules (REVREC-ASSETS amendment 20) are listed in
 * `CCA_REFUSED_CLASSES` and refused by name, so a wrong class never computes
 * silently as an ordinary declining-balance pool.
 */

export const CCA_CATALOG_VERSION = 1;

export type CcaConfirmation = 'accountantToConfirm';

/** A first-year factor that applies to net additions available for use in [from, to). */
export interface CcaFirstYearFactor {
  /** Inclusive civil day, or null for "since always". */
  readonly from: string | null;
  /** Exclusive civil day, or null for "until further notice". */
  readonly to: string | null;
  /** Factor for additions eligible for the accelerated treatment, as an exact decimal. */
  readonly factor: string;
  /** Factor for additions the person marks ineligible for the accelerated treatment. */
  readonly ineligibleFactor: string;
  readonly label: string;
  readonly confirmation: CcaConfirmation;
}

export interface CcaClassRow {
  readonly classId: string;
  readonly description: string;
  /** Yearly declining-balance rate, as an exact decimal. */
  readonly rate: string;
  readonly method: 'decliningBalancePool';
  /** Short tax years prorate the maximum by days / `shortYearDenominatorDays`. */
  readonly prorateShortYear: boolean;
  /** Tax years in which this row applies: [effectiveFrom, effectiveTo) by tax-year start. */
  readonly effectiveFrom: string | null;
  readonly effectiveTo: string | null;
  readonly firstYearFactors: readonly CcaFirstYearFactor[];
  readonly catalogVersion: number;
  readonly confirmation: CcaConfirmation;
}

export interface CcaRefusedClass {
  readonly classId: string;
  /** The rule that makes this class unlike an ordinary pool; the refusal names it. */
  readonly rule: string;
  readonly catalogVersion: number;
}

/** Days a full tax year counts for short-year proration (accountant to confirm). */
export const CCA_SHORT_YEAR_DENOMINATOR_DAYS = 365;
/** The longest tax year the arithmetic admits, in days (53 weeks; accountant to confirm). */
export const CCA_LONGEST_TAX_YEAR_DAYS = 371;

const confirmation = 'accountantToConfirm' as const;

/**
 * The general first-year factor series for a pooled class: the half-year rule,
 * then the accelerated investment incentive and its phase-out (by
 * available-for-use day). Accountant to confirm every boundary and figure.
 */
const GENERAL_FIRST_YEAR: readonly CcaFirstYearFactor[] = Object.freeze([
  {
    from: null,
    to: '2018-11-21',
    factor: '0.5',
    ineligibleFactor: '0.5',
    label: 'half-year rule',
    confirmation,
  },
  {
    from: '2018-11-21',
    to: '2024-01-01',
    factor: '1.5',
    ineligibleFactor: '0.5',
    label: 'accelerated investment incentive',
    confirmation,
  },
  {
    from: '2024-01-01',
    to: '2028-01-01',
    factor: '1',
    ineligibleFactor: '0.5',
    label: 'accelerated investment incentive, phase-out',
    confirmation,
  },
  {
    from: '2028-01-01',
    to: null,
    factor: '0.5',
    ineligibleFactor: '0.5',
    label: 'half-year rule',
    confirmation,
  },
]);

const pooled = (
  classId: string,
  rate: string,
  description: string,
): CcaClassRow =>
  Object.freeze({
    classId,
    description,
    rate,
    method: 'decliningBalancePool',
    prorateShortYear: true,
    effectiveFrom: null,
    effectiveTo: null,
    firstYearFactors: GENERAL_FIRST_YEAR,
    catalogVersion: CCA_CATALOG_VERSION,
    confirmation,
  });

/** Append-only. Every row: accountant to confirm. */
export const CCA_CLASS_ROWS: readonly CcaClassRow[] = Object.freeze([
  pooled('1', '0.04', 'Buildings acquired after 1987 (base rate)'),
  pooled('3', '0.05', 'Buildings acquired before 1988'),
  pooled('6', '0.10', 'Frame, log, stucco or galvanized iron buildings'),
  pooled('8', '0.20', 'Furniture, appliances, tools, equipment'),
  pooled('10', '0.30', 'Motor vehicles, general-purpose computer hardware'),
  pooled('16', '0.40', 'Taxis, rental cars, heavy trucks and tractors'),
  pooled('17', '0.08', 'Roads, parking lots, sidewalks'),
  pooled('38', '0.30', 'Power-operated movable equipment'),
  pooled('43', '0.30', 'Manufacturing and processing machinery'),
  pooled('44', '0.25', 'Patents and limited-period licences (pool)'),
  pooled('46', '0.30', 'Data network infrastructure equipment'),
  pooled('50', '0.55', 'Computer hardware and systems software'),
]);

/**
 * Classes whose own rules the pool arithmetic does not model. Each is refused
 * by name (`cca.classRuleNotModelled`) until a packet models it.
 */
export const CCA_REFUSED_CLASSES: readonly CcaRefusedClass[] = Object.freeze(
  [
    [
      '10.1',
      'one passenger vehicle per class, cost capped at a dated prescribed amount, no recapture or terminal loss, half the allowance in the year of disposal',
    ],
    [
      '54',
      'one zero-emission passenger vehicle per class with a dated cost cap',
    ],
    ['13', 'leasehold improvements, straight line over the lease term'],
    ['14', 'limited-life intangibles, straight line over the legal life'],
    [
      '14.1',
      'goodwill and intangibles with transitional rules for pre-2017 property',
    ],
    [
      '12',
      'mixes property under the half-year rule with property exempt from it, item by item',
    ],
    ['29', 'straight-line manufacturing machinery (transitional)'],
    ['53', 'manufacturing machinery with its own dated full-expensing factors'],
    [
      '43.1',
      'clean energy equipment with its own dated full-expensing factors',
    ],
    [
      '43.2',
      'clean energy equipment with its own dated full-expensing factors',
    ],
    ['55', 'zero-emission vehicles with their own dated factors and cost cap'],
  ].map(([classId, rule]) =>
    Object.freeze({
      classId: classId!,
      rule: rule!,
      catalogVersion: CCA_CATALOG_VERSION,
    }),
  ),
);
