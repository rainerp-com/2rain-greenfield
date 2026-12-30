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
  within = 0,
) => {
  const found = openBeside(things)({ amount, text, within });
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

test('what is open of one party less its credits, or one less one credit', () => {
  const miller = (...sizes: readonly number[]) =>
    sizes.map((one) => open(one, 'Miller'));
  assert.deepEqual(why(miller(-1_000, 150), -850), ['several', [-1_000, 150]]);
  assert.deepEqual(why(miller(-1_000, -90, 150), -850)?.[1], [-1_000, 150]);
  // All of it: 600 and 400 less 100 and 50.
  assert.equal(why(miller(-600, -400, 100, 50), -850)?.[1].length, 4);
  // The credit of somebody else, and one that is larger.
  assert.equal(why([open(-1_000, 'Miller'), open(150, 'Smith')], -850), null);
  assert.equal(why(miller(-150, 1_000), -850), null);
  // Money that comes in: what a customer owes less what they are owed.
  assert.deepEqual(why(miller(1_000, -150), 850), ['several', [1_000, -150]]);
});

test('a difference the company allows in a match is no other amount', () => {
  assert.equal(why([open(-85_200)], -85_000), null);
  assert.deepEqual(why([open(-85_200)], -85_000, 'RENT', 250), [
    'equal',
    [-85_200],
  ]);
  assert.equal(why([open(-85_251)], -85_000, 'RENT', 250), null);
  assert.equal(why([open(85_000)], -85_000, 'RENT', 250), null);
  const of = (...sizes: readonly number[]) =>
    sizes.map((one) => open(-one, 'Miller'));
  // To the cent before what is only near.
  assert.deepEqual(
    why(of(85_100, 85_000), -85_000, 'RENT', 250)?.[1],
    [-85_000],
  );
  for (const sizes of [
    [50_100, 35_000, 9_000],
    [40_000, 30_100, 15_000, 9_000],
    [30_000, 25_000, 20_100, 10_000, 9_000],
  ]) {
    assert.equal(why(of(...sizes), -85_000), null);
    assert.equal(
      why(of(...sizes), -85_000, 'RENT', 250)?.[1].length,
      sizes.length - 1,
    );
  }
});

test('sets are found as trying every one of them finds them', () => {
  let seed = 7;
  const next = (most: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % most;
  };
  for (let round = 0; round < 400; round += 1) {
    const sizes = Array.from({ length: 3 + next(6) }, () => 1 + next(60));
    const [total, within] = [20 + next(150), next(3)];
    let some = false;
    for (let set = 1; set < 2 ** sizes.length; set += 1) {
      const of = sizes.filter((_, at) => (set >> at) & 1);
      const sum = of.reduce((all, one) => all + one, 0);
      if (
        (of.length <= 4 || of.length === sizes.length) &&
        Math.abs(sum - total) <= within
      )
        some = true;
    }
    const found = why(
      sizes.map((one) => open(-one, 'Miller')),
      -total,
      'RENT',
      within,
    );
    assert.equal(
      found !== null,
      some,
      JSON.stringify({ sizes, total, within }),
    );
    if (found)
      assert.ok(
        Math.abs(found[1].reduce((all, one) => all + one, 0) + total) <= within,
      );
  }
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
