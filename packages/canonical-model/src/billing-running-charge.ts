import type { BillingCoverageLine } from './billing-charge-set.js';

/**
 * RUNNING-CHARGE-2: what one billed record has been charged so far, before
 * tax, as of a stated moment. It is split the way Generate charges splits it:
 * `billed` is what already stands on an invoice (a draft included), and
 * `unbilled` is exactly what Generate would draft now, pressed until nothing
 * more is due (each press drafts one closed period). No amount is worked out
 * here: both parts are sums of cents the billing engine returned.
 */
export type ChargeSoFar =
  | {
      readonly status: 'charge';
      /** Exact decimals with two decimals, e.g. "210.00". */
      readonly total: string;
      readonly billed: string;
      readonly unbilled: string;
      readonly currency: string;
      /** The review instant the engine worked to. */
      readonly asOf: string;
      /** No billing period has closed or opened yet under any of its rules. */
      readonly nothingDueYet: boolean;
    }
  | { readonly status: 'refused'; readonly reason: string };

/** A page's charges: `withheld` when the viewer may not read the prices or
 * the invoices (the column is left out, never shown as zero). */
export type ChargesSoFar =
  | { readonly status: 'withheld' }
  | {
      readonly status: 'read';
      readonly cells: Readonly<Record<string, ChargeSoFar>>;
    };

/** Cents as an exact decimal of two places ("-5" -> "-0.05"). */
export function centsAmount(cents: bigint): string {
  const negative = cents < 0n;
  const digits = (negative ? -cents : cents).toString().padStart(3, '0');
  return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** One price rule's review, as Generate's own review returns it. */
export interface ReviewedCharge {
  /** The lines that still stand on an invoice (`liveCoverage`). */
  readonly live: readonly Pick<BillingCoverageLine, 'cents'>[];
  /** The lines Generate would draft until nothing is due (`chargeSetOf`). */
  readonly drafting: readonly {
    readonly cents: string;
    readonly currency: string;
  }[];
  readonly currency: string;
  readonly asOf: string;
  readonly reviewStatus: string;
}

/** Every price rule of one record together, as one Generate drafts them. */
export function chargeSoFarOf(rules: readonly ReviewedCharge[]): ChargeSoFar {
  const currency = rules[0]?.currency;
  if (
    currency === undefined ||
    rules.some(
      (rule) =>
        rule.currency !== currency ||
        rule.drafting.some((line) => line.currency !== currency),
    )
  )
    return { status: 'refused', reason: 'Its price rules use two currencies.' };
  const sum = (lines: readonly { readonly cents: string }[]) =>
    lines.reduce((total, line) => total + BigInt(line.cents), 0n);
  const billed = rules.reduce((total, rule) => total + sum(rule.live), 0n);
  const unbilled = rules.reduce(
    (total, rule) => total + sum(rule.drafting),
    0n,
  );
  return {
    status: 'charge',
    total: centsAmount(billed + unbilled),
    billed: centsAmount(billed),
    unbilled: centsAmount(unbilled),
    currency,
    asOf: rules
      .map((rule) => rule.asOf)
      .sort()
      .at(-1)!,
    nothingDueYet: rules.every((rule) => rule.reviewStatus === 'notDue'),
  };
}
