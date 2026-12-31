/**
 * ROUTES-3C: the work of one day over what goes out on it, against figures
 * worked out by hand. The two types are made up: a round and a call.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import type { BoundPlacePlan } from '../../packages/canonical-model/src/place-plan.js';
import {
  canBeTried,
  firstOfDay,
  leftBefore,
  ordersFor,
  planDay,
  type DayAsked,
  type DayStop,
  type DayTrip,
} from '../../packages/canonical-model/src/place-plan-day.js';
import {
  planTrip,
  tripHolds,
  type PlanPin,
  type PlanTripRow,
} from '../../packages/canonical-model/src/place-plan-route.js';

const AT = (clock: string) => Date.parse(`2027-01-05T${clock}:00Z`) / 1000;
/** So many km east of the start, on the equator: at 60 km an hour a km is a
 * minute. */
const east = (km: number): PlanPin => ({
  latitude: '0',
  longitude: ((km * 1000 * 180) / (6_371_008.8 * Math.PI)).toFixed(8),
});
const number = (fieldId: string, ...path: string[]) => ({
  path,
  fieldId,
  entityIds: path,
  label: fieldId,
});
const plan = (day: BoundPlacePlan['day'] = {}): BoundPlacePlan => ({
  schemaVersion: 'v6',
  entityId: 'call',
  tripRelationId: 'round',
  orderFieldId: 'turn',
  placeFieldId: 'where',
  fromFieldId: 'opens',
  untilFieldId: 'shuts',
  within: 'finish',
  minutesFieldId: 'takes',
  leftOut: [],
  leavesFieldId: 'sets off',
  startFieldId: 'base',
  ends: 'start',
  speed: 60,
  does: {
    fieldId: 'what',
    brings: ['bring'],
    collects: ['fetch'],
    reloads: ['again'],
  },
  carriers: [
    {
      relationId: 'deck',
      reach: 'anywhere',
      entityId: 'deck',
      label: 'Deck',
    },
  ],
  limits: [
    {
      label: 'Weight',
      kind: 'sum',
      amount: [number('weight')],
      over: ['deck'],
      counts: [],
      most: [number('most', 'deck')],
      passing: 'refuse',
      ungiven: 'refuse',
    },
  ],
  label: 'Call',
  tripEntityId: 'round type',
  tripLabel: 'Round',
  titleFieldIds: ['name'],
  tripTitleFieldIds: ['name'],
  listQueryId: 'calls',
  tripListQueryId: 'rounds',
  names: {},
  loadQueryIds: [],
  day,
});
const call = (
  id: string,
  km: number,
  more: Partial<DayStop> & {
    readonly what?: string;
    readonly weight?: string;
  } = {},
): DayStop => {
  const { what = 'none', weight = '0', ...rest } = more;
  return {
    id,
    title: id,
    order: null,
    place: east(km),
    from: null,
    until: null,
    minutes: '10',
    says: new Map([['what', what]]),
    numbers: new Map([['weight', weight]]),
    urgent: 0,
    keep: false,
    ...rest,
  };
};
const round = (
  id: string,
  stops: readonly DayStop[] = [],
  {
    until = '18:00',
    ...more
  }: Partial<PlanTripRow> & { readonly until?: string } = {},
): DayTrip => ({
  trip: {
    id,
    leaves: AT('07:00'),
    back: null,
    start: east(0),
    carriers: new Set(['deck']),
    numbers: new Map([['deck most', '10']]),
    ...more,
  },
  stops: stops.map((stop, n) => ({ ...stop, order: n + 1 })),
  until: AT(until),
});
const asked = (more: Partial<DayAsked>): DayAsked => ({
  plan: plan(),
  trips: [],
  free: [],
  anyDay: [],
  mayTakeOut: true,
  ...more,
});
/** What each goes to then, in order; and every one of them holds. */
function routesOf(of: DayAsked) {
  const found = planDay(of);
  const stops = new Map(
    [...of.trips.flatMap((one) => one.stops), ...of.free, ...of.anyDay].map(
      (one) => [one.id, one],
    ),
  );
  for (const { tripId, stopIds } of found.routes) {
    const { trip, until } = of.trips.find((one) => one.trip.id === tripId)!;
    const then = planTrip(
      of.plan,
      trip,
      stopIds.map((id, n) => ({ ...stops.get(id)!, order: n + 1 })),
      String,
    );
    assert.equal(tripHolds(then), 'yes');
    assert.ok(then.back! <= until);
  }
  return {
    ...found,
    goes: Object.fromEntries(
      found.routes.map(({ tripId, stopIds }) => [tripId, stopIds.join(' ')]),
    ),
  };
}

