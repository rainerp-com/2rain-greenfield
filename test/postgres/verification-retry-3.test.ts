// postgres-suite: postgres-156 (estimate 420 s)
/**
 * PUBLISH-RETRY-1, item 6: verification writes no first change document the
 * cleanup never archives, on the combined rental, repair and distribution
 * business's definition (changes 0 to 13 verified at start-up, change 14
 * verified by approval through Customize).
 *
 * Verification reaches the database only through the operation gateway
 * (every write leaves a change document); registered capability effects
 * (postings, receipts) are refused inside verification by contract
 * (`declaredCapabilityVerificationRefusals`); a transition writes a change
 * document on the record it moves, which verification created. A side effect
 * that created a record of its own (a generated document, a booking, a stock
 * hold) would show here: a record first written under a verified release
 * before its evidence whose last change document is not its archive.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withCombinedBusiness } from '../helpers/combined-business-world.js';
import { unarchivedVerificationWrites } from '../helpers/verification-retry.js';

test(
  'verification of the combined business leaves no record it first wrote unarchived',
  { timeout: 900_000 },
  async () => {
    await withCombinedBusiness(
      'retry-combined',
      { from: 14, to: 15 },
      async (w) => {
        const { verified, unarchived } = await unarchivedVerificationWrites(
          w.database.pool,
        );
        console.log(
          `retry-combined ${JSON.stringify({ verified, unarchived: unarchived.slice(0, 40) })}`,
        );
        assert.ok(
          verified.length >= 2,
          `expected the start-up and the approval verifications: ${JSON.stringify(verified)}`,
        );
        assert.ok(verified.every((release) => release.firstWrites > 100));
        assert.deepEqual(
          unarchived,
          [],
          'verification wrote a first change document the cleanup never archived',
        );
      },
    );
  },
);
