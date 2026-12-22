/**
 * BUILDER-RESERVE-CAPACITY-1: what of a released line could be reserved,
 * from supplied figures only, with the fulfillment engine's exact decimals
 * and its reserve comparisons.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ReservationCapacityError,
  reservationCapacity,
  type ReservationCapacityInput,
  type ReservationLineFigures,
  type ReservationPlaceFigures,
} from '../../packages/postgres-provider/src/reservation-capacity.js';
import type { ReservationLineRead } from '../../packages/postgres-provider/src/reservation-line-read.js';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LINE: ReservationLineRead = Object.freeze({
  releaseId: 'release-1',
  legalEntityId: id(1),
  orderId: id(10),
  orderRevision: 2,
  lineId: id(11),
  lineRevision: 1,
  itemId: id(20),
  locationId: id(30),
  unit: 'EA',
  quantity: '10',
  availability: 'notEvaluated',
});
const PLACE: ReservationPlaceFigures = Object.freeze({
  releaseId: 'release-1',
  legalEntityId: id(1),
  itemId: id(20),
  locationId: id(30),
  unit: 'EA',
  usable: true,
  onHand: '12',
  held: '0',
});
const FIGURES: ReservationLineFigures = Object.freeze({
  releaseId: 'release-1',
  legalEntityId: id(1),
  orderId: id(10),
  orderRevision: 2,
  lineId: id(11),
  lineRevision: 1,
  itemId: id(20),
  unit: 'EA',
  shipped: '0',
  held: '0',
});

type Change = {
  line?: Partial<Record<keyof ReservationLineRead, unknown>>;
  place?: Partial<Record<keyof ReservationPlaceFigures, unknown>> | null;
  lineFigures?: Partial<Record<keyof ReservationLineFigures, unknown>> | null;
  requested?: string;
};
const input = (change: Change = {}): ReservationCapacityInput =>
  ({
    line: { ...LINE, ...change.line },
    place: change.place === null ? undefined : { ...PLACE, ...change.place },
    lineFigures:
      change.lineFigures === null
        ? undefined
        : { ...FIGURES, ...change.lineFigures },
    ...(change.requested === undefined ? {} : { requested: change.requested }),
  }) as ReservationCapacityInput;
const figures = (change: Change = {}) => {
  const c = reservationCapacity(input(change));
  return { free: c.free, open: c.open, reservable: c.reservable };
};
/** free, open, reservable, as calculated. */
function expect(
  label: string,
  change: Change,
  [free, open, reservable]: [string, string, string],
) {
  assert.deepEqual(
    figures(change),
    { free, open, reservable },
    `${label}: wrong figures`,
  );
}
function refused(name: string, change: Change, reason: string) {
  try {
    reservationCapacity(input(change));
  } catch (error) {
    assert.ok(
      error instanceof ReservationCapacityError,
      `${name}: ${String(error)}`,
    );
    assert.equal(
      error.reason,
      reason,
      `${name}: refused for ${error.reason}: ${error.message}`,
    );
    return error;
  }
  return assert.fail(`${name}: calculated what it should have refused`);
}

test('an untouched line is bounded by the smaller of free stock and its open quantity', () => {
  assert.deepEqual(
    reservationCapacity(input()),
    {
      releaseId: 'release-1',
      orderId: id(10),
      lineId: id(11),
      itemId: id(20),
      locationId: id(30),
      unit: 'EA',
      onHand: '12',
      heldAtPlace: '0',
      free: '12',
      ordered: '10',
      shipped: '0',
      heldOnLine: '0',
      open: '10',
      reservable: '10',
      requested: null,
      basis: 'suppliedFigures',
    },
    'untouched line: wrong figures',
  );
  // Less stock than ordered: the place bounds it.
  expect('stock short', { place: { onHand: '4' } }, ['4', '10', '4']);
});

test('partial fulfillment, the line’s own holds and released holds', () => {
  // Shipped 3 of 10; the line still holds 2 at this place (counted there too).
  expect(
    'partly shipped and held',
    {
      place: { onHand: '9', held: '2' },
      lineFigures: { shipped: '3', held: '2' },
    },
    ['7', '5', '5'],
  );
  // The line's hold is released: it holds nothing at the place or the line.
  expect(
    'hold released',
    {
      place: { onHand: '9', held: '0' },
      lineFigures: { shipped: '3', held: '0' },
    },
    ['9', '7', '7'],
  );
  expect('fully shipped', { lineFigures: { shipped: '10' } }, ['12', '0', '0']);
  // Fully covered by its own holds elsewhere: nothing more to reserve here.
  expect(
    'covered elsewhere',
    { place: { held: '0' }, lineFigures: { held: '10' } },
    ['12', '0', '0'],
  );
});