test('each piece goes where it costs least, and a second look says the same', () => {
  // Six hours out and back, so one round cannot do both sides.
  const of = asked({
    trips: [
      round('A', [], { until: '11:00' }),
      round('B', [], { until: '11:00' }),
    ],
    free: [call('e1', 60), call('w1', -60), call('e2', 80), call('w2', -80)],
  });
  const found = routesOf(of);
  assert.equal(found.better, true);
  assert.deepEqual(found.notPlaced, []);
  const sides = Object.values(found.goes)
    .map((one) => one.split(' ').sort().join(' '))
    .sort();
  assert.deepEqual(sides, ['e1 e2', 'w1 w2']);
  assert.deepEqual(
    planDay({
      ...of,
      trips: of.trips.toReversed(),
      free: of.free.toReversed(),
    }).routes.toSorted((a, b) => (a.tripId < b.tripId ? -1 : 1)),
    found.routes.toSorted((a, b) => (a.tripId < b.tripId ? -1 : 1)),
  );
});

test('nothing is changed where nothing is gained', () => {
  // The same way round backwards, or both rounds the other way about, costs
  // the same; so does an order that saves less than a minute.
  const of = asked({
    trips: [
      round('A', [call('a', 40), call('b', 20)], { until: '09:00' }),
      round('B', [call('c', -20), call('d', -40)], { until: '09:00' }),
    ],
  });
  const found = routesOf(of);
  assert.deepEqual(found.goes, { A: 'a b', B: 'c d' });
  assert.equal(found.better, false);
  // One more: the others keep their round and their turns.
  const more = routesOf({ ...of, free: [call('n', -30, { minutes: '5' })] });
  assert.deepEqual(more.goes, { A: 'a b', B: 'c n d' });
  assert.equal(more.better, true);
});

test('a worse order is put right', () => {
  // 40 + 30 + 20 + 30 minutes of driving are 120; one way out and back is 80.
  const found = routesOf(
    asked({
      trips: [round('A', [call('far', 40), call('near', 10), call('mid', 30)])],
    }),
  );
  assert.equal(found.better, true);
  assert.ok(['near mid far', 'far mid near'].includes(found.goes.A!));
});

test('the more urgent goes first; else what is in a trip stays there', () => {
  // Room for one of them: 40 minutes there and back, and ten there.
  const day = (urgent: number, more: Partial<DayAsked> = {}) =>
    routesOf(
      asked({
        trips: [round('A', [call('was', 20)], { until: '07:55' })],
        free: [call('new', 20, { urgent })],
        ...more,
      }),
    );
  const same = day(0);
  assert.deepEqual([same.goes, same.better], [{ A: 'was' }, false]);
  assert.deepEqual([same.notPlaced, same.takenOut], [['new'], []]);
  const first = day(1);
  assert.deepEqual([first.goes, first.better], [{ A: 'new' }, true]);
  assert.deepEqual([first.notPlaced, first.takenOut], [[], ['was']]);
  // A link that may not be empty: nobody is put out, and the round is left.
  const never = day(1, { mayTakeOut: false });
  assert.deepEqual(
    [never.leftAlone, never.takenOut, never.better],
    [['A'], [], false],
  );
});

test('what stays begins when it does now, and the new one goes round it', () => {
  // Kept is reached at 07:30 (it leaves at 07:00), and done at 07:40.
  const trips = [round('A', [call('kept', 30, { keep: true })])];
  const found = routesOf(asked({ trips, free: [call('new', 10)] }));
  // On the way there it would make it later; on the way back it does not.
  assert.deepEqual(found.goes, { A: 'kept new' });
  // It does not change its round either, however near another one starts.
  const near = routesOf(
    asked({ trips: [...trips, round('B', [], { start: east(29) })] }),
  );
  assert.deepEqual([near.goes, near.better], [{ A: 'kept', B: '' }, false]);
});

