/**
 * ROUTES-2C: how many can be somewhere at once, against figures worked out by
 * hand; then small made-up days against every plan and every order of turns.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkRoute,
  type RouteStop,
  type RouteWindow,
} from '../../packages/canonical-model/src/route-check.js';
import { RouteInputError } from '../../packages/canonical-model/src/route-load.js';
import {
  fitInRoutes,
  planRoutes,
  type PlannedRoute,
  type RouteOrder,
  type RoutePlan,
  type RouteRunner,
  type RouteSearchInput,
  type RouteWork,
} from '../../packages/canonical-model/src/route-search.js';
import {
  routeCrowded,
  routeFull,
  type RouteShared,
  type RouteTurn,
} from '../../packages/canonical-model/src/route-turns.js';

const M = 60;
const at = (clock: string) => {
  const [h, m] = clock.split(':').map(Number);
  return (h! * 60 + m!) * M;
};
const clock = (seconds: number) =>
  [Math.floor(seconds / 3600), (seconds / M) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
const span = (from: string, until: string): RouteWindow => ({
  from: at(from),
  until: at(until),
});
/** Places on a line: "12" lies 12 minutes from "0". */
const line = (from: string, to: string) => {
  const far = Math.abs(Number(from) - Number(to));
  return { seconds: far * M, distance: far };
};
const spot = (id: string, placeId: string, more = {}) => ({
  id,
  placeId,
  windows: [] as RouteWindow[],
  within: 'begin' as const,
  mayBeLate: false,
  seconds: 0,
  ...more,
});
/** Brought from the base, where it takes `on` minutes to load. */
const brought = (
  id: string,
  placeId: string,
  on: number,
  stop = {},
  more: Partial<RouteWork> = {},
  weight = 1,
): RouteWork => ({
  id,
  name: id,
  priority: 1,
  stops: [spot(id, placeId, stop)],
  goods: [
    {
      id: `${id} goods`,
      amounts: new Map([['weight', weight]]),
      on: on * M,
      off: 0,
      aside: 0,
      from: 'base',
      to: { stopId: id },
    },
  ],
  keep: null,
  ...more,
});
const door = (more: Partial<RouteShared> = {}): RouteShared => ({
  id: 'door',
  most: 1,
  taken: [],
  ...more,
});
const runner = (
  id: string,
  base = {},
  more: Partial<RouteRunner> = {},
): RouteRunner => ({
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
    sharedId: 'door',
    ...base,
  },
  carriers: [{ id: `${id} deck`, reach: 'anywhere' }],
  limits: [
    {
      id: `${id} weight`,
      kind: 'sum',
      measureId: 'weight',
      carrierIds: [`${id} deck`],
      counts: 0,
      most: 2,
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
  shared: [door()],
  ...more,
});

/** From their own words alone: each route works as it says, its turns are the
 * times it is there, and all of them go together. */
function sound(input: RouteSearchInput, routes: readonly PlannedRoute[]) {
  for (const route of routes) {
    const again = checkRoute({ ...route.input, travel: input.travel });
    assert.deepEqual(again.times, route.checked.times);
    assert.ok(again.times);
    // Nor does it hang on what it was told is full.
    const free = checkRoute({
      ...route.input,
      from: again.times.begins,
      stops: route.input.stops.map((stop, n) => {
        const time = again.times!.stops[n]!;
        const rest = { ...stop, full: [] };
        assert.ok(
          !rest.windows.length ||
            rest.mayBeLate ||
            rest.windows.some(
              ({ from, until }) => from <= time.begins && time.begins <= until,
            ),
        );
        return rest;
      }),
    });
    assert.ok(free.times);
    const turns = route.input.stops.flatMap((stop, n): RouteTurn[] => {
      const { sharedId } = stop as { sharedId?: string };
      const { begins, leaves } = again.times!.stops[n]!;
      return sharedId && leaves > begins
        ? [{ sharedId, from: begins, until: leaves }]
        : [];
    });
    assert.deepEqual(route.turns, turns);
  }
  assert.deepEqual(
    routeCrowded(
      input.shared!,
      routes.flatMap(({ turns }) => turns),
    ),
    [],
  );
}
const planned = (
  more: Partial<RouteSearchInput>,
  standing: readonly RouteOrder[] = [],
) => {
  const input = day(more);
  const plan = planRoutes(input, standing);
  sound(input, plan.routes);
  return plan;
};
/** By work, when its runner is ready to leave the base. */
const ready = (plan: RoutePlan) =>
  Object.fromEntries(
    plan.routes.map((one) => [one.stops[0], clock(one.turns[0]!.until)]),
  );
const kinds = (plan: RoutePlan) =>
  Object.fromEntries(
    plan.notPlaced.map(({ workId, reason }) => [workId, reason.kind]),
  );

test('ROUTES-2C when it is full, and when more use it than may', () => {
  const turns = [
    ['06:00', '07:00'],
    ['06:30', '07:30'],
    ['07:00', '08:00'],
    ['09:00', '09:00'],
  ].map(([from, until]) => ({ ...span(from!, until!), sharedId: 'door' }));
  const other = { ...span('06:00', '20:00'), sharedId: 'gate' };
  // Who leaves at 07:00 makes room for who comes at 07:00.
  assert.deepEqual(routeFull(door({ most: 2 }), [...turns, other]), [
    span('06:30', '07:30'),
  ]);
  assert.deepEqual(routeCrowded([door({ most: 2 })], turns), []);
  assert.deepEqual(routeCrowded([door()], turns), [
    { ...span('06:30', '07:30'), sharedId: 'door' },
  ]);
  // What others take counts as well.
  assert.deepEqual(
    routeFull(door({ taken: [span('08:00', '09:00')] }), turns.slice(2)),
    [span('07:00', '09:00')],
  );
});

test('ROUTES-2C one route around the times it is full', () => {
  const stop = (more: Partial<RouteStop>): RouteStop => ({
    ...spot('a', '10'),
    after: [],
    on: [],
    off: [],
    seconds: 30 * M,
    ...more,
  });
  const check = (more: Partial<RouteStop>, route = {}) =>
    checkRoute({
      from: at('06:00'),
      until: at('18:00'),
      startPlaceId: '0',
      end: { placeId: '0' },
      carriers: [],
      limits: [],
      onBoard: [],
      stops: [stop(more)],
      travel: line,
      ...route,
    });
  const begins = (...args: Parameters<typeof check>) => {
    const { times, problems } = check(...args);
    return times ? clock(times.stops[0]!.begins) : problems;
  };
  const full = [span('06:30', '07:00'), span('07:20', '08:00')];
  // 06:10 to 06:40 is too long before 06:30, and 07:00 to 07:30 as well.
  assert.equal(begins({ full }), '08:00');
  assert.equal(begins({ full, seconds: 20 * M }), '06:10');
  assert.equal(begins({ full, seconds: 0 }), '06:10');
  // It leaves so as not to wait there, or at once where it is told so.
  assert.equal(clock(check({ full }).times!.begins), '07:50');
  assert.equal(clock(check({ full }, { early: true }).times!.begins), '06:00');
  assert.equal(check({ full }, { early: true }).times!.waits, 110 * M);
  // The latest beginning is before 17:00, when it is full again until the end.
  assert.equal(
    clock(check({ full: [span('17:00', '18:00')] }).times!.latest),
    '16:20',
  );
  // A window it could keep, were it not full; one it could never keep.
  const windows = [span('07:00', '07:30')];
  assert.deepEqual(begins({ full, windows }), [
    { kind: 'noTurn', stopId: 'a' },
  ]);
  assert.deepEqual(begins({ full, windows: [span('06:00', '06:05')] }), [
    { kind: 'tooLate', stopId: 'a', by: 5 * M },
  ]);
  const late = check({ full, windows, mayBeLate: true }).times!;
  assert.deepEqual(
    [clock(late.stops[0]!.begins), late.late],
    ['08:00', 30 * M],
  );
  for (const bad of [
    [span('07:00', '06:00')],
    [span('07:00', '08:00'), span('06:00', '07:00')],
  ])
    assert.throws(() => check({ full: bad }), RouteInputError);
});

test('ROUTES-2C one loading place: opens 06:30, half an hour each, three go out', () => {
  const three = (base = {}, stop = {}) => ({
    runners: ['one', 'two', 'three'].map((id) =>
      runner(id, { windows: [span('06:30', '12:00')], ...base }),
    ),
    // Two together are too much for one, and none is back for the next.
    work: ['a', 'b', 'c'].map((id) => brought(id, '200', 30, stop, {}, 2)),
  });
  const all = (plan: RoutePlan) => Object.values(ready(plan)).sort();
  assert.deepEqual(all(planned(three())), ['07:00', '07:30', '08:00']);
  // Two places, or nothing shared: two of them, or all, at 07:00.
  assert.deepEqual(all(planned({ ...three(), shared: [door({ most: 2 })] })), [
    '07:00',
    '07:00',
    '07:30',
  ]);
  assert.deepEqual(
    planned(three({ sharedId: null })).routes.map((one) => [
      one.turns.length,
      clock(one.checked.times!.stops[0]!.leaves),
    ]),
    [
      [0, '07:00'],
      [0, '07:00'],
      [0, '07:00'],
    ],
  );
  // All there by 10:30: who leaves at 08:00 comes at 11:20.
  const windows = [span('06:00', '10:50')];
  const late = planned(three({}, { windows }));
  assert.deepEqual(all(late), ['07:00', '07:30']);
  assert.deepEqual(Object.values(kinds(late)), ['noTurnFound']);
  // Somebody else has it from 07:00 to 09:00.
  const taken = [span('07:00', '09:00')];
  assert.deepEqual(all(planned({ ...three(), shared: [door({ taken })] })), [
    '07:00',
    '09:30',
    '10:00',
  ]);
});

test('ROUTES-2C who has the least time loads first, and no gap is left useless', () => {
  const by = (until: string) => ({ windows: [span('06:00', until)] });
  const two = ['one', 'two'].map((id) => runner(id));
  // "a" is placed first, as it is more urgent, but can wait.
  const plan = planned({
    runners: two,
    work: [
      brought('a', '60', 30, by('08:10'), { priority: 5 }, 2),
      brought('b', '-60', 30, by('07:30'), {}, 2),
    ],
  });
  assert.deepEqual(ready(plan), { a: '07:00', b: '06:30' });
  // As late as they can they would load at 06:10 and 06:05; only 06:00 and
  // 06:30 lets both be there by 08:00.
  const gap = planned({
    runners: two,
    work: [
      brought('a', '60', 30, { windows: [span('07:40', '08:00')] }, {}, 2),
      brought('b', '-60', 30, { windows: [span('07:35', '08:00')] }, {}, 2),
    ],
  });
  assert.deepEqual(gap.notPlaced, []);
});

test('ROUTES-2C another place than the base; waiting takes no turn, unloading does', () => {
  // One gate at "30", ten minutes each; it opens at 08:00.
  const gate = {
    sharedId: 'gate',
    seconds: 10 * M,
    windows: [span('08:00', '08:10')],
  };
  const plan = planned({
    shared: [door({ id: 'gate' }), door()],
    runners: ['one', 'two', 'three'].map((id) =>
      runner(id, {}, { startPlaceId: '30' }),
    ),
    work: ['a', 'b', 'c'].map((id) => ({
      ...brought(id, '30', 0, gate),
      goods: [],
      // One each, as nobody may do another's.
    })),
    suits: (id, who) =>
      ({ a: 'one', b: 'two', c: 'three' })[id] === who ? 0 : null,
  });
  assert.deepEqual(
    plan.routes
      .flatMap(({ turns }) => turns)
      .map(({ from }) => clock(from))
      .sort(),
    ['08:00', '08:10'],
  );
  assert.deepEqual(Object.values(kinds(plan)), ['noTurnFound']);
  // Who takes no time there takes no turn.
  assert.deepEqual(
    planned({ work: [brought('a', '10', 0)] }).routes.map((one) => one.turns),
    [[]],
  );
  // Both come back full at the same time, and the day ends at 08:00.
  const back = (until: string) =>
    planned({
      runners: ['one', 'two'].map((id) => runner(id, {}, { until: at(until) })),
      work: ['a', 'b'].map((id) => ({
        ...brought(id, '30', 0, { windows: [span('07:00', '07:00')] }, {}, 2),
        goods: [
          {
            id: `${id} goods`,
            amounts: new Map([['weight', 2]]),
            on: 0,
            off: 15 * M,
            aside: 0,
            from: { stopId: id },
            to: 'base' as const,
          },
        ],
      })),
    });
  assert.equal(back('07:45').routes.length, 1);
  assert.equal(back('08:00').routes.length, 2);
});

test('ROUTES-2C a plan that stands keeps its turns', () => {
  const runners = ['one', 'two', 'three'].map((id) => runner(id));
  const a = brought('a', '60', 30, {}, {}, 2);
  const b = brought('b', '-60', 30, {}, {}, 2);
  const fresh = brought(
    'new',
    '30',
    30,
    { windows: [span('06:00', '08:00')] },
    {},
    2,
  );
  const order = (
    runnerId: string,
    id: string,
    turn: [string, string] | null,
  ): RouteOrder => ({
    runnerId,
    stops: [id],
    carriers: new Map([[`${id} goods`, `${runnerId} deck`]]),
    ...(turn && { turns: [{ ...span(...turn), sharedId: 'door' }] }),
  });
  const fit = (standing: readonly RouteOrder[], more = {}) => {
    const input = day({ runners, work: [a, b, fresh], ...more });
    const got = fitInRoutes(input, standing, 'new');
    for (const { route } of got.places) sound(input, [route]);
    return {
      left: got.leftAlone,
      at: got.places.map(({ route }) => [
        route.runnerId,
        clock(route.turns.find(({ until }) => until)!.from),
      ]),
    };
  };
  // Between the two there is just room; nobody else moves for it.
  const stands = [
    order('one', 'a', ['06:20', '06:50']),
    order('two', 'b', ['07:20', '07:50']),
  ];
  assert.deepEqual(
    fit(stands).at.find(([who]) => who === 'three'),
    ['three', '06:50'],
  );
  const tight = [stands[0]!, order('two', 'b', ['07:10', '07:40'])];
  assert.ok(!fit(tight).at.some(([who]) => who === 'three'));
  // Without turns of its own the plan may be laid as it fits; the first two
  // load at 06:00 and 06:30.
  assert.deepEqual(
    fit([order('one', 'a', null), order('two', 'b', null)]).at.find(
      ([who]) => who === 'three',
    ),
    ['three', '07:00'],
  );
  // One that is too short for its load, and two at the same time: left alone,
  // and what they have taken stays taken.
  const wrong = fit([order('one', 'a', ['06:00', '06:20'])], {
    work: [a, fresh],
  });
  assert.deepEqual(wrong.left, ['one']);
  assert.deepEqual(wrong.at, [
    ['three', '06:20'],
    ['two', '06:20'],
  ]);
  assert.deepEqual(
    fit([
      order('one', 'a', ['06:00', '06:30']),
      order('two', 'b', ['06:10', '06:40']),
    ]).left,
    ['two'],
  );
  const heavy = fit([order('one', 'a', ['06:00', '06:30'])], {
    work: [brought('a', '60', 30, {}, {}, 3), fresh],
  });
  assert.deepEqual(heavy.left, ['one']);
  assert.ok(heavy.at.every(([, from]) => from! >= '06:30'));
  // A whole day planned again, all of it kept, has the turns it had.
  const kept = (one: RouteWork, runnerId: string, begins: string) => ({
    ...one,
    keep: { runnerId, begins: [at(begins)] },
  });
  const again = {
    runners,
    work: [kept(a, 'one', '08:00'), kept(b, 'two', '09:00')],
  };
  assert.deepEqual(ready(planned(again, stands)), { a: '06:50', b: '07:50' });
  assert.deepEqual(ready(planned(again)), { a: '07:00', b: '08:00' });
  // Two kept with one place, and time for one of them only: one is named.
  const both = planned({
    runners,
    work: [kept(a, 'one', '07:35'), kept(b, 'two', '07:40')],
  });
  assert.deepEqual(Object.values(kinds(both)), ['keptButFails']);
  assert.equal(both.leftAlone.length, 1);
  assert.equal(both.routes.length, 1);
});

test('ROUTES-2C what cannot be read is refused', () => {
  const work = [brought('a', '10', 1)];
  const stands = (turns: RouteTurn[], stops = ['a']) => [
    {
      runnerId: 'one',
      stops,
      carriers: new Map(stops.length ? [['a goods', 'one deck']] : []),
      turns,
    },
  ];
  const bad: (() => unknown)[] = [
    () => planRoutes(day({ work, shared: [] })),
    () => planRoutes(day({ work, shared: [door(), door()] })),
    () => planRoutes(day({ work, shared: [door({ most: 0 })] })),
    () => planRoutes(day({ work, shared: [door({ most: 1.5 })] })),
    () =>
      planRoutes(
        day({ work, shared: [door({ taken: [span('07:00', '06:00')] })] }),
      ),
    () =>
      planRoutes(
        day({ work }),
        stands([{ ...span('06:00', '07:00'), sharedId: 'gate' }]),
      ),
    () =>
      planRoutes(
        day({ work }),
        stands([{ ...span('07:00', '06:00'), sharedId: 'door' }]),
      ),
    () =>
      planRoutes(
        day({ work }),
        stands([{ ...span('06:00', '07:00'), sharedId: 'door' }], []),
      ),
  ];
  for (const one of bad) assert.throws(one, RouteInputError);
});

function dice(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}
/** A made-up day where the loading place is what is short. */
function small(roll: (below: number) => number): RouteSearchInput {
  return day({
    runners: Array.from({ length: 2 + roll(2) }, (_, n) =>
      runner(`r${n}`, {}, { until: at('08:00') + roll(60) * M }),
    ),
    work: Array.from({ length: 3 + roll(2) }, (_, n) => {
      const from = at('06:20') + roll(60) * M;
      return brought(
        `w${n}`,
        String(roll(40) - 20),
        15 + roll(25),
        { windows: roll(5) ? [{ from, until: from + roll(30) * M }] : [] },
        {},
        1 + roll(2),
      );
    }),
    shared: [door({ most: roll(5) ? 1 : 2 })],
  });
}

/** The most work, and the least driving for it, over every way to share the
 * work out, every order, every trip back and every order of turns. */
function every(input: RouteSearchInput, atLeast: number) {
  type Visit = { place: string; seconds: number; window?: RouteWindow };
  const { most } = input.shared![0]!;
  /** Every day there is, by the work in it: its visits and its driving. */
  const days = new Map<number, { visits: (Visit | null)[]; way: number }[]>();
  const walk = (order: (number | null)[], used: number) => {
    if (order.length && order.at(-1) !== null) {
      const rounds: number[][] = [[]];
      for (const n of order)
        if (n === null) rounds.push([]);
        else rounds.at(-1)!.push(n);
      const weight = (n: number) =>
        input.work[n]!.goods[0]!.amounts.get('weight')!;
      if (rounds.every((one) => one.reduce((s, n) => s + weight(n), 0) <= 2)) {
        const visits = rounds.flatMap((round): Visit[] => [
          {
            place: '0',
            seconds: round.reduce(
              (s, n) => s + input.work[n]!.goods[0]!.on!,
              0,
            ),
          },
          ...round.map((n): Visit => {
            const [stop] = input.work[n]!.stops;
            return {
              place: stop!.placeId!,
              seconds: 0,
              ...(stop!.windows[0] && { window: stop!.windows[0] }),
            };
          }),
        ]);
        const places = ['0', ...visits.map((one) => one.place), '0'];
        const way = places
          .slice(1)
          .reduce((s, one, n) => s + line(places[n]!, one).seconds, 0);
        days.set(used, [...(days.get(used) ?? []), { visits, way }]);
      }
    }
    for (const n of input.work.keys())
      if (!(used & (1 << n))) {
        walk([...order, n], used | (1 << n));
        if (order.length) walk([...order, null, n], used | (1 << n));
      }
  };
  walk([], 0);
  /** Whether some order of turns lets them all be on time. */
  const works = (chosen: (Visit | null)[][]) => {
    const go = (
      state: { next: number; now: number; place: string }[],
      free: number[],
    ): boolean => {
      if (state.every(({ next }, r) => next === chosen[r]!.length)) return true;
      return state.some(({ next, now, place }, r) => {
        const visits = chosen[r]!;
        if (next === visits.length) return false;
        // Its turn at the door, then on until it needs the next one.
        const first = visits[next]!;
        const soon = Math.min(...free);
        let time =
          Math.max(now + line(place, first.place).seconds, soon) +
          first.seconds;
        const left = [...free];
        left[left.indexOf(soon)] = time;
        let where = first.place;
        let n = next + 1;
        for (; n < visits.length && visits[n]!.place !== '0'; n += 1) {
          const one = visits[n]!;
          time += line(where, one.place).seconds;
          if (one.window) {
            time = Math.max(time, one.window.from);
            if (time > one.window.until) return false;
          }
          where = one.place;
        }
        if (n === visits.length)
          if (time + line(where, '0').seconds > input.runners[r]!.until)
            return false;
        return go(state.with(r, { next: n, now: time, place: where }), left);
      });
    };
    return go(
      chosen.map(() => ({ next: 0, now: at('06:00'), place: '0' })),
      Array.from({ length: most }, () => 0),
    );
  };
  let best = { placed: atLeast, way: Infinity };
  const pick = (chosen: (Visit | null)[][], used: number, way: number) => {
    if (chosen.length === input.runners.length) {
      const placed = [...used.toString(2)].filter((one) => one === '1').length;
      if (placed < best.placed || (placed === best.placed && way >= best.way))
        return;
      if (works(chosen)) best = { placed, way };
      return;
    }
    pick([...chosen, []], used, way);
    for (const [key, list] of days)
      if (!(key & used))
        for (const one of list)
          pick([...chosen, one.visits], used | key, way + one.way);
  };
  pick([], 0, 0);
  return best;
}

test('ROUTES-2C made-up days: never better than the best there is, and seldom worse', () => {
  const roll = dice(7);
  const seen = { same: 0, dearer: 0, fewer: 0, open: 0, noTurn: 0, shorter: 0 };
  for (let round = 0; round < 36; round += 1) {
    // A place at "0" would be taken for the base.
    const input = small(roll);
    if (input.work.some((one) => one.stops[0]!.placeId === '0')) continue;
    const plan = planRoutes(input);
    sound(input, plan.routes);
    const placed = input.work.length - plan.notPlaced.length;
    const best = every(input, placed);
    assert.ok(best.way < Infinity, `round ${round}`);
    if (best.placed > placed) seen.fewer += 1;
    else {
      assert.ok(plan.cost >= best.way, `round ${round}`);
      seen[plan.cost === best.way ? 'same' : 'dearer'] += 1;
    }
    seen.open += plan.notPlaced.length ? 1 : 0;
    seen.noTurn += Object.values(kinds(plan)).includes('noTurnFound') ? 1 : 0;
    // How much the door matters: the same day with nothing shared.
    const free = planRoutes({ ...input, shared: [door({ most: 9 })] });
    if (free.notPlaced.length < plan.notPlaced.length || free.cost < plan.cost)
      seen.shorter += 1;
  }
  // Measured on 60 of them: see ROUTES-2C.
  assert.ok(
    seen.same > 25 && seen.fewer < 3 && seen.dearer < 3 && seen.shorter > 5,
    JSON.stringify(seen),
  );
});

test('ROUTES-2C a large day with two doors, where nearly every minute of them counts', () => {
  const roll = dice(3);
  // 80 loads of 16 minutes: 1,280 of the 1,440 that two doors have.
  const plan = planned({
    runners: Array.from({ length: 16 }, (_, n) => runner(`r${n}`)),
    work: Array.from({ length: 80 }, (_, n) => {
      const from = at('08:00') + roll(8) * 60 * M;
      return brought(`w${n}`, String(1 + roll(30)), 16, {
        windows: roll(2) ? [{ from, until: from + 120 * M }] : [],
      });
    }),
    shared: [door({ most: 2 })],
    steps: 1,
  });
  // Measured: 78 find a turn.
  assert.ok(plan.notPlaced.length < 5, String(plan.notPlaced.length));
});

test('ROUTES-2C the order of the input changes nothing, and room for all is no limit', () => {
  const roll = dice(5);
  for (let round = 0; round < 8; round += 1) {
    const input = small(roll);
    const a = planRoutes(input);
    const b = planRoutes({
      ...input,
      runners: [...input.runners].reverse(),
      work: [...input.work].reverse(),
      shared: [door({ id: 'unused' }), ...input.shared!],
    });
    const told = (plan: RoutePlan) => [
      plan.cost,
      plan.notPlaced,
      plan.routes.map(({ runnerId, stops, turns }) => [runnerId, stops, turns]),
    ];
    assert.deepEqual(told(a), told(b));
    const bare = {
      ...input,
      runners: input.runners.map((one) => ({
        ...one,
        base: { ...one.base!, sharedId: null },
      })),
    };
    assert.deepEqual(
      planRoutes({ ...input, shared: [door({ most: 9 })] }).routes.map(
        ({ stops }) => stops,
      ),
      planRoutes(bare).routes.map(({ stops }) => stops),
    );
  }
});
