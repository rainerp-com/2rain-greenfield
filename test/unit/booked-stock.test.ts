/** BOOKED-STOCK-1: the words a person reads about stock a booking holds. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { showsBookedStock } from '../../apps/web/src/booked-stock.js';
import { renderBookedStock } from '../../apps/web/src/component-registry.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { heldAtPlaces } from '../../packages/canonical-model/src/booked-stock.js';
import { translateInventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-service.js';

test('the refusals of booked stock reach the page as whole sentences', () => {
  const said = (message: string, detail?: string) =>
    plainRefusalSentence(
      translateInventoryPostingError({ code: 'P0001', message, detail }),
    );
  assert.equal(
    said('stock.heldByBooking', '{"booked":"1","freeAfter":"-1"}'),
    'This stock is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. Return it or cancel its booking first, then try again.',
  );
  assert.equal(
    said('stock.bookingChanging'),
    'A booking of a unit of this item is being changed right now. Nothing was moved. Try again.',
  );
});

test('a unit read twice is held once, at its own item and place', () => {
  const unit = {
    entityId: 'e',
    recordId: '1',
    name: 'A',
    out: false,
    itemId: 'i',
    locationId: 'p',
  };
  const held = heldAtPlaces([unit, unit, { ...unit, recordId: '2' }]);
  assert.deepEqual(
    [...held].map(([place, units]) => [place, units.length]),
    [['i/p', 2]],
  );
});

test('nothing booked shows nothing; a read that is not theirs says so and shows no figure', () => {
  assert.equal(renderBookedStock(undefined), '');
  assert.equal(renderBookedStock({ status: 'ready', rows: [] }), '');
  const withheld = renderBookedStock({ status: 'withheld' });
  assert.match(withheld, /is not shown to you\./u);
  assert.doesNotMatch(withheld, /\d<|<table/u);
  const shown = renderBookedStock({
    status: 'ready',
    rows: [
      {
        item: '<b>Kit</b>',
        place: 'Yard',
        onHand: '5',
        booked: '1',
        free: '4',
        units: [{ name: 'One', out: true }],
      },
    ],
  });
  assert.match(shown, /&lt;b&gt;Kit/u);
  assert.match(shown, /<td>5<\/td><td>1<\/td><td>4<\/td><td>One \(out\)/u);
});

test('only the two stock Lists carry the table', () => {
  assert.ok(showsBookedStock('northstar.app:query.item_stock_list'));
  assert.ok(showsBookedStock('northstar.app:query.posted_stock_balance_list'));
  assert.ok(!showsBookedStock('northstar.app:query.item_list'));
  assert.ok(!showsBookedStock(undefined));
});
