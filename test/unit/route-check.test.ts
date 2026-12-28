/**
 * ROUTES-2A: what is on board and when a route works, against figures worked
 * out by hand; then many made-up routes against a second, plain way: every
 * beginning tried, every order of loading tried, every sum added up anew.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkRoute,
  type CheckedRoute,
  type RouteInput,
  type RouteStop,
} from '../../packages/canonical-model/src/route-check.js';
import {
  loadRoute,
  RouteInputError,
  type RouteLimit,
  type RouteLoad,
} from '../../packages/canonical-model/src/route-load.js';

const M = 60;
/** 08:45 as seconds. */
const at = (clock: string) => {
  const [h, m] = clock.split(':').map(Number);
  return (h! * 60 + m!) * M;
};
const clock = (t: number) =>
  `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String((t % 3600) / M).padStart(2, '0')}`;

const load = (
  id: string,
  weight: number | null,
  more: Partial<RouteLoad> = {},
): RouteLoad => ({
  id,
  carrierId: 'deck',
  amounts: new Map([['weight', weight]]),
  on: 0,
  off: 0,
  aside: 0,
  ...more,
});
const limit = (
  id: string,
  carrierIds: readonly string[],
  most: number | null,
  more: Partial<RouteLimit> = {},
): RouteLimit => ({
  id,
  kind: 'sum',
  measureId: 'weight',
  carrierIds,
  counts: 0,
  most,
  passing: 'refuse',
  ungiven: 'refuse',
  ...more,
});
const stop = (id: string, more: Partial<RouteStop> = {}): RouteStop => ({
  id,
  placeId: id,
  windows: [],
  within: 'begin',
  mayBeLate: false,
  seconds: 0,
  after: [],
  on: [],
  off: [],
  ...more,
});
/** 30 minutes between any two places, from 06:00 to 20:00, no way back. */
const route = (
  stops: readonly RouteStop[],
  more: Partial<RouteInput> = {},
): RouteInput => ({
  from: at('06:00'),
  until: at('20:00'),
  startPlaceId: 'home',
  end: 'atLastStop',
  carriers: [{ id: 'deck', reach: 'anywhere' }],
  limits: [],
  onBoard: [],
  stops,
  travel: () => ({ seconds: 30 * M, distance: 10 }),
  ...more,
});
const works = (checked: CheckedRoute) => {
  assert.deepEqual(checked.problems, []);
  return checked.times!;
};
const refused = (checked: CheckedRoute) => {
  assert.equal(checked.times, null);
  return checked.problems;
};
const two = [
  { id: 'deck', reach: 'end' },
  { id: 'second', reach: 'end' },
] as const;

test('ROUTES-2A every limit that adds up is one form: pulled, two decks, all together', () => {
  // May pull 14,000; the empty one weighs 4,000 and itself carries 12,000.
  const pulling = (weight: number) =>
    checkRoute(
      route([stop('a', { off: ['x'] })], {
        carriers: two,
        onBoard: [load('x', weight, { carrierId: 'second' })],
        limits: [
          limit('own', ['second'], 12_000),
          limit('pulled', ['second'], 14_000, { counts: 4_000 }),
        ],
      }),
    );
  works(pulling(10_000));
  assert.deepEqual(refused(pulling(10_001)), [
    { kind: 'over', limitId: 'pulled', stopId: null, loadId: null, by: 1 },
  ]);

  const decks = [
    limit('first deck', ['deck'], 8_000),
    limit('second deck', ['second'], 10_000),
  ];
  const on = (...onBoard: RouteLoad[]) =>
    checkRoute(route([stop('a')], { carriers: two, onBoard, limits: decks }));
  works(on(load('x', 7_000), load('y', 9_000, { carrierId: 'second' })));
  // One load of 12,000 stands on neither, though both together hold 18,000.
  assert.equal(refused(on(load('x', 12_000))).length, 1);
  assert.equal(
    refused(on(load('x', 12_000, { carrierId: 'second' }))).length,
    1,
  );

  // 10,000 + 5,000 + 4,000 + 10,000 against 26,000.
  assert.deepEqual(
    refused(
      checkRoute(
        route([stop('a')], {
          carriers: two,
          onBoard: [
            load('x', 5_000),
            load('y', 10_000, { carrierId: 'second' }),
          ],
          limits: [
            limit('together', ['deck', 'second'], 26_000, { counts: 14_000 }),
          ],
        }),
      ),
    ),
    [
      {
        kind: 'over',
        limitId: 'together',
        stopId: null,
        loadId: null,
        by: 3_000,
      },
    ],
  );
});

