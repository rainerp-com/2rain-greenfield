/**
 * ROUTES-2D: first, last, before another, and late by at most so much, against
 * figures worked out by hand; then small made-up days against every plan.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkRoute,
  type RouteWindow,
} from '../../packages/canonical-model/src/route-check.js';
import { RouteInputError } from '../../packages/canonical-model/src/route-load.js';
import {
  fitInRoutes,
  planRoutes,
  routeWishCircle,
  type PlannedRoute,
  type RoutePlan,
  type RouteRunner,
  type RouteSearchInput,
  type RouteWish,
  type RouteWork,
} from '../../packages/canonical-model/src/route-search.js';
import { routeCrowded } from '../../packages/canonical-model/src/route-turns.js';

const M = 60;
const at = (clock: string) => {
  const [h, m] = clock.split(':').map(Number);
  return (h! * 60 + m!) * M;
};
const span = (from: string, until: string): RouteWindow => ({
  from: at(from),
  until: at(until),
});
/** Places on a line: "12" lies 12 minutes from "0". */
const line = (from: string, to: string) => {
  const far = Math.abs(Number(from) - Number(to));
  return { seconds: far * M, distance: far };
};
/** Ten minutes there, and something brought from the base. */
const work = (
  id: string,
  placeId: string,
  stop = {},
  more: Partial<RouteWork> = {},
  weight = 1,
): RouteWork => ({
  id,
  name: id,
  priority: 1,
  stops: [
    {
      id,
      placeId,
      windows: [],
      within: 'begin',
      mayBeLate: false,
      seconds: 10 * M,
      ...stop,
    },
  ],
  goods: [
    {
      id: `${id} goods`,
      amounts: new Map([['weight', weight]]),
      on: 0,
      off: 0,
      aside: 0,
      from: 'base',
      to: { stopId: id },
    },
  ],
  keep: null,
  ...more,
});
const runner = (id: string, more: Partial<RouteRunner> = {}): RouteRunner => ({
  id,
  name: id,
  from: at('06:00'),
  until: at('18:00'),
  startPlaceId: '0',
  end: { placeId: '0' },
  base: {
    placeId: '0',
    windows: [],
    within: 'begin',
    mayBeLate: false,
    seconds: 0,
  },
  carriers: [{ id: `${id} deck`, reach: 'anywhere' }],
  limits: [
    {
      id: `${id} weight`,
      kind: 'sum',
      measureId: 'weight',
      carrierIds: [`${id} deck`],
      counts: 0,
      most: 10,
      passing: 'refuse',
      ungiven: 'refuse',
    },
  ],
  onBoard: [],
  ...more,
});
const day = (more: Partial<RouteSearchInput>): RouteSearchInput => ({
  runners: [runner('one')],
  work: [],
  prices: { travel: 1, wait: 0, aside: 0, late: 1, uneven: 0, runner: 0 },
  travel: line,
  suits: () => 0,
  ...more,
});
const first = (workId: string): RouteWish => ({ kind: 'first', workId });
const last = (workId: string): RouteWish => ({ kind: 'last', workId });
const before = (workId: string, otherId: string): RouteWish => ({
  kind: 'before',
  workId,
  otherId,
});

