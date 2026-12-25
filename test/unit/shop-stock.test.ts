/** SHOP-STOCK-1, without a database: the words of stock typed in too late. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { personFacingRefusal } from '../../packages/runtime/src/refusal-sentences.js';

const late = (days: string) =>
  new InventoryPostingError(
    'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
    `effective period 2027-02-20 exceeds the ${days} day backdate window`,
    { effectivePeriod: '2027-02-20', recordedPeriod: '2027-03-03' },
  );

test('SHOP-STOCK-1 late: the page and the assistant say the last day possible and the way out', () => {
  // Seven days before 3 March 2027 is 24 February.
  const sentence =
    'Stock can be entered at most 7 days late, and this is for 2027-02-20. The last day possible today is 2027-02-24. Nothing was changed. Date it 2027-02-24 or later and write the real day in its note. If only the quantity on hand has to be right, enter a stock count today.';
  assert.equal(plainRefusalSentence(late('7')), sentence);
  assert.equal(personFacingRefusal(late('7'))?.sentence, sentence);
  assert.match(plainRefusalSentence(late('1')) ?? '', /at most 1 day late/u);
  assert.match(
    plainRefusalSentence(late('0')) ?? '',
    /does not take stock entries for an earlier day.*Date it today \(2027-03-03\)/u,
  );
  // Another refusal keeps its own words.
  assert.equal(
    plainRefusalSentence(
      new InventoryPostingError('INVENTORY_PERIOD_CLOSED', 'closed', {}),
    ),
    null,
  );
});
