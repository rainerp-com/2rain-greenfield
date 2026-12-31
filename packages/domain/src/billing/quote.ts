import {
  BILLING_BLOCK_CALCULATION,
  BILLING_CALCULATION_VERSION,
  BILLING_CYCLE_CALCULATION,
  BILLING_RULES_CALCULATION,
  BILLING_TIMING_CALCULATION,
  billedWithTime,
  hasBillingBlockKeys,
  hasBillingPriceReached,
  hasBillingRules,
  hasBillingV5Keys,
  billingPeriods,
  type BillingPeriod,
  type BillingPlan,
  type TimeComponent,
} from '../../../canonical-model/src/billing.js';
import {
  BillingQuoteEvidenceSchema,
  type BillingQuoteEvidence,
} from '../../../canonical-model/src/billing-evidence.js';
import {
  BillingCalendar,
  covered,
  exclude,
  instant,
  iso,
  union,
  type CalendarPin,
  type Span,
} from './calendar.js';
import { calledOffSpans } from '../../../canonical-model/src/called-off.js';
import {
  capValue,
  daysIn,
  continuousCover,
  continuousMonths,
  durationEnd,
  pricesHours,
  durationFloor,
  priceCover,
  timeline,
  type CoverBlock,
  type MonthDays,
} from './cover.js';
import { decimal, Fraction, integer, one, zero } from './fraction.js';
import {
  bindingTerm,
  continuousWindow,
  occurrences,
  openedOccurrences,
  owedAdvanceOccurrences,
  pricingWindows,
  type Occurrence,
  type PricedWindow,
  type PricingWindow,
} from './occurrences.js';
import { periodUsage, readingSegments } from './meter-readings.js';
import { committedIntervalId } from './service-use.js';
import {
  issuedChargesUnmatched,
  pauseNeedsReadings,
  quantityAdded,
  unreadPauseEdges,
} from '../../../canonical-model/src/billing-refusals.js';
import {
  agreedChanges,
  pinnedSet,
  pinnedTables,
  pricedThing,
  selectedValues,
  selectSince,
  type PricedThing,
  type PriceSource,
  type SelectedPrices,
} from '../../../canonical-model/src/billing-selection.js';
import {
  compileRatePlan,
  digest,
  publishRateTable,
  selectTable,
} from './terms.js';

function distinct(ids: readonly string[], kind: string) {
  if (new Set(ids).size !== ids.length)
    throw new Error('Ambiguous ' + kind + ' identity');
}
/** The time charged until `asOf`, by any band, and from there on the time that
 * would be until `through` with the unit in use and nothing pausing it. */
export function chargedTime(
  e: BillingQuoteEvidence,
  through: number,
): readonly Span[] {
  const anchor = instant(e.anchor),
    asOf = instant(e.asOf);
  return union([
    ...deriveCoverage(e, anchor, asOf).active,
    ...exclude(deriveCoverage(e, anchor, Math.max(through, asOf)).eligible, [
      { start: anchor, end: asOf },
    ]),
  ]);
}
function deriveCoverage(
  e: BillingQuoteEvidence,
  anchor: number,
  through: number,
) {
  const span = (s: { start: string; end: string | null }): Span => {
    const start = instant(s.start),
      end = s.end ? instant(s.end) : Math.max(start, through);
    if (end < start) throw new Error('Reversed billing interval');
    return { start: Math.max(start, anchor), end: Math.min(end, through) };
  };
  distinct(
    e.bands.map((b) => b.id),
    'quantity band',
  );
  distinct(
    e.bands.flatMap((b) => b.intervals.map((s) => s.id)),
    'source interval',
  );
  distinct(
    e.pauses.map((p) => p.id),
    'pause',
  );
  const bandIds = new Set(e.bands.map((b) => b.id));
  for (const p of [...e.pauses, ...e.usage])
    if (p.bandId && !bandIds.has(p.bandId))
      throw new Error('Missing commercial quantity allocation');
  if (e.basis === 'usageOnly' && e.bands.length)
    throw new Error('Unexpected quantity band on usage-only service');
  const bands = e.bands.map((b) => {
    const spans = b.intervals
      .map(span)
      .filter((s) => s.end > s.start)
      .sort((a, b) => a.start - b.start);
    if (spans.some((s, i) => i > 0 && s.start < spans[i - 1]!.end))
      throw new Error('Ambiguous overlapping quantity legs');
    if (!decimal(b.quantity).n) throw new Error('Empty billing quantity');
    const pauses = union(
      e.pauses.filter((p) => !p.bandId || p.bandId === b.id).map(span),
    );
    return {
      id: b.id,
      quantity: decimal(b.quantity),
      eligible: union(spans),
      active: exclude(union(spans), pauses),
      pauses,
    };
  });
  const eligible =
    e.basis === 'usageOnly'
      ? exclude([{ start: anchor, end: through }], calledOffSpans(e))
      : union(bands.flatMap((b) => b.eligible));
  const active =
    e.basis === 'usageOnly'
      ? exclude(eligible, union(e.pauses.map(span)))
      : union(bands.flatMap((b) => b.active));
  return { bands, eligible, active };
}
export interface BillingQuoteLine {
  componentId: string;
  occurrence: string;
  servicePeriodStart: string;
  servicePeriodEnd: string;
  currency: string;
  taxClassification: string;
  exactEntitlement: string;
  rounding: 'halfUp';
  entitlementCents: string;
  allocatedCents: string;
  reservedCents: string;
  differenceCents: string;
  derivation: readonly unknown[];
  /** B13 (calculation v5): present only on a discounted line. The line's
   * entitlement is the net; gross = net + discount exactly in cents. */
  discount?: {
    kind: 'percent' | 'amount';
    reason: string;
    rate?: string;
    amount?: string;
    rateVersion?: string;
    grossExact: string;
    discountExact: string;
    grossCents: string;
    discountCents: string;
  };
}
const sameSpans = (a: readonly Span[], b: readonly Span[]) =>
  a.length === b.length &&
  a.every((s, k) => s.start === b[k]!.start && s.end === b[k]!.end);
/** An amount of time earned at the prices of one opening. */
interface PricedPart {
  readonly opening: number;
  readonly gross: Fraction;
  readonly net: Fraction;
}
/** What one unit came to, and what of it was earned at which prices. */
interface UnitComes {
  readonly total: Fraction;
  readonly net: Fraction;
  readonly parts: readonly PricedPart[];
}
const sumOf = (parts: readonly PricedPart[], what: 'gross' | 'net') =>
  parts.reduce((sum, part) => sum.plus(part[what]), zero);
/** `so` and what a stretch added at each of the prices, for its quantity. */
function addParts(
  so: readonly PricedPart[],
  until: readonly PricedPart[],
  before: readonly PricedPart[],
  quantity: Fraction,
): PricedPart[] {
  const at = (parts: readonly PricedPart[], opening: number) =>
    parts.filter((part) => part.opening === opening);
  return [...new Set([...so, ...until].map((part) => part.opening))].map(
    (opening) => {
      const [had, now, was] = [so, until, before].map((parts) => ({
        gross: sumOf(at(parts, opening), 'gross'),
        net: sumOf(at(parts, opening), 'net'),
      })) as [Sums, Sums, Sums];
      return {
        opening,
        gross: had.gross.plus(now.gross.minus(was.gross).times(quantity)),
        net: had.net.plus(now.net.minus(was.net).times(quantity)),
      };
    },
  );
}
type Sums = Pick<PricedPart, 'gross' | 'net'>;
const occurrenceId = (...parts: string[]) => JSON.stringify(parts);
type Component = BillingPlan['components'][number];
/** What of these spans lies in one cycle. */
const inside = (
  spans: readonly Span[],
  { start, fullEnd: end }: Pick<Occurrence, 'start' | 'fullEnd'>,
) => exclude([{ start, end }], exclude([{ start, end }], spans));
/** B2: a recurring fixed fee declared in advance (calculation v5). */
export function isAdvanceFee(c: Component): c is Extract<
  Component,
  { kind: 'fixed' }
> & {
  occurrence: Extract<
    Extract<Component, { kind: 'fixed' }>['occurrence'],
    { kind: 'recurring' }
  >;
} {
  return (
    c.kind === 'fixed' &&
    c.occurrence.kind === 'recurring' &&
    c.timing?.when === 'advance'
  );
}
/** s3a-ii-c: a time component declared in advance (calculation v5). */
export function isAdvanceTime(
  c: Component,
): c is Extract<Component, { kind: 'time' }> {
  return c.kind === 'time' && c.timing?.when === 'advance';
}
/** The newest calculation a plan's declared keys require. */
function planCalculation<T extends CalculationVersion>(
  plan: unknown,
  otherwise: T,
) {
  return hasBillingBlockKeys(plan)
    ? BILLING_BLOCK_CALCULATION
    : hasBillingV5Keys(plan)
      ? BILLING_TIMING_CALCULATION
      : hasBillingRules(plan)
        ? BILLING_RULES_CALCULATION
        : otherwise;
}
const legacyCalculation = 'northstar.billing-calculation/v1';
type CalculationVersion =
  | typeof legacyCalculation
  | typeof BILLING_CALCULATION_VERSION
  | typeof BILLING_CYCLE_CALCULATION
  | typeof BILLING_RULES_CALCULATION
  | typeof BILLING_TIMING_CALCULATION
  | typeof BILLING_BLOCK_CALCULATION;

function termPin(at: number, selection: ReturnType<typeof selectTable>) {
  return { opening: iso(at), ...pinnedSet(selection) };
}
/** What a pinned set is for, by its own selector: it was chosen for this
 * service already, whatever the item belongs to since. */
const pinnedFor = (
  {
    selector,
    agreedFor,
  }: Pick<SelectedPrices['table'], 'selector' | 'agreedFor'>,
  thing: PricedThing | undefined,
): PricedThing | undefined =>
  thing && {
    recordId: thing.recordId,
    ...('itemId' in selector && { itemId: selector.itemId }),
    ...('groupId' in selector && { groupId: selector.groupId }),
    ...agreedFor,
  };
/** The component with only the rates these prices offer: a price left out
 * (PRICE-KIND-1) is no way to cover time. */
function offered(
  c: TimeComponent,
  values: Readonly<Record<string, string>>,
): TimeComponent {
  const all = Object.entries(c.rates);
  const rates = all.filter(([, slot]) => values[slot] !== undefined);
  return rates.length === all.length
    ? c
    : { ...c, rates: Object.fromEntries(rates) };
}

/** EARLY-OUT-1: a price list that billed a period stays its list when the start
 * moves, also to a moment before the list applies or after it ended. It is read
 * at the nearest moment it does apply: what is pinned was chosen already, so
 * nothing else can be chosen here, and at its own opening nothing changes. */
function withinValidity(
  at: number,
  rows: readonly {
    readonly effectiveFrom: string;
    readonly effectiveEnd?: string | undefined;
  }[],
) {
  const from = Math.max(at, ...rows.map((r) => instant(r.effectiveFrom)));
  return Math.min(
    from,
    ...rows.map((r) =>
      r.effectiveEnd ? instant(r.effectiveEnd) - 1 : Infinity,
    ),
  );
}