test('reservations of another line compete for the place, not the line', () => {
  // Another order line holds 11 of the 12 here; this line holds nothing.
  expect('another line holds', { place: { held: '11' } }, ['1', '10', '1']);
  // Held beyond on hand: free is negative, as the read model states it, and
  // nothing is reservable.
  expect('held beyond on hand', { place: { held: '13' } }, ['-1', '10', '0']);
  // An unusable place has nothing free, whatever is on hand.
  expect('unusable place', { place: { usable: false } }, ['0', '10', '0']);
});

test('a requested quantity is refused as the reserve transition refuses it', () => {
  const at = (requested: string, change: Change = {}) =>
    reservationCapacity(input({ ...change, requested })).requested;
  assert.equal(at('10'), '10');
  // The exact boundary holds; one unit of the 18th digit beyond refuses.
  const short = { place: { onHand: '4.000000000000000001' } };
  assert.equal(at('4.000000000000000001', short), '4.000000000000000001');
  const error = refused(
    'one past free',
    { ...short, requested: '4.000000000000000002' },
    'shortage',
  );
  assert.deepEqual(error.figures, {
    available: '4.000000000000000001',
    requested: '4.000000000000000002',
  });
  refused('one past open', { requested: '10.000000000000000001' }, 'open');
  // Shortage is judged before the line's open quantity, as reserve does.
  refused('past both', { place: { onHand: '1' }, requested: '11' }, 'shortage');
  refused('zero requested', { requested: '0' }, 'quantity');
  refused('negative requested', { requested: '-1' }, 'quantity');
  refused(
    '19 fractional digits',
    { requested: '1.0000000000000000001' },
    'quantity',
  );
});

test('exact decimals at the edge of the engine’s precision', () => {
  expect(
    'smallest units',
    {
      line: { quantity: '0.000000000000000003' },
      place: { onHand: '0.000000000000000002' },
    },
    ['0.000000000000000002', '0.000000000000000003', '0.000000000000000002'],
  );
  const big = '99999999999999999999.999999999999999999';
  expect('largest exact', { line: { quantity: big }, place: { onHand: big } }, [
    big,
    big,
    big,
  ]);
  refused(
    'beyond precision',
    { place: { onHand: '100000000000000000000' } },
    'quantity',
  );
  refused('a float', { place: { onHand: 12 } }, 'quantity');
  refused('exponent', { place: { onHand: '1e3' } }, 'quantity');
  refused('padded', { place: { onHand: ' 12' } }, 'quantity');
});

test('absent figures are never zero', () => {
  refused('no place figures', { place: null }, 'missing');
  refused('no line figures', { lineFigures: null }, 'missing');
  refused('no on hand', { place: { onHand: undefined } }, 'missing');
  refused('null held at place', { place: { held: null } }, 'missing');
  refused('no shipped', { lineFigures: { shipped: undefined } }, 'missing');
  refused('no line held', { lineFigures: { held: null } }, 'missing');
  refused('usability unknown', { place: { usable: undefined } }, 'missing');
});

test('inconsistent figures need reconciliation', () => {
  refused(
    'shipped beyond ordered',
    { lineFigures: { shipped: '10.000000000000000001' } },
    'inconsistent',
  );
  refused(
    'negative shipped',
    { lineFigures: { shipped: '-1' } },
    'inconsistent',
  );
  refused(
    'negative line hold',
    { lineFigures: { held: '-1' } },
    'inconsistent',
  );
  refused('negative place hold', { place: { held: '-1' } }, 'inconsistent');
});

test('figures must be for this release, company, revision, line, item, place and unit', () => {
  for (const [name, change, reason] of [
    [
      'place of another release',
      { place: { releaseId: 'release-0' } },
      'stale',
    ],
    [
      'line figures of another release',
      { lineFigures: { releaseId: 'release-0' } },
      'stale',
    ],
    ['stale order revision', { lineFigures: { orderRevision: 1 } }, 'stale'],
    ['stale line revision', { lineFigures: { lineRevision: 2 } }, 'stale'],
    [
      'place in another company',
      { place: { legalEntityId: id(2) } },
      'identity',
    ],
    [
      'line figures in another company',
      { lineFigures: { legalEntityId: id(2) } },
      'identity',
    ],
    ['another order', { lineFigures: { orderId: id(12) } }, 'identity'],
    ['another line', { lineFigures: { lineId: id(13) } }, 'identity'],
    ['another item at the place', { place: { itemId: id(21) } }, 'identity'],
    [
      'another item on the line',
      { lineFigures: { itemId: id(21) } },
      'identity',
    ],
    ['another place', { place: { locationId: id(31) } }, 'identity'],
    ['place unit with trailing space', { place: { unit: 'EA ' } }, 'unit'],
    ['line unit in other case', { lineFigures: { unit: 'ea' } }, 'unit'],
  ] as const)
    refused(name, change as Change, reason);
});