/** The wishes that are not kept, worked out from the routes alone. */
function missed(input: RouteSearchInput, routes: readonly PlannedRoute[]) {
  const stopsOf = (id: string) =>
    input.work.find((one) => one.id === id)!.stops.map((one) => one.id);
  const where = (id: string) =>
    routes.find(({ stops }) => stops.includes(stopsOf(id)[0]!));
  const time = (id: string) =>
    where(id)?.checked.times!.stops.filter(({ stopId }) =>
      stopsOf(id).includes(stopId),
    );
  return (input.wishes ?? []).filter((wish) => {
    const stops = where(wish.workId)?.stops.filter((id) => id !== null);
    if (!stops) return false;
    if (wish.kind === 'first') return stops[0] !== stopsOf(wish.workId)[0];
    if (wish.kind !== 'before')
      return stops.at(-1) !== stopsOf(wish.workId).at(-1);
    const [one, two] = [time(wish.workId)!, time(wish.otherId)];
    return !!two && one.at(-1)!.leaves > two[0]!.begins;
  });
}
function sound(input: RouteSearchInput, routes: readonly PlannedRoute[]) {
  for (const route of routes) {
    const again = checkRoute({ ...route.input, travel: input.travel });
    assert.ok(again.times);
    assert.deepEqual(again.times, route.checked.times);
  }
  assert.deepEqual(
    routeCrowded(
      input.shared ?? [],
      routes.flatMap(({ turns }) => turns),
    ),
    [],
  );
}
const planned = (more: Partial<RouteSearchInput>) => {
  const input = day(more);
  const plan = planRoutes(input);
  sound(input, plan.routes);
  assert.deepEqual(plan.notKept, missed(input, plan.routes));
  return plan;
};
const orders = (plan: RoutePlan) =>
  Object.fromEntries(plan.routes.map((one) => [one.runnerId, one.stops]));

test('ROUTES-2D first and last of the day, whatever it costs', () => {
  const three = [work('a', '10'), work('b', '20'), work('c', '30')];
  // Out and back is 60 minutes in any order that turns once.
  assert.equal(planned({ work: three }).cost, 60 * M);
  // To 20 and back to 10 for it: 20 + 10 + 20 + 30.
  const b = planned({ work: three, wishes: [first('b'), last('c')] });
  assert.deepEqual(orders(b), { one: ['b', 'a', 'c'] });
  assert.deepEqual([b.cost, b.notKept], [80 * M, []]);
  // The base may come before, and between; it is no stop of the day.
  const loads = planned({
    work: [work('a', '10', {}, {}, 10), work('b', '20', {}, {}, 10)],
    wishes: [first('b')],
  });
  assert.deepEqual(orders(loads), { one: ['b', null, 'a'] });
  // Brought and collected: its first stop is first, its last stop is last.
  const pair = work(
    'pair',
    '5',
    {},
    {
      stops: ['5', '6'].map((placeId) => ({
        ...work('x', placeId).stops[0]!,
        id: `pair ${placeId}`,
      })),
      goods: [],
    },
  );
  const both = planned({
    work: [...three, pair],
    wishes: [first('pair'), last('pair')],
  });
  assert.deepEqual(both.notKept, []);
  assert.deepEqual(
    [both.routes[0]!.stops[0], both.routes[0]!.stops.at(-1)],
    ['pair 5', 'pair 6'],
  );
});

test('ROUTES-2D a wish leaves nothing out and passes no limit; it is named', () => {
  // "late" opens at 10:00, and "soon" is over at 07:00.
  const soon = work('soon', '10', { windows: [span('06:00', '07:00')] });
  const late = work('late', '20', { windows: [span('10:00', '11:00')] });
  const plan = planned({ work: [soon, late], wishes: [first('late')] });
  assert.deepEqual(orders(plan), { one: ['soon', 'late'] });
  assert.deepEqual(plan.notKept, [first('late')]);
  // With a second runner both can be had.
  assert.deepEqual(
    planned({
      runners: [runner('one'), runner('two')],
      work: [soon, late],
      wishes: [first('late')],
    }).notKept,
    [],
  );
  // Two that want to be first with one runner: one of them is.
  const two = planned({
    work: [work('a', '10'), work('b', '20')],
    wishes: [first('a'), first('b')],
  });
  assert.equal(two.notKept.length, 1);
  // Work that is not placed is named for that, and no wish of it.
  const none = planned({
    work: [work('a', '10'), work('b', '20', {}, {}, 11)],
    wishes: [first('b'), before('b', 'a'), before('a', 'b')],
  });
  assert.deepEqual(
    [none.notPlaced.map(({ workId }) => workId), none.notKept],
    [['b'], []],
  );
});

