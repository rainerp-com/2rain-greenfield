/** LINES-AT-ONCE-1: one long piece of work at a time for a host, and what a
 * card tells of a long list of differences. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { oneAtATime } from '../../packages/postgres-provider/src/one-at-a-time.js';
import {
  differencesTold,
  type GivenDifference,
} from '../../packages/runtime/src/record-with-lines.js';

const held = () => {
  let release: () => void = () => undefined;
  const until = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { until, release: () => release() };
};
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

test('one at a time, in the order they came', async () => {
  const waits: number[] = [];
  const turn = oneAtATime(9_500, (ms) => {
    waits.push(ms);
    return { over: new Promise<void>(() => undefined), stop: () => undefined };
  });
  const first = held();
  const seen: string[] = [];
  const a = turn(async () => {
    seen.push('a');
    await first.until;
    seen.push('a ends');
    return 1;
  });
  const b = turn(() => {
    seen.push('b');
    return Promise.reject(new Error('refused'));
  });
  const c = turn(() => {
    seen.push('c');
    return Promise.resolve(3);
  });
  await settled();
  assert.deepEqual(seen, ['a']);
  first.release();
  assert.equal(await a, 1);
  // A failure is its own: the next still has its turn.
  await assert.rejects(b, /refused/u);
  assert.equal(await c, 3);
  assert.deepEqual(seen, ['a', 'a ends', 'b', 'c']);
  assert.deepEqual(waits, [9_500, 9_500]);
  assert.equal(await turn(() => Promise.resolve(4)), 4);
  assert.equal(waits.length, 2, 'nobody was before it, and it waited');
});

test('whose turn does not come is told so, and nothing of it began', async () => {
  const over = [held(), held()];
  let at = 0;
  const turn = oneAtATime(9_500, () => ({
    over: over[at++]!.until,
    stop: () => undefined,
  }));
  const first = held();
  const a = turn(() => first.until.then(() => 'a'));
  let began = false;
  const b = turn(() => {
    began = true;
    return Promise.resolve('b');
  });
  const c = turn(() => Promise.resolve('c'));
  over[0]!.release();
  assert.equal(await b, null);
  assert.equal(began, false);
  // The one after it still waits for the one that runs.
  let came = false;
  void c.then(() => (came = true));
  await settled();
  assert.equal(came, false);
  first.release();
  assert.equal(await a, 'a');
  assert.equal(await c, 'c');
});

test('every number that differs is told at once, and the rest is counted', () => {
  const one = (line: number, figure: boolean): GivenDifference => ({
    kind: 'Kites',
    line,
    column: figure ? 'Price' : 'Colour',
    given: 'a',
    ours: 'b',
    kept: 'given',
    ...(figure && { figure }),
  });
  // Twenty-seven colours, and then a price on the last line.
  const { shown, more } = differencesTold([
    ...Array.from({ length: 27 }, (_, i) => one(i + 1, false)),
    one(28, true),
  ]);
  assert.equal(shown.length, 20);
  assert.match(shown.at(-1)!, /^Line 28 of Kites, Price/u);
  assert.equal(more.length, 8);
  assert.match(more[0]!, /^Line 20 of Kites, Colour/u);
  const prices = Array.from({ length: 300 }, (_, i) => one(i + 1, true));
  assert.equal(differencesTold(prices).shown.length, 300);
  assert.deepEqual(differencesTold(prices).more, []);
});
