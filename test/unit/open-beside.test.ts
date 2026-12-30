/**
 * BANK-RULES-1: whether something open could be a row instead. Every name, number and
 * amount is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openBeside,
  type OpenThing,
} from '../../packages/canonical-model/src/open-beside.js';

const open = (
  amount: number,
  party: string | null = null,
  number: string | null = null,
): OpenThing => ({ amount, party, name: party, number });
const why = (
  things: readonly OpenThing[],
  amount: number,
  text = 'RENT UNIT 4',
) => {
  const found = openBeside(things)({ amount, text });
  return (
    found &&
    ([found.why, found.of.map((one) => one.amount)] as readonly [
      string,
      readonly number[],
    ])
  );
};

test('the same amount is a doubt, on whatever day, and the other way round is none', () => {
  assert.deepEqual(why([open(-85_000)], -85_000), ['equal', [-85_000]]);
  assert.equal(why([open(85_000)], -85_000), null);
  assert.equal(why([open(-85_001)], -85_000), null);
  assert.equal(why([], -85_000), null);
});

test('two, three, four or all of one party, never of several, and none twice', () => {
  const of = (...sizes: readonly number[]) =>
    sizes.map((one) => open(-one, 'Miller'));
  assert.deepEqual(why(of(500, 350, 7), -850)?.[0], 'several');
  assert.deepEqual(why(of(500, 300, 50, 7), -850)?.[1].length, 3);
  assert.deepEqual(why(of(400, 300, 100, 50, 7), -850)?.[1].length, 4);
  // More than four are proposed by the finder and prove nothing, but for all.
  assert.equal(why(of(300, 250, 150, 100, 50, 7), -850), null);
  assert.deepEqual(why(of(300, 250, 150, 100, 50), -850)?.[1].length, 5);
  assert.equal(why([open(-500, 'Miller'), open(-350, 'Smith')], -850), null);
  // 425 stands there once, so it does not make 850.
  assert.equal(why(of(425, 11), -850), null);
  assert.deepEqual(why(of(425, 425, 11), -850)?.[1], [-425, -425]);
});

test('the number or the name of something open is a doubt whatever its amount', () => {
  const bill = open(-120_000, 'Harbour Rooms', 'B-1007');
  assert.equal(why([bill], -85_000, 'RENT 1007')?.[0], 'number');
  assert.equal(why([bill], -85_000, 'HARBOUR ROOMS RENT')?.[0], 'name');
  assert.equal(why([bill], -85_000, 'HARBOUR RENT 107'), null);
  // Its name says nothing of money that goes the other way.
  assert.equal(why([bill], 85_000, 'HARBOUR ROOMS'), null);
});

test('one party with more than can be tried is said, and only then', () => {
  const many = Array.from({ length: 401 }, (_, n) =>
    open(-(100_000 + n), 'Miller'),
  );
  assert.equal(why(many, -85_000)?.[0], undefined);
  assert.equal(
    openBeside(many)({ amount: -850_000, text: 'RENT' })?.why,
    'tooMany',
  );
});

test('1,000 rows beside 3,000 open things take well under a second', () => {
  const things = Array.from({ length: 3_000 }, (_, n) =>
    open(
      -(10_007 + n * 13),
      `Party number ${String(n % 300)}`,
      `B-${String(9_000 + n)}`,
    ),
  );
  const ask = openBeside(things);
  const at = performance.now();
  for (let n = 0; n < 1_000; n += 1)
    ask({ amount: -(5 + n), text: `FUEL DOCK ${String(n)}` });
  const took = performance.now() - at;
  assert.ok(took < 1_000, `it took ${String(Math.round(took))} ms`);
});
