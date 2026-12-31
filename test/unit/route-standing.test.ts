/**
 * ROUTES-2B to 2D, second code read: plans that stand, kept work, and what is
 * said about them. Places are points on a line, one second apart; every route
 * ends at its last stop.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkRoute,
  type RouteInput,
  type RouteWindow,
} from '../../packages/canonical-model/src/route-check.js';
import { RouteInputError } from '../../packages/canonical-model/src/route-load.js';
import {
  fitInRoutes,
  planRoutes,
  RouteSearchTooLarge,
  type RouteGoods,
  type RoutePlan,
  type RouteRunner,
  type RouteSearchInput,
  type RouteWish,
  type RouteWork,
} from '../../packages/canonical-model/src/route-search.js';

const line = (from: string, to: string) => {
  const far = Math.abs(Number(from) - Number(to));
  return { seconds: far, distance: far };
};
const only = (from: number, until = from): { windows: RouteWindow[] } => ({
  windows: [{ from, until }],
});
const work = (id: string, place: number, seconds: number, stop = {}) =>
  ({
    id,
    name: id,
    priority: 1,
    stops: [
      {
        id,
        placeId: String(place),
        windows: [] as RouteWindow[],
        within: 'begin' as const,
        mayBeLate: false,
        seconds,
        ...stop,
      },
    ],
    goods: [] as RouteGoods[],
    keep: null,
  }) satisfies RouteWork;
const load = (id: string, on = 0, more = {}): RouteGoods => ({
  id: `${id} goods`,
  amounts: new Map([['kg', 1]]),
  on,
  off: 0,
  aside: 0,
  from: 'base',
  to: { stopId: id },
  ...more,
});
const base = (more = {}) => ({
  placeId: '0',
  windows: [],
  within: 'begin' as const,
  mayBeLate: false,
  seconds: 0,
  ...more,
});
const runner = (id: string, more: Partial<RouteRunner> = {}): RouteRunner => ({
  id,
  name: id,
  from: 0,
  until: 1_000,
  startPlaceId: '0',
  end: 'atLastStop',
  base: null,
  carriers: [{ id: `${id} deck`, reach: 'anywhere' }],
  limits: [],
  onBoard: [],
  ...more,
});
const day = (more: Partial<RouteSearchInput>): RouteSearchInput => ({
  runners: [runner('A'), runner('B')],
  work: [],
  prices: { travel: 1, wait: 0, aside: 0, late: 0, uneven: 0, runner: 0 },
  travel: line,
  suits: () => 0,
  ...more,
});
/** Who may do it, where not everybody may. */
const by = (who: Record<string, string>) => (id: string, runnerId: string) =>
  (who[id] ?? runnerId) === runnerId ? 0 : null;
const before = (workId: string, otherId: string): RouteWish => ({
  kind: 'before',
  workId,
  otherId,
});
const times = (plan: Pick<RoutePlan, 'routes'>) =>
  Object.fromEntries(
    plan.routes.flatMap(({ runnerId, times: all }) =>
      all.map((one) => [
        one.stopId.startsWith('base')
          ? `${runnerId} ${one.stopId}`
          : one.stopId,
        [one.begins, one.leaves],
      ]),
    ),
  );
/** The same work, each piece kept where and when the plan has it. */
const keeping = (
  plan: RoutePlan,
  list: readonly RouteWork[],
  which: (id: string) => boolean = () => true,
) =>
  list.map((one): RouteWork => {
    const route = plan.routes.find(({ stops }) => stops.includes(one.id));
    return route && which(one.id)
      ? {
          ...one,
          keep: {
            runnerId: route.runnerId,
            begins: [
              route.times.find(({ stopId }) => stopId === one.id)!.begins,
            ],
          },
        }
      : one;
  });

test('ROUTES-2D one more beside a plan: nobody else moves, also in time', () => {
  const [y, x, n] = [work('y', 10, 10), work('x', 10, 300), work('n', 10, 5)];
  const more = { suits: by({ y: 'A', x: 'B' }), wishes: [before('x', 'y')] };
  const plan = planRoutes(day({ ...more, work: [y, x] }));
  assert.deepEqual(times(plan), { y: [310, 320], x: [10, 310] });
  const { places } = fitInRoutes(
    day({ ...more, work: [y, x, n] }),
    plan.routes,
    'n',
  );
  assert.deepEqual(
    places.map(({ notKept, added }) => [notKept, added]),
    [
      [[], 0],
      [[], 0],
    ],
  );
  // Measured against the times of the plan, not against times of its own.
  const late = fitInRoutes(
    day({
      ...more,
      work: [y, x, n],
      wishes: [...more.wishes, before('n', 'y')],
    }),
    plan.routes,
    'n',
  );
  assert.deepEqual(
    late.places.map(({ route, notKept }) => [route.runnerId, notKept.length]),
    // With B either "n" or "x" is done too late for "y".
    [
      ['A', 0],
      ['B', 1],
    ],
  );
  // A time that the day cannot keep any more: it is left alone.
  const [one, two] = plan.routes;
  const off = { ...one!, times: [{ stopId: 'y', begins: 5, leaves: 15 }] };
  assert.deepEqual(
    fitInRoutes(day({ ...more, work: [y, x, n] }), [off, two!], 'n').leftAlone,
    ['A'],
  );
});

