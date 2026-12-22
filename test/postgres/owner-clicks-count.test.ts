// postgres-suite: postgres-181 (estimate 480 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  booksOnScreen,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import {
  BEFORE,
  clickBlindCount,
  countedLines,
  countMovements,
  countTask,
  openCount,
  stockRows,
  withCountingOwner,
} from '../helpers/owner-clicks-count.js';

// OWNER-COUNT-1, a company that keeps stock in its books: the owner alone, by
// clicking, from a blank company (OWNER-JOURNEYS-5's rules: the two hosting
// debts, the page's request log against the listener's). Counting, the
// differences and their value all work. Posting them does not: the account a
// stock difference goes to is the owner's to ratify (ADR-0093, 2026-12-11), so
// Post says so in words and changes nothing.
test('an owner alone counts stock in a company with stock in its books, sees the differences, and nothing posts without an account for them', async (t) => {
  await withCountingOwner(t, true, async (owner) => {
    const { f, o, mark } = owner;
    await clickBlindCount(owner);
    const count = o.record();
    const stored = await stockMovements(f);
    assert.equal(stored.length, 5, 'three receipts and two shipments');

    assert.match(
      await countTask(o, 'Post'),
      /This count was not posted and stock did not change\. This company keeps its stock value in the books, and the account a stock difference goes to has not been decided yet\. The count stays reviewed, with its differences\./u,
      'Post does not say why it was refused',
    );
    await openCount(o);
    assert.match(await o.text(), /CNT-000001 reviewed/u);
    assert.deepEqual(await countedLines(o), [
      ['Seal kit', '6', '5', '-1', 'CAD -2.67'],
      ['Hose clamp', '6', '8', '2', '—'],
    ]);
    assert.deepEqual(
      await stockMovements(f),
      stored,
      'a refused count moved stock',
    );
    assert.deepEqual(await countMovements(f, count), []);
    assert.deepEqual(await stockRows(o, 'Stock by location'), BEFORE.places);
    assert.deepEqual(await stockRows(o, 'Inventory value'), BEFORE.values);
    const { trial } = await booksOnScreen(o, 'Seal kit');
    const inventory = trial
      .find((table) => table.caption === 'Account balances')!
      .rows.find((row) => row[1] === '1200');
    // 26.72 and 19.50 on Inventory value.
    assert.equal(
      inventory?.[4],
      '46.22',
      'Inventory value and the ledger disagree',
    );
    mark('Post refused, stock value and ledger equal');
  });
});
