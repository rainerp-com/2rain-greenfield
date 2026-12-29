/**
 * ROUTES-2A: what is on board and when a route works, against figures worked
 * out by hand; then many made-up routes against a second, plain way: every
 * beginning tried, every order on the carrier tried, every sum added up anew.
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

test('ROUTES-2A time to put on and take off counts within a window that has to hold all of it', () => {
  const visit = stop('a', {
    windows: [{ from: at('07:00'), until: at('10:00') }],
    within: 'finish',
    seconds: 15 * M,
    off: ['x'],
  });
  const onBoard = [load('x', 1, { off: 30 * M })];
  assert.equal(
    clock(works(checkRoute(route([visit], { onBoard }))).latest),
    '08:45',
  );
  assert.deepEqual(
    refused(checkRoute(route([visit], { onBoard, from: at('09:00') }))),
    [{ kind: 'tooLate', stopId: 'a', by: 15 * M }],
  );
});

test('ROUTES-2A a late stop goes by its last window, never between two', () => {
  const late = (from: string) => {
    const one = works(
      checkRoute(
        route(
          [
            stop('a', {
              windows: [
                { from: at('09:00'), until: at('10:00') },
                { from: at('14:00'), until: at('14:20') },
              ],
              within: 'finish',
              mayBeLate: true,
              seconds: 45 * M,
            }),
          ],
          { from: at(from) },
        ),
      ),
    ).stops[0]!;
    return [clock(one.begins), one.late / M];
  };
  assert.deepEqual(late('08:30'), ['09:00', 0]);
  // There at 10:00: it waits for 14:00 and ends 25 minutes after 14:20.
  assert.deepEqual(late('09:30'), ['14:00', 25]);
  assert.deepEqual(late('14:30'), ['15:00', 85]);
  // Two windows that touch are one.
  works(
    checkRoute(
      route(
        [
          stop('a', {
            windows: [
              { from: at('08:00'), until: at('12:00') },
              { from: at('12:00'), until: at('17:00') },
            ],
            within: 'finish',
            seconds: 60 * M,
          }),
        ],
        { from: at('11:00'), until: at('12:30') },
      ),
    ),
  );
});

test('ROUTES-2A a piece is checked where it goes on, and only on the carriers of its limit', () => {
  const height = (value: number) => ({
    amounts: new Map([['height', value]]),
  });
  const checked = (big: RouteLoad) =>
    checkRoute(
      route([stop('collect', { on: [big] })], {
        carriers: two,
        limits: [
          // The carrier itself stands 40 high.
          limit('height', ['deck'], 100, {
            kind: 'piece',
            measureId: 'height',
            counts: 40,
          }),
        ],
      }),
    );
  works(checked(load('x', 1, height(60))));
  assert.deepEqual(refused(checked(load('x', 1, height(70)))), [
    { kind: 'over', limitId: 'height', stopId: 'collect', loadId: 'x', by: 10 },
  ]);
  works(checked(load('x', 1, { ...height(70), carrierId: 'second' })));
});

test('ROUTES-2A each carrier is reached in its own way', () => {
  const checked = checkRoute(
    route([stop('a', { off: ['deep', 'deep2'] })], {
      carriers: [
        { id: 'deck', reach: 'anywhere' },
        { id: 'second', reach: 'end' },
      ],
      onBoard: [
        load('deep', 1),
        load('front', 1, { aside: null }),
        load('deep2', 1, { carrierId: 'second' }),
        load('front2', 1, { carrierId: 'second', aside: 60 }),
      ],
    }),
  );
  works(checked);
  assert.deepEqual(checked.loading.stops[0]!.aside, ['front2']);
  assert.deepEqual(
    [...checked.loading.left],
    [
      ['deck', ['front']],
      ['second', ['front2']],
    ],
  );
});

test('ROUTES-2A what is new goes under what was lifted, where that comes off sooner', () => {
  const checked = checkRoute(
    route(
      [
        stop('swap', {
          off: ['deep'],
          on: [load('new', 1, { aside: null })],
        }),
        stop('b', { off: ['front'] }),
        stop('c', { off: ['new'] }),
      ],
      {
        carriers: [{ id: 'deck', reach: 'end' }],
        onBoard: [load('deep', 1), load('front', 1, { aside: 15 * M })],
      },
    ),
  );
  works(checked);
  assert.deepEqual(
    checked.loading.stops.map((one) => [one.stands.get('deck'), one.aside]),
    [
      [['new', 'front'], ['front']],
      [['new'], []],
      [[], []],
    ],
  );
});

test('ROUTES-2A nothing not known or passed is left unsaid', () => {
  assert.deepEqual(
    refused(checkRoute(route([stop('a')], { startPlaceId: null }))),
    [{ kind: 'placeNotKnown', stopId: null }],
  );
  // One part of the way without a distance: none for the whole.
  const times = works(
    checkRoute(
      route([stop('a'), stop('b')], {
        end: { placeId: 'home' },
        travel: (from) => ({
          seconds: 60,
          distance: from === 'home' ? null : 5,
        }),
      }),
    ),
  );
  assert.deepEqual([times.distance, times.travels], [null, 180]);
  // The most it is passed by, not the first; also where the route is refused.
  const checked = checkRoute(
    route(
      [stop('a', { on: [load('y', 5_000)] }), stop('b', { after: ['c'] })],
      {
        onBoard: [load('x', 11)],
        limits: [limit('deck', ['deck'], 10, { passing: 'warn' })],
      },
    ),
  );
  assert.deepEqual(refused(checked), [
    { kind: 'comesBefore', stopId: 'b', after: 'c' },
  ]);
  assert.deepEqual(checked.warnings, [
    { kind: 'over', limitId: 'deck', stopId: 'a', loadId: null, by: 5_001 },
  ]);
});

/** The same numbers on every run. */
function dice(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

/** Second by second: how one beginning of the route goes. */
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
    if (t > 400) {
      if (!one.mayBeLate) return null;
      const last = one.windows.at(-1)!;
      t = Math.max(now, last.from);
      late.push(t + length - last.until);
    } else late.push(0);
    waits += t - now;
    now = t + seconds[n]!;
  }
  if (input.end !== 'atLastStop') go(input.end.placeId!);
  return now > input.until ? null : { begins, ends: now, waits, late };
}

