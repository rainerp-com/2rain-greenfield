/**
 * ROUTES-2B: which work goes with whom, against figures worked out by hand;
 * then small made-up days against every plan there is, and larger ones where
 * each plan is checked again from what it says of itself alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRoute } from '../../packages/canonical-model/src/route-check.js';
import {
  RouteInputError,
  type RouteLoad,
} from '../../packages/canonical-model/src/route-load.js';
import {
  fitInRoutes,
  planRoutes,
  RouteSearchTooLarge,
  type RouteGoods,
  type RoutePlan,
  type RouteRunner,
  type RouteSearchInput,
  type RouteWork,
} from '../../packages/canonical-model/src/route-search.js';

const M = 60;
const at = (clock: string) => {
  const [h, m] = clock.split(':').map(Number);
  return (h! * 60 + m!) * M;
};
/** Places on a line: "12" lies 12 minutes from "0". */
const line = (from: string, to: string) => {
  const far = Math.abs(Number(from) - Number(to));
  return { seconds: far * M, distance: far };
};
const spot = (id: string, placeId: string, more = {}) => ({
  id,
  placeId,
  windows: [],
  within: 'begin' as const,
  mayBeLate: false,
  seconds: 0,
  ...more,
});
const work = (
  id: string,
  placeId: string,
  more: Partial<RouteWork> = {},
  stop = {},
): RouteWork => ({
  id,
  name: id,
  priority: 1,
  stops: [spot(`${id} there`, placeId, stop)],
  goods: [],
  keep: null,
  ...more,
});
const goods = (
  id: string,
  weight: number | null,
  more: Partial<RouteGoods> = {},
): RouteGoods => ({
  id: `${id} goods`,
  amounts: new Map([['weight', weight]]),
  on: 0,
  off: 0,
  aside: 0,
  from: 'base',
  to: { stopId: `${id} there` },
  ...more,
});
const brought = (
  id: string,
  placeId: string,
  weight: number | null,
  more = {},
) => work(id, placeId, { goods: [goods(id, weight)], ...more });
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
  carriers: [{ id: `${id} deck`, reach: 'end' }],
  limits: [
    {
      id: `${id} weight`,
      kind: 'sum',
      measureId: 'weight',
      carrierIds: [`${id} deck`],
      counts: 0,
      most: 10_000,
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
  prices: { travel: 1, wait: 1, aside: 1, late: 1, uneven: 0, runner: 0 },
  travel: line,
  suits: () => 0,
  ...more,
});
const orders = (plan: RoutePlan) =>
  Object.fromEntries(
    plan.routes.map((one) => [
      one.runnerId,
      one.stops.map((id) => id?.replace(' there', '') ?? null),
    ]),
  );

/** From its own words alone: each route works, all work stands in it once. */
function sound(input: RouteSearchInput, plan: RoutePlan) {
  const placed: string[] = [];
  for (const route of plan.routes) {
    const who = input.runners.find(({ id }) => id === route.runnerId)!;
    const again = checkRoute({ ...route.input, travel: input.travel });
    assert.deepEqual(again.problems, []);
    assert.deepEqual(again.times, route.checked.times);
    for (const key of [
      'from',
      'until',
      'startPlaceId',
      'end',
      'carriers',
      'limits',
      'onBoard',
    ] as const)
      assert.deepEqual(route.input[key], who[key]);
    const real = route.input.stops.filter(({ id }) => !id.startsWith('base '));
    const names = route.stops.filter((id) => id !== null);
    assert.deepEqual(
      real.map(({ id }) => id),
      names,
    );
    for (const one of input.work) {
      const own = one.stops.map(({ id }) => names.indexOf(id));
      if (own.every((n) => n < 0)) continue;
      // Whole, and in its order.
      assert.ok(own.every((n, i) => n >= 0 && (i === 0 || n > own[i - 1]!)));
      assert.notEqual(input.suits(one.id, who.id), null);
      placed.push(one.id);
      for (const [n, stop] of one.stops.entries()) {
        const times = again.times!.stops.find(
          ({ stopId }) => stopId === stop.id,
        )!;
        if (one.keep) {
          assert.equal(one.keep.runnerId, who.id);
          assert.equal(times.begins, one.keep.begins[n]);
        }
      }
      for (const { id, from, to } of one.goods) {
        const on = route.input.stops.findIndex((stop) =>
          stop.on.some((load) => load.id === id),
        );
        const off = route.input.stops.findIndex((stop) =>
          stop.off.includes(id),
        );
        assert.ok(off > on, id);
        const name = (n: number) => route.input.stops[n]!.id;
        if (from === 'aboard') assert.equal(on, -1);
        else if (from === 'base') assert.match(name(on), /^base /u);
        else assert.equal(name(on), from.stopId);
        if (to === 'base') assert.match(name(off), /^base /u);
        else assert.equal(name(off), to.stopId);
      }
    }
  }
  assert.deepEqual(
    [...placed, ...plan.notPlaced.map(({ workId }) => workId)].sort(),
    input.work.map(({ id }) => id).sort(),
  );
}
const planned = (more: Partial<RouteSearchInput>) => {
  const input = day(more);
  const plan = planRoutes(input);
  sound(input, plan);
  return plan;
};