test('ROUTES-2D a wish that cannot be kept takes no other with it', () => {
  const input = day({
    work: [
      work('a', 10, 5, only(500)),
      work('b', 10, 5, only(20)),
      work('c', 10, 100),
      work('d', 10, 5),
    ],
    suits: by({ a: 'A', b: 'B', c: 'A', d: 'B' }),
    wishes: [before('a', 'b'), before('c', 'd')],
  });
  const plan = planRoutes(input);
  assert.deepEqual(plan.notKept, [before('a', 'b')]);
  assert.ok(times(plan)['d']![0]! >= times(plan)['c']![1]!);
  // The same for one new piece.
  const stands = planRoutes({
    ...input,
    work: input.work.slice(0, 3),
    wishes: [],
  });
  const { places } = fitInRoutes(input, stands.routes, 'd');
  assert.deepEqual(
    places.map(({ notKept }) => notKept),
    [[before('a', 'b')]],
  );
});

test('ROUTES-2B a whole plan with trips to the base is kept as it was', () => {
  const dock = base({ sharedId: 'dock' });
  const list: RouteWork[] = [
    work('x', 0, 10, only(30)),
    { ...work('y', 10, 10, only(100)), goods: [load('y', 20)] },
    { ...work('b', 10, 10, only(40)), goods: [load('b', 30)] },
  ];
  const input = day({
    runners: [runner('A', { base: dock }), runner('B', { base: dock })],
    work: list,
    suits: by({ x: 'A', y: 'A', b: 'B' }),
    shared: [{ id: 'dock', most: 1, taken: [] }],
  });
  const plan = planRoutes(input);
  assert.deepEqual(plan.notPlaced, []);
  const again = planRoutes(
    { ...input, work: keeping(plan, list) },
    plan.routes,
  );
  assert.deepEqual([again.notPlaced, again.leftAlone], [[], []]);
  assert.deepEqual(times(again), times(plan));
});

test('ROUTES-2B kept work whose room other work makes stays with it', () => {
  const list: RouteWork[] = [
    {
      ...work('a', 5, 1),
      goods: [{ ...load('a'), id: 'old', from: 'aboard' }],
    },
    { ...work('b', 10, 1), goods: [load('b')] },
  ];
  const limits = [
    {
      id: 'kg',
      kind: 'sum' as const,
      measureId: 'kg',
      carrierIds: ['A deck'],
      counts: 0,
      most: 1,
      passing: 'refuse' as const,
      ungiven: 'refuse' as const,
    },
  ];
  const onBoard = [
    {
      id: 'old',
      amounts: new Map([['kg', 1]]),
      on: 0,
      off: 0,
      aside: 0,
      carrierId: 'A deck',
    },
  ];
  const input = day({
    runners: [runner('A', { base: base(), limits, onBoard })],
    work: list,
  });
  const plan = planRoutes(input);
  assert.deepEqual(plan.routes[0]!.stops, ['a', null, 'b']);
  const again = planRoutes(
    { ...input, work: keeping(plan, list, (id) => id === 'b') },
    plan.routes,
  );
  assert.deepEqual([again.notPlaced, again.leftAlone], [[], []]);
  assert.deepEqual(times(again), times(plan));
});

test('ROUTES-2B kept late is still late, and kept outside its hours fails', () => {
  const late = { ...work('a', 50, 5, { ...only(0, 5), mayBeLate: true }) };
  const prices = { ...day({}).prices, late: 1 };
  const plan = planRoutes(day({ work: [late], prices }));
  assert.equal(plan.cost, 50 + 45);
  const kept = planRoutes(
    day({ work: keeping(plan, [late]), prices }),
    plan.routes,
  );
  assert.deepEqual([kept.cost, kept.routes[0]!.checked.times!.late], [95, 45]);
  // Its hours have changed since.
  const shut = keeping(plan, [work('a', 50, 5, only(100, 200))]);
  assert.deepEqual(
    planRoutes(day({ work: shut })).notPlaced.map(({ reason }) => reason.kind),
    ['keptButFails'],
  );
});