test('ROUTES-2D before another: with one runner, and between two', () => {
  const [a, b] = [work('a', '10'), work('b', '20')];
  assert.deepEqual(
    orders(planned({ work: [a, b], wishes: [before('b', 'a')] })),
    {
      one: ['b', 'a'],
    },
  );
  const suits = (id: string, who: string) =>
    (id === 'b') === (who === 'two') ? 0 : null;
  const runners = [runner('one'), runner('two')];
  const times = (more: Partial<RouteSearchInput>) => {
    const plan = planned({ runners, suits, ...more });
    const all = plan.routes.flatMap(({ checked }) => checked.times!.stops);
    const of = (id: string) => all.find(({ stopId }) => stopId === id)!;
    return {
      a: [of('a').begins / M - 360, of('a').leaves / M - 360],
      b: [of('b').begins / M - 360, of('b').leaves / M - 360],
      missed: plan.notKept.length,
    };
  };
  // Alone each begins at once: "a" at 06:10, "b" from 06:20 to 06:30.
  assert.deepEqual(times({ work: [a, b] }), {
    a: [10, 20],
    b: [20, 30],
    missed: 0,
  });
  assert.deepEqual(times({ work: [a, b], wishes: [before('b', 'a')] }), {
    a: [30, 40],
    b: [20, 30],
    missed: 0,
  });
  // Who comes first has to go out sooner than it would alone: "b" opens until
  // 12:00 and would be waited for until 08:00, "a" must begin by 08:20.
  const wait = {
    work: [
      work('a', '10', { windows: [span('07:00', '08:20')] }),
      work('b', '20', { windows: [span('08:00', '12:00')] }),
    ],
    wishes: [before('b', 'a')],
  };
  assert.deepEqual(times(wait), { a: [130, 140], b: [120, 130], missed: 0 });
  // Not to be had: "a" must begin before "b" can. Both are done, and it says so.
  const never = times({
    work: [
      work('a', '10', { windows: [span('07:00', '07:20')] }),
      wait.work[1]!,
    ],
    wishes: [before('b', 'a')],
  });
  assert.equal(never.missed, 1);
  // Three in a row, with three runners.
  const row = planned({
    runners: ['one', 'two', 'three'].map((id) => runner(id)),
    work: ['a', 'b', 'c'].map((id) => work(id, '30')),
    suits: (id, who) =>
      ({ a: 'one', b: 'two', c: 'three' })[id] === who ? 0 : null,
    wishes: [before('c', 'b'), before('b', 'a')],
  });
  assert.deepEqual(row.notKept, []);
  assert.deepEqual(
    row.routes.map((one) => one.checked.times!.stops.at(-1)!.begins / M - 360),
    [50, 30, 40],
  );
});

test('ROUTES-2D before another, and one place to load', () => {
  // "a" would load first, as it has less time; but "b" has to be there before.
  const base = { ...runner('one').base!, sharedId: 'door', seconds: 30 * M };
  const plan = planned({
    runners: [runner('one', { base }), runner('two', { base })],
    suits: (id, who) => ((id === 'b') === (who === 'two') ? 0 : null),
    work: [
      work('a', '10', { windows: [span('06:00', '09:00')] }),
      work('b', '20', { windows: [span('06:00', '12:00')] }),
    ],
    shared: [{ id: 'door', most: 1, taken: [] }],
    wishes: [before('b', 'a')],
  });
  assert.deepEqual([plan.notPlaced, plan.notKept], [[], []]);
  // Not to be had, and the turns are short as well: both still go out.
  const never = planned({
    runners: [runner('one', { base }), runner('two', { base })],
    suits: (id, who) => ((id === 'b') === (who === 'two') ? 0 : null),
    work: [
      work('a', '10', { windows: [span('07:00', '07:05')] }),
      work('b', '20', { windows: [span('07:15', '07:25')] }),
    ],
    shared: [{ id: 'door', most: 1, taken: [] }],
    wishes: [before('b', 'a')],
  });
  assert.deepEqual([never.notPlaced, never.notKept], [[], [before('b', 'a')]]);
});