test('ROUTES-2A the load is checked after every stop, not only at the start', () => {
  const [brought, second] = [load('b', 6_000), load('c', 3_000)];
  const collected = load('n', 7_000);
  const stops = {
    bring: stop('bring', { off: ['b'] }),
    collect: stop('collect', { on: [collected] }),
    last: stop('last', { off: ['c'] }),
  };
  const checked = (order: readonly RouteStop[]) =>
    checkRoute(
      route(order, {
        onBoard: [second, brought],
        limits: [limit('deck', ['deck'], 10_000)],
      }),
    );
  const good = checked([stops.bring, stops.collect, stops.last]);
  works(good);
  assert.deepEqual(
    good.loading.stops.map((one) => one.sums.get('deck')),
    [3_000, 10_000, 7_000],
  );
  assert.deepEqual([...good.loading.left], [['deck', ['n']]]);
  // The same work, collected first: 16,000 at that stop.
  assert.deepEqual(refused(checked([stops.collect, stops.bring, stops.last])), [
    {
      kind: 'over',
      limitId: 'deck',
      stopId: 'collect',
      loadId: null,
      by: 6_000,
    },
  ]);
});

test('ROUTES-2A back to load is a stop like any other', () => {
  const round = (n: number) => [
    stop(`load ${n}`, { placeId: 'home', on: [load(`l${n}`, 6_000)] }),
    stop(`bring ${n}`, { off: [`l${n}`] }),
  ];
  const limits = [limit('deck', ['deck'], 10_000)];
  const times = works(
    checkRoute(route([...round(1), ...round(2), ...round(3)], { limits })),
  );
  assert.equal(times.travels, 5 * 30 * M);
  assert.deepEqual(
    refused(
      checkRoute(
        route(
          [
            stop('load', {
              placeId: 'home',
              on: [1, 2, 3].map((n) => load(`l${n}`, 6_000)),
            }),
            ...[1, 2, 3].map((n) => stop(`bring ${n}`, { off: [`l${n}`] })),
          ],
          { limits },
        ),
      ),
    ),
    [
      {
        kind: 'over',
        limitId: 'deck',
        stopId: 'load',
        loadId: null,
        by: 8_000,
      },
    ],
  );
});

test('ROUTES-2A an empty number is not known, never zero', () => {
  const checked = (onBoard: RouteLoad[], limits: RouteLimit[]) =>
    checkRoute(route([stop('a', { off: ['x'] })], { onBoard, limits }));
  const deck = limit('deck', ['deck'], 10_000);
  for (const x of [load('x', null), load('x', 0, { amounts: new Map() })])
    assert.deepEqual(refused(checked([x], [deck])), [
      { kind: 'amountNotKnown', loadId: 'x', measureId: 'weight' },
    ]);
  works(checked([load('x', 0)], [deck]));
  // A limit nobody gave: refused, or said not to be checked, as it stands.
  const ungiven = limit('deck', ['deck'], null);
  assert.deepEqual(refused(checked([load('x', 1)], [ungiven])), [
    { kind: 'limitNotKnown', limitId: 'deck' },
  ]);
  const said = checked([load('x', 1)], [{ ...ungiven, ungiven: 'say' }]);
  works(said);
  assert.deepEqual(said.loading.unchecked, ['deck']);
  // What the other one weighs empty is not known: never taken as nothing.
  assert.deepEqual(
    refused(
      checked(
        [load('x', 1)],
        [limit('pulled', ['deck'], 9, { counts: null, ungiven: 'say' })],
      ),
    ),
    [{ kind: 'limitNotKnown', limitId: 'pulled' }],
  );
});

test('ROUTES-2A each piece by itself, and a limit that only warns', () => {
  const tall = (height: number, passing: RouteLimit['passing']) =>
    checkRoute(
      route([stop('a', { off: ['x', 'y'] })], {
        onBoard: ['x', 'y'].map((id) =>
          load(id, 1, { amounts: new Map([['height', height]]) }),
        ),
        limits: [
          limit('height', ['deck'], 100, {
            kind: 'piece',
            measureId: 'height',
            passing,
          }),
        ],
      }),
    );
  works(tall(100, 'refuse'));
  assert.deepEqual(
    refused(tall(103, 'refuse')).map((one) =>
      one.kind === 'over' ? [one.loadId, one.by] : one,
    ),
    [
      ['x', 3],
      ['y', 3],
    ],
  );
  const warned = tall(103, 'warn');
  works(warned);
  assert.equal(warned.warnings.length, 2);
});

