import assert from 'node:assert/strict';
import test from 'node:test';

import {
  preparationClock,
  preparationTimesListener,
  timedPreparation,
  timedStep,
  type PreparationTimes,
} from '../../packages/postgres-provider/src/preparation-clock.js';

test('a preparation hands its listener numbers only, also when it fails', async () => {
  const heard: PreparationTimes[] = [];
  const failure = new Error('secret name of a record');
  await assert.rejects(
    preparationTimesListener.run(
      (times) => void heard.push(times),
      () =>
        timedPreparation(async () => {
          await timedStep('storage', async () => undefined);
          const clock = preparationClock.getStore()!;
          clock.scenario(1, 'enumReject', 4.4);
          clock.scenario(1, 'enumReject', 5.4);
          throw failure;
        }),
    ),
    failure,
  );
  assert.equal(heard.length, 1);
  const [times] = heard;
  assert.deepEqual(times!.kinds, { enumReject: { count: 2, ms: 10 } });
  assert.deepEqual(
    times!.lanes.map((lane) => lane.scenarios),
    [0, 2],
    'a lane that ran nothing must still be listed',
  );
  assert.deepEqual(Object.keys(times!.steps), ['storage']);
  const numbers = (value: unknown): boolean =>
    typeof value === 'object' && value !== null
      ? Object.values(value).every(numbers)
      : typeof value === 'number';
  assert.ok(numbers(times), JSON.stringify(times));
});

test('nothing is timed when nobody listens', async () => {
  assert.equal(
    await timedPreparation(async () => preparationClock.getStore()),
    undefined,
  );
  assert.equal(await timedStep('storage', async () => 7), 7);
});
