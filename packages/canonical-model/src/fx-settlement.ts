/**
 * FOREIGN-CURRENCY-1: the pure arithmetic of a foreign-currency open item
 * (an invoice or a bill in a currency other than the company's base
 * currency) and of settling it at a different exchange rate. It is the money
 * core the open-item engine will call when FX-1 (home amounts in the one
 * ledger writer) lands; like `clearing-relief.ts` (BC-0) it posts nothing and
 * reads nothing. Rulings it embodies are listed for the owner in
 * docs/execution/packets/FOREIGN-CURRENCY-1.md and are not final until signed.
 *
 *   issue       carried base H = toBase(T, rate on the document date)
 *   settle a    settlement base S = toBase(a, rate on the settlement date)
 *               release c = roundHalfEven(Hopen x a / Topen)   share of what
 *               is still open, ONE rounding, so the last settlement takes the
 *               rest: a closed item has released exactly H, never H +/- a cent
 *   difference  d = S - c, posted against the designated realized exchange
 *               gain/loss account; the control account line takes the other
 *               side, so the control account's base balance reaches zero
 *               exactly when the foreign amount does
 *
 * Every conversion is round-half-even at the target currency's minor unit,
 * on the exact rational (no float touches an amount or a rate). A rate is a
 * quote from the dated rate table (`platform.dated_factors`, FX-RATES): it
 * must name exactly the (foreign -> base) pair, be dated on or before the day
 * it converts for and at most RATE_MAX_AGE_DAYS before it. A missing rate is
 * refused by name and is never 1; a same-currency item takes no rate at all.
 * An unapplied settlement restores its STORED figures: what is open is summed
 * from the live stored applications, never recomputed at today's rate.
 */

/** Same limit as `north_star_internal.dated_factor_on` (0142). */
export const RATE_MAX_AGE_DAYS = 5;

export type FxSettlementRefusalCode =
  | 'fx.rateMissing'
  | 'fx.rateInvalid'
  | 'fx.rateWrongPair'
  | 'fx.rateFromLaterDay'
  | 'fx.rateStale'
  | 'fx.amountInvalid'
  | 'fx.baseAmountZero'
  | 'fx.currencyInvalid'
  | 'fx.currencyMismatch'
  | 'fx.overSettled'
  | 'fx.itemInconsistent';

/** A refusal by name; nothing is computed past it. */
export class FxSettlementRefusal extends Error {
  readonly code: FxSettlementRefusalCode;
  constructor(code: FxSettlementRefusalCode, detail: string) {
    super(`${code}: ${detail}`);
    this.name = 'FxSettlementRefusal';
    this.code = code;
  }
}

/** One row of the dated rate table: one fromUnit is worth factor toUnits. */
export interface RateQuote {
  readonly factorId: string;
  readonly fromUnit: string;
  readonly toUnit: string;
  /** Civil date YYYY-MM-DD. */
  readonly factorDate: string;
  /** Exact positive decimal text, at most 12 places (numeric(24,12)). */
  readonly factor: string;
}

/** Minor-unit exponent per currency code (the `ledger_currencies` catalog). */
export type MinorUnits = Readonly<Record<string, number>>;

export type OpenItemDirection = 'receivable' | 'payable';

const CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/u;
const FACTOR = /^(0|[1-9][0-9]{0,11})(?:\.([0-9]{1,12}))?$/u;

function dayNumber(text: string, what: string): number {
  const match = typeof text === 'string' ? CIVIL.exec(text) : null;
  if (!match) {
    throw new FxSettlementRefusal(
      'fx.rateInvalid',
      `${what} must be a civil date YYYY-MM-DD, got ${JSON.stringify(text)}`,
    );
  }
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  if (
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== m - 1 ||
    back.getUTCDate() !== d
  ) {
    throw new FxSettlementRefusal('fx.rateInvalid', `${what} is not a date`);
  }
  return ms / 86_400_000;
}

