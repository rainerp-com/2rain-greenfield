/**
 * SHOP-STOCK-1, without a database: the words of stock typed in too late, one
 * lot shared by several lines, and what the pick list says of what it does not
 * know.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  leadsTo,
  pickListSaid,
  type PickListView,
} from '../../apps/web/src/daily-stock.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { SharedLots } from '../../apps/web/src/stock-numbers.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { personFacingRefusal } from '../../packages/runtime/src/refusal-sentences.js';

const late = (days: string, more: Record<string, string> = {}) =>
  new InventoryPostingError(
    'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
    `effective period 2027-02-20 exceeds the ${days} day backdate window`,
    { effectivePeriod: '2027-02-20', recordedPeriod: '2027-03-03', ...more },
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
  // A closed time has words of its own (LOST-UNIT-2); another refusal has none.
  assert.match(
    plainRefusalSentence(
      new InventoryPostingError('INVENTORY_PERIOD_CLOSED', 'closed', {}),
    ) ?? '',
    /^Stock is closed for that day, .* Nothing was changed\./u,
  );
  assert.equal(
    plainRefusalSentence(
      new InventoryPostingError('INVENTORY_ITEM_INACTIVE', 'inactive', {}),
    ),
    null,
  );
});

test('SHOP-STOCK-1 late: a closed day is never named, and a slip is not told to change its date', () => {
  const closed = plainRefusalSentence(late('7', { openFrom: '2027-03-01' }))!;
  assert.match(closed, /The last day possible today is 2027-03-01, because/u);
  assert.doesNotMatch(closed, /2027-02-24/u);
  assert.match(
    plainRefusalSentence(late('7', { openFrom: '2027-03-04' }))!,
    /closed for every day that is possible today.*Reopen the period first/u,
  );
  const slip = plainRefusalSentence(late('7', { prepared: 'slip' }))!;
  assert.match(
    slip,
    /prepared on 2027-02-20.*Discard it and prepare it again today/u,
  );
  assert.doesNotMatch(slip, /Date it/u);
});

test('SHOP-STOCK-1 lots: 5 of X and 8 of Y for lines of 4 and 3 are X 4, then X 1 and Y 2', () => {
  const here = (shelf: string) => ({
    shelf,
    total: 2,
    rows: [
      { number: 'X', free: '5', expires: '2027-01-31', expired: false },
      { number: 'Y', free: '8.000', expires: '2027-03-31', expired: false },
    ],
  });
  const lots = new SharedLots();
  assert.deepEqual(lots.first(here('a'), '4'), [
    { number: 'X', quantity: '4' },
  ]);
  assert.deepEqual(lots.first(here('a'), '3'), [
    { number: 'X', quantity: '1' },
    { number: 'Y', quantity: '2' },
  ]);
  // Another place has its own.
  assert.deepEqual(lots.first(here('b'), '3'), [
    { number: 'X', quantity: '3' },
  ]);
  const typed = new SharedLots();
  assert.equal(typed.take([{ number: 'X', quantity: '4' }], here('a')), null);
  assert.equal(
    typed.take([{ number: 'x', quantity: '3' }], here('a')),
    'Only 5 of x can be taken here, and the lines above take all but 1 of it.',
  );
});

test('SHOP-STOCK-1 pick list: it says nothing is short, or to take, only when it knows', () => {
  const record = (name: string) => ({
    entityId: 'job',
    recordId: name,
    name,
    day: null,
  });
  const row = (
    name: string,
    short: string | null,
    unknown: 'expired' | 'unit' | 'place' | null = null,
  ) => ({
    record: record(name),
    place: 'Shelf',
    what: 'Bolt',
    unit: 'EA',
    take: '2',
    here: short === null ? null : '2',
    short,
    lots: null,
    from: null,
    held: null,
    unknown,
  });
  const said = (list: Partial<PickListView>) =>
    pickListSaid(
      {
        records: [record('Job 1'), record('Job 2')],
        more: false,
        rows: [],
        stockWithheld: false,
        unread: [],
        ...list,
      },
      '',
    );
  assert.match(said({ rows: [row('Job 1', '0')] }), /Nothing is short\./u);
  // 2 boxes of an item counted in pieces, and a line without a place.
  const unknown = said({
    rows: [row('Job 1', '0'), row('Job 2', null, 'unit')],
  });
  assert.doesNotMatch(unknown, /Nothing is short/u);
  assert.match(unknown, /Of 1 line it is not known whether anything is short/u);
  assert.match(unknown, /1 line is in another unit/u);
  assert.match(
    said({ rows: [row('Job 1', null, 'expired')] }),
    /You may not see stock movements, so expired stock could not be taken off for 1 line\./u,
  );
  assert.match(said({}), /Nothing is to be taken\./u);
  const refused = said({
    rows: [row('Job 1', '0')],
    unread: [{ what: 'bookings', denied: false, names: ['Job 2'] }],
  });
  assert.doesNotMatch(refused, /Nothing is|nothing to take/u);
  assert.match(refused, /The bookings of Job 2 could not be read/u);
  assert.doesNotMatch(
    said({ unread: [{ what: 'lines', denied: true, names: ['Job 1'] }] }),
    /Nothing is to be taken/u,
  );
});

test('SHOP-STOCK-1 menu: the pick list is named only where it leads somewhere', () => {
  const shown = { lotExpiry: true, pickList: true, owner: false, added: [] };
  assert.equal(leadsTo(shown, 'pickList'), false);
  assert.equal(leadsTo({ ...shown, owner: true }, 'pickList'), true);
  const added = [{ company: 'b', part: 'pickList' as const, item: null }];
  assert.equal(leadsTo({ ...shown, added }, 'pickList'), true);
  assert.equal(leadsTo({ ...shown, added }, 'lotExpiry'), false);
  assert.equal(
    leadsTo({ ...shown, owner: true, pickList: false, added }, 'pickList'),
    false,
  );
});