test('ROUTES-2C what others crowd elsewhere is nothing to this plan', () => {
  const shared = [
    {
      id: 'd',
      most: 1,
      taken: [
        { from: 500, until: 510 },
        { from: 505, until: 515 },
      ],
    },
  ];
  const [a, n] = [work('a', 10, 10), work('n', 10, 10)];
  const runners = [runner('A')];
  const plan = planRoutes(day({ runners, shared, work: [a] }));
  const got = fitInRoutes(
    day({ runners, shared, work: [a, n] }),
    plan.routes,
    'n',
  );
  assert.deepEqual([got.places.length, got.leftAlone], [1, []]);
  // Nor is a turn given in those times.
  const mine = work('m', 10, 10, { ...only(495, 600), sharedId: 'd' });
  assert.deepEqual(times(planRoutes(day({ runners, shared, work: [mine] }))), {
    m: [515, 525],
  });
});

test('ROUTES-2C the latest beginning still fits beside the turns of the others', () => {
  const dock = base({ sharedId: 'dock', seconds: 30 });
  const { routes } = planRoutes(
    day({
      runners: ['A', 'B'].map((id) => runner(id, { base: dock, until: 80 })),
      work: ['a', 'b'].map((id) => ({
        ...work(id, 10, 10),
        goods: [load(id)],
      })),
      suits: by({ a: 'A', b: 'B' }),
      shared: [{ id: 'dock', most: 1, taken: [] }],
    }),
  );
  assert.deepEqual(
    routes
      .map(({ checked, turns }) => [turns[0]!.from, checked.times!.latest])
      .sort((x, y) => x[0]! - y[0]!),
    [
      [0, 0],
      [30, 30],
    ],
  );
  for (const { input, checked } of routes)
    assert.deepEqual(checkRoute(input), checked);
});

test('ROUTES-2B nothing to put it on is a reason, and no crash', () => {
  const plan = (more: Partial<RouteRunner>) =>
    planRoutes(
      day({
        runners: [runner('A', { base: base(), carriers: [], ...more })],
        work: [{ ...work('s', 1, 1), goods: [load('s')] }],
      }),
    ).notPlaced.map(({ reason }) => reason.kind);
  assert.deepEqual(plan({}), ['noCarrier']);
  assert.deepEqual(plan({ base: null }), ['noCarrier']);
  assert.deepEqual(
    plan({ base: null, carriers: [{ id: 'x', reach: 'end' }] }),
    ['noBase'],
  );
});

test('ROUTES-2D too late is said for what is too late, not for want of a turn', () => {
  const route = (stop: object): RouteInput => ({
    from: 150,
    until: 1_000,
    startPlaceId: '0',
    end: 'atLastStop',
    carriers: [],
    limits: [],
    onBoard: [],
    stops: [
      {
        ...work('s', 0, 50, {
          within: 'finish',
          windows: [...only(0, 100).windows, ...only(200, 210).windows],
          mayBeLate: true,
          ...stop,
        }).stops[0]!,
        after: [],
        on: [],
        off: [],
      },
    ],
    travel: line,
  });
  // Done at 250 at the soonest, 40 after 210.
  assert.deepEqual(checkRoute(route({ lateBy: 20 })).problems, [
    { kind: 'tooLate', stopId: 's', by: 20 },
  ]);
  assert.equal(checkRoute(route({ lateBy: 40 })).times!.late, 40);
  // Begun at one moment only.
  assert.equal(checkRoute(route({ at: 300 })).times!.late, 140);
  assert.deepEqual(checkRoute(route({ at: 160 })).problems, [
    { kind: 'notOpen', stopId: 's' },
  ]);
});

test('ROUTES-2D many wishes: each once, counted, and more than may be refused', () => {
  const list = Array.from({ length: 20 }, (_, n) =>
    work(`w${n}`, (n * 7) % 30, 5),
  );
  const all = list.flatMap((one, n) =>
    list.slice(n + 1).map((other) => before(one.id, other.id)),
  );
  const runners = ['A', 'B', 'C', 'D', 'E'].map((id) => runner(id));
  const many = day({ runners, work: list, wishes: all.slice(0, 100) });
  const plan = planRoutes({ ...many, steps: 30_000 });
  assert.ok(plan.steps < 200_000, String(plan.steps));
  assert.throws(
    () => planRoutes({ ...many, wishes: all.slice(0, 101) }),
    RouteSearchTooLarge,
  );
  const twice = planRoutes(
    day({
      work: [work('a', 10, 5, only(500)), work('b', 10, 5, only(20))],
      wishes: [before('a', 'b'), before('a', 'b')],
    }),
  );
  assert.deepEqual(twice.notKept, [before('a', 'b')]);
  for (const steps of [NaN, -1, 1.5])
    assert.throws(() => planRoutes(day({ steps })), RouteInputError);
});