function exponentOf(units: MinorUnits, code: string): number {
  const exponent = Object.prototype.hasOwnProperty.call(units, code)
    ? units[code]
    : undefined;
  if (
    typeof exponent !== 'number' ||
    !Number.isInteger(exponent) ||
    exponent < 0 ||
    exponent > 4
  ) {
    throw new FxSettlementRefusal(
      'fx.currencyInvalid',
      `${JSON.stringify(code)} has no minor unit in the catalog`,
    );
  }
  return exponent;
}

function checkMinor(value: bigint, what: string): bigint {
  if (typeof value !== 'bigint' || value < 0n) {
    throw new FxSettlementRefusal(
      'fx.amountInvalid',
      `${what} must be a non-negative bigint of minor units`,
    );
  }
  return value;
}

function parseFactor(text: string): { num: bigint; scale: number } {
  const match = typeof text === 'string' ? FACTOR.exec(text) : null;
  if (!match) {
    throw new FxSettlementRefusal(
      'fx.rateInvalid',
      `a factor must be exact decimal text, got ${JSON.stringify(text)}`,
    );
  }
  const fraction = match[2] ?? '';
  const num = BigInt(`${match[1]}${fraction}`);
  if (num === 0n) {
    throw new FxSettlementRefusal('fx.rateInvalid', 'a factor is never zero');
  }
  return { num, scale: fraction.length };
}

/** n / d rounded half to even, for n >= 0 and d > 0: the one rounding here. */
export function roundHalfEvenRatio(n: bigint, d: bigint): bigint {
  if (d <= 0n || n < 0n) {
    throw new RangeError('roundHalfEvenRatio needs n >= 0, d > 0');
  }
  const q = n / d;
  const twice = 2n * (n % d);
  if (twice > d) return q + 1n;
  if (twice < d) return q;
  return q % 2n === 0n ? q : q + 1n;
}

/**
 * amountMinor (exponent fromExp) x factor, in minor units of exponent toExp,
 * rounded half to even once on the exact rational.
 */
export function toBase(
  amountMinor: bigint,
  fromExp: number,
  toExp: number,
  factor: string,
): bigint {
  checkMinor(amountMinor, 'amount');
  const { num, scale } = parseFactor(factor);
  let n = amountMinor * num;
  let d = 10n ** BigInt(scale);
  const shift = toExp - fromExp;
  if (shift >= 0) n *= 10n ** BigInt(shift);
  else d *= 10n ** BigInt(-shift);
  return roundHalfEvenRatio(n, d);
}

/**
 * The quote that converts `from` into `to` for `day`, checked. Refuses an
 * absent quote (never an implicit 1), another or inverted pair, a quote dated
 * after the day, and one older than RATE_MAX_AGE_DAYS before it.
 */
export function quoteFor(
  quote: RateQuote | null | undefined,
  from: string,
  to: string,
  day: string,
): RateQuote {
  if (quote === null || quote === undefined) {
    throw new FxSettlementRefusal(
      'fx.rateMissing',
      `no ${from}/${to} rate for ${day}`,
    );
  }
  if (quote.fromUnit !== from || quote.toUnit !== to) {
    throw new FxSettlementRefusal(
      'fx.rateWrongPair',
      `needed ${from}/${to}, got ${quote.fromUnit}/${quote.toUnit}`,
    );
  }
  parseFactor(quote.factor);
  const onDay = dayNumber(day, 'the day');
  const quoteDay = dayNumber(quote.factorDate, 'the rate date');
  if (quoteDay > onDay) {
    throw new FxSettlementRefusal(
      'fx.rateFromLaterDay',
      `the ${quote.factorDate} rate cannot convert ${day}`,
    );
  }
  if (onDay - quoteDay > RATE_MAX_AGE_DAYS) {
    throw new FxSettlementRefusal(
      'fx.rateStale',
      `the ${quote.factorDate} rate is older than ${RATE_MAX_AGE_DAYS} days before ${day}`,
    );
  }
  return quote;
}

/** A foreign (or base) currency open item as issued. */
export interface FxOpenItem {
  readonly direction: OpenItemDirection;
  readonly currency: string;
  readonly baseCurrency: string;
  /** T: the item total in its own currency's minor units. */
  readonly totalMinor: bigint;
  /** H: what the ledger carries on the control account, base minor units. */
  readonly baseMinor: bigint;
  readonly documentDate: string;
  /** The pinned rate row, or null for a base-currency item. */
  readonly factorId: string | null;
  readonly factor: string | null;
}

