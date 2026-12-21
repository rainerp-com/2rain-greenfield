import test from 'node:test';
import assert from 'node:assert/strict';
import { closeInOrder } from '../helpers/close-in-order.js';

// OWNER-JOURNEYS-4 (ruling 6): a close step that throws at once (as a
// directory removal or a close that fails before returning a promise can)
// is collected like a rejected one; every later step still runs.
test('closeInOrder collects a step that throws at once and runs the rest', async () => {
  const ran: string[] = [];
  const failures = await closeInOrder([
    () => {
      ran.push('throws at once');
      throw new Error('closed badly at once');
    },
    async () => {
      ran.push('rejects');
      throw new Error('closed badly later');
    },
    () => {
      ran.push('closes');
    },
  ]);
  assert.deepEqual(ran, ['throws at once', 'rejects', 'closes']);
  assert.deepEqual(
    failures.map((failure) => (failure as Error).message),
    ['closed badly at once', 'closed badly later'],
  );
});