test('ROUTES-2B back to load twice: three of 6,000 with a limit of 10,000', () => {
  const plan = planned({
    work: ['a', 'b', 'c'].map((id) => brought(id, '10', 6_000)),
  });
  assert.deepEqual(orders(plan), { one: ['a', null, 'b', null, 'c'] });
  assert.equal(plan.cost, 60 * M);
  // Within the limit together: one round.
  assert.deepEqual(
    orders(planned({ work: ['a', 'b'].map((id) => brought(id, '10', 5_000)) })),
    { one: ['a', 'b'] },
  );
});

test('ROUTES-2B one urgent piece goes before ten ordinary ones', () => {
  // The urgent one takes the whole hour there is.
  const plan = planned({
    runners: [runner('one', { until: at('07:00') })],
    work: [
      work('urgent', '30', { priority: 9 }),
      ...Array.from({ length: 10 }, (_, n) => work(`plain ${n}`, '-1')),
    ],
  });
  assert.deepEqual(orders(plan), { one: ['urgent'] });
  assert.equal(plan.notPlaced.length, 10);
  assert.ok(
    plan.notPlaced.every(({ reason }) => reason.kind === 'noRoomFound'),
  );
});

test('ROUTES-2B what a company says matters decides, never a limit', () => {
  const near = [work('a', '10'), work('b', '20')];
  const runners = [
    runner('one'),
    runner('two', { startPlaceId: '20', end: { placeId: '20' } }),
  ];
  const cheap = planned({ runners, work: near });
  assert.deepEqual([cheap.cost, Object.keys(orders(cheap))], [20 * M, ['two']]);
  // Its usual person is worth an hour.
  assert.deepEqual(
    orders(
      planned({
        runners,
        work: near,
        suits: (id, who) => (id === 'a' && who === 'two' ? 60 * M : 0),
      }),
    ),
    { one: ['a'], two: ['b'] },
  );
  // Each further runner costs more than the way.
  const apart = [work('a', '-10'), work('b', '10')];
  const both = [runner('one'), runner('two')];
  assert.equal(planned({ runners: both, work: apart }).routes.length, 1);
  // Even days are worth more than anything: one each.
  const even = planned({
    runners: both,
    work: apart,
    prices: { travel: 0, wait: 0, aside: 0, late: 0, uneven: 1, runner: 0 },
  });
  assert.equal(even.cost, 0);
  // Nobody may: said so.
  assert.deepEqual(
    planned({ work: near, suits: (id) => (id === 'a' ? null : 0) }).notPlaced,
    [{ workId: 'a', reason: { kind: 'suitsNobody' } }],
  );
});

test('ROUTES-2B kept work stays, with its runner and at its time', () => {
  const runners = [runner('one'), runner('two')];
  const kept = work('kept', '30', {
    keep: { runnerId: 'two', begins: [at('09:00')] },
  });
  const plan = planned({
    runners,
    work: [kept, work('a', '30'), work('b', '5')],
  });
  assert.ok(orders(plan).two!.includes('kept'));
  // Its time cannot be kept: said, and its runner gets nothing else.
  const late = planned({
    runners: [runner('two', { from: at('08:45') }), runner('one')],
    work: [kept, work('a', '30')],
  });
  assert.deepEqual(late.notPlaced, [
    { workId: 'kept', reason: { kind: 'keptButFails', runnerId: 'two' } },
  ]);
  assert.deepEqual([late.leftAlone, orders(late)], [['two'], { one: ['a'] }]);
  // Two kept ones of which the second fits only where the first was put.
  const small = {
    carriers: [
      { id: 'x', reach: 'end' },
      { id: 'y', reach: 'end' },
    ] as const,
  };
  const limit = (id: string, most: number) => ({
    ...runner('one').limits[0]!,
    id,
    carrierIds: [id],
    most,
  });
  const both = planned({
    runners: [
      runner('one', {
        ...small,
        limits: [limit('x', 10), limit('y', 5)],
        until: at('08:00'),
      }),
    ],
    work: [
      brought('light', '30', 5, {
        keep: { runnerId: 'one', begins: [at('06:30')] },
      }),
      brought('heavy', '40', 10, {
        keep: { runnerId: 'one', begins: [at('06:40')] },
      }),
    ],
  });
  assert.deepEqual(orders(both), { one: ['light', 'heavy'] });
});

