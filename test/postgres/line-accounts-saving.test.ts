// postgres-suite: postgres-568 (estimate 85 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import { saidAccountWorld } from '../helpers/said-account-world.js';

// BILL-ACCOUNT-1, review round 1 (ADR-0094 point 9): who saves a line takes the
// line and then the header. An issue that took a line after the header would meet
// them in a deadlock.
test('a bill is issued while somebody holds one of its lines', async () => {
  await saidAccountWorld(
    'line-accounts-saving',
    async (w) => {
      const owner = await w.company();
      const bill = await w.bill(owner, '2025-01-10', [
        { amount: '850', account: '6050' },
      ]);
      assert.equal(
        await w.whileSaving(bill.recordId, await bill.reviewed()),
        'succeeded',
        'the issue takes a line after the header',
      );
      assert.deepEqual(await w.byAccount(owner), {
        '2000': -85_000,
        '6050': 85_000,
      });
    },
    'plain',
  );
});