export interface FxIssueInput {
  readonly direction: OpenItemDirection;
  readonly currency: string;
  readonly baseCurrency: string;
  readonly totalMinor: bigint;
  readonly documentDate: string;
  /** The rate-table row for the document date; must be absent for base. */
  readonly quote: RateQuote | null;
}

/** Freezes an item's base amount at its document-date rate. */
export function issueOpenItem(
  input: FxIssueInput,
  units: MinorUnits,
): FxOpenItem {
  const total = checkMinor(input.totalMinor, 'item total');
  if (total === 0n) {
    throw new FxSettlementRefusal('fx.amountInvalid', 'an item total is > 0');
  }
  if (input.direction !== 'receivable' && input.direction !== 'payable') {
    throw new FxSettlementRefusal('fx.amountInvalid', 'unknown direction');
  }
  const fromExp = exponentOf(units, input.currency);
  const toExp = exponentOf(units, input.baseCurrency);
  dayNumber(input.documentDate, 'the document date');
  if (input.currency === input.baseCurrency) {
    if (input.quote !== null && input.quote !== undefined) {
      throw new FxSettlementRefusal(
        'fx.rateInvalid',
        'a base-currency item takes no rate',
      );
    }
    return {
      direction: input.direction,
      currency: input.currency,
      baseCurrency: input.baseCurrency,
      totalMinor: total,
      baseMinor: total,
      documentDate: input.documentDate,
      factorId: null,
      factor: null,
    };
  }
  const quote = quoteFor(
    input.quote,
    input.currency,
    input.baseCurrency,
    input.documentDate,
  );
  const baseMinor = toBase(total, fromExp, toExp, quote.factor);
  if (baseMinor === 0n) {
    throw new FxSettlementRefusal(
      'fx.baseAmountZero',
      `${total} ${input.currency} minor units convert to zero`,
    );
  }
  return {
    direction: input.direction,
    currency: input.currency,
    baseCurrency: input.baseCurrency,
    totalMinor: total,
    baseMinor,
    documentDate: input.documentDate,
    factorId: quote.factorId,
    factor: quote.factor,
  };
}

/** One stored application (payment or credit) against the item. */
export interface StoredFxApplication {
  readonly foreignMinor: bigint;
  /** S: the settlement's base value at its own frozen rate. */
  readonly settlementBaseMinor: bigint;
  /** c: the carried base it released. */
  readonly releaseMinor: bigint;
  /** False once unapplied: its stored figures come back exactly. */
  readonly live: boolean;
}

export interface FxOpen {
  readonly foreignMinor: bigint;
  readonly carriedMinor: bigint;
}

function checkOpen(open: FxOpen): FxOpen {
  if (open.foreignMinor < 0n || open.carriedMinor < 0n) {
    throw new FxSettlementRefusal(
      'fx.itemInconsistent',
      'live applications exceed the item',
    );
  }
  if (open.foreignMinor === 0n && open.carriedMinor !== 0n) {
    throw new FxSettlementRefusal(
      'fx.itemInconsistent',
      `the item is closed but ${open.carriedMinor} base minor units stay carried`,
    );
  }
  return open;
}

/** What is still open, summed from the live stored applications. */
export function openOf(
  item: FxOpenItem,
  applications: readonly StoredFxApplication[],
): FxOpen {
  let foreign = checkMinor(item.totalMinor, 'item total');
  let carried = checkMinor(item.baseMinor, 'item base');
  for (const application of applications.filter((a) => a.live)) {
    foreign -= checkMinor(application.foreignMinor, 'applied amount');
    carried -= checkMinor(application.releaseMinor, 'released base');
  }
  return checkOpen({ foreignMinor: foreign, carriedMinor: carried });
}

/** One posting leg of the realized difference, in base minor units. */
export interface FxExchangeLegs {
  readonly kind: 'gain' | 'loss';
  readonly amountMinor: bigint;
  /** Side of the home-only line on the item's control account. */
  readonly controlSide: 'D' | 'C';
  /** Side on the owner-designated realized exchange gain/loss account. */
  readonly exchangeSide: 'D' | 'C';
}

