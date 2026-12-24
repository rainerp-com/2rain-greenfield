/** PAIRS-1: one share of the ratchet, as a test file runs it. */
import assert from 'node:assert/strict';

import { pairSays, RATCHET, setSays, share } from './part-pairs-sets.js';

/**
 * The names and the checks of one share. The test file declares them itself:
 * the record of what ran goes by the file that declares a test, and six files
 * that share a helper could not be told apart.
 */
export function pairsOfShare(
  file: number,
): readonly (readonly [name: string, check: () => void])[] {
  return [
    ...[...share(RATCHET.sets, file).entries()].map(
      ([index, ids]) =>
        [
          `share ${String(file)}, design ${String(index + 1)}: ${String(ids.length)} parts work together`,
          () => {
            assert.equal(setSays(ids), null);
          },
        ] as const,
    ),
    ...share(RATCHET.alone, file).map(
      ([first, second]) =>
        [
          `${first}, then ${second}: they work`,
          () => {
            assert.equal(pairSays(first, second), null);
          },
        ] as const,
    ),
  ];
}