test('ROUTES-2A finish by 10:00: begun by 08:45 it works, at 09:00 it does not', () => {
  const visit = stop('a', {
    windows: [{ from: at('07:00'), until: at('10:00') }],
    within: 'finish',
    seconds: 45 * M,
  });
  const times = works(checkRoute(route([visit])));
  assert.equal(clock(times.latest), '08:45');
  // It is done as early as may be, and waits for nothing.
  assert.deepEqual([clock(times.begins), times.waits], ['06:30', 0]);
  works(checkRoute(route([visit], { from: at('08:45') })));
  assert.deepEqual(refused(checkRoute(route([visit], { from: at('09:00') }))), [
    { kind: 'tooLate', stopId: 'a', by: 15 * M },
  ]);
  // "Arrive by 10:00" is another question, with another answer.
  works(
    checkRoute(route([{ ...visit, within: 'begin' }], { from: at('09:00') })),
  );
});

test('ROUTES-2A it begins late rather than wait', () => {
  const opens = stop('a', {
    windows: [{ from: at('09:00'), until: at('17:00') }],
  });
  const times = works(checkRoute(route([opens], { from: at('07:00') })));
  assert.deepEqual([clock(times.begins), times.waits], ['08:30', 0]);
  // Not before it can: loading at home ends at 08:50, so it is there at 09:20.
  const loaded = works(
    checkRoute(
      route([stop('load', { placeId: 'home', seconds: 20 * M }), opens], {
        from: at('08:30'),
      }),
    ),
  );
  assert.equal(clock(loaded.begins), '08:30');
  assert.equal(clock(loaded.stops[1]!.arrives), '09:20');
  // A wait between two windows stays, and is counted.
  const both = works(
    checkRoute(
      route([
        stop('early', { windows: [{ from: at('08:00'), until: at('08:10') }] }),
        opens,
      ]),
    ),
  );
  assert.deepEqual(
    [clock(both.begins), both.waits, clock(both.ends)],
    ['07:40', 20 * M, '09:00'],
  );
});

test('ROUTES-2A late only where the stop allows it, and then counted', () => {
  const closes = stop('a', {
    windows: [{ from: at('06:00'), until: at('06:20') }],
  });
  assert.deepEqual(refused(checkRoute(route([closes]))), [
    { kind: 'tooLate', stopId: 'a', by: 10 * M },
  ]);
  const times = works(checkRoute(route([{ ...closes, mayBeLate: true }])));
  assert.deepEqual([times.late, clock(times.begins)], [10 * M, '06:00']);
  assert.deepEqual(
    refused(
      checkRoute(route([{ ...closes, within: 'finish', seconds: 21 * M }])),
    ),
    [{ kind: 'windowTooShort', stopId: 'a' }],
  );
});

test('ROUTES-2A moving one thing to reach another costs its time, or is refused', () => {
  const checked = (aside: number | null, reach: 'end' | 'anywhere') =>
    checkRoute(
      route([stop('a', { off: ['deep'] }), stop('b', { off: ['front'] })], {
        carriers: [{ id: 'deck', reach }],
        onBoard: [
          load('deep', 1, { off: 5 * M }),
          load('front', 1, { off: 5 * M, aside }),
        ],
      }),
    );
  const moved = checked(15 * M, 'end');
  assert.equal(works(moved).ends, at('06:00') + 60 * M + 25 * M);
  assert.deepEqual(
    moved.loading.stops.map((one) => one.aside),
    [['front'], []],
  );
  assert.equal(
    works(checked(15 * M, 'anywhere')).ends,
    at('06:00') + 60 * M + 10 * M,
  );
  assert.deepEqual(refused(checked(null, 'end')), [
    { kind: 'inTheWay', stopId: 'a', loadId: 'front' },
  ]);
});

