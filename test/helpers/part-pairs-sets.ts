/**
 * PAIRS-1: the ratchet. `part-pairs.json` holds what every pair of parts did,
 * in both orders: refused, with the sentence, or at work in one of the sets.
 * A set is a design of about thirty parts, added one after another as an owner
 * adds them and compiled once: every pair in it works, the first before the
 * second. When a set fails, the two that no longer go together are named.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createChainApplier } from '../../packages/customization/src/index.js';
import {
  compiles,
  orderOf,
  partOf,
  tryParts,
  type Tried,
} from './part-pairs-run.js';

export interface Refused {
  readonly first: string;
  readonly second: string;
  /** The part that does not go in, and where it is said. */
  readonly at: string;
  readonly where: 'form' | 'saved' | 'compiler';
  readonly says: string;
}
export const RATCHET = JSON.parse(
  readFileSync('test/helpers/part-pairs.json', 'utf8'),
) as {
  readonly sets: readonly (readonly string[])[];
  /** Orders that no set holds, each tried on its own. */
  readonly alone: readonly (readonly [first: string, second: string])[];
  /**
   * Pairs whose design reads differently by which part came first. For every
   * other pair the two orders give the same application, so one is tried.
   */
  readonly differs: readonly (readonly [one: string, other: string])[];
  readonly refused: readonly Refused[];
};

/** Two parts on their own: null when they work, else what is said. */
export function pairSays(
  first: string,
  second: string,
): {
  readonly where: string;
  readonly at: string;
  readonly says: string;
} | null {
  const order = orderOf(partOf(first), partOf(second));
  assert.ok(
    typeof order !== 'string',
    `${first} > ${second}: ${String(order)}`,
  );
  const tried = tryParts(order);
  if (tried.stage !== 'worked')
    return { where: tried.stage, at: tried.at!, says: tried.said! };
  const refused = compiles(tried.chain);
  return refused
    ? {
        where: refused.crash ? 'crash' : 'compiler',
        at: second,
        says: refused.said,
      }
    : null;
}

/** Which earlier part the last of `ids` no longer goes with. */
function culprit(ids: readonly string[], said: string): string {
  const last = ids.at(-1)!;
  for (const first of ids.slice(0, -1)) {
    if (typeof orderOf(partOf(first), partOf(last)) === 'string') continue;
    const alone = pairSays(first, last);
    if (alone?.says === said) return `${first}, then ${last}: ${said}`;
  }
  return `${last} after ${ids.slice(0, -1).join(', ')}: ${said}`;
}

/** Null when every pair of the set still works, else the pair that does not. */
export function setSays(ids: readonly string[]): string | null {
  const applier = createChainApplier();
  const steps: Tried[] = [];
  for (const [index, id] of ids.entries()) {
    const next = tryParts([partOf(id)], steps.at(-1), applier);
    if (next.stage !== 'worked')
      return culprit(ids.slice(0, index + 1), next.said!);
    steps.push(next);
  }
  if (!compiles(steps.at(-1)!.chain)) return null;
  let low = 0;
  let high = ids.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (compiles(steps[middle]!.chain)) high = middle;
    else low = middle + 1;
  }
  return culprit(ids.slice(0, low + 1), compiles(steps[low]!.chain)!.said);
}

/** Every order that `part-pairs.json` answers. */
export function answeredOrders(data: typeof RATCHET): ReadonlySet<string> {
  const key = (first: string, second: string) => `${first} > ${second}`;
  const refused = new Set(
    data.refused.map(({ first, second }) => key(first, second)),
  );
  const differs = new Set(
    data.differs.flatMap(([a, b]) => [key(a, b), key(b, a)]),
  );
  const answered = new Set(refused);
  const works = (first: string, second: string) => {
    answered.add(key(first, second));
    if (!differs.has(key(first, second))) answered.add(key(second, first));
  };
  data.alone.forEach(([first, second]) => works(first, second));
  for (const ids of data.sets)
    ids.forEach((first, at) =>
      ids.slice(at + 1).forEach((second) => {
        // In a design with more parts a refused order can have what it lacks.
        if (!refused.has(key(first, second))) works(first, second);
      }),
    );
  return answered;
}

export const FILES = 10;
/** What test file `file` (from 1) of the six tries. */
export const share = <T>(all: readonly T[], file: number): readonly T[] =>
  all.filter((_, index) => index % FILES === file - 1);