test('what says no day goes along whole, or not at all', () => {
  const day = (until: string) =>
    routesOf(
      asked({
        trips: [round('A', [], { until })],
        free: [call('due', 20, { until: AT('12:00') })],
        anyDay: [call('some', 21), call('time', 22)],
      }),
    );
  const all = day('12:00');
  assert.equal(all.anyDay, 'placed');
  assert.equal(all.goes.A!.split(' ').length, 3);
  // 40 minutes of driving and ten there: room for one of the two at most.
  const none = day('08:05');
  assert.equal(none.anyDay, 'left');
  assert.deepEqual(none.goes, { A: 'due' });
  assert.deepEqual(none.notPlaced, []);
});

test('it loads once: what does not fit on the deck does not go', () => {
  const bring = (id: string, km: number, weight: string) =>
    call(id, km, { what: 'bring', weight });
  const fetch = (id: string, km: number, weight: string) =>
    call(id, km, { what: 'fetch', weight });
  const two = routesOf(
    asked({
      trips: [round('A')],
      free: [bring('six', 10, '6'), bring('five', 20, '5')],
    }),
  );
  assert.equal(two.goes.A!.split(' ').length, 1);
  assert.equal(two.notPlaced.length, 1);
  // Fetched once there is room: after it brought the first.
  const back = routesOf(
    asked({
      trips: [round('A')],
      free: [fetch('back', 10, '10'), bring('out', 20, '10')],
    }),
  );
  assert.deepEqual(back.goes, { A: 'out back' });
  // On a round without a deck nothing stands.
  const bare = routesOf(
    asked({
      trips: [round('A', [], { carriers: new Set(), numbers: new Map() })],
      free: [bring('six', 10, '6'), call('talk', 10)],
    }),
  );
  assert.deepEqual([bare.goes, bare.notPlaced], [{ A: 'talk' }, ['six']]);
});

test('one round less, waiting, and rounds of the same length: as the company says', () => {
  const trips = [round('A', [call('a', 30)]), round('B', [call('b', -30)])];
  // Together they drive as far as by themselves.
  assert.equal(routesOf(asked({ trips })).better, false);
  const one = routesOf(asked({ trips, plan: plan({ tripCosts: 30 }) }));
  assert.equal(one.better, true);
  assert.deepEqual(
    Object.values(one.goes)
      .map((ids) => ids.length)
      .sort(),
    [0, 3],
  );
  // Two on one side: ten minutes more of driving for two even rounds.
  const uneven = [
    round('A', [
      call('a', 30, { minutes: '60' }),
      call('b', 30, { minutes: '60' }),
    ]),
    round('B'),
  ];
  assert.equal(routesOf(asked({ trips: uneven })).better, false);
  const even = routesOf(
    asked({ trips: uneven, plan: plan({ unevenCosts: '2' }) }),
  );
  assert.equal(even.better, true);
  assert.deepEqual(
    Object.values(even.goes).map((ids) => ids.length),
    [1, 1],
  );
});

test('what is no part of a plan of the day is said before anything is tried', () => {
  const p = plan();
  const why = (one: DayTrip) =>
    leftBefore(p, one, planTrip(p, one.trip, one.stops, String));
  assert.equal(why(round('A', [call('a', 1)])), null);
  assert.equal(why(round('A', [call('a', 1, { what: 'again' })])), 'reloads');
  assert.equal(why(round('A', [call('a', 1, { minutes: null })])), 'unknown');
  assert.equal(why(round('A', [], { until: '06:00' })), 'never');
  const booked = (named: string | null) => ({
    now: 0,
    roles: new Map([
      ['deck', { named, live: { unitId: 'x', from: 0, until: AT('18:00') } }],
    ]),
  });
  assert.equal(why(round('A', [], { booked: booked('y') })), 'booked');
  assert.equal(why(round('A', [], { booked: booked('x') })), null);
  assert.equal(canBeTried(p, call('a', 1)), true);
  assert.equal(canBeTried(p, call('a', 1, { keep: true })), false);
  assert.equal(canBeTried(p, call('a', 1, { what: 'again' })), false);
  assert.equal(canBeTried(p, call('a', 1, { from: 9, until: 8 })), false);
});

