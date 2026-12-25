import {
  hasBillingUnusedTimeCredit,
  type BillingPlan,
} from '../../../canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../../canonical-model/src/billing-evidence.js';
import type { OwedThrough } from '../../../canonical-model/src/billing-cover.js';
import { quoteBillingCycle } from './quote.js';

/**
 * BILLING-FOLLOWUPS-1: what a reviewed service owed when it had run only
 * through an earlier instant, per component and occurrence. Time is rated as
 * one running total from the service start; the difference between two
 * instants is what the days between them cost, so a total can be split into
 * the days it stands for. `evidence` is the review's own, with the use, the
 * terms and the service end it was rated on. Null when the plan cannot be
 * rated through that instant: the days are then not known.
 */
export function owedThrough(
  plan: BillingPlan,
  reviewed: BillingQuoteEvidence,
): OwedThrough {
  // BILL-AT-CAP-1: what the time cost by then, never "is its price reached".
  const { owed: _reached, ...evidence } = reviewed;
  void _reached;
  const totals = new Map<number, ReadonlyMap<string, bigint> | null>();
  const rate = (through: number): ReadonlyMap<string, bigint> | null => {
    const at = new Date(through).toISOString();
    const agreed = evidence.agreedEnd;
    try {
      const { lines } = quoteBillingCycle(
        plan,
        {
          ...evidence,
          periodStart: evidence.anchor,
          // Time billed in advance runs to the agreed end, so that ends too.
          ...(agreed !== undefined && {
            agreedEnd:
              agreed === null || Date.parse(agreed) > through ? at : agreed,
          }),
          // CREDIT-AHEAD-1: such time is rated whole once it has ended.
          ...(hasBillingUnusedTimeCredit(plan) &&
            evidence.serviceEnd !== null &&
            Date.parse(evidence.serviceEnd) > through && { serviceEnd: at }),
          allocations: [],
        },
        at,
        // Asked once per instant, and only the amounts are read.
        false,
      );
      return new Map(
        lines.map((line) => [
          JSON.stringify([line.componentId, line.occurrence]),
          BigInt(line.entitlementCents),
        ]),
      );
    } catch {
      // Not an answer about this record: its caller then counts every day.
      return null;
    }
  };
  return (componentId, occurrence, through) => {
    if (through <= Date.parse(evidence.anchor)) return 0n;
    let known = totals.get(through);
    if (known === undefined) {
      known = rate(through);
      totals.set(through, known);
    }
    return known === null
      ? null
      : (known.get(JSON.stringify([componentId, occurrence])) ?? 0n);
  };
}