test('ROUTES-2D late by at most so much, and no more', () => {
  const until = (lateBy?: number, stop = {}) => {
    const input = day({
      runners: [runner('one', { from: at('08:00') })],
      work: [
        work('a', '30', {
          windows: [span('07:00', '08:10')],
          mayBeLate: true,
          ...(lateBy !== undefined && { lateBy: lateBy * M }),
          ...stop,
        }),
      ],
    });
    const plan = planRoutes(input);
    sound(input, plan.routes);
    const [none] = plan.notPlaced;
    return none
      ? none.reason.kind === 'notEvenAlone' && none.reason.because[0]!.problems
      : plan.routes[0]!.checked.times!.late / M;
  };
  // There at 08:30, twenty minutes late.
  assert.deepEqual([until(), until(20)], [20, 20]);
  assert.deepEqual(until(19), [{ kind: 'tooLate', stopId: 'a', by: M }]);
  assert.deepEqual(until(0), [{ kind: 'tooLate', stopId: 'a', by: 20 * M }]);
  // Finished by then: ten minutes there, so thirty minutes late.
  assert.equal(until(30, { within: 'finish' }), 30);
  assert.deepEqual(until(29, { within: 'finish' }), [
    { kind: 'tooLate', stopId: 'a', by: M },
  ]);
  // Longer than its window and than what is let through beside it.
  const long = { within: 'finish', seconds: 80 * M };
  assert.deepEqual(until(9, long), [{ kind: 'windowTooShort', stopId: 'a' }]);
  assert.equal(until(100, long), 100);
  assert.throws(() => until(0.5 / M), RouteInputError);
});

test('ROUTES-2D one more beside a plan that stands says which wishes it breaks', () => {
  const [a, b, fresh] = [work('a', '10'), work('b', '20'), work('new', '5')];
  const input = day({
    runners: [runner('one'), runner('two')],
    work: [a, b, fresh],
    prices: { ...day({}).prices, runner: 60 * M },
    wishes: [first('new'), first('a'), before('a', 'new')],
  });
  const { places } = fitInRoutes(
    input,
    [
      {
        runnerId: 'one',
        stops: ['a', 'b'],
        carriers: new Map(['a', 'b'].map((id) => [`${id} goods`, 'one deck'])),
      },
    ],
    'new',
  );
  for (const { route } of places) sound(input, [route]);
  // With "two" it costs an hour more, and is first there, after "a" is done.
  assert.deepEqual(
    places.map(({ route, added, notKept }) => [
      route.runnerId,
      added / M,
      notKept,
    ]),
    [
      ['two', 70, []],
      ['one', 0, [first('new')]],
    ],
  );
  assert.equal(
    places[0]!.route.checked.times!.stops.at(-1)!.begins,
    at('06:20'),
  );
});

test('ROUTES-2D with one runner the wish decides the place, not the driving', () => {
  const stands = (id: string, stops: string[]) => ({
    runnerId: id,
    stops,
    carriers: new Map(stops.map((one) => [`${one} goods`, `${id} deck`])),
  });
  const [there] = fitInRoutes(
    day({
      work: [work('a', '10'), work('b', '30'), work('new', '20')],
      wishes: [first('new')],
    }),
    [stands('one', ['a', 'b'])],
    'new',
  ).places;
  // On the way it would cost nothing.
  assert.deepEqual(
    [there!.route.stops, there!.added / M, there!.notKept],
    [['new', 'a', 'b'], 20, []],
  );
  // "new" opens when "a" has to be begun: it still gets its place.
  const { places } = fitInRoutes(
    day({
      runners: [runner('one'), runner('two')],
      work: [
        work('a', '10', { windows: [span('07:00', '07:00')] }),
        work('new', '20', { windows: [span('07:00', '08:00')] }),
      ],
      suits: (id, who) => ((id === 'a') === (who === 'one') ? 0 : null),
      wishes: [before('new', 'a')],
    }),
    [stands('one', ['a'])],
    'new',
  );
  assert.deepEqual(
    places.map(({ route, notKept }) => [route.runnerId, notKept.length]),
    [['two', 1]],
  );
});