test('ROUTES-2A what is not known, not in order or too long is said with its place', () => {
  assert.deepEqual(
    refused(checkRoute(route([stop('a', { placeId: null }), stop('b')]))),
    [{ kind: 'placeNotKnown', stopId: 'a' }],
  );
  assert.deepEqual(
    refused(
      checkRoute(
        route([stop('a')], {
          travel: (from) =>
            from === 'home' ? { seconds: 0, distance: null } : null,
          end: { placeId: 'home' },
        }),
      ),
    ),
    [{ kind: 'travelNotKnown', from: 'a', to: 'home' }],
  );
  // Collected and brought: both, and in that order.
  const pair = [
    stop('collect', { on: [load('x', 1)] }),
    stop('bring', { off: ['x'], after: ['collect'] }),
  ];
  works(checkRoute(route(pair)));
  assert.deepEqual(refused(checkRoute(route([...pair].reverse()))), [
    { kind: 'notOnBoard', stopId: 'bring', loadId: 'x' },
    { kind: 'comesBefore', stopId: 'bring', after: 'collect' },
  ]);
  assert.deepEqual(
    refused(
      checkRoute(
        route([stop('a')], { until: at('06:50'), end: { placeId: 'home' } }),
      ),
    ),
    [{ kind: 'endsTooLate', by: 10 * M }],
  );
});

test('ROUTES-2A a made-up type with nothing on board: inspectors and wells', () => {
  const times = works(
    checkRoute(
      route(
        ['North well', 'South well'].map((id) =>
          stop(id, {
            seconds: 20 * M,
            windows: [{ from: at('08:00'), until: at('12:00') }],
          }),
        ),
        { carriers: [], end: { placeId: 'home' } },
      ),
    ),
  );
  assert.deepEqual(
    [clock(times.begins), clock(times.ends), times.distance],
    ['07:30', '09:40', 30],
  );
});

test('ROUTES-2A what cannot be read is refused, not guessed', () => {
  const x = load('x', 1);
  const bad: (() => unknown)[] = [
    () => checkRoute(route([stop('a'), stop('a')])),
    () => checkRoute(route([stop('a', { on: [x] })], { onBoard: [x] })),
    () => checkRoute(route([stop('a', { off: ['nobody'] })])),
    () => checkRoute(route([stop('a', { seconds: 0.5 })])),
    () => checkRoute(route([stop('a')], { onBoard: [load('x', -1)] })),
    () =>
      checkRoute(
        route([stop('a')], { onBoard: [load('x', 1, { carrierId: 'none' })] }),
      ),
    () => checkRoute(route([stop('a')], { limits: [limit('l', ['none'], 1)] })),
    () => checkRoute(route([], { from: 2, until: 1 })),
    () =>
      checkRoute(
        route([
          stop('a', {
            windows: [
              { from: 0, until: 9 },
              { from: 5, until: 12 },
            ],
          }),
        ]),
      ),
    () =>
      checkRoute(
        route([stop('a')], {
          onBoard: [load('x', Number.MAX_SAFE_INTEGER), load('y', 1)],
          limits: [limit('l', ['deck'], 1)],
        }),
      ),
  ];
  for (const one of bad) assert.throws(one, RouteInputError);
});