test('ROUTES-2B collected and brought: one runner, in that order; on board stays', () => {
  const pair = work('pair', '0', {
    stops: [spot('collect', '20'), spot('bring', '5')],
    goods: [
      goods('pair', 9_000, {
        from: { stopId: 'collect' },
        to: { stopId: 'bring' },
      }),
    ],
  });
  const back = work('back', '20', {
    goods: [
      goods('back', 9_000, { from: { stopId: 'back there' }, to: 'base' }),
    ],
  });
  const plan = planned({ work: [pair, back] });
  assert.equal(plan.notPlaced.length, 0);
  // Both weigh 9,000: never on board together, so the way is made twice.
  // 0, 20, 5, 20, 0.
  assert.equal(plan.cost, 70 * M);

  const aboard: RouteLoad = {
    ...goods('left', 1),
    carrierId: 'two deck',
  };
  const input = {
    runners: [
      runner('one'),
      runner('two', { startPlaceId: '50', onBoard: [aboard] }),
    ],
    work: [
      work('left', '1', { goods: [goods('left', 1, { from: 'aboard' })] }),
    ],
  };
  assert.deepEqual(orders(planned(input)), { two: ['left'] });
});

test('ROUTES-2B what cannot be done by anybody is said with its reason', () => {
  const plan = planned({
    work: [
      brought('heavy', '10', 10_001),
      brought('not known', '10', null),
      brought('fine', '10', 1),
    ],
  });
  const because = Object.fromEntries(
    plan.notPlaced.map(({ workId, reason }) => [
      workId,
      reason.kind === 'notEvenAlone'
        ? reason.because.map((one) => one.problems.map(({ kind }) => kind))
        : reason.kind,
    ]),
  );
  assert.deepEqual(because, {
    heavy: [['over']],
    'not known': [['amountNotKnown']],
  });
});

test('ROUTES-2B one new piece beside a plan that stands: nobody else moves', () => {
  const input = day({
    runners: [
      runner('one'),
      runner('two'),
      runner('three', { until: at('06:10') }),
    ],
    work: [work('a', '10'), work('b', '-10'), work('new', '12')],
  });
  const standing = [
    { runnerId: 'one', stops: ['a there'], carriers: new Map() },
    { runnerId: 'two', stops: ['b there'], carriers: new Map() },
  ];
  const { places } = fitInRoutes(input, standing, 'new');
  assert.deepEqual(
    places.map((one) => [one.route.runnerId, one.added / M]),
    [
      ['one', 4],
      ['two', 24],
    ],
  );
  const wrong = [
    [{ runnerId: 'one', stops: ['nobody'], carriers: new Map() }],
    [{ runnerId: 'nobody', stops: [], carriers: new Map() }],
    [{ runnerId: 'one', stops: ['new there'], carriers: new Map() }],
    [standing[0]!, { ...standing[1]!, stops: ['a there'] }],
  ];
  for (const one of wrong)
    assert.throws(() => fitInRoutes(input, one, 'new'), RouteInputError);
  // Goods the plan forgot are never left out in silence.
  const heavy = day({ work: [brought('a', '10', 1), work('new', '12')] });
  assert.throws(
    () =>
      fitInRoutes(
        heavy,
        [{ runnerId: 'one', stops: ['a there'], carriers: new Map() }],
        'new',
      ),
    RouteInputError,
  );
  // A day that no longer works is left alone, and named.
  const broken = fitInRoutes(
    {
      ...input,
      runners: [runner('one', { until: at('06:15') }), runner('two')],
    },
    standing,
    'new',
  );
  assert.deepEqual(broken.leftAlone, ['one']);
  assert.deepEqual(
    broken.places.map((one) => one.route.runnerId),
    ['two'],
  );
});

test('ROUTES-2B more than it may try is refused, never cut', () => {
  const many = Array.from({ length: 101 }, (_, n) => work(`w${n}`, '1'));
  assert.throws(() => planRoutes(day({ work: many })), RouteSearchTooLarge);
  assert.throws(
    () =>
      planRoutes(
        day({ runners: Array.from({ length: 21 }, (_, n) => runner(`r${n}`)) }),
      ),
    RouteSearchTooLarge,
  );
  assert.throws(
    () => planRoutes(day({ work: [work('a', '1'), work('a', '2')] })),
    RouteInputError,
  );
  // Out of steps: what it has is still sound, and it says so.
  const few = planned({ work: many.slice(0, 20), steps: 1 });
  assert.equal(few.settled, false);
  assert.equal(few.notPlaced.length, 0);
});