test('ROUTES-2D a plan that stands keeps a wish between two, if it can', () => {
  // Alone "a" is done at 07:10 and "b" not before 08:10; "a" can wait.
  const { places } = fitInRoutes(
    day({
      runners: ['one', 'two', 'three'].map((id) => runner(id)),
      work: [
        work('a', '10', { windows: [span('07:00', '08:20')] }),
        work('b', '20', { windows: [span('08:00', '12:00')] }),
        work('new', '5'),
      ],
      wishes: [before('b', 'a')],
    }),
    [
      {
        runnerId: 'one',
        stops: ['a'],
        carriers: new Map([['a goods', 'one deck']]),
      },
      {
        runnerId: 'two',
        stops: ['b'],
        carriers: new Map([['b goods', 'two deck']]),
      },
    ],
    'new',
  );
  assert.deepEqual(
    places.map(({ notKept }) => notKept),
    [[], [], []],
  );
});

test('ROUTES-2D all of it lies between what comes before and after', () => {
  const check = (from: string, until: string, more = {}) => {
    const [stop] = work('a', '10', more).stops;
    const { times, problems } = checkRoute({
      ...runner('one'),
      stops: [
        { ...stop!, after: [], on: [], off: [], open: span(from, until) },
      ],
      travel: line,
    });
    return times ? times.stops[0]!.begins / M - 360 : problems;
  };
  // Ten minutes there, at 06:10 at the soonest.
  assert.equal(check('06:00', '06:20'), 10);
  assert.equal(check('06:30', '06:40'), 30);
  const no = [{ kind: 'notOpen', stopId: 'a' }];
  assert.deepEqual(check('06:00', '06:19'), no);
  assert.deepEqual(check('06:30', '06:39'), no);
  // Late or not, it still has to lie in there.
  const late = { windows: [span('06:00', '06:05')], mayBeLate: true };
  assert.equal(check('06:30', '07:00', late), 30);
  assert.deepEqual(check('06:00', '06:15', late), no);
  assert.throws(() => check('07:00', '06:00'), RouteInputError);
});

test('ROUTES-2D wishes in a circle are named; one that cannot be read is refused', () => {
  const round = [before('a', 'b'), before('b', 'c'), before('c', 'a')];
  const wishes = [first('a'), ...round, before('a', 'd'), before('d', 'e')];
  assert.deepEqual(routeWishCircle(wishes), round);
  assert.deepEqual(routeWishCircle([before('a', 'b'), before('c', 'b')]), []);
  const plan = planned({
    work: ['a', 'b', 'c'].map((id) => work(id, '10')),
    wishes: round,
  });
  assert.deepEqual([plan.notPlaced.length, plan.notKept.length], [0, 1]);
  for (const bad of [first('x'), before('a', 'x'), before('a', 'a')])
    assert.throws(
      () => planRoutes(day({ work: [work('a', '1')], wishes: [bad] })),
      RouteInputError,
    );
});

function dice(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}
/** A made-up day with one wish of each kind. */
function small(roll: (below: number) => number): RouteSearchInput {
  const list = Array.from({ length: 3 + roll(2) }, (_, n) => {
    const from = at('06:10') + roll(70) * M;
    return work(
      `w${n}`,
      String(roll(2) ? 1 + roll(25) : -1 - roll(25)),
      { windows: roll(3) ? [{ from, until: from + roll(50) * M }] : [] },
      {},
      3 + roll(5),
    );
  });
  const any = () => roll(list.length);
  const [one, two] = [any(), any()];
  return day({
    runners: [0, 1].map((n) =>
      runner(`r${n}`, { until: at('07:50') + roll(60) * M }),
    ),
    work: list,
    wishes: [
      first(`w${any()}`),
      last(`w${any()}`),
      before(`w${one}`, `w${two === one ? (one + 1) % list.length : two}`),
    ],
  });
}

/** Over every way to share the work out, every order and every trip back: the
 * most work, then the fewest wishes not kept, then the least driving. */
