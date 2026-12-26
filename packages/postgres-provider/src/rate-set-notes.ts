import type { AuthoredBillingPlan } from '../../canonical-model/src/billing.js';
import {
  planPriceUnits,
  PRICE_UNIT_WORDS,
  pricePlan,
  priceRuleUnits,
  type PriceRuleChoice,
  type TimePriceUnit,
} from '../../customization/src/booked-record-draft.js';
import { leftOutWords } from '../../customization/src/price-source-words.js';
import { timeChargeWords } from '../../customization/src/rate-price-words.js';
import { quoteInventedTime } from './billing-quote.js';

/**
 * RATE-CARD-1: what a set of time prices does, worked out by the billing
 * engine itself on one invented stretch of time: an example in words, and a
 * warning for a price that can never be the one charged. It reads and stores
 * nothing, and it refuses nothing.
 */
type Prices = Partial<Record<TimePriceUnit, string>>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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
function rated(prices: Prices, milliseconds: number, eachPeriod: boolean) {
  const [unit, ...also] = Object.keys(prices) as TimePriceUnit[];
  const drafted = pricePlan({
    name: 'Example',
    unit: unit!,
    also,
    eachPeriod,
    schedule: 'end',
    currency: 'CAD',
  });
  // One price of a set, asked about alone, is still that set's: a month in it
  // runs from the day it begins and is charged whole.
  const { pricingWindow, ...rest } = drafted;
  const plan =
    pricingWindow === 'calendarMonth'
      ? {
          ...rest,
          components: drafted.components.map((c) =>
            Object.fromEntries(
              Object.entries(c).filter(([term]) => !/^partial/u.test(term)),
            ),
          ) as unknown as typeof drafted.components,
        }
      : drafted;
  const values = Object.fromEntries(
    planPriceUnits(plan)!.map(({ slot, unit: of }) => [
      slot,
      prices[of as TimePriceUnit]!,
    ]),
  );
  return quoteInventedTime(plan, values, milliseconds);
}

/** The first of a few ordinary lengths a longer price makes cheaper. */
function example(prices: Prices, eachPeriod: boolean): string | null {
  for (const length of [21 * DAY, 5 * DAY, 6 * HOUR, 25 * DAY, 20 * HOUR]) {
    const quote = rated(prices, length, eachPeriod);
    const windows = quote.timeWindows ?? [];
    if (
      windows.some(
        (w) => w.instead && BigInt(w.instead.cents) > BigInt(w.cents),
      )
    )
      return timeChargeWords(quote.inputs.plan, windows, {
        before: '0',
        now: '0',
      });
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
  choice: Pick<PriceRuleChoice, 'unit' | 'also' | 'eachPeriod'>,
): readonly string[] {
  const units = priceRuleUnits(choice) as readonly TimePriceUnit[];
  if (units.length < 2) return [];
  const words = example(
    Object.fromEntries(units.map((unit) => [unit, EXAMPLE_PRICES[unit]])),
    choice.eachPeriod ?? false,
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
  const all = planPriceUnits(plan);
  // PRICE-KIND-1: only the prices this set has; one left out is said.
  const priced = all?.filter(({ slot }) => values[slot] !== undefined);
  const missing = (all ?? []).filter(({ slot }) => values[slot] === undefined);
  const left = missing.length
    ? [
        plan.bindings?.pricedBy?.gaps
          ? `It has no price ${missing.map(({ unit }) => PRICE_UNIT_WORDS[unit]).join(' or ')}: that comes from the price for everyone.`
          : `${leftOutWords(
              priced!.map(({ unit }) => unit as TimePriceUnit),
              missing.map(({ unit }) => unit as TimePriceUnit),
            ).replace(/^i/u, 'I')}.`,
      ]
    : [];
  if (!priced || priced.length < 2) return left;
  const units = priced.map(({ unit }) => unit as TimePriceUnit);
  const prices: Prices = Object.fromEntries(
    priced.map(({ slot, unit }) => [unit, values[slot]!]),
  );
  const eachPeriod = plan.pricingWindow !== 'serviceTerm';
  const cents = (set: Prices, length: number) =>
    BigInt(rated(set, length, eachPeriod).lines[0]!.entitlementCents);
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
  const words = example(prices, eachPeriod);
  return [...left, ...notes, ...(words ? [`With these prices: ${words}`] : [])];
}