function dice(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

/** A small made-up day: up to 2 runners, up to 4 pieces of work. */
function small(roll: (below: number) => number): RouteSearchInput {
  const runners = Array.from({ length: 1 + roll(2) }, (_, n) =>
    runner(`r${n}`, {
      until: at('06:00') + (30 + roll(90)) * M,
      startPlaceId: String(roll(10)),
      end: roll(2) ? 'atLastStop' : { placeId: '0' },
    }),
  );
  const list = Array.from({ length: 2 + roll(3) }, (_, n): RouteWork => {
    const id = `w${n}`;
    const from = at('06:00') + roll(60) * M;
    const stop = {
      windows: roll(2) ? [{ from, until: from + roll(60) * M }] : [],
      mayBeLate: roll(4) === 0,
      seconds: roll(10) * M,
    };
    const place = String(roll(40) - 20);
    const priority = roll(3);
    const weight = 1_000 * (1 + roll(10));
    // At most one of two stops: five in all, which can still all be tried.
    const kind = n === 0 ? roll(4) : [0, 2, 3][roll(3)]!;
    if (kind === 0) return work(id, place, { priority }, stop);
    if (kind === 1)
      return work(id, place, {
        priority,
        stops: [
          spot(`${id} from`, String(roll(40) - 20)),
          spot(`${id} there`, place, stop),
        ],
        goods: [
          goods(id, weight, {
            from: { stopId: `${id} from` },
            aside: roll(10) * M,
          }),
        ],
      });
    return work(
      id,
      place,
      {
        priority,
        goods: [
          kind === 2
            ? goods(id, weight, { aside: roll(10) * M })
            : goods(id, weight, {
                from: { stopId: `${id} there` },
                to: 'base',
              }),
        ],
      },
      stop,
    );
  });
  return day({
    runners,
    work: list,
    prices: {
      travel: 1,
      wait: roll(2),
      aside: 1,
      late: 2,
      uneven: roll(2),
      runner: roll(2) * 600,
    },
  });
}

/** Every plan there is, one stop or base after the other. */
function every(input: RouteSearchInput) {
  const priorities = [...new Set(input.work.map((one) => one.priority))].sort(
    (a, b) => b - a,
  );
  type Best = { cost: number; length: number | null };
  const days = input.runners.map((who) => {
    /** By the work in it, every (cost, length) worth keeping. */
    const found = new Map<number, Best[]>([[0, [{ cost: 0, length: null }]]]);
    const walk = (order: (string | null)[]) => {
      const names = order.filter((id) => id !== null);
      const whole = input.work.filter((one) =>
        one.stops.every(({ id }) => names.includes(id)),
      );
      const parts = whole.reduce((sum, one) => sum + one.stops.length, 0);
      if (names.length && parts === names.length && order.at(-1) !== null) {
        const got = value(who, order, whole);
        const key = whole.reduce(
          (sum, one) => sum + 2 ** input.work.indexOf(one),
          0,
        );
        if (got) found.set(key, [...(found.get(key) ?? []), got]);
      }
      for (const one of input.work) {
        const next = one.stops.find(({ id }) => !names.includes(id));
        if (next) walk([...order, next.id]);
      }
      if (order.length && order.at(-1) !== null)
        if (
          input.work.some((one) =>
            one.stops.some(({ id }) => !names.includes(id)),
          )
        )
          walk([...order, null]);
    };
    walk([]);
    return found;
  });
  let best: { placed: number[]; cost: number } | null = null;
  const pick = (n: number, used: number, chosen: Best[]) => {
    if (n < days.length) {
      for (const [key, list] of days[n]!)
        if ((key & used) === 0)
          for (const one of list) pick(n + 1, used | key, [...chosen, one]);
      return;
    }
    const lengths = chosen.flatMap(({ length }) =>
      length === null ? [] : [length],
    );
    const cost =
      chosen.reduce((sum, one) => sum + one.cost, 0) +
      (lengths.length ? Math.max(...lengths) - Math.min(...lengths) : 0) *
        input.prices.uneven;
    const placed = priorities.map(
      (priority) =>
        input.work.filter(
          (one, i) => one.priority === priority && used & (2 ** i),
        ).length,
    );
    const by = best
      ? (placed.map((one, i) => best!.placed[i]! - one).find((d) => d !== 0) ??
        cost - best.cost)
      : -1;
    if (by < 0) best = { placed, cost };
  };
  pick(0, 0, []);
  return best! as { placed: number[]; cost: number };

  /** Written apart from the search: rounds, goods, then the checker. */
  function value(
    who: RouteRunner,
    order: (string | null)[],
    whole: RouteWork[],
  ): Best | null {
    const names: string[] = ['base'];
    for (const id of order) names.push(id ?? 'base');
    names.push('base');
    const own = whole.flatMap((one) => one.goods);
    const on = names.map((): RouteLoad[] => []);
    const off = names.map((): string[] => []);
    for (const { from, to, ...load } of own) {
      const goes = to === 'base' ? -1 : names.indexOf(to.stopId);
      const comes =
        typeof from === 'object'
          ? names.indexOf(from.stopId)
          : names.lastIndexOf('base', goes);
      on[comes]!.push({ ...load, carrierId: who.carriers[0]!.id });
      off[goes < 0 ? names.indexOf('base', comes + 1) : goes]!.push(load.id);
    }
    const stops = names.flatMap((id, n) => {
      const edge = n === 0 || n === names.length - 1;
      if (edge && !on[n]!.length && !off[n]!.length) return [];
      const stop =
        id === 'base'
          ? { ...who.base!, id: `b${n}` }
          : whole.flatMap((one) => one.stops).find((one) => one.id === id)!;
      return [{ ...stop, on: on[n]!, off: off[n]!, after: [] }];
    });
    const { times, loading } = checkRoute({
      ...who,
      stops,
      travel: input.travel,
    });
    if (!times) return null;
    const aside = loading.stops
      .flatMap((one) => one.aside)
      .reduce((sum, id) => sum + own.find((one) => one.id === id)!.aside!, 0);
    const { prices } = input;
    return {
      cost:
        times.travels * prices.travel +
        times.waits * prices.wait +
        aside * prices.aside +
        times.late * prices.late +
        prices.runner,
      length: times.ends - times.begins,
    };
  }
}

test('ROUTES-2B 200 small made-up days: never better than the best there is, and seldom worse', () => {
  const roll = dice(42);
  const seen = { same: 0, dearer: 0, fewer: 0, open: 0 };
  for (let round = 0; round < 200; round += 1) {
    const input = small(roll);
    const plan = planRoutes(input);
    sound(input, plan);
    const best = every(input);
    const priorities = [...new Set(input.work.map((one) => one.priority))].sort(
      (a, b) => b - a,
    );
    const left = new Set(plan.notPlaced.map(({ workId }) => workId));
    const placed = priorities.map(
      (priority) =>
        input.work.filter(
          (one) => one.priority === priority && !left.has(one.id),
        ).length,
    );
    const by =
      placed.map((one, i) => best.placed[i]! - one).find((d) => d !== 0) ?? 0;
    assert.ok(by >= 0, `round ${round}`);
    if (by > 0) seen.fewer += 1;
    else {
      assert.ok(plan.cost >= best.cost, `round ${round}`);
      seen[plan.cost === best.cost ? 'same' : 'dearer'] += 1;
    }
    seen.open += left.size ? 1 : 0;
  }
  // Known: 1 of these 200 is dearer than the best there is.
  assert.ok(
    seen.open > 30 && seen.fewer < 3 && seen.dearer < 6,
    JSON.stringify(seen),
  );
});

test('ROUTES-2B the largest size: sound, within its steps', () => {
  const roll = dice(3);
  const plan = planned({
    runners: Array.from({ length: 20 }, (_, n) => runner(`r${n}`)),
    work: Array.from({ length: 100 }, (_, n) => {
      const from = at('07:00') + roll(8) * 60 * M;
      return brought(`w${n}`, String(roll(80) - 40), 1_000 * (1 + roll(9)), {
        priority: roll(3),
        stops: [
          spot(`w${n} there`, String(roll(80) - 40), {
            windows: roll(2) ? [{ from, until: from + 120 * M }] : [],
            seconds: 20 * M,
          }),
        ],
      });
    }),
    steps: 200_000,
  });
  assert.equal(plan.notPlaced.length, 0);
  assert.ok(plan.steps < 1_500_000, String(plan.steps));
});

test('ROUTES-2B the order of the input changes nothing', () => {
  const roll = dice(5);
  for (let round = 0; round < 20; round += 1) {
    const input = small(roll);
    const turned = {
      ...input,
      runners: [...input.runners].reverse(),
      work: [...input.work].reverse(),
    };
    const [a, b] = [planRoutes(input), planRoutes(turned)];
    assert.deepEqual([orders(a), a.cost], [orders(b), b.cost]);
    assert.deepEqual(a.notPlaced, b.notPlaced);
  }
});