function every(input: RouteSearchInput) {
  type Order = (number | null)[];
  const pair = input.wishes!.find((one) => one.kind === 'before')!;
  const number = (id: string) => Number(id.slice(1));
  const [one, two] = [number(pair.workId), number(pair.otherId)];
  /** As early as can be; "two" not before `open`. When "one" is done. */
  const walk = (who: RouteRunner, order: Order, open = 0) => {
    let [now, place, way, load, done] = [who.from, '0', 0, 0, 0];
    const go = (to: string) => {
      const { seconds } = line(place, to);
      [now, way, place] = [now + seconds, way + seconds, to];
    };
    for (const n of order) {
      if (n === null) {
        go('0');
        load = 0;
        continue;
      }
      const { stops, goods } = input.work[n]!;
      const [window] = stops[0]!.windows;
      load += goods[0]!.amounts.get('weight')!;
      if (load > 10) return null;
      go(stops[0]!.placeId!);
      now = Math.max(now, window?.from ?? 0, n === two ? open : 0);
      if (window && now > window.until) return null;
      now += stops[0]!.seconds;
      if (n === one) done = now;
    }
    go('0');
    return now > who.until ? null : { way, done };
  };
  const days = input.runners.map((who) => {
    const found: { used: number; order: Order; way: number; done: number }[] = [
      { used: 0, order: [], way: 0, done: 0 },
    ];
    const add = (order: Order, used: number) => {
      for (const n of input.work.keys()) {
        if (used & (1 << n)) continue;
        for (const next of order.length
          ? [
              [...order, n],
              [...order, null, n],
            ]
          : [[n]]) {
          const got = walk(who, next);
          if (got) found.push({ used: used | (1 << n), order: next, ...got });
          add(next, used | (1 << n));
        }
      }
    };
    add([], 0);
    return found;
  });
  const own = (order: Order) => {
    const works = order.filter((n) => n !== null);
    return input.wishes!.filter((wish) => {
      const n = number(wish.workId);
      if (!works.includes(n)) return false;
      if (wish.kind === 'first') return works[0] !== n;
      if (wish.kind === 'last') return works.at(-1) !== n;
      return works.includes(two) && works.indexOf(n) > works.indexOf(two);
    }).length;
  };
  let best = [Infinity, Infinity, Infinity];
  const less = (a: number[]) =>
    (a.map((one, n) => one - best[n]!).find((by) => by !== 0) ?? 0) < 0;
  for (const a of days[0]!)
    for (const b of days[1]!) {
      if (a.used & b.used) continue;
      const used = a.used | b.used;
      const open = input.work.filter((_, n) => !(used & (1 << n))).length;
      const base = [open, own(a.order) + own(b.order), a.way + b.way];
      if (!less(base)) continue;
      // Between the two: the other one waits until this one is done.
      const [x, y, who] = a.used & (1 << one) ? [a, b, 1] : [b, a, 0];
      const apart = x.used & (1 << one) && y.used & (1 << two);
      if (apart && !walk(input.runners[who]!, y.order, x.done)) base[1]! += 1;
      if (less(base)) best = base;
    }
  return best;
}

test('ROUTES-2D made-up days: never better than the best there is, and seldom worse', () => {
  const roll = dice(9);
  const seen = { same: 0, worse: 0, open: 0, missed: 0, dear: 0 };
  for (let round = 0; round < 30; round += 1) {
    const input = small(roll);
    const plan = planned(input);
    const best = every(input);
    const got = [plan.notPlaced.length, plan.notKept.length, plan.cost];
    const by =
      got.map((one, n) => one - best[n]!).find((one) => one !== 0) ?? 0;
    assert.ok(by >= 0, `round ${round}: ${got.join()} ${best.join()}`);
    seen[by ? 'worse' : 'same'] += 1;
    seen.open += got[0] ? 1 : 0;
    seen.missed += got[1] ? 1 : 0;
    const free = planRoutes({ ...input, wishes: [] });
    assert.equal(free.notPlaced.length, got[0], `round ${round}`);
    seen.dear += free.cost < plan.cost ? 1 : 0;
  }
  // Measured on 60 of them: see ROUTES-2D.
  assert.ok(
    seen.worse < 3 && seen.missed > 3 && seen.dear > 2,
    JSON.stringify(seen),
  );
});