export interface FxSettlementInput {
  readonly currency: string;
  readonly foreignMinor: bigint;
  readonly settlementDate: string;
  /** The rate-table row for the settlement date; absent for base items. */
  readonly quote: RateQuote | null;
}

export interface FxSettlement {
  readonly foreignMinor: bigint;
  readonly settlementBaseMinor: bigint;
  readonly releaseMinor: bigint;
  /** d = S - c; zero posts nothing. */
  readonly differenceMinor: bigint;
  readonly exchange: FxExchangeLegs | null;
  readonly factorId: string | null;
  readonly after: FxOpen;
  /** The figures to store, so an unapply restores them exactly. */
  readonly stored: StoredFxApplication;
}

/** Settles `foreignMinor` of the item at the settlement-date rate. */
export function settleOpenItem(
  item: FxOpenItem,
  applications: readonly StoredFxApplication[],
  input: FxSettlementInput,
  units: MinorUnits,
): FxSettlement {
  if (input.currency !== item.currency) {
    throw new FxSettlementRefusal(
      'fx.currencyMismatch',
      `a ${item.currency} item is settled in ${item.currency} only`,
    );
  }
  const a = checkMinor(input.foreignMinor, 'settled amount');
  if (a === 0n) {
    throw new FxSettlementRefusal('fx.amountInvalid', 'a settlement is > 0');
  }
  const open = openOf(item, applications);
  if (a > open.foreignMinor) {
    throw new FxSettlementRefusal(
      'fx.overSettled',
      `settled ${a} but only ${open.foreignMinor} is open`,
    );
  }
  const fromExp = exponentOf(units, item.currency);
  const toExp = exponentOf(units, item.baseCurrency);
  dayNumber(input.settlementDate, 'the settlement date');
  let settlementBaseMinor: bigint;
  let factorId: string | null = null;
  if (item.currency === item.baseCurrency) {
    if (input.quote !== null && input.quote !== undefined) {
      throw new FxSettlementRefusal(
        'fx.rateInvalid',
        'a base-currency settlement takes no rate',
      );
    }
    settlementBaseMinor = a;
  } else {
    const rateDay = input.settlementDate;
    const quote = quoteFor(
      input.quote,
      item.currency,
      item.baseCurrency,
      rateDay,
    );
    settlementBaseMinor = toBase(a, fromExp, toExp, quote.factor);
    if (settlementBaseMinor === 0n) {
      throw new FxSettlementRefusal(
        'fx.baseAmountZero',
        `${a} ${item.currency} minor units convert to zero`,
      );
    }
    factorId = quote.factorId;
  }
  // The share of what is still carried, rounded once; never the settled
  // amount at the issue rate (that leaves a cent on a closed item).
  const share = open.carriedMinor * a;
  const releaseMinor = roundHalfEvenRatio(share, open.foreignMinor);
  const differenceMinor = settlementBaseMinor - releaseMinor;
  let exchange: FxExchangeLegs | null = null;
  if (differenceMinor !== 0n) {
    // Receivable: more base received than carried is a gain. Payable: more
    // base paid than carried is a loss.
    const gain =
      item.direction === 'receivable'
        ? differenceMinor > 0n
        : differenceMinor < 0n;
    const exchangeSide = gain ? 'C' : 'D';
    exchange = {
      kind: gain ? 'gain' : 'loss',
      amountMinor: differenceMinor < 0n ? -differenceMinor : differenceMinor,
      exchangeSide,
      controlSide: exchangeSide === 'C' ? 'D' : 'C',
    };
  }
  const stored: StoredFxApplication = {
    foreignMinor: a,
    settlementBaseMinor,
    releaseMinor,
    live: true,
  };
  return {
    foreignMinor: a,
    settlementBaseMinor,
    releaseMinor,
    differenceMinor,
    exchange,
    factorId,
    after: checkOpen({
      foreignMinor: open.foreignMinor - a,
      carriedMinor: open.carriedMinor - releaseMinor,
    }),
    stored,
  };
}
