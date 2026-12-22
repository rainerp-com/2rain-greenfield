import type { AuthoredBillingPlan } from '../../canonical-model/src/billing.js';
import {
  planPriceUnits,
  PRICE_UNIT_WORDS,
  pricePlan,
  priceRuleUnits,
  type PriceRuleChoice,
  type PriceUnit,
  type TimePriceUnit,
} from '../../customization/src/booked-record-draft.js';
import { timeChargeWords } from '../../customization/src/rate-price-words.js';
import {
  explainTimeLines,
  quoteBillingService,
} from '../../domain/src/billing/quote.js';
import { compileRatePlan } from '../../domain/src/billing/terms.js';

/**
 * RATE-CARD-1: what a set of time prices does, worked out by the billing
 * engine itself on one invented stretch of time: an example in words, and a
 * warning for a price that can never be the one charged. It reads and stores
 * nothing, and it refuses nothing.
 */
type Prices = Partial<Record<TimePriceUnit, string>>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A month of 31 days, the longest: a month price has its best chance. */
const ANCHOR = Date.parse('2025-01-01T00:00:00.000Z');
const LENGTH: Record<TimePriceUnit, number> = {
  hour: HOUR,
  day: DAY,
  week: 7 * DAY,
  fourWeek: 28 * DAY,
  month: 31 * DAY,
};
const NAMES: Record<TimePriceUnit, string> = {
  hour: 'hour',
  day: 'day',
  week: 'week',
  fourWeek: '4-week',
  month: 'month',
};

/** `milliseconds` of time under these prices, quoted by the engine. */
function rated(prices: Prices, milliseconds: number) {
  const [unit, ...also] = Object.keys(prices) as TimePriceUnit[];
  const plan = pricePlan({
    name: 'Example',
    unit: unit!,
    also,
    schedule: 'end',
    currency: 'CAD',
  });
  const compiled = compileRatePlan(plan);
  const slots = planPriceUnits(compiled.plan)!;
  const at = (offset: number) => new Date(ANCHOR + offset).toISOString();
  const quote = quoteBillingService(plan, {
    schemaVersion: 'northstar.billing-quote-evidence/v1',
    tenantId: '00000000-0000-4000-8000-000000000001',
    environmentId: '00000000-0000-4000-8000-000000000002',
    companyId: '00000000-0000-4000-8000-000000000003',
    serviceId: '00000000-0000-4000-8000-000000000004',
    sourceQueryId: 'example',
    sourceRevision: '1',
    cursor: '1',
    release: 'example',
    customerId: 'example',
    currency: 'CAD',
    serviceUnit: 'each',
    zone: 'UTC',
    anchor: at(0),
    periodStart: at(0),
    serviceEnd: at(milliseconds),
    asOf: at(milliseconds),
    basis: 'agreed',
    bands: [
      {
        id: 'example',
        quantity: '1',
        intervals: [
          {
            id: 'example',
            revision: '1',
            start: at(0),
            end: at(milliseconds),
          },
        ],
      },
    ],
    pauses: [],
    usage: [],
    tables: [
      {
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'example',
        planDigest: compiled.digest,
        currency: 'CAD',
        effectiveFrom: at(0),
        selector: { kind: 'base' },
        values: Object.fromEntries(
          slots.map(({ slot, unit }) => [slot, prices[unit as TimePriceUnit]!]),
        ),
        publishedAt: at(0),
      },
    ],
    assignments: [],
    allocations: [],
  });
  return { plan: compiled.plan, windows: explainTimeLines(quote) };
}

/** The first of a few ordinary lengths a longer price makes cheaper. */
function example(prices: Prices): string | null {
  for (const length of [21 * DAY, 5 * DAY, 6 * HOUR, 25 * DAY, 20 * HOUR]) {
    const { plan, windows } = rated(prices, length);
    if (
      windows.some(
        (w) => w.instead && BigInt(w.instead.cents) > BigInt(w.cents),
      )
    )
      return timeChargeWords(plan, windows, { before: '0', now: '0' });
  }
  return null;
}

const EXAMPLE_PRICES: Record<TimePriceUnit, string> = {
  hour: '25.00',
  day: '100.00',
  week: '400.00',
  fourWeek: '900.00',
  month: '1000.00',
};

/** For the rule's own preview, where no price exists yet. */
export function priceRuleExample(
  choice: Pick<PriceRuleChoice, 'unit' | 'also'>,
): readonly string[] {
  const units = priceRuleUnits(choice) as readonly TimePriceUnit[];
  if (units.length < 2) return [];
  const words = example(
    Object.fromEntries(units.map((unit) => [unit, EXAMPLE_PRICES[unit]])),
  );
  return words
    ? [
        `For example, with invented prices of ${units.map((unit) => `${EXAMPLE_PRICES[unit]} ${PRICE_UNIT_WORDS[unit]}`).join(', ')}. ${words}`,
      ]
    : [];
}

/** For the review of a set of prices: the warnings, then one example. */
export function rateSetNotes(
  plan: AuthoredBillingPlan,
  values: Readonly<Record<string, string>>,
): readonly string[] {
  const priced = planPriceUnits(plan);
  if (!priced || priced.length < 2) return [];
  const units = priced.map(
    ({ unit }) => unit as Exclude<PriceUnit, 'atStart' | 'atEnd'>,
  );
  const prices: Prices = Object.fromEntries(
    priced.map(({ slot, unit }) => [unit, values[slot]!]),
  );
  const cents = (set: Prices, length: number) =>
    rated(set, length).windows.reduce((sum, w) => sum + BigInt(w.cents), 0n);
  const notes: string[] = [];
  units.forEach((unit, k) => {
    const alone = cents({ [unit]: prices[unit]! }, LENGTH[unit]);
    const shorter = Object.fromEntries(
      units.slice(0, k).map((u) => [u, prices[u]!]),
    );
    const longer = Object.fromEntries(
      units.slice(k + 1).map((u) => [u, prices[u]!]),
    );
    if (k && cents(shorter, LENGTH[unit]) < alone)
      notes.push(
        `Check the ${NAMES[unit]} price: it is never used, because the shorter prices cost less even for a whole ${unit === 'fourWeek' ? '4 weeks' : unit === 'month' ? 'month of 31 days' : unit}.`,
      );
    else if (Object.keys(longer).length && cents(longer, LENGTH[unit]) < alone)
      notes.push(
        `Check the ${NAMES[unit]} price: it is never used, because a longer price costs less even for one ${NAMES[unit]}.`,
      );
  });
  const words = example(prices);
  return [...notes, ...(words ? [`With these prices: ${words}`] : [])];
}
