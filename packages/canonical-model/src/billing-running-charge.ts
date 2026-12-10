/**
 * RUNNING-CHARGE: the running charge (before tax) of one billed record, read
 * from the explanation its rate plan's quote query returns. It adds up what
 * the quote already worked out -- no second formula: each quote line's
 * entitlement, in cents (minor units of two decimals), as Generate drafts the
 * same lines. The quote's own answers that are not a charge become a refusal
 * with a reason a person can read; never a zero.
 */
export type RunningCharge =
  | {
      readonly status: 'charge';
      /** An exact decimal with two decimals, e.g. "210.00". */
      readonly amount: string;
      readonly currency: string;
    }
  | { readonly status: 'refused'; readonly reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const refused = (reason: string): RunningCharge => ({
  status: 'refused',
  reason,
});

/** Cents as an exact decimal of two places ("-5" -> "-0.05"). */
export function centsAmount(cents: bigint): string {
  const negative = cents < 0n;
  const digits = (negative ? -cents : cents).toString().padStart(3, '0');
  return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function runningChargeOf(explanation: unknown): RunningCharge {
  if (!isRecord(explanation))
    return refused('The quote did not return a charge.');
  // An arrears review wraps the quote of its due cycle.
  if ('status' in explanation) {
    if (explanation.status === 'notDue')
      return refused('Nothing is due yet: no billing period has closed.');
    if (explanation.status === 'pendingReadings')
      return refused('Waiting for meter readings.');
    if (explanation.status !== 'due')
      return refused('The quote did not return a charge.');
    return linesCharge(explanation.quote);
  }
  return linesCharge(explanation);
}

function linesCharge(quote: unknown): RunningCharge {
  if (!isRecord(quote) || !Array.isArray(quote.lines))
    return refused('The quote did not return a charge.');
  const evidence =
    isRecord(quote.inputs) && isRecord(quote.inputs.evidence)
      ? quote.inputs.evidence
      : {};
  let currency =
    typeof evidence.currency === 'string' ? evidence.currency : undefined;
  let cents = 0n;
  for (const line of quote.lines as unknown[]) {
    if (
      !isRecord(line) ||
      typeof line.entitlementCents !== 'string' ||
      !/^-?\d+$/u.test(line.entitlementCents) ||
      typeof line.currency !== 'string' ||
      (currency !== undefined && line.currency !== currency)
    )
      return refused('The quote did not return a charge.');
    currency = line.currency;
    cents += BigInt(line.entitlementCents);
  }
  if (currency === undefined)
    return refused('The quote did not return a charge.');
  return { status: 'charge', amount: centsAmount(cents), currency };
}
