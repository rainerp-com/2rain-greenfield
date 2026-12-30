/**
 * TIME-ZONE-DATA-1. A billing quote records the zone data it was computed
 * under (`calendar.zoneData`, from `process.versions.tz`), now 2026f. Goldens
 * measured under Node 22.22.2's built-in 2025c fall on dates where 2025c and
 * 2026f give the same offsets, so every other byte is unchanged. These helpers
 * put back only that label (and the digests over it) so a golden keeps
 * proving the same bytes; they first check the digests they replace.
 */
import assert from 'node:assert/strict';

import { digest } from '../../packages/domain/src/billing/terms.js';

interface Quote {
  readonly inputs: unknown;
  readonly inputDigest: string;
  readonly resultDigest: string;
  readonly calendar: { readonly zoneData: string };
  // Words beside the figures: `quote.ts` adds them after it took the digest.
  readonly timeWindows?: unknown;
  readonly timeShares?: unknown;
  readonly keptAhead?: unknown;
  readonly priceSources?: unknown;
  readonly pricedAt?: unknown;
}

/** The quote as computed under zone data 2025c, every other byte unchanged. */
export function quoteUnder2025c<Q extends Quote>(quote: Q): Q {
  const {
    inputs,
    inputDigest,
    resultDigest,
    timeWindows,
    timeShares,
    keptAhead,
    priceSources,
    pricedAt,
    ...result
  } = quote;
  assert.equal(result.calendar.zoneData, process.versions.tz);
  assert.equal(digest(result), resultDigest);
  const relabelled = {
    ...result,
    calendar: { ...result.calendar, zoneData: '2025c' },
  };
  return {
    ...relabelled,
    inputs,
    inputDigest,
    resultDigest: digest(relabelled),
    ...(timeWindows !== undefined && { timeWindows }),
    ...(timeShares !== undefined && { timeShares }),
    ...(keptAhead !== undefined && { keptAhead }),
    ...(priceSources !== undefined && { priceSources }),
    ...(pricedAt !== undefined && { pricedAt }),
  } as unknown as Q;
}

/** An arrears review as computed under zone data 2025c. */
export function reviewUnder2025c<
  R extends {
    readonly cycle: unknown;
    readonly quote: Quote;
    readonly quoteDigest: string;
  },
>(review: R): R {
  const reviewDigest = (quote: Quote) =>
    digest({
      cycle: review.cycle,
      inputDigest: quote.inputDigest,
      resultDigest: quote.resultDigest,
    });
  assert.equal(reviewDigest(review.quote), review.quoteDigest);
  const quote = quoteUnder2025c(review.quote);
  return { ...review, quote, quoteDigest: reviewDigest(quote) };
}