test('ROUTES-2B unloading on the way to a stop that brings nothing', () => {
  const back = {
    ...work('back', -30, 0),
    goods: [load('back', 0, { from: { stopId: 'back' }, to: 'base' })],
  };
  const input = day({
    runners: [runner('A', { base: base() })],
    work: [back, work('n', 28, 0)],
  });
  const stands = planRoutes({ ...input, work: [back] });
  const [place] = fitInRoutes(input, stands.routes, 'n').places;
  // 30 out, 30 back, 28; after it the way back would be 28 more.
  assert.deepEqual(
    [place!.route.stops, place!.route.cost],
    [['back', null, 'n'], 88],
  );
});

test('ROUTES-2B kept at another time than the plan says: left alone', () => {
  const list = [work('a', 10, 5), work('n', 10, 5)];
  const input = day({ runners: [runner('A')], work: list });
  const { routes } = planRoutes({ ...input, work: [list[0]!] });
  const kept = (begins: number) =>
    fitInRoutes(
      {
        ...input,
        work: [
          { ...list[0]!, keep: { runnerId: 'A', begins: [begins] } },
          list[1]!,
        ],
      },
      routes,
      'n',
    );
  assert.deepEqual([kept(10).places.length, kept(10).leftAlone], [1, []]);
  assert.deepEqual([kept(40).places.length, kept(40).leftAlone], [0, ['A']]);
});

test('ROUTES-2C crowded elsewhere, with a turn of its own', () => {
  const d = { id: 'd', most: 1 };
  const [a, n] = [work('a', 10, 10, { sharedId: 'd' }), work('n', 10, 10)];
  const runners = [runner('A')];
  const { routes } = planRoutes(
    day({ runners, work: [a], shared: [{ ...d, taken: [] }] }),
  );
  const span = (from: number) => ({ from, until: from + 10 });
  const fit = (...taken: RouteWindow[]) =>
    fitInRoutes(
      day({ runners, work: [a, n], shared: [{ ...d, taken }] }),
      routes,
      'n',
    ).leftAlone;
  assert.deepEqual(fit(span(500), span(505)), []);
  assert.deepEqual(fit(span(500), span(15)), ['A']);
});

test('ROUTES-2C the dock is shut from now on: kept work gets other turns', () => {
  const dock = base({ sharedId: 'dock' });
  const list = [work('a', 10, 5, only(100)), work('b', 10, 5, only(32))].map(
    (one): RouteWork => ({ ...one, goods: [load(one.id, 10)] }),
  );
  const input = day({
    runners: [
      runner('A', { base: dock }),
      runner('B', { base: dock, from: 12 }),
    ],
    work: list,
    suits: by({ a: 'A', b: 'B' }),
    shared: [{ id: 'dock', most: 1, taken: [] }],
  });
  const had = planRoutes(input);
  const now = planRoutes(
    {
      ...input,
      work: keeping(had, list),
      shared: [{ id: 'dock', most: 1, taken: [{ from: 22, until: 1_000 }] }],
    },
    had.routes.map((one) => ({
      runnerId: one.runnerId,
      stops: one.stops,
      carriers: one.carriers,
      ...(one.runnerId === 'A' && {
        times: [{ stopId: 'base 1', begins: 30, leaves: 40 }],
      }),
    })),
  );
  // As late as it may be, "A" would take the only turn that "B" can have.
  assert.deepEqual([now.notPlaced, now.leftAlone], [[], []]);
  assert.deepEqual(times(now)['B base 1'], [12, 22]);
});

test('ROUTES-2D the latest beginning still keeps the wish between two', () => {
  const { routes } = planRoutes(
    day({
      work: [work('x', 10, 10), work('y', 10, 10, only(100))],
      suits: by({ x: 'A', y: 'B' }),
      wishes: [before('x', 'y')],
    }),
  );
  // 10 there and 10 at work, done when "y" begins.
  assert.equal(routes[0]!.checked.times!.latest, 80);
});