type Calculated = ReturnType<typeof calculate>;
/** BATCH-268: one name for a quote, so the build can write the type of whatever
 * returns one in another package. */
export interface BillingQuote extends Calculated {
  readonly lines: Calculated['lines'];
}

export function quoteBillingService(
  planInput: unknown,
  evidenceInput: unknown,
): BillingQuote {
  return calculate(
    planInput,
    evidenceInput,
    undefined,
    planCalculation(planInput, BILLING_CALCULATION_VERSION),
  );
}

export function quoteBillingCycle(
  plan: BillingPlan,
  evidence: BillingQuoteEvidence,
  through: string,
  /** False for amounts alone: the searches behind `timeWindows` are skipped. */
  explained = true,
): BillingQuote {
  return calculate(
    plan,
    { ...otherQuantities(evidence), coverageThrough: through },
    undefined,
    planCalculation(plan, BILLING_CYCLE_CALCULATION),
    explained,
  );
}
/** REPEAT-BILL-1: what `billedQuantities` say beside the bands as they are now;
 * absent when every invoiced day was charged for the quantity of now, so the
 * quote of a service whose quantity never changed keeps its bytes. */
function otherQuantities(evidence: BillingQuoteEvidence) {
  const { billedQuantities: earlier, ...now } = evidence;
  return earlier?.some(({ quantity }) =>
    evidence.bands.some(
      (band) => decimal(band.quantity).compare(decimal(quantity)) !== 0,
    ),
  )
    ? evidence
    : now;
}
export function replayBillingQuote(
  quote: ReturnType<typeof quoteBillingService>,
) {
  const replay = calculate(
    quote.inputs.plan,
    quote.inputs.evidence,
    quote.calendar,
    quote.algorithm,
  );
  if (
    replay.inputDigest !== quote.inputDigest ||
    replay.resultDigest !== quote.resultDigest
  )
    throw new Error('Billing replay digest mismatch');
  return replay;
}

/** RATE-CARD-1: one pricing window of a time line as the engine rated it. */
export interface RatedWindow {
  readonly componentId: string;
  readonly occurrence: string;
  readonly quantity: string;
  /** The time charged: whole local days and the milliseconds after them. */
  readonly days: number;
  readonly restMs: number;
  /** The days of the calendar month this window prices. */
  readonly monthDays: number;
  /** The winning blocks, each with its published price. */
  readonly blocks: readonly RatedBlock[];
  readonly cents: string;
  /** The same time on the rates shorter than the longest one used: what the
   * engine itself would have charged without that rate. Null without one. */
  readonly instead: RatedCover | null;
  /** The part of this window before the time now reviewed, on all rates:
   * what the bills before it charged for it. Null without such a part. */
  readonly billed: RatedCover | null;
  /** Every price this window chose from, by its period. */
  readonly rates: Readonly<Partial<Record<BillingPeriod, string>>>;
  /** Only under the continuous window (`serviceTerm`): the moment it was
   * counted from, and what that moment is. */
  readonly from?: {
    readonly at: string;
    readonly kind: 'agreedStart' | 'handOver' | 'firstCharged';
  };
  /** PRICE-KIND-1: only where a price agreed on the record counts from inside
   * this window. The blocks above are all of its time at the last prices. */
  readonly agreed?: AgreedInside;
  /** Only on a period billed before its end: the period, and the moment from
   * which its price could no longer change. */
  readonly reached?: {
    readonly start: string;
    readonly end: string;
    readonly since: string;
  };
}
/** How a window comes to its amount when its price changed inside it. */
export interface AgreedInside {
  readonly since: string;
  /** The time before that at the prices since then, and what it was charged. */
  readonly beforeCents: string;
  readonly chargedCents: string;
  /** What the window comes to: `chargedCents` and what its time has added at
   * the new prices since. */
  readonly comesToCents: string;
  /** It would have come to more than without the change, and does not. */
  readonly held?: true;
}
/** The time so far costs less than the whole period can still cost: it is not
 * owed before it ends. `from` is the moment it would be, if the time goes on
 * without a break; null when nothing is charged yet. */
export class PriceNotReached extends Error {
  constructor(readonly from: string | null) {
    super('Billing price of the period is not reached');
  }
}
export interface RatedCover {
  readonly blocks: readonly RatedBlock[];
  readonly cents: string;
}
export interface RatedBlock {
  readonly period: BillingPeriod;
  readonly rate: string;
  /** How many hours a block of hours is. */
  readonly hours?: number;
}

/**
 * RATE-CARD-1: why one window costs what it does. The blocks are the ones
 * that were charged, and the comparison is the same cover run on fewer rates:
 * no amount is worked out another way.
 */
function ratedWindow(
  component: TimeComponent,
  band: { readonly id: string; readonly quantity: Fraction },
  segments: ReturnType<typeof timeline>,
  before: ReturnType<typeof timeline>,
  monthDays: number,
  lengths: MonthDays,
  values: Readonly<Record<string, string>>,
  cover: ReturnType<typeof priceCover>,
): RatedWindow {
  const priced = (blocks: readonly CoverBlock[]) =>
    blocks.map(({ period }) => ({
      period,
      rate: values[component.rates[period]!]!,
      ...(period === 'hourBlock' && { hours: component.blockHours! }),
    }));
  const longest = Math.max(
    ...cover.blocks.map((b) => billingPeriods.indexOf(b.period)),
  );
  const shorter = Object.fromEntries(
    Object.entries(component.rates).filter(
      ([period]) => billingPeriods.indexOf(period as BillingPeriod) < longest,
    ),
  );
  const covered = (
    part: ReturnType<typeof timeline>,
    rates: TimeComponent['rates'],
  ): RatedCover | null => {
    if (!part.length || !Object.keys(rates).length) return null;
    const { blocks, price } = priceCover(
      part,
      lengths,
      { ...component, rates },
      values,
      { remaining: 100000 },
    );
    return { blocks: priced(blocks), cents: String(price.cents()) };
  };
  const instead = covered(segments, shorter);
  let days = zero,
    from = zero,
    dayLength = one;
  for (const segment of segments) {
    days = days.plus(segment.end.minus(from).over(segment.dayLength));
    from = segment.end;
    dayLength = segment.dayLength;
  }
  const whole = days.n / days.d;
  return {
    componentId: component.id,
    occurrence: occurrenceId('time', band.id),
    quantity: band.quantity.toString(),
    days: Number(whole),
    restMs: Number(
      days.minus(new Fraction(whole)).times(dayLength).cents() / 100n,
    ),
    monthDays,
    blocks: priced(cover.blocks),
    cents: String(cover.price.cents()),
    instead,
    billed: covered(before, component.rates),
    rates: Object.fromEntries(
      Object.entries(component.rates).map(([period, slot]) => [
        period,
        values[slot]!,
      ]),
    ),
  };
}
/** PRICE-DAYS-1: how a time line that counts started days comes to its amount:
 * one for each calendar month, or one for the whole time. */
export interface RatedShare {
  readonly componentId: string;
  readonly occurrence: string;
  readonly quantity: string;
  /** The first and the last charged day, as dates of the rule's zone. */
  readonly from: string;
  readonly to: string;
  readonly days: number;
  /** When the first and the last of them begin. */
  readonly begins: readonly [string, string];
  readonly blocks: readonly {
    readonly period: BillingPeriod;
    readonly rate: string;
    /** Its started days, of the days it has. */
    readonly days: number;
    readonly of: number;
    /** Charged as a whole one, however many of its days were used. */
    readonly whole?: true;
  }[];
  /** What it adds to the line, for the quantity: these add up to the line. */
  readonly cents: string;
  /** Only where the price changed inside it: since when. */
  readonly since?: string;
  /** Only where the least amount of the rule is what is charged. */
  readonly least?: string;
}
/** A share by started days and no term beside it but a least amount: only then
 * do its days alone account for the amount. */
const countsDays = (c: TimeComponent) =>
  c.partialBy !== undefined &&
  !pricesHours(c) &&
  c.minimumScope !== 'perPricingWindow' &&
  !c.cap &&
  !c.minimumDuration &&
  !c.discount;
/** Several rates under the cheapest combination and no other term: only then
 * do the blocks alone account for the amount. */
const choosesRates = (c: TimeComponent) =>
  Object.keys(c.rates).length > 1 &&
  (c.combination?.rule ?? 'bestPrice') === 'bestPrice' &&
  !c.partial &&
  !c.cap &&
  !c.minimumMoney &&
  !c.minimumDuration &&
  !c.discount &&
  c.partialTime === 'wholeStarted';
/** LOST-UNIT-1B: the parts of a rule without the terms that hold a fee past the
 * end. The least amounts of a time price are asked for each of its periods. */
const withoutTerms = (
  plan: Pick<BillingPlan, 'components'>,
): BillingPlan['components'] =>
  plan.components.map((c) => {
    if (c.kind !== 'fixed' || !c.minimumTerm) return c;
    const rest = { ...c };
    delete rest.minimumTerm;
    return rest;
  });
/** Whether a rule may charge more than the time there was. */
export const statesMinimum = (plan: Pick<BillingPlan, 'components'>): boolean =>
  plan.components.some((c) =>
    c.kind === 'time'
      ? c.minimumMoney !== undefined || c.minimumDuration !== undefined
      : c.kind === 'fixed' && c.minimumTerm !== undefined,
  );
