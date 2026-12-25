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

// BOOKED-STAGES-1 (review round 2): a control once stood still for half an
// hour, most likely in a close. A step that never ends is named and left.
test('closeInOrder names a step that never ends and runs the rest', async () => {
  const ran: string[] = [];
  const failures = await closeInOrder(
    [
      { closing: 'the database pool', close: () => new Promise(() => {}) },
      () => new Promise(() => {}),
      () => {
        ran.push('closes');
      },
    ],
    20,
  );
  assert.deepEqual(ran, ['closes']);
  assert.deepEqual(
    failures.map((failure) => (failure as Error).message),
    [
      'The fixture waited 0.02 s to close the database pool and went on.',
      'The fixture waited 0.02 s to close step 2 and went on.',
    ],
  );
});
