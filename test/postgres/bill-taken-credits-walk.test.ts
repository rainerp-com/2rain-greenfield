// postgres-suite: postgres-268 (estimate 140 s)
/**
 * BILL-TAKEN-1, rounds 3 and 4, on PostgreSQL: a generated walk of ships,
 * returns, presses, issues, credits, voids and edits, also two at once, and
 * one of credits that stand in for each other, held against a plain model.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withCreditedBills } from '../helpers/taken-credit-world.js';
import { walkOrder } from '../helpers/taken-credit-walk.js';

test('BILL-TAKEN-1: billed less credited is never more than was out, whatever the order', async (t) => {
  await withCreditedBills('bill-taken-credits-walk', async (company) => {
    await t.test(
      'a generated walk bills exactly what is out, also with two at once',
      async (walked) => {
        const began = performance.now();
        const counts = { steps: 0, pairs: 0, refused: 0 };
        const answers = new Set<string>();
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 'stand-in'] as const) {
          const name = `Walk ${String(seed)}`;
          await walkOrder(company, seed, name, counts, answers);
        }
        walked.diagnostic(
          `${String(counts.steps)} steps, ${String(counts.pairs)} pairs at once, ${String(counts.refused)} refused, ${String(Math.round((performance.now() - began) / 1000))} s`,
        );
        for (const answer of answers) walked.diagnostic(answer);
        assert.ok(
          ![...answers].some((a) => /deadlock/iu.test(a)),
          'two at once blocked each other',
        );
        assert.ok(counts.pairs > 20 && counts.refused > 20);
      },
    );
  });
});
