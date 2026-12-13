import {
  ZERO,
  equal,
  floorOf,
  fromMinor,
  minus,
  plus,
  roundHalfUp,
  sign,
  type Rational,
} from './rational.js';
import { CostingRefused } from './refusal.js';

const unallocatable = (why: string) =>
  new CostingRefused('COST_RELIEF_UNALLOCATABLE', null, why);

/**
 * One relief row of one document and currency: an exact magnitude in minor
 * units drawn from one bucket (a moving-average pool or a FIFO layer).
 */
export interface ReliefRow {
  readonly id: string;
  readonly bucket: string;
  readonly exact: Rational;
}

/**
 * A bucket's integer minor units available to this document, and whether the
 * document leaves it at zero covered quantity (it must then hand over exactly
 * what it holds — "the last unit relieves the remaining cents").
 */
export interface ReliefBucket {
  readonly capacity: bigint;
  readonly exhausted: boolean;
}

const byRemainder = (
  a: { id: string; remainder: Rational },
  b: { id: string; remainder: Rational },
) => {
  const difference = sign(minus(b.remainder, a.remainder));
  if (difference !== 0) return difference;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

/**
 * Round once per document and currency, half up on magnitude; the residual
 * goes by largest remainder, then stable row ID. A bucket never gives more than
 * its capacity, and an exhausted bucket gives exactly its capacity.
 */
export function allocateRelief(
  rows: readonly ReliefRow[],
  buckets: ReadonlyMap<string, ReliefBucket>,
): Map<string, bigint> {
  const assigned = new Map<string, bigint>();
  const left = new Map<string, bigint>();
  for (const [key, bucket] of buckets) left.set(key, bucket.capacity);
  const share = (group: readonly ReliefRow[], target: bigint) => {
    let remaining = target;
    const ordered = group.map((row) => {
      const floor = floorOf(row.exact);
      assigned.set(row.id, floor);
      left.set(row.bucket, (left.get(row.bucket) ?? 0n) - floor);
      remaining -= floor;
      return { id: row.id, row, remainder: minus(row.exact, fromMinor(floor)) };
    });
    ordered.sort(byRemainder);
    for (const { id, row, remainder } of ordered) {
      if (remaining <= 0n) break;
      if (sign(remainder) === 0) continue;
      if ((left.get(row.bucket) ?? 0n) <= 0n) continue;
      assigned.set(id, (assigned.get(id) ?? 0n) + 1n);
      left.set(row.bucket, (left.get(row.bucket) ?? 0n) - 1n);
      remaining -= 1n;
    }
    if (remaining !== 0n) throw unallocatable('COSTING_RELIEF_UNALLOCATABLE');
  };
  const exhausted = new Map<string, ReliefRow[]>();
  const open: ReliefRow[] = [];
  for (const row of rows) {
    if (sign(row.exact) < 0) throw unallocatable('COSTING_RELIEF_NEGATIVE');
    const bucket = buckets.get(row.bucket);
    if (!bucket) throw unallocatable('COSTING_RELIEF_BUCKET_UNKNOWN');
    if (bucket.exhausted)
      exhausted.set(row.bucket, [...(exhausted.get(row.bucket) ?? []), row]);
    else open.push(row);
  }
  for (const [key, group] of exhausted) {
    const capacity = buckets.get(key)!.capacity;
    const total = group.reduce((sum, row) => plus(sum, row.exact), ZERO);
    if (!equal(total, fromMinor(capacity)))
      throw unallocatable('COSTING_EXHAUSTED_BUCKET_INEXACT');
    share(group, capacity);
  }
  share(
    open,
    roundHalfUp(open.reduce((sum, row) => plus(sum, row.exact), ZERO)),
  );
  for (const [key, value] of left)
    if (value < 0n) throw unallocatable(`COSTING_BUCKET_OVERDRAWN: ${key}`);
  return assigned;
}