test('one yes takes the most urgent first, then what shuts first', () => {
  const free = [
    call('late', 1, { until: 9 }),
    call('soon', 1, { until: 5 }),
    call('open', 1),
    call('rush', 1, { urgent: 1 }),
  ];
  assert.deepEqual(
    firstOfDay(free, 3).map(({ id }) => id),
    ['rush', 'soon', 'late'],
  );
  assert.deepEqual(firstOfDay(free, -1), []);
  // Where nobody may change trips, a better one is no reason.
  const trips = [round('A', [call('a', 30)]), round('B', [call('b', 30)])];
  const of = asked({ trips, plan: plan({ tripCosts: 30 }) });
  assert.equal(planDay(of).better, true);
  assert.equal(planDay({ ...of, stay: true }).better, false);
});

test('as few numbers change as there can be', () => {
  const edits = (...orders: (number | null)[]) =>
    ordersFor(orders.map((order, n) => ({ id: String(n), order })))!
      .map(({ id, order }) => `${id}:${String(order)}`)
      .join(' ');
  assert.equal(edits(1, 2, 3), '');
  assert.equal(edits(10, 20, 30), '');
  assert.equal(edits(10, null, 20), '1:11');
  assert.equal(edits(1, null, 2, 3), '1:2 2:3 3:4');
  assert.equal(edits(3, 1, 2), '1:4 2:5');
  assert.equal(edits(null, 5, 9), '0:1');
  // The second seven stands with the eight.
  assert.equal(edits(7, 7, 8), '0:1');
  for (const orders of [
    [4, 1, 9, null, 2, 10],
    [null, null, 1],
    [5, 4, 3, 2, 1],
  ]) {
    const by = new Map(
      ordersFor(orders.map((order, n) => ({ id: String(n), order })))!.map(
        (one) => [one.id, one.order],
      ),
    );
    const then = orders.map((order, n) => by.get(String(n)) ?? order!);
    assert.ok(then.every((one, n) => one > (then[n - 1] ?? 0)));
  }
});

test('a number that may not be changed stays, and the others go round it', () => {
  const edits = (...orders: (number | null | string)[]) =>
    ordersFor(
      orders.map((order, n) => ({
        id: String(n),
        order: typeof order === 'string' ? Number(order) : order,
        ...(typeof order === 'string' && { fixed: true as const }),
      })),
    )
      ?.map(({ id, order }) => `${id}:${String(order)}`)
      .join(' ');
  // A text is one that is fixed. More would stay without it.
  assert.equal(edits(5, '3', 6, 7), '0:1');
  assert.equal(edits(5, 6, '3', 7), '0:1 1:2');
  assert.equal(edits(5, 6, 7, '3'), undefined);
  assert.equal(edits(9, '1'), undefined);
  assert.equal(edits('2', null, '3'), undefined);
  assert.equal(edits('2', null, '4'), '1:3');
  assert.equal(edits('4', '2'), undefined);
  // Number 1 stands there: the new one goes behind it, though before it costs
  // the same.
  const trips = [
    {
      ...round('A'),
      stops: [
        { ...call('shut', 30, { keep: true }), order: 1, fixed: true as const },
      ],
    },
  ];
  const found = routesOf(asked({ trips, free: [call('new', 10)] }));
  assert.deepEqual(found.goes, { A: 'shut new' });
});

test('twenty rounds and a hundred calls: how long it takes', (t) => {
  let seed = 7;
  const roll = (below: number) =>
    (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % below;
  const spot = (id: string) =>
    call(id, 0, {
      place: {
        latitude: ((roll(2_000) - 1_000) / 1_000).toFixed(4),
        longitude: ((roll(2_000) - 1_000) / 1_000).toFixed(4),
      },
      what: ['bring', 'fetch', 'none'][roll(3)]!,
      weight: String(1 + roll(4)),
      ...(roll(2) && { until: AT(`${String(10 + roll(7))}:00`) }),
    });
  const trips = Array.from({ length: 20 }, (_, n) =>
    round(`r${String(n)}`, [], { until: '17:00' }),
  );
  const began = performance.now();
  const found = routesOf(
    asked({
      trips,
      free: Array.from({ length: 100 }, (_, n) => spot(`s${String(n)}`)),
    }),
  );
  t.diagnostic(
    `${String(Math.round(performance.now() - began))} ms, ${String(found.notPlaced.length)} not placed`,
  );
  assert.ok(found.better);
});
