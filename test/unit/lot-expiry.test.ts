/**
 * LOT-EXPIRY-1, without a database: rows pasted from a spreadsheet, the days
 * typed beside arriving lots, what a part of an item is worth, and the page
 * with the company's choice.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  arrivalDayName,
  typedLotDays,
} from '../../apps/web/src/daily-stock.js';
import { lotAnswers } from '../../apps/web/src/engine-answers/numbers.js';
import { renderArrivingLots } from '../../apps/web/src/surface-composition.js';
import { readLotDays } from '../../packages/canonical-model/src/lot-days-list.js';
import { lotSetupEngines } from '../../packages/postgres-provider/src/lot-expiry-action.js';
import { lotValue } from '../../packages/postgres-provider/src/item-worth.js';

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

test('HAND-SCREENS-1 lots: each company by name, what an expired lot needs, and nothing hidden told as nothing', () => {
  const lot = (name: string, more: object = {}) => ({
    itemId: 'i',
    item: 'Paint',
    lot: name,
    place: 'Shelf',
    quantity: '5',
    expires: '2031-01-31',
    expired: false,
    ...more,
  });
  const page = (refuse: boolean, lots: ReturnType<typeof lot>[]) => ({
    mayDate: false,
    rule: { refuse },
    lots,
    item: {
      id: 'i',
      label: 'Paint',
      mode: 'batch' as const,
      unit: 'EA',
      on: true,
      dates: [
        {
          lot: 'X',
          expires: null,
          reason: 'Wrong',
          by: null,
          at: '2031-01-01T12:00:00Z',
        },
      ],
      yeses: [],
    },
  });
  const names = new Map([
    ['a', 'North'],
    ['b', 'South'],
  ]);
  const zone = 'America/Edmonton';
  const alone = lotAnswers(
    [
      {
        company: 'a',
        on: true,
        zone,
        page: page(false, [
          lot('X', { expired: true }),
          lot('X', { place: 'Van', quantity: '2', expired: true }),
          lot('Y', { expires: null }),
        ]),
      },
    ],
    names,
  );
  const [lots, days] = alone;
  const text = (at: number) =>
    Object.values(lots!.rows[at]!.cells).map((cell) => cell.text);
  assert.deepEqual(text(0), [
    'X',
    '5 at Shelf, 2 at Van',
    '2031-01-31',
    'Expired',
  ]);
  assert.deepEqual(text(1), ['Y', '5 at Shelf', 'No date']);
  assert.match(lots!.say.join(' '), /not shipped or taken without a yes/u);
  assert.doesNotMatch(
    JSON.stringify(alone),
    /North/u,
    'one company is not named',
  );
  assert.equal(days!.folded, 'Show 1 entry');
  assert.match(
    JSON.stringify(days!.rows),
    /Taken off.*A person without a name here/u,
  );

  const two = lotAnswers(
    [
      {
        company: 'a',
        on: true,
        zone,
        page: page(true, [lot('X', { expired: true })]),
      },
      { company: 'b', on: true, zone, page: 'withheld' },
    ],
    names,
  );
  assert.match(JSON.stringify(two[0]!.rows), /North/u);
  assert.match(
    two[0]!.say.join(' '),
    /You may not see the stock movements of South, .*North: This company does not let an expired lot go out/u,
  );
  // Only what may not be seen: never "no lot is on hand".
  const hidden = lotAnswers(
    [{ company: 'b', on: true, zone, page: 'withheld' }],
    names,
  );
  assert.doesNotMatch(hidden[0]!.say.join(' '), /No lot|end of its day/u);
  // Nor "nothing was allowed", where somebody shows that part alone.
  assert.deepEqual(
    hidden.slice(1).map(({ state }) => state),
    ['withheld', 'withheld'],
  );
  // Beside a hidden company, an empty one speaks for itself alone.
  const [beside] = lotAnswers(
    [
      { company: 'a', on: true, zone, page: page(true, []) },
      { company: 'b', on: true, zone, page: 'withheld' },
    ],
    names,
  );
  assert.match(
    beside!.say.join(' '),
    /No lot of this item is on hand in North\./u,
  );
  // Turned off since: what was entered stays to be read, and no lot is listed.
  const off = lotAnswers(
    [
      { company: 'a', on: false, zone, page: page(false, []) },
      {
        company: 'b',
        on: false,
        zone,
        page: { ...page(false, []), item: null },
      },
    ],
    names,
  );
  assert.deepEqual(
    off.map(({ source }) => source),
    ['northstar.numbers:source.lot_days'],
  );
  assert.doesNotMatch(JSON.stringify(off), /North/u);
});

test('HAND-SCREENS-2 dates of an item: what it is now is known with the company, and an empty answer is no "no"', async () => {
  const engine = (mode: string, on: readonly string[] = []) =>
    lotSetupEngines({
      lots: {
        shown: () => Promise.resolve({ lotExpiry: true, owner: true }),
        of: () => ({ mayChange: () => Promise.resolve(true) }),
        companies: () =>
          Promise.resolve([
            { id: 'a', label: 'North' },
            { id: 'b', label: 'South' },
          ]),
        followedIn: () => Promise.resolve(mode),
        parts: (_view: unknown, company: string) =>
          Promise.resolve({
            items: new Set(on.includes(company) ? ['i'] : []),
          }),
      } as never,
      queryGateway: {} as never,
    }).find(({ kind }) => kind === 'datesForLots')!;
  const read = (
    mode: string,
    answers: Record<string, string>,
    filled = true,
    on: readonly string[] = [],
  ) =>
    engine(mode, on).read(
      {} as never,
      { entityId: 'x:entity.item', recordId: 'i', company: null } as never,
      answers,
      { filled } as never,
    );
  const first = await read('batch', {}, false);
  assert.ok(first.kind === 'ask');
  assert.deepEqual(first.later, ['on']);
  const chosen = await read('batch', { company: 'b' }, false, ['b']);
  assert.ok(chosen.kind === 'ask');
  assert.deepEqual([chosen.later, chosen.starts.on], [[], 'yes']);
  const empty = await read('batch', { company: 'b', on: '' }, true, [
    'b',
  ]).catch(() => ({ kind: 'went on' as const }));
  assert.ok(empty.kind === 'ask');
  assert.equal(empty.problem, 'Say whether its lots have an expiry date.');
  // Before any question, and not after a yes.
  const serial = await read('unit', { company: 'a' }, false);
  assert.ok(serial.kind === 'refused' && serial.reason === 'said');
  assert.match(serial.sentence ?? '', /^Only an item followed by lot/u);
});
