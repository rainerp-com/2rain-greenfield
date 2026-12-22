// postgres-suite: postgres-182 (estimate 480 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BEFORE,
  clickBlindCount,
  countMovements,
  countTask,
  openCount,
  ship,
  stockRows,
  withCountingOwner,
} from '../helpers/owner-clicks-count.js';

// OWNER-COUNT-1, a company that has not turned stock accounting on: the same
// clicked count posts. Stock by location shows what was counted, Inventory
// value loses exactly the value the review showed for the missing one, the two
// found are stated as unvalued, and stock goes on moving at the same average.
test('an owner alone counts stock by clicking, posts the differences once, and stock and value show them', async (t) => {
  await withCountingOwner(t, false, async (owner) => {
    const { f, o, mark } = owner;
    await clickBlindCount(owner);
    assert.deepEqual(await stockRows(o, 'Stock by location'), BEFORE.places);
    assert.deepEqual(await stockRows(o, 'Inventory value'), BEFORE.values);

    await openCount(o);
    const count = o.record();
    const review = await o.inDialog('Post', 'Confirm Post');
    for (const change of ['On hand 6 → 5 ', 'On hand 6 → 8 '])
      assert.ok(review.includes(change), 'Post does not preview: ' + change);
    assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
    await openCount(o);
    assert.match(await o.text(), /CNT-000001 posted/u);
    const movements = (await o.tables()).find((table) =>
      table.columns.includes('Quantity change'),
    );
    assert.deepEqual(
      movements?.rows.map((row) => row.slice(0, 2)).sort(),
      [
        ['Hose clamp', '2'],
        ['Seal kit', '-1'],
      ],
      'the count posted other than its two differences',
    );
    assert.doesNotMatch(
      (await o.buttons()).join('|'),
      /(?:^|\|)Post(?:$|\|)/u,
      'a posted count offers Post again',
    );
    assert.deepEqual(await stockRows(o, 'Stock by location'), [
      ['Hose clamp', 'NORTH', '8'],
      ['Seal kit', 'NORTH', '5'],
      ['Seal kit', 'SOUTH', '4'],
    ]);
    // 26.72 less the 2.67 the review showed; the two found have no cost.
    assert.deepEqual(await stockRows(o, 'Inventory value'), [
      ['Hose clamp', '8', 'CAD 3.25', 'CAD 19.50', '2'],
      ['Seal kit', '9', 'CAD 2.672222', 'CAD 24.05', '0'],
    ]);
    assert.deepEqual(
      await countMovements(f, count),
      [
        ['Hose clamp', '2'],
        ['Seal kit', '-1'],
      ],
      'the count did not move stock exactly once per product',
    );
    mark('posted and read back');
    await ship(o, 'Order 3', '1');
    assert.deepEqual((await stockRows(o, 'Inventory value'))[1], [
      'Seal kit',
      '8',
      'CAD 2.6725',
      'CAD 21.38',
      '0',
    ]);
    mark('shipped after the count');
  });
});