test('ROUTES-2A 4000 made-up routes give what trying every second gives', () => {
  const roll = dice(20_261_228);
  const seen = { good: 0, waited: 0, late: 0 };
  for (let round = 0; round < 4_000; round += 1) {
    const table = new Map<string, number>();
    const places = ['home', 'p', 'q', 'r'];
    for (const a of places)
      for (const b of places) table.set(`${a} ${b}`, roll(12));
    const count = 1 + roll(4);
    // One load from stop to stop, so that time to load is in it too.
    const loads = Array.from({ length: count - 1 }, (_, n) =>
      load(`l${n}`, 1, { on: roll(5), off: roll(5) }),
    );
    const stops = Array.from({ length: count }, (_, n) => {
      const first = roll(60);
      const windows = [
        { from: first, until: first + roll(25) },
        { from: first + 26 + roll(20), until: first + 46 + roll(30) },
      ].slice(0, roll(3));
      return stop(`s${n}`, {
        placeId: places[roll(4)]!,
        windows,
        within: roll(2) ? 'begin' : 'finish',
        mayBeLate: roll(4) === 0,
        seconds: roll(10),
        on: loads.slice(n, n + 1),
        off: n ? [`l${n - 1}`] : [],
      });
    });
    const from = roll(20);
    const input = route(stops, {
      from,
      until: from + 30 + roll(120),
      end: roll(2) ? 'atLastStop' : { placeId: 'home' },
      travel: (a, b) => ({ seconds: table.get(`${a} ${b}`)!, distance: null }),
    });
    const seconds = stops.map(
      (one, n) =>
        one.seconds + (loads[n]?.on ?? 0) + (n ? loads[n - 1]!.off : 0),
    );
    const tried: NonNullable<ReturnType<typeof plainly>>[] = [];
    for (let begins = from; begins <= input.until; begins += 1) {
      const got = plainly(input, seconds, begins);
      // Begun at once, each stop is as little late as it can be.
      if (
        got &&
        got.late.every((late, n) => late <= (tried[0] ?? got).late[n]!)
      )
        tried.push(got);
    }
    const { times, problems } = checkRoute(input);
    assert.equal(times === null, tried.length === 0, `round ${round}`);
    assert.equal(times === null, problems.length > 0);
    if (!times) continue;
    const ends = Math.min(...tried.map((one) => one.ends));
    const best = tried.filter((one) => one.ends === ends).at(-1)!;
    assert.deepEqual(
      [
        times.ends,
        times.begins,
        times.waits,
        times.latest,
        times.stops.map((one) => one.late),
      ],
      [ends, best.begins, best.waits, tried.at(-1)!.begins, best.late],
      `round ${round}`,
    );
    seen.good += 1;
    seen.waited += times.waits > 0 ? 1 : 0;
    seen.late += times.late > 0 ? 1 : 0;
  }
  // The rounds are not all of one sort.
  assert.ok(
    seen.good > 800 &&
      seen.good < 3_600 &&
      seen.waited > 100 &&
      seen.late > 100,
    JSON.stringify(seen),
  );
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

test('ROUTES-2A 1000 made-up loadings: stood up again by hand they take the time it says, and are seldom beaten', () => {
  const roll = dice(7);
  const seen = { moved: 0, refused: 0, beaten: 0, refusedTooSoon: 0 };
  for (let round = 0; round < 1_000; round += 1) {
    const loads = Array.from({ length: 3 + roll(3) }, (_, n) =>
      load(`l${n}`, roll(50), {
        on: roll(4),
        off: roll(4),
        aside: roll(5) ? 1 + roll(9) : null,
      }),
    );
    const stops = Array.from({ length: 5 }, (_, n) => ({
      id: `s${n}`,
      on: [] as RouteLoad[],
      off: [] as string[],
    }));
    for (const one of loads) {
      const n = roll(3);
      stops[n]!.on.push(one);
      stops[n + 1 + roll(5 - n)]?.off.push(one.id);
    }
    const got = loadRoute({
      carriers: [{ id: 'deck', reach: 'end' as const }],
      limits: [limit('deck', ['deck'], 1_000_000)],
      onBoard: [],
      stops,
    });
    /** One stop on a real pile: what is left standing, what is in hand. */
    const at = (deck: readonly RouteLoad[], n: number) => {
      const pile = [...deck];
      const hand = [...stops[n]!.on];
      let seconds = hand.reduce((sum, one) => sum + one.on, 0);
      while (pile.some(({ id }) => stops[n]!.off.includes(id))) {
        const last = pile.pop()!;
        if (stops[n]!.off.includes(last.id)) seconds += last.off;
        else {
          seconds += last.aside ?? Infinity;
          hand.push(last);
        }
      }
      return { pile, hand, seconds };
    };
    const least = (deck: readonly RouteLoad[], n: number): number => {
      if (n === stops.length) return 0;
      const { pile, hand, seconds } = at(deck, n);
      return seconds === Infinity
        ? Infinity
        : seconds +
            Math.min(
              ...orders(hand).map((one) => least([...pile, ...one], n + 1)),
            );
    };
    const best = least([], 0);
    // What no order can do is never passed. The other way round is rare, and
    // known: 12 refused and 51 longer of these 1000 (ROUTES-2A, rule 8).
    if (best === Infinity) assert.ok(got.problems.length, `round ${round}`);
    if (got.problems.length) {
      seen.refused += 1;
      seen.refusedTooSoon += best === Infinity ? 0 : 1;
      continue;
    }
    // What it says stands there, stood up again by hand, takes that time.
    let deck: RouteLoad[] = [];
    for (const [n, one] of got.stops.entries()) {
      const { pile, hand, seconds } = at(deck, n);
      assert.equal(one.seconds, seconds, `round ${round}`);
      deck = one.stands
        .get('deck')!
        .map((id) => loads.find((other) => other.id === id)!);
      assert.deepEqual(deck.slice(0, pile.length), pile);
      assert.deepEqual(new Set(deck.slice(pile.length)), new Set(hand));
      assert.equal(
        one.sums.get('deck'),
        deck.reduce((sum, other) => sum + other.amounts.get('weight')!, 0),
      );
    }
    const total = got.stops.reduce((sum, one) => sum + one.seconds, 0);
    assert.ok(total >= best, `round ${round}`);
    seen.beaten += total > best ? 1 : 0;
    seen.moved += got.stops.some((one) => one.aside.length) ? 1 : 0;
  }
  assert.ok(seen.moved > 100 && seen.refused > 20, JSON.stringify(seen));
  assert.ok(seen.beaten < 60 && seen.refusedTooSoon < 20, JSON.stringify(seen));
});
