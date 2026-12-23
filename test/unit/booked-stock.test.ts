/** BOOKED-STOCK-1: the words a person reads about stock a booking holds. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { showsBookedStock } from '../../apps/web/src/booked-stock.js';
import { renderBookedStock } from '../../apps/web/src/component-registry.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  bookingsNote,
  moreNumbers,
  notFree,
} from '../../apps/web/src/stock-numbers.js';
import {
  renderNumbers,
  renderOneNumber,
} from '../../apps/web/src/surface-composition.js';
import { freeToTake } from '../../packages/canonical-model/src/booked-stock.js';
import { reservedUnitSentence } from '../../packages/postgres-provider/src/reserved-unit-refusal.js';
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
    said('stock.heldByBookingAndOrders'),
    'What would be left of this stock is booked or reserved for an order, so this much is not free to take. Nothing was moved. Take less, or release a reservation or cancel a booking first, then try again.',
  );
  assert.equal(
    said('stock.bookingChanging'),
    'A booking of a unit of this item is being changed right now. Nothing was moved. Try again.',
  );
});

test('free to take is on hand less booked less reserved, never below nothing', () => {
  assert.equal(freeToTake(5n, 1n, 0n), 4n);
  assert.equal(freeToTake(5n, 1n, 4n), 0n);
  assert.equal(freeToTake(1n, 1n, 1n), 0n);
});

test('Hand over and Return name the orders in the way, and never one the person may not see', () => {
  const none = { names: [], more: 0, unnamed: true };
  assert.equal(
    reservedUnitSentence('out', none),
    'This unit cannot be handed over yet: its stock there is reserved for an order you may not see. Nothing was moved. Release that reservation first, then try again.',
  );
  assert.match(
    reservedUnitSentence('back', {
      names: ['sales order SO-1', 'sales order SO-2'],
      more: 2,
      unnamed: true,
    }),
    /cannot be returned yet: .* reserved for sales order SO-1, sales order SO-2, 2 more and an order you may not see\./u,
  );
});

test('nothing booked shows nothing; a read that is not theirs says so and shows no figure', () => {
  assert.equal(renderBookedStock(undefined), '');
  const ready = {
    status: 'ready',
    rows: [],
    morePlaces: 0,
    uncounted: { count: 0, names: [] },
  } as const;
  assert.equal(renderBookedStock(ready), '');
  const withheld = renderBookedStock({ status: 'withheld' });
  assert.match(withheld, /is not shown to you\./u);
  assert.doesNotMatch(withheld, /\d<|<table/u);
  // A read that failed is not a right the person lacks.
  const failed = renderBookedStock({ status: 'failed' });
  assert.match(failed, /could not be worked out here\./u);
  assert.doesNotMatch(failed, /not shown to you|<table/u);
  const row = {
    item: '<b>Kit</b>',
    place: 'Yard',
    onHand: '5',
    booked: '1',
    reserved: '3',
    free: '1',
    units: [{ name: 'One', out: true }],
    moreUnits: 0,
  };
  const shown = renderBookedStock({ ...ready, rows: [row] });
  assert.match(shown, /&lt;b&gt;Kit/u);
  assert.match(
    shown,
    /<td>5<\/td><td>1<\/td><td>3<\/td><td>1<\/td><td>One \(out\)<\/td>/u,
  );
  assert.doesNotMatch(shown, /not counted|not in this table/u);
  // Without the right to read reservations, no figure is called free.
  assert.match(
    renderBookedStock({
      ...ready,
      rows: [{ ...row, reserved: null, free: null, moreUnits: 4 }],
      morePlaces: 2,
    }),
    /<td>1<\/td><td>Not shown to you<\/td><td>Not shown to you<\/td><td>One \(out\), 4 more<\/td>.*2 more places hold booked stock and are not in this table\./u,
  );
});

test('booked units no figure can count are named beside the table, or alone', () => {
  const ready = { status: 'ready', rows: [], morePlaces: 0 } as const;
  const one = renderBookedStock({
    ...ready,
    uncounted: { count: 1, names: ['Old saw'] },
  });
  assert.match(
    one,
    /1 booked unit has no item or place and is not counted: Old saw\./u,
  );
  assert.doesNotMatch(one, /<table/u);
  assert.match(
    renderBookedStock({ ...ready, uncounted: { count: 3, names: ['A', 'B'] } }),
    /3 booked units have no item or place and are not counted: A, B, 1 more\./u,
  );
});

test('only the two stock Lists carry the table', () => {
  assert.ok(showsBookedStock('northstar.app:query.item_stock_list'));
  assert.ok(showsBookedStock('northstar.app:query.posted_stock_balance_list'));
  assert.ok(!showsBookedStock('northstar.app:query.item_list'));
  assert.ok(!showsBookedStock(undefined));
});

test('BOOKED-NUMBER-1: a booked number is refused by its own name, a list says one is missing, and a typed one says why', () => {
  const said = (detail: Record<string, string>) =>
    plainRefusalSentence(
      translateInventoryPostingError({
        code: 'P0001',
        message: 'stock.numberHeldByBooking',
        detail: JSON.stringify(detail),
      }),
    );
  assert.equal(
    said({ trackingNumber: 'D-2', booked: '1', onHandAfter: '0' }),
    'Number D-2 is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. Take another number, or less of a lot, or return it or cancel its booking first, then try again.',
  );
  assert.match(
    said({ trackingNumber: 'P-1', booked: '1', onHandAfter: '4' }) ?? '',
    /^Number P-1 .*, and an order reserves some of it, so this much is not free to take\. Nothing was moved\./u,
  );
  assert.equal(
    moreNumbers({ rows: [{ number: 'D-1', free: '1' }], total: 1 }),
    null,
  );
  assert.equal(
    moreNumbers({ rows: [{ number: 'D-1', free: '1' }], total: 3, booked: 2 }),
    '1 of the 3 numbers here are listed. Type any other one. 2 more are booked and not listed. Type one to see for what.',
  );
  const here = {
    rows: [
      { number: 'D-2', free: '0', booked: 'is booked for Smith' },
      { number: 'P-1', free: '9', booked: 'is booked for Smith' },
      { number: 'D-3', free: '0' },
    ],
    total: 1,
  };
  assert.equal(
    notFree([{ number: 'd-2', quantity: '1' }], here),
    'Number d-2 is booked for Smith, so it cannot be taken here.',
  );
  assert.equal(
    notFree([{ number: 'P-1', quantity: '10' }], here),
    'Only 9 of P-1 can be taken here. Some of it is booked for Smith.',
  );
  assert.equal(
    notFree([{ number: 'D-3', quantity: '1' }], here),
    'Number D-3 is here, but it is kept for something else.',
  );
});

test('BOOKED-NUMBER-1: where bookings could not be read, every kind of list says so and stays a list', () => {
  const here = { rows: [{ number: 'D-1', free: '1' }], total: 1 };
  const unread = { ...here, bookingsUnknown: true } as const;
  assert.equal(bookingsNote(here), null);
  const row = { key: 'k', label: 'Numbers', value: '', attributes: '' };
  for (const mode of ['unit', 'batch'] as const) {
    const listed = (onHand: Parameters<typeof renderNumbers>[0]['onHand']) =>
      renderNumbers({ ...row, mode, onHand });
    assert.doesNotMatch(listed(here), /unchecked/u);
    assert.match(listed(unread), /k~D-1.*Bookings could not be checked here/su);
    assert.match(
      listed({ ...unread, rows: [], total: 0 }),
      /No number is free here.*Bookings could not be checked here/su,
    );
  }
  assert.doesNotMatch(renderOneNumber('k', here, '', ''), /unchecked/u);
  // Few numbers stay a choice; many stay a search box.
  assert.match(
    renderOneNumber('k', unread, '', ''),
    /^<select.*D-1.*Bookings could not be checked here/su,
  );
  assert.match(
    renderOneNumber('k', { ...unread, total: 9 }, '', ''),
    /^<input.*D-1.*Bookings could not be checked here/su,
  );
});
