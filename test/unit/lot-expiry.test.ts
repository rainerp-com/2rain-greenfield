/**
 * LOT-EXPIRY-1, without a database: rows pasted from a spreadsheet, the days
 * typed beside arriving lots, what a part of an item is worth, and the page
 * that says it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  arrivalDayName,
  readLotDays,
  typedLotDays,
} from '../../apps/web/src/daily-stock.js';
import {
  renderArrivingLots,
  renderDailyStockPage,
} from '../../apps/web/src/surface-composition.js';
import { lotValue } from '../../packages/postgres-provider/src/lot-expiry-screens.js';

const problem = (text: string) => {
  const read = readLotDays(text);
  return 'problem' in read ? read.problem : null;
};

test('LOT-EXPIRY-1 file: tabs, semicolons or commas, and nothing guessed', () => {
  const row = { row: 1, item: 'Paint, red', lot: 'L 1', expires: '2027-01-31' };
  assert.deepEqual(readLotDays('Paint, red\tL 1\t2027-01-31\r\n\r\n'), {
    rows: [row],
  });
  assert.deepEqual(readLotDays(' Paint, red ; L 1 ; 2027-01-31'), {
    rows: [row],
  });
  assert.deepEqual(readLotDays('Oil,L1,2027-01-31\nOil,L2,2027-02-28'), {
    rows: [
      { row: 1, item: 'Oil', lot: 'L1', expires: '2027-01-31' },
      { row: 2, item: 'Oil', lot: 'L2', expires: '2027-02-28' },
    ],
  });
  assert.match(problem(' \n')!, /at least one row/u);
  assert.match(problem('Item\tLot\tUse by')!, /Row 1: “Use by” is not a day/u);
  // Readable two ways, or no day at all: never turned into one.
  for (const day of ['03/04/2027', '2027-02-30', '31.1.2027', '46053'])
    assert.match(problem(`Oil\tL1\t${day}`)!, /is not a day such as/u, day);
  // The row keeps its own place, blank lines counted.
  assert.match(
    problem('Oil\tL1\t2027-01-31\n\nOil\tL2')!,
    /Row 3 is not three/u,
  );
  assert.match(problem('Paint, red,L1,2027-01-31')!, /Row 1 is not three/u);
  assert.match(problem('Oil\tL\t2027-01-31\n'.repeat(501))!, /at most 500/u);
});

test('LOT-EXPIRY-1 arrival: a typed day is read or refused, never dropped', () => {
  const lots = [
    { itemId: 'i1', item: 'Oil', lot: 'A~"1', expires: null },
    { itemId: 'i1', item: 'Oil', lot: 'B', expires: '2027-05-31' },
  ];
  const [a, b] = lots.map(arrivalDayName) as [string, string];
  assert.deepEqual(typedLotDays(lots, { [a]: ' ' }), { days: [] });
  // B got its day while the page was open: sent along, the database compares.
  assert.deepEqual(
    typedLotDays(lots, { [a]: '2027-01-31', [b]: '2027-06-30' }),
    {
      days: [
        { itemId: 'i1', lot: 'A~"1', expires: '2027-01-31' },
        { itemId: 'i1', lot: 'B', expires: '2027-06-30' },
      ],
    },
  );
  assert.ok('problem' in typedLotDays(lots, { [a]: '2027-02-30' }));
  const html = renderArrivingLots(lots, { [a]: '2027-01-31' });
  assert.match(html, /name="lotDay~i1~A~&quot;1" value="2027-01-31"/u);
  assert.equal(html.match(/type="date"/gu)?.length, 1);
  assert.equal(renderArrivingLots([], {}), '');
});

test('LOT-EXPIRY-1 value: all of an item is its value to the cent, a part is its share', () => {
  const worth = {
    average: 'CAD 3.333333',
    onHand: '3',
    whole: 'CAD 10.00',
    unvalued: '0',
  };
  assert.equal(lotValue(worth, '3'), 'CAD 10.00');
  assert.equal(lotValue(worth, '1'), 'CAD 3.33');
  assert.equal(lotValue(worth, '2.5'), 'CAD 8.33');
  // Nothing is stated for an unknown cost or for two currencies.
  assert.equal(lotValue({ ...worth, average: null }, '1'), null);
  assert.equal(lotValue({ ...worth, average: 'CAD 1 · USD 2' }, '1'), null);
  assert.equal(lotValue(undefined, '1'), null);
  // 10 received at 3.25 and 90 found without a cost: the average is that of
  // the 10, and which lot the 90 are in is not known, so no lot has a value.
  const found = {
    average: 'CAD 3.25',
    onHand: '100',
    whole: 'CAD 32.50',
    unvalued: '90',
  };
  for (const quantity of ['10', '90', '100'])
    assert.equal(lotValue(found, quantity), null, quantity);
});

test('LOT-EXPIRY-1 list: by place; the value only where it was given', () => {
  const lot = (place: string, value?: string | null) => ({
    itemId: 'i1',
    item: 'Oil',
    lot: `L-${place}`,
    place,
    quantity: '2',
    expires: '2027-01-31',
    expired: false,
    ...(value !== undefined && { value }),
  });
  const page = (
    lots: ReturnType<typeof lot>[],
    owner = false,
    more: { valueUnread?: true } = {},
  ) =>
    renderDailyStockPage({
      kind: 'expiry',
      title: 'Expiry dates of lots',
      zone: 'America/Edmonton',
      status: 200,
      companies: [{ id: 'c1', name: 'One' }],
      company: 'c1',
      owner,
      problem: null,
      pasted: '',
      read: {
        today: '2027-01-01',
        mayDate: false,
        rule: { refuse: true, days: 45 },
        days: 45,
        undated: 1,
        ...more,
        lots,
        item: null,
      },
    });
  const seen = page([lot('Yard', 'CAD 6.50'), lot('Shop', null)], true);
  assert.ok(seen.indexOf('<h2>Shop</h2>') < seen.indexOf('<h2>Yard</h2>'));
  assert.match(seen, /CAD 6\.50/u);
  assert.match(seen, /Not known/u);
  assert.match(seen, /1 lot on hand of these items has no day/u);
  assert.match(seen, /value="refuse" checked/u);
  const without = page([lot('Yard')]);
  assert.doesNotMatch(without, /Value at average cost|Not known/u);
  assert.doesNotMatch(without, /could not be worked out/u);
  assert.match(
    page([lot('Yard')], false, { valueUnread: true }),
    /What these lots are worth could not be worked out just now/u,
  );
  assert.doesNotMatch(without, /data-lot-rule|data-lot-days-file/u);
});