/** The same numbers on every run. */
function dice(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

/** Second by second: when each stop begins, for one beginning of the route. */
function plainly(
  input: RouteInput,
  seconds: readonly number[],
  begins: number,
) {
  let now = begins;
  let place = input.startPlaceId!;
  const late: number[] = [];
  let waits = 0;
  const go = (to: string) => {
    if (to !== place) now += input.travel(place, to)!.seconds;
    place = to;
  };
  for (const [n, one] of input.stops.entries()) {
    go(one.placeId!);
    const length = one.within === 'finish' ? seconds[n]! : 0;
    const fits = (t: number) =>
      !one.windows.length ||
      one.windows.some((w) => t >= w.from && t + length <= w.until);
    let t = now;
    while (t <= 400 && !fits(t)) t += 1;
    if (t > 400) return null;
    waits += t - now;
    late.push(0);
    now = t + seconds[n]!;
  }
  if (input.end !== 'atLastStop') go(input.end.placeId!);
  return now > input.until ? null : { ends: now, waits };
}

test('ROUTES-2A 4000 made-up routes give what trying every second gives', () => {
  const roll = dice(20_261_228);
  let good = 0;
  let waited = 0;
  for (let round = 0; round < 4_000; round += 1) {
    const table = new Map<string, number>();
    const places = ['home', 'p', 'q', 'r'];
    for (const a of places)
      for (const b of places) table.set(`${a} ${b}`, roll(12));
    const stops = Array.from({ length: 1 + roll(4) }, (_, n) => {
      const first = roll(60);
      const windows = [
        { from: first, until: first + roll(25) },
        { from: first + 26 + roll(20), until: first + 46 + roll(30) },
      ].slice(0, roll(3));
      return stop(`s${n}`, {
        placeId: places[roll(4)]!,
        windows,
        within: roll(2) ? 'begin' : 'finish',
        seconds: roll(10),
      });
    });
    const from = roll(20);
    const input = route(stops, {
      from,
      until: from + 30 + roll(120),
      end: roll(2) ? 'atLastStop' : { placeId: 'home' },
      travel: (a, b) => ({ seconds: table.get(`${a} ${b}`)!, distance: null }),
    });
    const tried = [];
    for (let begins = from; begins <= input.until; begins += 1) {
      const got = plainly(
        input,
        stops.map((one) => one.seconds),
        begins,
      );
      if (got) tried.push({ begins, ...got });
    }
    const { times, problems } = checkRoute(input);
    assert.equal(times === null, tried.length === 0, `round ${round}`);
    assert.equal(times === null, problems.length > 0);
    if (!times) continue;
    good += 1;
    waited += times.waits > 0 ? 1 : 0;
    const ends = Math.min(...tried.map((one) => one.ends));
    const best = tried.filter((one) => one.ends === ends).at(-1)!;
    assert.deepEqual(
      [times.ends, times.begins, times.waits, times.latest],
      [ends, best.begins, best.waits, tried.at(-1)!.begins],
      `round ${round}`,
    );
  }
  // The rounds are not all of one sort.
  assert.ok(good > 800 && good < 3_600 && waited > 100, `${good} ${waited}`);
});

const orders = <T>(list: readonly T[]): T[][] =>
  list.length < 2
    ? [[...list]]
    : list.flatMap((one, n) =>
        orders([...list.slice(0, n), ...list.slice(n + 1)]).map((rest) => [
          one,
          ...rest,
        ]),
      );

test('ROUTES-2A 1500 made-up loadings: no other order of loading takes less time', () => {
  const roll = dice(7);
  let moved = 0;
  for (let round = 0; round < 1_500; round += 1) {
    const count = 3 + roll(3);
    const loads = Array.from({ length: count }, (_, n) =>
      load(`l${n}`, roll(50), {
        on: roll(4),
        off: roll(4),
        aside: 1 + roll(9),
      }),
    );
    const stops = Array.from({ length: 5 }, (_, n) => ({
      id: `s${n}`,
      on: [] as RouteLoad[],
      off: [] as string[],
    }));
    for (const one of loads) {
      const n = roll(3);
      if (stops[n]!.on.length === 3) stops[n + 1]!.on.push(one);
      else stops[n]!.on.push(one);
    }
    stops.forEach((one, n) =>
      one.on.forEach(({ id }) => {
        const later = n + 1 + roll(5 - n);
        stops[later]?.off.push(id);
      }),
    );
    const input = {
      carriers: [{ id: 'deck', reach: 'end' as const }],
      limits: [limit('deck', ['deck'], 1_000_000)],
      onBoard: [],
      stops,
    };
    const got = loadRoute(input);
    /** The whole route with these orders of loading, one box at a time. */
    const replay = (chosen: readonly (readonly RouteLoad[])[]) => {
      let deck: RouteLoad[] = [];
      let seconds = 0;
      const sums = stops.map((one, n) => {
        const back: RouteLoad[] = [];
        while (deck.some(({ id }) => one.off.includes(id))) {
          const last = deck.pop()!;
          if (one.off.includes(last.id)) seconds += last.off;
          else {
            seconds += last.aside!;
            back.unshift(last);
          }
        }
        deck = [...deck, ...back, ...chosen[n]!];
        for (const { on } of chosen[n]!) seconds += on;
        return deck.reduce((sum, one) => sum + one.amounts.get('weight')!, 0);
      });
      return { seconds, sums };
    };
    const own = replay(
      got.stops.map(({ on }) =>
        on.map((id) => loads.find((l) => l.id === id)!),
      ),
    );
    const total = got.stops.reduce((sum, one) => sum + one.seconds, 0);
    assert.equal(total, own.seconds, `round ${round}`);
    assert.deepEqual(
      got.stops.map((one) => one.sums.get('deck')),
      own.sums,
    );
    let all: RouteLoad[][][] = [[]];
    for (const one of stops)
      all = all.flatMap((head) => orders(one.on).map((x) => [...head, x]));
    const least = Math.min(...all.map((one) => replay(one).seconds));
    assert.equal(total, least, `round ${round}`);
    moved += got.stops.some((one) => one.aside.length) ? 1 : 0;
  }
  assert.ok(moved > 300, String(moved));
});
