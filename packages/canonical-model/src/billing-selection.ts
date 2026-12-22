import type { BillingRateTable } from './billing.js';
import { canonicalizeAndHash } from './canonicalize.js';

/**
 * Which published price applies (ADR-0083): the billing engine's one rule,
 * moved here unchanged by PRICE-FORMS-2 so that a page that says which price
 * applies, and why, asks the rule that charges it.
 */
const digest = (v: unknown) => canonicalizeAndHash(v).contentHash;

export function instant(text: string) {
  if (
    typeof text !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/u.test(text)
  )
    throw new Error('Billing requires UTC instants at millisecond precision');
  const value = Date.parse(text);
  if (
    !Number.isSafeInteger(value) ||
    new Date(value).toISOString() !== text.replace(/(?<!\.\d{3})Z$/u, '.000Z')
  )
    throw new Error('Invalid billing instant');
  return value;
}
export interface ListAssignment {
  publishedAt: string;
  listId: string;
  priority: number;
  effectiveFrom: string;
  effectiveEnd?: string | undefined;
  revision: string;
}
// Effective time orders a selector's versions. Publication time orders
// corrections with the same effective time within the visible snapshot.
function headsAt<T extends { effectiveFrom: string; publishedAt: string }>(
  rows: readonly T[],
  keyFor: (row: T) => string,
  opening: number,
  publishedThrough: number,
) {
  const heads = new Map<string, T[]>();
  for (const row of rows) {
    const effective = instant(row.effectiveFrom),
      published = instant(row.publishedAt);
    if (effective > opening || published > publishedThrough) continue;
    const key = keyFor(row),
      head = heads.get(key);
    const order = head
      ? effective - instant(head[0]!.effectiveFrom) ||
        published - instant(head[0]!.publishedAt)
      : 1;
    if (order > 0) heads.set(key, [row]);
    else if (order === 0) head!.push(row);
  }
  return heads;
}
export function selectTable(
  tables: readonly (BillingRateTable & { publishedAt: string })[],
  customer: string,
  assignments: readonly ListAssignment[],
  opening: number,
  publishedThrough: number,
) {
  let best: {
    rank: number;
    priority: number;
    table: BillingRateTable & { publishedAt: string };
    assignment: ListAssignment | null;
  }[] = [];
  // A successor ends only the series with the identical selector. An ended
  // successor never revives an older override.
  const assignmentHeads = headsAt(
    assignments,
    (a) => a.listId,
    opening,
    publishedThrough,
  );
  const series = headsAt(
    tables,
    (t) => digest(t.selector),
    opening,
    publishedThrough,
  );
  for (const t of [...series.values()].flat()) {
    if (t.effectiveEnd && instant(t.effectiveEnd) <= opening) continue;
    const s = t.selector;
    if (s.kind === 'customer' && s.customerId !== customer) continue;
    const matches =
      s.kind === 'priceList'
        ? (assignmentHeads.get(s.listId) ?? []).filter(
            (a) => !a.effectiveEnd || opening < instant(a.effectiveEnd),
          )
        : [null];
    for (const assignment of matches) {
      const rank = s.kind === 'customer' ? 2 : s.kind === 'priceList' ? 1 : 0;
      const candidate = {
        rank,
        priority: assignment?.priority ?? 0,
        table: t,
        assignment,
      };
      const first = best[0];
      if (
        !first ||
        rank > first.rank ||
        (rank === first.rank && candidate.priority > first.priority)
      )
        best = [candidate];
      else if (rank === first.rank && candidate.priority === first.priority)
        best.push(candidate);
    }
  }
  if (best.length !== 1)
    throw new Error(
      best.length
        ? 'Ambiguous rate table selection'
        : 'Missing effective rate table',
    );
  return best[0]!;
}