function calculate(
  planInput: unknown,
  evidenceInput: unknown,
  pinned?: CalendarPin,
  algorithm: CalculationVersion = BILLING_CALCULATION_VERSION,
  /** Whether each rated window says why it costs what it does. */
  explained = true,
) {
  const { plan, digest: planDigest } = compileRatePlan(planInput);
  const e = BillingQuoteEvidenceSchema.parse(evidenceInput);
  if (e.currency !== plan.currency || e.serviceUnit !== plan.serviceUnit)
    throw new Error('Incompatible service currency or unit');
  distinct(
    e.tables.map((t) => t.version),
    'rate version',
  );
  const tables = e.tables
    .map(({ publishedAt, ...t }) => ({
      publishedAt,
      ...publishRateTable(plan, t).table,
    }))
    .filter(
      ({ selector: s }) => s.kind !== 'record' || s.recordId === e.serviceId,
    );
  distinct(
    e.usage.map((u) => occurrenceId(u.streamId, u.id)),
    'usage event',
  );
  for (const a of e.assignments)
    if (a.effectiveEnd && instant(a.effectiveEnd) <= instant(a.effectiveFrom))
      throw new Error('Empty assignment interval');
  const anchor = instant(e.anchor),
    asOf = instant(e.asOf),
    serviceEnd = e.serviceEnd === null ? null : instant(e.serviceEnd);
  // Calculation v4 rates the rule keys in either mode; a plan without them
  // keeps the version it was first quoted under.
  const cycle = e.coverageThrough !== undefined;
  // TIME-PRICE-1: v6 rates every one of them, in either mode.
  const blocks = algorithm === BILLING_BLOCK_CALCULATION;
  if (hasBillingBlockKeys(plan) !== blocks)
    throw new Error('A block of hours or an end of its own requires v6');
  if (
    blocks ||
    algorithm === BILLING_RULES_CALCULATION ||
    algorithm === BILLING_TIMING_CALCULATION
      ? false
      : (algorithm === BILLING_CYCLE_CALCULATION) !== cycle
  )
    throw new Error('Billing cycle requires its coverage boundary');
  // Calculation v5 rates timing and the pricing keys beside any rule key; v4
  // only rule keys.
  const timed = hasBillingV5Keys(plan);
  if (!blocks && timed !== (algorithm === BILLING_TIMING_CALCULATION))
    throw new Error('Billing timing requires calculation v5');
  if (
    !timed &&
    !blocks &&
    hasBillingRules(plan) !== (algorithm === BILLING_RULES_CALCULATION)
  )
    throw new Error('Billing rate rules require calculation v4');
  const components = e.noMinimum ? withoutTerms(plan) : plan.components;
  const advance = components.filter(isAdvanceFee);
  const advanceTime = components.filter(isAdvanceTime);
  const advancing = advance.length > 0 || advanceTime.length > 0;
  if (advancing && (!cycle || e.agreedEnd === undefined))
    throw new Error(
      'Advance billing requires a cycle review and its agreed end',
    );
  const { serviceEnds } = plan.bindings ?? {};
  if (serviceEnds?.kind !== e.endedBy?.kind)
    throw new Error('What ends the service disagrees with the plan');
  /** What a line of an amount that repeats says of its end. */
  const ending = e.endedBy && { endedBy: e.endedBy };
  const coverageThrough = e.coverageThrough ? instant(e.coverageThrough) : asOf;
  // A period owed because its price is reached is rated to its own end.
  const reaching = e.owed === 'priceReached';
  if (reaching && (!hasBillingPriceReached(plan) || coverageThrough <= asOf))
    throw new Error('Billing before the end requires a reached price');
  // FEE-AT-28-1: and a fee is on the bill of a period that may still run.
  const withTime = billedWithTime(plan);
  if (e.owed === 'withTime' && !withTime)
    throw new Error('Billing with the time requires a fee that goes with it');
  const ahead = e.owed !== undefined;
  if (coverageThrough > asOf && !ahead)
    throw new Error('Billing coverage is not delivered');
  const through = Math.min(
      serviceEnd ?? (ahead ? coverageThrough : asOf),
      coverageThrough,
    ),
    periodStart = instant(e.periodStart);
  if (through - anchor > 3660 * 86_400_000)
    throw new Error('Billing service exceeds the calendar horizon');
  // An advance review may owe opened cycles before any cycle has closed; its
  // arrears prefix is then empty and only advance components are rated.
  const advanceOnly = advancing && through === periodStart;
  if (
    advanceOnly
      ? periodStart < anchor
      : through <= anchor || periodStart < anchor || periodStart >= through
  )
    throw new Error('Invalid billing prefix');
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  e.bands.sort((a, b) => order(a.id, b.id));
  for (const b of e.bands) b.intervals.sort((a, b) => order(a.id, b.id));
  e.pauses.sort((a, b) => order(a.id, b.id));
  e.usage.sort((a, b) => order(a.streamId, b.streamId) || order(a.id, b.id));
  e.tables.sort((a, b) => order(a.version, b.version));
  e.assignments.sort(
    (a, b) => order(a.listId, b.listId) || order(a.revision, b.revision),
  );
  e.allocations.sort(
    (a, b) =>
      order(a.componentId, b.componentId) || order(a.occurrence, b.occurrence),
  );
  const termPins = new Map(
    e.termPins?.map((pin) => [instant(pin.opening), pin]),
  );
  if (e.termPins) {
    if (termPins.size !== e.termPins.length)
      throw new Error('Duplicate billing term pin');
    e.termPins.sort((a, b) => order(a.opening, b.opening));
  }
  if (
    algorithm !== legacyCalculation &&
    !termPins.size &&
    e.allocations.some(
      (a) => a.allocatedCents !== '0' || a.reservedCents !== '0',
    )
  )
    throw new Error('Prior allocation requires pinned billing terms');
  if (
    e.periodMeter &&
    (!cycle ||
      e.basis !== 'usageOnly' ||
      e.usage.length ||
      e.pauses.length ||
      e.periodMeter.opening.at !== e.periodStart ||
      e.periodMeter.closing.at !== e.coverageThrough ||
      !components.some((c) => c.kind === 'meter') ||
      components.some(
        (c) =>
          c.kind === 'meter' &&
          (c.streamId !== e.periodMeter!.streamId ||
            c.unit !== e.periodMeter!.unit ||
            c.allowanceBasis.kind !== 'perCycle'),
      ))
  )
    throw new Error(
      'Billing requires complete boundary readings for one unpaused meter cycle',
    );
  // BILLING-G8: cumulative readings replace usage entries for their stream,
  // and a periodMeter record is a different meter source.
  const readingStreams = new Map<string, typeof e.meterReadings & {}>();
  if (e.meterReadings) {
    distinct(
      e.meterReadings.map((r) => occurrenceId(r.streamId, r.id)),
      'meter reading',
    );
    e.meterReadings.sort(
      (a, b) => order(a.streamId, b.streamId) || order(a.id, b.id),
    );
    for (const r of e.meterReadings) {
      const meter = components.find(
        (c) => c.kind === 'meter' && c.streamId === r.streamId,
      );
      if (
        e.periodMeter ||
        meter?.kind !== 'meter' ||
        meter.unit !== r.unit ||
        e.usage.some((u) => u.streamId === r.streamId)
      )
        throw new Error('Billing meter readings require their own meter');
      readingStreams.set(r.streamId, [
        ...(readingStreams.get(r.streamId) ?? []),
        r,
      ]);
    }
  }
  const calendar = new BillingCalendar(anchor, e.zone, pinned),
    coverage = deriveCoverage(e, anchor, through);
  // `serviceTerm`: one window from the first charged moment, on a calendar of
  // its own that starts there. Invoice cycles stay on the service calendar.
  // Advance time charges from the agreed start whatever the use.
  const opening = components.some(isAdvanceTime)
    ? anchor
    : coverage.active[0]?.start;
  const term =
    plan.pricingWindow === 'serviceTerm' && opening !== undefined
      ? new BillingCalendar(
          opening,
          e.zone,
          pinned && { ...pinned, boundaries: pinned.pricing ?? [] },
        )
      : null;
  const windowsThrough = (end: number) =>
    plan.pricingWindow !== 'serviceTerm'
      ? pricingWindows(calendar, plan.pricingWindow, end, serviceEnd)
      : term
        ? continuousWindow(term, end, serviceEnd)
        : [];
  // PRICE-DAYS-1: under the calendar month a day begins at the clock time of
  // the first charged moment of its own unit, so each such moment has its own
  // calendar, and a late hand-over counts no day twice.
  const byMonth = plan.pricingWindow === 'calendarMonth';
  const counted = new Map<number, BillingCalendar>();
  /** The calendar a window's charged days are counted on, and those days. */
  function daysOf(w: PricedWindow, active: readonly Span[]) {
    if (!w.month) return { rating: term ?? calendar, day: w.day, next: w.next };
    const from = active[0]?.start ?? anchor;
    let rating = counted.get(from);
    if (!rating) {
      rating = new BillingCalendar(
        from,
        e.zone,
        pinned && { ...pinned, boundaries: pinned.pricing ?? [] },
      );
      counted.set(from, rating);
    }
    return {
      rating,
      day: rating.dayFrom(w.month.from),
      next: rating.dayFrom(w.month.to),
    };
  }
  /** The charged time of one window; `spans` begin where the unit's time does. */
  const timeOf = (w: PricedWindow, spans: readonly Span[]) => {
    const { rating, day, next } = daysOf(w, spans);
    return timeline(rating, day, next, spans);
  };
  /**
   * PRICE-DAYS-1: the periods a meter counts its use in under a price per
   * window. For a calendar month they run from its first charged day to the end
   * of its last one, over midnight, so the use of a day counts in the month
   * whose rent holds that day. `active` is the time the rent charges.
   */
  const meterWindows = (active: readonly Span[]) =>
    windows.flatMap((w) => {
      if (!w.month) return [{ ...w, window: w }];
      const { rating, day, next } = daysOf(w, active);
      if (day >= next || rating.day(day) >= through) return [];
      const fullEnd = rating.day(next),
        end = Math.min(fullEnd, through);
      return [
        {
          ...w,
          start: rating.day(day),
          end,
          fullEnd,
          closed: end === fullEnd || end === serviceEnd,
          window: w,
        },
      ];
    });
  const lengthsOf = (w: PricedWindow, spans: readonly Span[]): MonthDays =>
    term ? continuousMonths(term, w.next, spans) : w.monthDays;
  const thing = pricedThing(plan, e);
  if (e.priced && !thing)
    throw new Error('Only a plan priced by something names what it prices');
  // PRICE-KIND-1: from these moments another price agreed on the record counts.
  // Days and weeks never start counting again there: see `inside` below.
  const changes = thing
    ? agreedChanges(
        tables,
        e.pricedAt ? instant(e.pricedAt) : (term?.start ?? anchor),
        asOf,
      )
    : [];
  const windows = windowsThrough(through);
  /**
   * The least that the time of one window costs. LOST-UNIT-1B: after a loss the
   * one of a window that had ended by then stays owed, and so does a minimum
   * duration that had; the one the loss cuts short is not charged. A calendar
   * month has no least time.
   */
  const floorOf = (
    w: (typeof windows)[number],
    declared: TimeComponent,
    values: Readonly<Record<string, string>>,
    budget: { remaining: number },
  ): Fraction => {
    const at = [
      term ?? calendar,
      w.day,
      term ? null : w.next,
      w.monthDays,
    ] as const;
    const c = { ...declared };
    if (
      e.noMinimum &&
      serviceEnd !== null &&
      (term || c.minimumScope !== 'perPricingWindow' || w.fullEnd > serviceEnd)
    ) {
      delete c.minimumMoney;
      if (
        c.minimumDuration &&
        durationEnd(...at, c.minimumDuration) > serviceEnd
      )
        delete c.minimumDuration;
    }
    return durationFloor(...at, c, values, budget);
  };
  // The prices of the window: those of its opening, or those that already
  // billed a part of it, also when a correction moved the opening since.
  if (e.pricedAt && plan.pricingWindow !== 'serviceTerm')
    throw new Error('Only a continuous pricing window keeps billed prices');
  const pricedAt = term && (e.pricedAt ? instant(e.pricedAt) : term.start);
  if (e.pricedAt && !termPins.has(instant(e.pricedAt)))
    throw new Error('Billed prices require their pinned billing terms');
  /** The latest of the changes by a moment. */
  const changedBy = (at: number) => changes.findLast((change) => change <= at);
  const pricesOf = (at: number) =>
    pricedAt === null ? at : (changedBy(at) ?? pricedAt);
  const windowTerms = (at: number) => terms(pricesOf(at));
  const countedFrom: RatedWindow['from'] = term
    ? {
        at: iso(term.start),
        kind:
          e.basis === 'actual' &&
          e.bands.some((b) =>
            b.intervals.some(
              (s) =>
                s.id !== committedIntervalId(b.id) &&
                instant(s.start) === term.start,
            ),
          )
            ? 'handOver'
            : term.start === anchor
              ? 'agreedStart'
              : 'firstCharged',
      }
    : undefined;
  const prices = new Map<number, ReturnType<typeof selectTable>>();
  function terms(at: number) {
    let selection = prices.get(at);
    if (!selection) {
      const pin = termPins.get(at);
      const publishedThrough = algorithm === legacyCalculation ? at : asOf;
      if (pin) {
        const held = pinnedTables(tables, pin.version);
        // The plan's terms changed since the record was first billed.
        if (!held)
          throw new Error('Pinned billing terms are no longer published');
        const pinned = (table: (typeof tables)[number]) => {
          const assignments = pin.assignment
            ? e.assignments.filter(
                (a) =>
                  a.listId === pin.assignment!.listId &&
                  a.revision === pin.assignment!.revision,
              )
            : [];
          return selectTable(
            [table],
            e.customerId,
            assignments,
            withinValidity(at, [table, ...assignments]),
            publishedThrough,
            pinnedFor(table, thing),
          );
        };
        selection = pinned(held.table);
        if (held.fill)
          selection = {
            ...selection,
            fill: { table: pinned(held.fill).table },
          };
        if (digest(termPin(at, selection)) !== digest(pin))
          throw new Error('Pinned billing terms disagree');
      } else {
        // A change inside a window: the price agreed since or, taken back,
        // what the window opened at without one.
        const opened = !changes.includes(at)
          ? at
          : (pricedAt ??
            pricingWindows(
              calendar,
              plan.pricingWindow as PricingWindow,
              at + 1,
              null,
            ).at(-1)!.start);
        const of = [
          e.customerId,
          e.assignments,
          opened,
          publishedThrough,
          // Priced period by period, a later one takes the prices of its day.
          thing && (term || opening === undefined || opened <= opening)
            ? thing
            : thing && { ...thing, frozenAt: undefined },
        ] as const;
        selection =
          opened === at
            ? selectTable(tables, ...of)
            : selectSince(tables, at, ...of);
      }
      termPins.set(at, termPin(at, selection));
      prices.set(at, selection);
    }
    return selection;
  }
  const allocations = new Map(
    e.allocations.map((a) => [occurrenceId(a.componentId, a.occurrence), a]),
  );
  if (allocations.size !== e.allocations.length)
    throw new Error('Duplicate prior allocation');
  // REPEAT-BILL-1: days invoiced for another quantity than the service has now.
  const invoicedFor = new Map<
    string,
    { start: number; end: number; quantity: Fraction; said: string }[]
  >();
  for (const days of e.billedQuantities ?? []) {
    const k = occurrenceId(days.componentId, days.occurrence);
    invoicedFor.set(k, [
      ...(invoicedFor.get(k) ?? []),
      {
        start: instant(days.start),
        end: instant(days.end),
        quantity: decimal(days.quantity),
        said: days.quantity,
      },
    ]);
  }
  /** The quantity one occurrence of a fee was invoiced for, or the present. */
  const quantityOf = (id: string, occurrence: string, now: Fraction) =>
    invoicedFor.get(occurrenceId(id, occurrence))?.[0]?.quantity ?? now;
  /** Time until `through` in stretches of one quantity each; null when all of
   * it is charged for the quantity of now. */
  const stretchesOf = (
    id: string,
    occurrence: string,
    now: Fraction,
    through: number,
    said: { readonly now: string },
  ) => {
    const days = invoicedFor
      .get(occurrenceId(id, occurrence))
      ?.filter((d) => d.start < through && d.end > anchor);
    if (!days?.length) return null;
    const stretches: { end: number; quantity: Fraction; said: string }[] = [];
    let at = anchor;
    for (const day of [...days].sort((a, b) => a.start - b.start)) {
      if (day.end <= at) continue;
      if (day.start > at)
        stretches.push({ end: day.start, quantity: now, said: said.now });
      at = Math.min(day.end, through);
      stretches.push({ end: at, quantity: day.quantity, said: day.said });
    }
    if (at < through)
      stretches.push({ end: through, quantity: now, said: said.now });
    return stretches;
  };
  const lines: BillingQuoteLine[] = [];
  // Beside the result, never in its digest: which prices each line used.
  const sources: PriceSource[] = [];
  // Each rated line's exact gross and net, for percentage components, which
  // are rated after their base although components sort by id.
  const rated: {
    componentId: string;
    occurrence: string;
    start: number;
    end: number;
    opening: number;
    gross: Fraction;
    net: Fraction;
    parts?: readonly PricedPart[];
  }[] = [];
  const hundred = integer(100);
  /** The share a percent discount keeps, under one table's values. */
  const kept = (c: Component, values: Readonly<Record<string, string>>) =>
    'discount' in c && c.discount?.kind === 'percent'
      ? one.minus(decimal(values[c.discount.rate]!).over(hundred))
      : one;
  function line(
    c: BillingPlan['components'][number],
    occurrence: string,
    start: number,
    end: number,
    gross: Fraction,
    derivation: readonly unknown[],
    // The opening whose terms rated the line, and the net when the caller
    // discounted it window by window (time); otherwise the table discounts.
    priced: {
      opening: number;
      /** Of time: the opening of its last window's prices. */
      pricedLast?: number;
      table?: { version: string; values: Readonly<Record<string, string>> };
      net?: Fraction;
      /** Of time whose prices changed: what was earned at which prices. */
      parts?: readonly PricedPart[];
    },
  ) {
    const key = occurrenceId(c.id, occurrence),
      prior = allocations.get(key);
    allocations.delete(key);
    const off = 'discount' in c ? c.discount : undefined;
    // A caller-supplied net (time) is discounted window by window; an amount
    // discount there would be dropped silently. The schema refuses it on time,
    // so this guard is unreachable while that refusal holds (fail closed).
    if (off?.kind === 'amount' && priced.net !== undefined)
      throw new Error('Amount discount on a window-discounted billing line');
    // A percent discount scales the line; an amount discount is taken once
    // per occurrence and clamped so the net is never negative (ADR-0083).
    const earned =
      priced.net ??
      (off?.kind === 'amount'
        ? gross.minus(decimal(priced.table!.values[off.amount]!)).max(zero)
        : off
          ? gross.times(kept(c, priced.table!.values))
          : gross);
    rated.push({
      componentId: c.id,
      occurrence,
      start,
      end,
      opening: priced.opening,
      gross,
      net: earned,
      ...(priced.parts && { parts: priced.parts }),
    });
    if (thing) sources.push(sourceOf(c, occurrence, priced));
    const cents = earned.cents(),
      allocated = prior?.allocatedCents ?? '0',
      reserved = prior?.reservedCents ?? '0';
    const grossCents = gross.cents();
    lines.push({
      componentId: c.id,
      occurrence,
      servicePeriodStart: iso(start),
      servicePeriodEnd: iso(end),
      currency: plan.currency,
      taxClassification: c.taxClassification,
      exactEntitlement: earned.toString(),
      rounding: 'halfUp',
      entitlementCents: String(cents),
      allocatedCents: allocated,
      reservedCents: reserved,
      differenceCents: String(cents - BigInt(allocated) - BigInt(reserved)),
      derivation,
      ...(off && {
        discount: {
          kind: off.kind,
          reason: off.reason,
          ...(priced.table &&
            priced.net === undefined &&
            (off.kind === 'amount'
              ? {
                  amount: priced.table.values[off.amount]!,
                  rateVersion: priced.table.version,
                }
              : {
                  rate: priced.table.values[off.rate]!,
                  rateVersion: priced.table.version,
                })),
          grossExact: gross.toString(),
          discountExact: gross.minus(earned).toString(),
          grossCents: String(grossCents),
          discountCents: String(grossCents - cents),
        },
      }),
    });
  }
  function sourceOf(
    c: BillingPlan['components'][number],
    occurrence: string,
    { opening, pricedLast = opening }: { opening: number; pricedLast?: number },
  ): PriceSource {
    const { table, fill } = terms(pricedLast);
    const values = selectedValues({ table, ...(fill && { fill }) });
    const rates = c.kind === 'time' ? c.rates : {};
    const those = (is: (slot: string) => boolean) =>
      billingPeriods.filter((period) => {
        const slot = rates[period];
        return slot !== undefined && is(slot);
      });
    return {
      componentId: c.id,
      occurrence,
      selector: table.selector,
      ...(table.agreed && { percentOff: table.agreed.percentOff }),
      leftOut: those((slot) => values[slot] === undefined),
      filled: those(
        (slot) =>
          table.values[slot] === undefined && values[slot] !== undefined,
      ),
    };
  }
  const budget = { remaining: 100000 };
  const winning = new Map<
    string,
    { quantity: Fraction; blocks: CoverBlock[] }[]
  >();
  const agreedEnd =
    e.agreedEnd === null || e.agreedEnd === undefined
      ? Number.POSITIVE_INFINITY
      : instant(e.agreedEnd);
  // CANCELLED-CHARGES-1: the cancelled time that a rule in advance does not
  // charge: all of it, but what was billed before the cancelling, and the rest
  // of a cycle that had opened by then where the plan itself states that such a
  // period is kept. A plan that says nothing has not said so.
  const off = calledOffSpans(e);
  const keptAhead: Span[] = [];
  const meanwhile = (
    c: Component,
    cycles: readonly Occurrence[],
    until = Number.POSITIVE_INFINITY,
  ): readonly Span[] => {
    if (!off.length) return off;
    const states =
      'timing' in c && c.timing?.earlyEnd === 'keepPaidPeriod'
        ? cycles.filter(
            (o) => !off.some((s) => s.start <= o.start && o.start < s.end),
          )
        : [];
    const left = exclude(
      off,
      union([
        ...(e.billedAhead ?? [])
          .filter(({ componentId }) => componentId === c.id)
          .map((s) => ({ start: instant(s.start), end: instant(s.end) })),
        ...states.map((o) => ({
          start: o.start,
          end: Math.min(o.fullEnd, until),
        })),
      ]),
    );
    keptAhead.push(...exclude(off, left));
    return left;
  };
  const advanceCoverage = advance.length
    ? union([
        { start: anchor, end: agreedEnd },
        ...deriveCoverage(e, anchor, Math.min(serviceEnd ?? asOf, asOf))
          .eligible,
      ])
    : [];
  // A declared early-return rule can hold the service end past the last
  // return (its minimum term, or the agreed end): the committed interval
  // from the return to that end. A cycle that opens after the return is owed
  // only because of that hold, so it is rated on the committed interval
  // alone, never on the agreed interval (ruling 2026-11-28: a minimum term is
  // charged exactly, prorated, never more).
  const committed = advancing
    ? union(
        e.bands.flatMap((b) =>
          b.intervals
            .filter((s) => s.id === committedIntervalId(b.id) && s.end)
            .map((s) => ({ start: instant(s.start), end: instant(s.end!) })),
        ),
      )
    : [];
  // The hold starts once every band has been returned: a band still in use
  // (or never held) keeps the agreed floor for every cycle (review note 3).
  const heldFrom = e.bands.map((b) =>
    Math.min(
      ...b.intervals
        .filter((s) => s.id === committedIntervalId(b.id) && s.end)
        .map((s) => instant(s.start)),
    ),
  );
  const committedFrom =
    committed.length && heldFrom.every(Number.isFinite)
      ? Math.max(...heldFrom)
      : Number.POSITIVE_INFINITY;
  // Advance time (s3a-ii-c): the agreed interval is a floor through the end
  // of the latest owed invoice cycle (clipped to the agreed end). Once every
  // band is returned, a held end (an early-return term, or the agreed end
  // under agreedEnd) caps the floor and falls due at the return, as a fee
  // term falls due at the service end (ruling 2026-11-28): a cycle that
  // opens after the return adds no floor of its own, so the hold is charged
  // exactly. Actual use past the floor is billed in arrears on top.
  const heldThrough = Number.isFinite(committedFrom)
    ? Math.max(...committed.map((s) => s.end))
    : anchor;
  // CREDIT-AHEAD-1: a rule that gives back what was not used keeps no opened
  // cycle whole once the service has ended or every unit is back. The time is
  // then rated whole, whichever cycle is reviewed: from the agreed start to
  // the end, less its pauses, with what a term still holds. A late hand-over
  // is no early end, so the days before it stay charged.
  // Actual use leaves the service end open until every unit is back.
  const ended =
    (serviceEnd !== null && serviceEnd <= asOf) ||
    Number.isFinite(committedFrom);
  const refunds = advanceTime.some(
    (c) => c.timing?.earlyEnd === 'prorateAndRefund',
  );
  const used =
    refunds && ended
      ? new Map(
          deriveCoverage(
            e,
            anchor,
            Math.min(asOf, serviceEnd ?? asOf),
          ).bands.map((b) => [
            b.id,
            union([
              ...exclude(
                b.eligible[0]
                  ? [{ start: anchor, end: b.eligible[0].start }]
                  : [],
                off,
              ),
              ...b.active,
              ...committed.map((s) => ({
                start: s.start,
                end: Math.min(s.end, serviceEnd ?? s.end),
              })),
            ]),
          ]),
        )
      : null;
  const advancedThrough = used
    ? Math.max(anchor, ...[...used.values()].flat().map((s) => s.end))
    : advanceTime.length && plan.schedule.kind !== 'onServiceEnd'
      ? openedOccurrences(calendar, plan.schedule, asOf, serviceEnd)
          .filter((o) => o.start < committedFrom)
          .reduce(
            (m, o) => Math.max(m, Math.min(o.fullEnd, agreedEnd)),
            heldThrough,
          )
      : anchor;
  /** Cancelled time that no floor of advance time holds. */
  const notAhead = (c: Component) =>
    off.length && plan.schedule.kind !== 'onServiceEnd'
      ? exclude(
          meanwhile(
            c,
            openedOccurrences(calendar, plan.schedule, asOf, serviceEnd),
            agreedEnd,
          ),
          committed,
        )
      : off;
  // The time the rent bills, for the meter allowance (ruling 2026-11-28:
  // the allowance follows billed time, including an opened cycle's floor and
  // held time, never beyond it). Arrears time bills its actual coverage.
  const billedTime: Span[] = [];
  /** The time each unit's rent charges: its days begin where that begins. */
  const rentOf = new Map<string, readonly Span[]>();
  // Beside the result, never in its digest: the reasons change no amount.
  const ratedWindows: RatedWindow[] = [];
  const ratedShares: RatedShare[] = [];
  let timeRated = false;
  /**
   * BILL-AT-CAP-1: from which moment on a band's time costs what the whole
   * period can cost at most: in use from `asOf` to the end without a pause.
   * More time never costs less, so equal now means equal at every later
   * moment, whatever is paused, returned or extended.
   */
  const reachOf = (
    declared: TimeComponent,
    band: (typeof coverage.bands)[number],
    w: (typeof windows)[number],
    values: Readonly<Record<string, string>>,
    agreed?: ReturnType<typeof pricedInside>,
  ) => {
    const clipped = (spans: readonly Span[], from: number, to: number) =>
      spans.flatMap((s) => {
        const span = {
          start: Math.max(s.start, from),
          end: Math.min(s.end, to),
        };
        return span.start < span.end ? [span] : [];
      });
    const most = union([
      ...clipped(band.active, anchor, asOf),
      ...clipped(band.eligible, asOf, through),
    ]);
    const c = declared;
    const segments = timeOf(w, most);
    // Every place a way of the search gets to, and what it cost until there.
    const ways: { readonly pos: Fraction; readonly price: Fraction }[] = [];
    const cover = continuousCover(
      segments,
      continuousMonths(term!, w.next, most),
      c,
      values,
      { remaining: 100000 },
      (pos, price) => ways.push({ pos, price }),
    );
    // The furthest time that costs less than the whole: any time after it
    // costs as much.
    const last = agreed
      ? agreed.lastBelow(most)
      : ways.reduce(
          (far, way) =>
            way.price.compare(cover.price) < 0 ? far.max(way.pos) : far,
          zero,
        );
    const now = integer(covered(most, anchor, asOf));
    return {
      reached: now.compare(last) > 0,
      /** The search itself, when the time to come is what is charged. */
      cover: !agreed && sameSpans(most, band.active) ? cover : null,
      since: () => {
        // The moment that much time had been charged.
        let left = Number(last.n / last.d);
        for (const span of most) {
          if (left <= span.end - span.start)
            return iso(Math.max(span.start + left, periodStart));
          left -= span.end - span.start;
        }
        return iso(periodStart);
      },
    };
  };
  /**
   * PRICE-KIND-1: a window in which another agreed price counts from some
   * moment. It stays one stretch. What it comes to is what it came to until
   * then, and for the time since: all of its time at the new prices less the
   * time before at those same prices, never less than nothing. When no new
   * price is higher it never comes to more than without the change.
   */
  function pricedInside(
    declared: TimeComponent,
    w: (typeof windows)[number],
    own: readonly Span[],
    since: readonly number[],
  ) {
    const prices = [pricesOf(w.start), ...since].map((opening) => {
      const values = selectedValues(terms(opening));
      const c = offered(declared, values);
      const known = new Map<string, ReturnType<typeof whole>>();
      const whole = (spans: readonly Span[]) => {
        const segments = timeOf(w, spans);
        const lengths = lengthsOf(w, spans);
        const floor =
          segments.length && c.minimumScope === 'perPricingWindow'
            ? floorOf(w, c, values, { remaining: 100000 })
            : zero;
        const cover = segments.length
          ? priceCover(segments, lengths, c, values, { remaining: 100000 })
          : null;
        const cap = capValue(c, values);
        const price = (cover?.price ?? zero).max(floor);
        const gross = cap ? price.min(cap) : price;
        return {
          segments,
          lengths,
          cover,
          gross,
          net: gross.times(kept(c, values)),
        };
      };
      return {
        opening,
        values,
        c,
        /** All of `spans` before a moment, at these prices alone. */
        cost(spans: readonly Span[], until = Infinity) {
          // All of the time: a pause can leave its end and change what is in it.
          const key = `${String(until)}:${spans.map((s) => `${String(s.start)}-${String(s.end)}`).join()}`;
          let found = known.get(key);
          if (!found) {
            found = whole(
              spans.flatMap((s) =>
                s.start < until ? [{ ...s, end: Math.min(s.end, until) }] : [],
              ),
            );
            known.set(key, found);
          }
          return found;
        },
      };
    });
    /** Whether no price of the k-th set is higher than the one before it. */
    const lower = prices.map((now, k) => {
      const was = prices[k - 1];
      if (!was) return false;
      const at = (slot: string | undefined, of: typeof now) =>
        slot === undefined || of.values[slot] === undefined
          ? null
          : decimal(of.values[slot]);
      const upTo = (slot: string | undefined) => {
        const [a, b] = [at(slot, was), at(slot, now)];
        return a === null || (b !== null && b.compare(a) <= 0);
      };
      const [cap, before] = [
        capValue(now.c, now.values),
        capValue(was.c, was.values),
      ];
      return (
        Object.values(declared.rates).every(upTo) &&
        upTo(declared.minimumMoney) &&
        (!before || (cap !== null && cap.compare(before) <= 0)) &&
        kept(now.c, now.values).compare(kept(was.c, was.values)) <= 0
      );
    });
    interface Comes {
      readonly gross: Fraction;
      readonly net: Fraction;
      readonly held?: true;
    }
    const comesTo = (
      spans: readonly Span[],
      k = prices.length - 1,
      until = Infinity,
    ): Comes => {
      const all = prices[k]!.cost(spans, until);
      if (!k) return all;
      const at = since[k - 1]!;
      const before = comesTo(spans, k - 1, at),
        then = prices[k]!.cost(spans, at);
      const now: Comes = {
        gross: before.gross.plus(all.gross.minus(then.gross).max(zero)),
        net: before.net.plus(all.net.minus(then.net).max(zero)),
      };
      if (!lower[k]) return now;
      const without = comesTo(spans, k - 1, until);
      return without.net.compare(now.net) < 0
        ? { gross: without.gross, net: without.net, held: true }
        : now;
    };
    /** Up to which time charged the first k sets come to less than `level`. */
    const lastBelow = (
      spans: readonly Span[],
      level: Fraction,
      k = prices.length - 1,
    ): Fraction => {
      const alone = (most: Fraction) => {
        const { segments, lengths } = prices[k]!.cost(spans);
        let far = zero;
        continuousCover(
          segments,
          lengths as MonthDays & object,
          prices[k]!.c,
          prices[k]!.values,
          { remaining: 100000 },
          (pos, price) => {
            if (price.compare(most) < 0) far = far.max(pos);
          },
        );
        return far;
      };
      if (!k) return alone(level);
      const at = since[k - 1]!;
      const before = comesTo(spans, k - 1, at).net;
      const then = integer(covered(spans, anchor, at));
      if (before.compare(level) >= 0)
        return lastBelow(spans, level, k - 1).min(then);
      const further = then.max(
        alone(level.minus(before).plus(prices[k]!.cost(spans, at).net)),
      );
      return lower[k] ? further.max(lastBelow(spans, level, k - 1)) : further;
    };
    const last = prices.at(-1)!,
      from = since.at(-1)!;
    const comes = comesTo(own);
    return {
      opening: last.opening,
      values: last.values,
      c: last.c,
      ...last.cost(own),
      comes,
      /** What was earned at which prices, for a percentage of it. */
      parts: prices.map(({ opening }, k): PricedPart => {
        const until = comesTo(own, k, since[k]);
        const before = k
          ? comesTo(own, k - 1, since[k - 1])
          : { gross: zero, net: zero };
        return {
          opening,
          gross: until.gross.minus(before.gross),
          net: until.net.minus(before.net),
        };
      }),
      lastBelow: (spans: readonly Span[]) =>
        lastBelow(spans, comesTo(spans).net),
      said: {
        since: iso(from),
        beforeCents: String(last.cost(own, from).net.cents()),
        chargedCents: String(comesTo(own, prices.length - 2, from).net.cents()),
        comesToCents: String(comes.net.cents()),
        ...(comes.held && { held: true as const }),
      },
      trace: prices.map(({ opening, cost }, k) => ({
        since: iso(opening),
        rateVersion: terms(opening).table.version,
        comesTo: comesTo(own, k, since[k]).net.toString(),
        all: cost(own, since[k]).net.toString(),
        ...(k && { before: cost(own, since[k - 1]).net.toString() }),
      })),
    };
  }
  /** The started days of a window, by the blocks that charged them. */
  const sharedDays = (
    w: PricedWindow,
    c: TimeComponent,
    own: readonly Span[],
    segments: ReturnType<typeof timeOf>,
    blocks: readonly CoverBlock[],
    values: Readonly<Record<string, string>>,
  ) => {
    const { rating, day, next } = daysOf(w, own);
    const date = (index: number) =>
      iso(rating.wallAnchor + index * 86_400_000).slice(0, 10);
    const charged: number[] = [];
    for (let i = day; i < next; i++)
      if (covered(own, rating.day(i), rating.day(i + 1))) charged.push(i);
    return {
      from: date(charged[0]!),
      to: date(charged.at(-1)!),
      days: Number(daysIn(segments).ceil().n),
      begins: [
        iso(rating.day(charged[0]!)),
        iso(rating.day(charged.at(-1)!)),
      ] as const,
      blocks: blocks.map(({ period, covered: part, size, shared }) => ({
        period,
        rate: values[c.rates[period]!]!,
        days: Number(part.times(size).ceil().n),
        of: Number(size.n),
        ...(!shared && { whole: true as const }),
      })),
    };
  };
  /** What one unit of a band had come to when the time had run only through an
   * earlier instant, rated as the bill of that instant rated it: with the
   * prices a set offers (PRICE-KIND-1), and with those agreed inside a window
   * before that instant and no later ones. */
  const unitThrough = (
    declared: TimeComponent,
    active: readonly Span[],
    end: number,
  ): UnitComes => {
    const until = active.flatMap((s) =>
      s.start < end ? [{ start: s.start, end: Math.min(s.end, end) }] : [],
    );
    let total = zero,
      net = zero,
      first: { floor: Fraction; keep: Fraction; opening: number } | null = null;
    const parts: PricedPart[] = [];
    if (!until.length) return { total, net, parts };
    const spent = { remaining: 100000 };
    for (const w of windowsThrough(end)) {
      const segments = timeOf(w, until);
      if (!segments.length) continue;
      const since = changes.filter((at) => w.start < at && at < w.end);
      const agreed = since.length
        ? pricedInside(declared, w, until, since)
        : undefined;
      const values = agreed?.values ?? selectedValues(windowTerms(w.start));
      const c = offered(declared, values);
      const cap = capValue(c, values);
      const keep = kept(c, values);
      const floor: Fraction =
        c.minimumScope === 'perEnrollment' && first
          ? zero
          : floorOf(w, c, values, spent);
      first ??= {
        floor: cap ? floor.min(cap) : floor,
        keep,
        opening: pricesOf(w.start),
      };
      let comes: { readonly gross: Fraction; readonly net: Fraction };
      if (agreed) comes = agreed.comes;
      else {
        const { price } = priceCover(
          segments,
          lengthsOf(w, until),
          c,
          values,
          spent,
        );
        const gross =
          c.minimumScope === 'perPricingWindow' ? price.max(floor) : price;
        const capped = cap ? gross.min(cap) : gross;
        comes = { gross: capped, net: capped.times(keep) };
      }
      total = total.plus(comes.gross);
      net = net.plus(comes.net);
      if (changes.length)
        parts.push(
          ...(agreed?.parts ?? [
            { opening: changedBy(w.start) ?? first.opening, ...comes },
          ]),
        );
    }
    if (declared.minimumScope === 'perEnrollment' && first) {
      const least = net.max(first.floor.times(first.keep));
      total = total.max(first.floor);
      if (parts[0] && least.compare(net) > 0)
        parts.push({
          opening: parts[0].opening,
          gross: total.minus(sumOf(parts, 'gross')),
          net: least.minus(net),
        });
      net = least;
    }
    return { total, net, parts };
  };
  /**
   * Units added inside a pricing window that has begun would be charged as if
   * they had been there since it began. That is right only where a day costs the
   * same whatever came before it: one rate, no most and no least amount, and
   * the block the first units paid for has ended. Asked of every set of prices
   * that counts in that window, also of one agreed after the units were added.
   */
  const mayAddUnits = (
    declared: TimeComponent,
    active: readonly Span[],
    from: number,
    through: number,
  ): boolean => {
    const running = windowsThrough(through).filter(
      (w) =>
        w.start < from &&
        (term !== null || from < w.fullEnd) &&
        active.some((s) => s.start < from && s.end > w.start),
    );
    if (!running.length) return true;
    if (declared.cap || declared.minimumMoney || declared.minimumDuration)
      return false;
    const sets = running.flatMap((w) => [
      pricesOf(w.start),
      ...changes.filter((at) => w.start < at && at < w.end),
    ]);
    if (
      sets.some(
        (at) =>
          Object.keys(offered(declared, selectedValues(terms(at))).rates)
            .length > 1,
      )
    )
      return false;
    const next = union([...active, { start: from, end: from + 1 }]);
    return (
      unitThrough(declared, next, from + 1).total.compare(
        unitThrough(declared, active, from).total,
      ) > 0
    );
  };
  const waiting: string[] = [];
  // A rule billed by its reached price is asked at every moment of a period:
  // its reasons, two more searches, are worked out only for a real charge.
  const spare = hasBillingPriceReached(plan);
  for (const declared of advanceOnly
    ? advanceTime
    : components.filter((c) => c.kind === 'time')) {
    const c = declared;
    if (e.basis === 'usageOnly')
      throw new Error('Time component requires service intervals');
    const inAdvance = isAdvanceTime(c) && advancedThrough > anchor;
    // One commercial quantity carries the agreed floor; several bands would
    // need the agreed quantity of each.
    if (isAdvanceTime(c) && coverage.bands.length !== 1)
      throw new Error('Advance time requires one commercial quantity');
    // Given back at the end, nothing of it is kept.
    const without = !inAdvance ? off : used ? [] : notAhead(c);
    // Cut short by a cancelling, its line ends where its time does.
    const timeThrough = inAdvance
      ? Math.max(
          through,
          ...exclude([{ start: anchor, end: advancedThrough }], without).map(
            (s) => s.end,
          ),
        )
      : through;
    const timeWindows =
      timeThrough > through ? windowsThrough(timeThrough) : windows;
    for (const band of coverage.bands) {
      const active = used
        ? used.get(band.id)!
        : inAdvance
          ? exclude(
              union([...band.active, { start: anchor, end: advancedThrough }]),
              without,
            )
          : band.active;
      timeRated = true;
      billedTime.push(...active);
      rentOf.set(band.id, active);
      // Gross and net run side by side: the net discounts each window's
      // capped amount at that window's rate, and the enrollment floor at the
      // first positive window's rate (B13: after the minimum and the cap).
      let total = zero,
        totalNet = zero,
        enrollmentFloor: Fraction | null = null,
        floorKept = one,
        opening: number | null = null;
      const trace = [];
      let reach: ReturnType<typeof reachOf> | null = null;
      let lastPriced: number | null = null;
      const parts: PricedPart[] = [];
      let explain: (() => RatedWindow) | null = null;
      const shares: RatedShare[] = [];
      let sharedCents = 0n;
      for (const w of timeWindows) {
        const own = active;
        const segments = timeOf(w, own);
        if (!segments.length) continue;
        const since = changes.filter((at) => w.start < at && at < w.end);
        const agreed = since.length
          ? pricedInside(declared, w, own, since)
          : undefined;
        const chosen = windowTerms(w.start);
        const t = chosen.table,
          values = agreed?.values ?? selectedValues(chosen),
          c = offered(declared, values);
        lastPriced = agreed?.opening ?? pricesOf(w.start);
        const lengths = lengthsOf(w, own);
        if (ahead) {
          reach = reachOf(c, band, w, values, agreed);
          if (!reach.reached) break;
        }
        const cover =
          reach?.cover ??
          agreed?.cover ??
          priceCover(segments, lengths, c, values, budget);
        if (explained && choosesRates(declared)) {
          const why = () => ({
            ...ratedWindow(
              c,
              band,
              segments,
              w.start < periodStart && periodStart < w.end
                ? timeOf(
                    w,
                    own
                      .filter((span) => span.start < periodStart)
                      .map((span) => ({
                        ...span,
                        end: Math.min(span.end, periodStart),
                      })),
                  )
                : [],
              w.monthDays,
              lengths,
              values,
              cover,
            ),
            ...(countedFrom && { from: countedFrom }),
            ...(agreed && {
              cents: agreed.said.comesToCents,
              agreed: agreed.said,
            }),
          });
          if (spare) explain = why;
          else ratedWindows.push(why());
        }
        const cap = capValue(c, values);
        const floor: Fraction =
          c.minimumScope === 'perEnrollment' && enrollmentFloor !== null
            ? zero
            : floorOf(w, c, values, budget);
        const keep = kept(c, values);
        if (enrollmentFloor === null) {
          enrollmentFloor = cap ? floor.min(cap) : floor;
          floorKept = keep;
          opening = pricesOf(w.start);
        }
        const gross =
          c.minimumScope === 'perPricingWindow'
            ? cover.price.max(floor)
            : cover.price;
        const net = agreed?.comes.gross ?? (cap ? gross.min(cap) : gross);
        const discounted = agreed?.comes.net ?? net.times(keep);
        total = total.plus(net);
        totalNet = totalNet.plus(discounted);
        if (changes.length)
          parts.push(
            ...(agreed?.parts ?? [
              {
                opening: changedBy(w.start) ?? opening!,
                gross: net,
                net: discounted,
              },
            ]),
          );
        if (explained && countsDays(declared)) {
          // Each is what it adds to the line, which is rounded once, so the
          // months of a bill add up to that bill.
          const until = total.times(band.quantity).cents();
          shares.push({
            ...sharedDays(w, c, own, segments, cover.blocks, values),
            componentId: c.id,
            occurrence: occurrenceId('time', band.id),
            quantity: band.quantity.toString(),
            cents: String(until - sharedCents),
            ...(agreed && { since: agreed.said.since }),
          });
          sharedCents = until;
        }
        const blockKey = occurrenceId(c.id, iso(w.start));
        const grants = winning.get(blockKey) ?? [];
        grants.push({ quantity: band.quantity, blocks: cover.blocks });
        winning.set(blockKey, grants);
        trace.push({
          start: iso(w.start),
          end: iso(w.end),
          windowEnd: iso(w.fullEnd),
          rateVersion: t.version,
          ...(chosen.fill && { filledFrom: chosen.fill.table.version }),
          ...(agreed && { agreed: agreed.trace }),
          raw: cover.price.toString(),
          floor: floor.toString(),
          cap: cap?.toString() ?? null,
          capped: net.toString(),
          ...(c.discount?.kind === 'percent' && {
            discountRate: values[c.discount.rate],
          }),
          quantity: band.quantity.toString(),
          blocks: cover.blocks.map((b) => ({
            period: b.period,
            price: b.price.toString(),
            covered: b.covered.toString(),
          })),
        });
      }
      if (ahead && !reach) throw new PriceNotReached(null);
      if (reach && !reach.reached) {
        waiting.push(reach.since());
        continue;
      }
      if (c.minimumScope === 'perEnrollment' && enrollmentFloor) {
        total = total.max(enrollmentFloor);
        const least = totalNet.max(enrollmentFloor.times(floorKept));
        // The least amount is a term of the opening, whatever was agreed since.
        if (parts[0] && least.compare(totalNet) > 0)
          parts.push({
            opening: parts[0].opening,
            gross: total.minus(sumOf(parts, 'gross')),
            net: least.minus(totalNet),
          });
        totalNet = least;
      }
      // The least amount is for all of it, so it is said of the last one.
      const least = total.times(band.quantity).cents();
      const lastShare = shares.pop();
      if (lastShare)
        ratedShares.push(
          ...shares,
          least > sharedCents
            ? { ...lastShare, least: String(least) }
            : lastShare,
        );
      const occurrence = occurrenceId('time', band.id);
      const stretches = stretchesOf(
        c.id,
        occurrence,
        band.quantity,
        timeThrough,
        { now: e.bands.find((b) => b.id === band.id)!.quantity },
      );
      let charged = total.times(band.quantity),
        chargedNet = totalNet.times(band.quantity),
        chargedParts: PricedPart[] = parts.map((part) => ({
          opening: part.opening,
          gross: part.gross.times(band.quantity),
          net: part.net.times(band.quantity),
        }));
      if (stretches) {
        // Each stretch costs what it added to the running total of one unit,
        // times the quantity it was invoiced for, or the present one.
        charged = chargedNet = zero;
        chargedParts = [];
        let before: UnitComes = { total: zero, net: zero, parts: [] },
          from = anchor,
          last: { quantity: Fraction; said: string; end: number } | null = null;
        for (const { end, quantity, said } of stretches) {
          const until =
            end === timeThrough
              ? { total, net: totalNet, parts }
              : unitThrough(c, active, end);
          // Finished days that cost nothing were never invoiced, so nothing
          // says how many units they had, and nothing hangs on it.
          if (end < timeThrough && until.total.compare(before.total) === 0) {
            from = end;
            continue;
          }
          if (
            last &&
            quantity.compare(last.quantity) > 0 &&
            !mayAddUnits(c, active, from, timeThrough)
          )
            throw quantityAdded(e.zone, iso(last.end), last.said, said);
          last = { quantity, said, end };
          from = end;
          charged = charged.plus(
            until.total.minus(before.total).times(quantity),
          );
          chargedNet = chargedNet.plus(
            until.net.minus(before.net).times(quantity),
          );
          // What the stretch added at each of the prices, for a percentage.
          chargedParts = addParts(
            chargedParts,
            until.parts,
            before.parts,
            quantity,
          );
          before = until;
        }
      }
      line(
        c,
        occurrence,
        periodStart,
        timeThrough,
        charged,
        stretches
          ? [
              ...trace,
              {
                quantities: stretches.map(({ end, quantity }) => ({
                  until: iso(end),
                  quantity: quantity.toString(),
                })),
              },
            ]
          : trace,
        {
          opening: opening ?? anchor,
          pricedLast: lastPriced ?? opening ?? anchor,
          ...(c.discount && { net: chargedNet }),
          ...(new Set(chargedParts.map((part) => part.opening)).size > 1 && {
            parts: chargedParts,
          }),
        },
      );
      // Only a bill that charges something says which prices and since when.
      if (explain && lines.at(-1)!.differenceCents !== '0')
        ratedWindows.push({
          ...explain(),
          ...(reach && {
            reached: {
              start: iso(periodStart),
              end: iso(through),
              since: reach.since(),
            },
          }),
        });
    }
  }
  if (waiting.length) throw new PriceNotReached(waiting.sort().at(-1)!);
  // FEE-AT-28-1: what is charged once at the start is owed from then on; the
  // review alone says on which bill it stands.
  const cycles = withTime
    ? [
        {
          start: anchor,
          end: through,
          fullStart: anchor,
          fullEnd: through,
          closed: true,
        },
      ]
    : occurrences(calendar, plan.schedule, through, serviceEnd);
  // Readings are attributed by possession: each use leg minus pauses, never
  // a held interval after the last return (nothing is used while held), kept
  // apart where legs adjoin. A usage-only service is one leg.
  const possession: Span[] = [];
  const bounds = {
    pickup: Number.POSITIVE_INFINITY,
    lastReturn: Number.NEGATIVE_INFINITY,
    junctions: new Set<number>(),
  };
  if (e.meterReadings) {
    // One cumulative counter against a per-unit allowance (design read
    // finding 4): several units refuse until an owner rules per-unit hours.
    if (coverage.bands.some((b) => b.quantity.compare(one) !== 0))
      throw new Error('Billing meter readings require one commercial unit');
    const legs: { bandId?: string; span: Span }[] =
      e.basis === 'usageOnly'
        ? [{ span: { start: anchor, end: through } }]
        : e.bands.flatMap((b) =>
            b.intervals
              .filter((s) => s.id !== committedIntervalId(b.id))
              .map((s) => ({
                bandId: b.id,
                span: {
                  start: Math.max(instant(s.start), anchor),
                  end: Math.min(s.end ? instant(s.end) : through, through),
                },
              })),
          );
    // The raw bounds, before the review clip and the pauses (build review
    // finding 1): an open leg has not been returned.
    const raw =
      e.basis === 'usageOnly'
        ? [{ start: anchor, end: serviceEnd ?? Number.POSITIVE_INFINITY }]
        : e.bands.flatMap((b) =>
            b.intervals
              .filter((s) => s.id !== committedIntervalId(b.id))
              .map((s) => ({
                start: instant(s.start),
                end: s.end ? instant(s.end) : Number.POSITIVE_INFINITY,
              })),
          );
    for (const r of raw) {
      bounds.pickup = Math.min(bounds.pickup, r.start);
      bounds.lastReturn = Math.max(bounds.lastReturn, r.end);
      if (raw.some((o) => o.start === r.end)) bounds.junctions.add(r.end);
    }
    for (const { bandId, span } of legs)
      possession.push(
        ...exclude(
          [span].filter((s) => s.end > s.start),
          union(
            e.pauses
              .filter((p) => !bandId || !p.bandId || p.bandId === bandId)
              .map((p) => ({
                start: instant(p.start),
                end: p.end ? instant(p.end) : through,
              })),
          ),
        ),
      );
  }
  const pendingReadings: { componentId: string; start: string; end: string }[] =
    [];
  // Advance horizon (B2): the agreed interval is billed whole for each opened
  // cycle, never clipped to the review instant, together with any actual use
  // through it (an overrun past the agreed end is billed on top). An early
  // end never reduces an opened cycle (keepPaidPeriod).
  for (const c of advanceOnly ? advance : components) {
    if (c.kind === 'fixed') {
      const fee = c.occurrence;
      // A per-quantity fee multiplies by the service's one commercial
      // quantity (seats, desks, units from the source). Several quantity
      // bands would need a quantity per instant, so they refuse.
      if (c.perQuantity && coverage.bands.length !== 1)
        throw new Error('A per-quantity fee requires one commercial quantity');
      const quantity = c.perQuantity ? coverage.bands[0]!.quantity : one;
      // An occurrence invoiced already keeps the quantity it was invoiced for.
      const perOccurrence = (occurrence: string) => {
        if (!c.perQuantity) return { units: quantity, said: {} };
        const units = quantityOf(c.id, occurrence, quantity);
        return { units, said: { quantity: units.toString() } };
      };
      if (fee.kind === 'oneOff') {
        const period = fee.at === 'serviceStart' ? cycles[0] : cycles.at(-1);
        if (!period || (fee.at === 'serviceEnd' && through !== serviceEnd))
          continue;
        const at = fee.at === 'serviceEnd' ? through : anchor;
        const t = terms(at).table;
        const { units, said } = perOccurrence(occurrenceId(fee.at));
        line(
          c,
          occurrenceId(fee.at),
          period.start,
          period.end,
          decimal(t.values[c.amount]!).times(units),
          [
            {
              rateVersion: t.version,
              at: fee.at,
              rate: t.values[c.amount],
              ...said,
            },
          ],
          { opening: at, table: t },
        );
        continue;
      }
      if (isAdvanceFee(c)) {
        // A binding minimum term adds [service end, term end): cycles that
        // open only because of it are rated on the term alone, never on the
        // agreed interval past the service end.
        const { owed, binding } = owedAdvanceOccurrences(
          calendar,
          fee.cadence,
          c.minimumTerm,
          asOf,
          serviceEnd,
        );
        // A fee term binds beside the committed interval too: a cycle that
        // opens after the return but before the held end still owes the term.
        const held = binding ? [binding] : [];
        const agreed = exclude(
          advanceCoverage,
          meanwhile(
            c,
            owed.filter((o) => !o.term),
          ),
        );
        const opened = binding ? union([...agreed, binding]) : agreed;
        const afterReturn = binding
          ? union([...committed, binding])
          : committed;
        for (const o of owed) {
          const ms = covered(
            o.term ? held : o.start >= committedFrom ? afterReturn : opened,
            o.start,
            o.fullEnd,
          );
          const fraction = prorate(ms, o, fee.feeProration),
            t = terms(o.start).table;
          const { units, said } = perOccurrence(
            occurrenceId('fee', iso(o.fullStart)),
          );
          line(
            c,
            occurrenceId('fee', iso(o.fullStart)),
            o.start,
            // A loss ends the period of the line too: nothing of it is ahead.
            o.term || e.noMinimum
              ? o.end
              : off.length
                ? Math.max(o.start, ...inside(opened, o).map((x) => x.end))
                : o.fullEnd,
            decimal(t.values[c.amount]!).times(fraction).times(units),
            [
              {
                timing: 'advance',
                rateVersion: t.version,
                rate: t.values[c.amount],
                eligibleMs: ms,
                basisMs: o.fullEnd - o.fullStart,
                fraction: fraction.toString(),
                ...said,
                ...ending,
                ...(binding && { minimumTermEnd: iso(binding.end) }),
              },
            ],
            { opening: o.start, table: t },
          );
        }
        continue;
      }
      // In arrears a binding term is due in the review that reaches the
      // service end: the cycles to the term end are rated on actual coverage
      // united with [service end, term end), each under its natural identity.
      const binding =
        through === serviceEnd
          ? bindingTerm(calendar, c.minimumTerm, serviceEnd, through)
          : null;
      const actual =
        fee.fixedFeeDuringPause === 'suspend'
          ? coverage.active
          : coverage.eligible;
      for (const o of binding
        ? occurrences(calendar, fee.cadence, binding.end, null)
        : occurrences(calendar, fee.cadence, through, serviceEnd).filter(
            (o) => o.closed,
          )) {
        const ms = covered(
          binding ? union([...actual, binding]) : actual,
          o.start,
          o.end,
        );
        const fraction = prorate(ms, o, fee.feeProration),
          t = terms(o.start).table;
        const { units, said } = perOccurrence(
          occurrenceId('fee', iso(o.fullStart)),
        );
        line(
          c,
          occurrenceId('fee', iso(o.fullStart)),
          o.start,
          o.end,
          decimal(t.values[c.amount]!).times(fraction).times(units),
          [
            {
              rateVersion: t.version,
              rate: t.values[c.amount],
              eligibleMs: ms,
              basisMs: o.fullEnd - o.fullStart,
              fraction: fraction.toString(),
              ...said,
              ...ending,
              ...(binding && { minimumTermEnd: iso(binding.end) }),
            },
          ],
          { opening: o.start, table: t },
        );
      }
    } else if (c.kind === 'meter') {
      const basis = c.allowanceBasis;
      const charged = timeRated ? union(billedTime) : coverage.active;
      // By the calendar each unit has days of its own, and so its own edges.
      const units = new Map(
        byMonth && basis.kind !== 'perCycle'
          ? coverage.bands.map((b) => [
              b.id,
              meterWindows(rentOf.get(b.id) ?? b.active),
            ])
          : [],
      );
      if (units.size > 1 && e.meterReadings)
        throw new Error('Billing meter readings require one commercial unit');
      const periods =
        basis.kind === 'perCycle'
          ? cycles.map((o) => ({ ...o, window: null }))
          : units.size
            ? windows.flatMap((w) => {
                const own = [...units.values()].flatMap((all) =>
                  all.filter((o) => o.window === w),
                );
                return own.length
                  ? [
                      {
                        ...own[0]!,
                        start: Math.min(...own.map((o) => o.start)),
                        end: Math.max(...own.map((o) => o.end)),
                        fullEnd: Math.max(...own.map((o) => o.fullEnd)),
                        closed: own.every((o) => o.closed),
                      },
                    ]
                  : [];
              })
            : meterWindows(charged);
      // A declared stream with no reading yet pends; it never rates as zero
      // use on the usage-entry path (build review finding 2).
      const points =
        e.meterReadings &&
        readingSegments(readingStreams.get(c.streamId) ?? [], asOf);
      const events = e.usage
        .filter((u) => u.streamId === c.streamId)
        .map((u) => {
          if (u.unit !== c.unit) throw new Error('Incompatible meter unit');
          const at = instant(u.at);
          const matching = coverage.bands.filter((b) =>
            b.eligible.some((s) => s.start <= at && at < s.end),
          );
          if (
            !u.bandId &&
            matching.length > 1 &&
            matching.some((b) =>
              b.active.some((s) => s.start <= at && at < s.end),
            ) &&
            matching.some(
              (b) => !b.active.some((s) => s.start <= at && at < s.end),
            )
          )
            throw new Error('Ambiguous meter pause allocation');
          const active = u.bandId
            ? coverage.bands.find((b) => b.id === u.bandId)!.active
            : coverage.active;
          return {
            ...u,
            at,
            unit: u.bandId ?? matching[0]?.id,
            active: active.some((s) => s.start <= at && at < s.end),
          };
        });
      for (const o of periods.filter((o) => o.closed)) {
        // Readings: the period's use, or pending until a boundary reading
        // exists (no line; the review lists it and bills everything else).
        const read =
          points && periodUsage(points, possession, bounds, o.start, o.end);
        if (read === null) {
          pendingReadings.push({
            componentId: c.id,
            start: iso(o.start),
            end: iso(o.end),
          });
          continue;
        }
        // The prices, and the rent that grants an allowance, are the window's.
        const opened = o.window ?? o;
        const t = (basis.kind === 'perCycle' ? terms : windowTerms)(
          opened.start,
        ).table;
        // Beside readings, the allowance accrues with billed time over the
        // whole period (ruling 2026-11-28): a cycle clipped at the return
        // keeps the floor billed past it, and held time earns its hours. The
        // usage-entry path keeps actual coverage, byte for byte (finding 5).
        const fraction = o.window?.month
          ? // By the days of the month, as its rent.
            monthShare(
              timeOf(o.window, timeRated && points ? charged : coverage.active),
              o.window.monthDays,
              c.allowanceProration,
            )
          : prorate(
              timeRated && points
                ? covered(union(billedTime), o.start, o.fullEnd)
                : covered(coverage.active, o.start, o.end),
              o,
              c.allowanceProration,
            );
        let allowance = zero;
        if (basis.kind === 'perBilledPeriod') {
          for (const { quantity, blocks } of winning.get(
            occurrenceId(basis.timeComponent, iso(opened.start)),
          ) ?? [])
            for (const b of blocks)
              allowance = allowance.plus(
                decimal(t.values[basis.quantities[b.period]!]!)
                  .times(quantity)
                  .times(c.allowanceProration === 'none' ? one : b.covered),
              );
        } else allowance = decimal(t.values[basis.quantity]!).times(fraction);
        const used = events.filter((u) => {
          const all = u.unit === undefined ? undefined : units.get(u.unit);
          const own = all ? all.find(({ window }) => window === o.window) : o;
          return u.active && !!own && own.start <= u.at && u.at < own.end;
        });
        let usage =
          read ?? used.reduce((v, u) => v.plus(decimal(u.quantity)), zero);
        if (e.periodMeter) {
          if (
            iso(o.start) !== e.periodMeter.opening.at ||
            iso(o.end) !== e.periodMeter.closing.at
          )
            throw new Error('Billing requires readings for every meter cycle');
          usage = decimal(e.periodMeter.closing.reading).minus(
            decimal(e.periodMeter.opening.reading),
          );
          if (usage.n < 0n) throw new Error('Billing meter reading decreased');
        }
        const overage = usage.minus(allowance).max(zero),
          rate = decimal(t.values[c.overageRate]!);
        line(
          c,
          occurrenceId('meter', iso(o.fullStart)),
          o.start,
          o.end,
          overage.times(rate),
          [
            {
              rateVersion: t.version,
              basis: basis.kind,
              fraction: fraction.toString(),
              usage: usage.toString(),
              allowance: allowance.toString(),
              overage: overage.toString(),
              rate: rate.toString(),
            },
          ],
          { opening: opened.start, table: t },
        );
      }
    }
  }
  // Percentage components (the reserved row): each mirrors its base's lines,
  // rated after them on the base's exact gross or net, rounded once. Its
  // rate is read at the base line's opening (for time, the first positive
  // pricing window, as for the enrollment minimum).
  for (const c of components) {
    if (c.kind !== 'percentage') continue;
    for (const base of rated.filter(
      (r) => r.componentId === c.base.componentId,
    )) {
      const t = terms(base.opening).table;
      const on = c.base.stage === 'gross' ? base.gross : base.net;
      // PRICE-KIND-1: each part of time at the rate that counted for it.
      const parts = base.parts?.map((part) => {
        const { version, values } = terms(part.opening).table;
        return {
          since: iso(part.opening),
          rateVersion: version,
          rate: values[c.rate]!,
          of: part[c.base.stage === 'gross' ? 'gross' : 'net'],
        };
      });
      line(
        c,
        occurrenceId('pct', base.occurrence),
        base.start,
        base.end,
        parts
          ? parts.reduce(
              (sum, { of, rate }) =>
                sum.plus(of.times(decimal(rate).over(hundred))),
              zero,
            )
          : on.times(decimal(t.values[c.rate]!).over(hundred)),
        [
          {
            rateVersion: t.version,
            rate: t.values[c.rate],
            base: c.base.componentId,
            stage: c.base.stage,
            baseExact: on.toString(),
            ...(parts && {
              parts: parts.map(({ of, ...part }) => ({
                ...part,
                baseExact: of.toString(),
                baseCents: String(of.cents()),
              })),
            }),
          },
        ],
        {
          opening: base.opening,
          ...(base.parts && { pricedLast: base.parts.at(-1)!.opening }),
          table: t,
        },
      );
    }
  }
  // Fix round 2 R3: charges already issued were rated over occurrences these
  // terms no longer give (a fee keyed by its cycle start after the record's
  // start moved, or another quantity band). Refused by name, never unnamed.
  // PAUSE-RENT-1: hours billed before a pause was entered find no line while
  // the pause has no readings, so those are asked for first.
  const unread = allocations.size
    ? unreadPauseEdges(plan, e, pendingReadings)
    : [];
  if (unread.length) throw pauseNeedsReadings(e.zone, unread);
  if (allocations.size) throw issuedChargesUnmatched(e.zone);
  const result = {
    algorithm,
    planDigest,
    lines,
    ...(e.meterReadings && { pendingReadings }),
    coverage: coverage.bands.map((b) => ({
      band: b.id,
      active: b.active,
      excludedPauses: b.pauses,
    })),
    calendar: {
      zone: e.zone,
      zoneData: pinned?.zoneData ?? process.versions.tz!,
      boundaries: calendar.boundaries,
      ...(term && {
        pricing: term.boundaries,
      }),
      ...(byMonth && {
        pricing:
          pinned?.pricing ??
          [...counted.entries()]
            .sort(([a], [b]) => a - b)
            .flatMap(([, days]) => days.boundaries),
      }),
    },
    terms: [...termPins.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, pin]) => pin),
  };
  return {
    ...result,
    inputs: { plan, evidence: e },
    inputDigest: digest({ plan, evidence: e }),
    resultDigest: digest(result),
    ...(ratedWindows.length && { timeWindows: ratedWindows }),
    ...(ratedShares.length && { timeShares: ratedShares }),
    ...(keptAhead.length && {
      keptAhead: union(keptAhead).map((s) => ({
        start: iso(s.start),
        end: iso(s.end),
      })),
    }),
    ...(thing && { priceSources: sources }),
    ...(pricedAt !== null && { pricedAt: iso(pricedAt) }),
  };
}
/** The started days of a calendar month as a part of it. */
function monthShare(
  segments: ReturnType<typeof timeline>,
  monthDays: number,
  policy: 'none' | 'activeCoverage',
) {
  if (policy === 'none') return segments.length ? one : zero;
  return daysIn(segments).ceil().over(integer(monthDays));
}
function prorate(ms: number, o: Occurrence, policy: 'none' | 'activeCoverage') {
  return policy === 'none'
    ? ms > 0
      ? one
      : zero
    : integer(ms).over(integer(o.fullEnd - o.fullStart));
}
