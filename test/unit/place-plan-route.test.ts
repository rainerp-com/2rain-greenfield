/**
 * ROUTES-3A: the worked figures of ROUTES-2-design (section 8), from records
 * to words. The two types are made up: a round and a call, and nothing in the
 * code knows either word.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type {
  BoundLimit,
  BoundPlacePlan,
} from '../../packages/canonical-model/src/place-plan.js';
import {
  leastDetour,
  ordersAt,
  placeIn,
  workGaps,
} from '../../packages/canonical-model/src/place-plan-fit.js';
import { whichOne } from '../../packages/postgres-provider/src/place-plan-engines.js';
import { momentWords } from '../../packages/postgres-provider/src/place-plan-read.js';
import {
  minutesWords,
  planTrip,
  saidWords,
  straightMetres,
  tripHolds,
  type PlanPin,
  type PlanStopRow,
  type PlanTripRow,
} from '../../packages/canonical-model/src/place-plan-route.js';

const AT = (clock: string, day = '05') =>
  Date.parse(`2027-01-${day}T${clock}:00Z`) / 1000;
const clock = (second: number) =>
  new Date(second * 1000).toISOString().slice(11, 16);
/** So many km east of the start, on the equator. */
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
const limit = (
  label: string,
  over: string[],
  counts: string[],
  most: string,
  more: Partial<BoundLimit> = {},
): BoundLimit => ({
  label,
  kind: 'sum',
  amount: [number('weight')],
  over,
  counts: counts.map((one) => number(one, one.split('.')[0]!)),
  most: [number(most, most.split('.')[0]!)],
  passing: 'refuse',
  ungiven: 'refuse',
  ...more,
});
const plan = (more: Partial<BoundPlacePlan> = {}): BoundPlacePlan => ({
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
  backFieldId: 'home by',
  startFieldId: 'base',
  ends: 'start',
  speed: 100,
  does: {
    fieldId: 'what',
    brings: ['bring'],
    collects: ['fetch'],
    reloads: ['again'],
  },
  carriers: [],
  limits: [],
  label: 'Call',
  tripEntityId: 'round type',
  tripLabel: 'Round',
  titleFieldIds: ['name'],
  tripTitleFieldIds: ['name'],
  listQueryId: 'calls',
  tripListQueryId: 'rounds',
  names: Object.fromEntries(
    [
      'turn',
      'where',
      'opens',
      'shuts',
      'takes',
      'what',
      'sets off',
      'home by',
    ].map((one) => [one, one]),
  ),
  loadQueryIds: [],
  ...more,
});
const carrier = (relationId: string, more: object = {}) => ({
  relationId,
  reach: 'anywhere' as const,
  entityId: relationId,
  label: relationId,
  ...more,
});
const round = (more: Partial<PlanTripRow> = {}): PlanTripRow => ({
  id: 'r',
  leaves: AT('07:00'),
  back: AT('18:00'),
  start: east(0),
  carriers: new Set(['deck', 'wagon']),
  numbers: new Map(),
  ...more,
});
let turns = 0;
const call = (
  id: string,
  more: Partial<Omit<PlanStopRow, 'says' | 'numbers'>> & {
    readonly what?: string;
    readonly on?: string;
    readonly weight?: string | null;
  } = {},
): PlanStopRow => {
  const { what = 'bring', on, weight = '0', ...rest } = more;
  return {
    id,
    title: id,
    order: (turns += 1),
    place: east(10),
    from: null,
    until: null,
    minutes: '0',
    says: new Map([
      ['what', what === '' ? null : what],
      ['on', on ?? null],
    ]),
    numbers: new Map([['weight', weight]]),
    ...rest,
  };
};
const numbers = (all: Record<string, string>) =>
  new Map(
    Object.entries(all).map(([one, value]) => [
      `${one.split('.')[0]!} ${one}`,
      value,
    ]),
  );
const of = (p: BoundPlacePlan, r: PlanTripRow, calls: readonly PlanStopRow[]) =>
  planTrip(p, r, calls, clock);
const words = (found: ReturnType<typeof planTrip>) =>
  [found, ...found.stops]
    .flatMap(({ times, load }) => [saidWords(times), saidWords(load)])
    .filter((one) => one !== null);

test('finish by 10:00: half an hour of driving and 45 minutes there', () => {
  const calls = [
    call('a', { place: east(50), minutes: '45', until: AT('10:00') }),
  ];
  const good = of(plan(), round({ leaves: AT('08:00') }), calls);
  assert.equal(tripHolds(good), 'yes');
  assert.equal(clock(good.latest!), '08:45');
  assert.deepEqual(words(good), []);
  const late = of(plan(), round({ leaves: AT('09:00') }), calls);
  assert.equal(tripHolds(late), 'no');
  assert.equal(late.latest, null);
  // The times are told all the same.
  assert.equal(clock(late.stops[0]!.arrives!), '09:30');
  assert.equal(clock(late.stops[0]!.leaves!), '10:15');
  assert.deepEqual(words(late), ['It is done at 10:15, 15 minutes too late.']);
});

test('leaves late rather than waits: opens 09:00, half an hour away', () => {
  const calls = [call('a', { place: east(50), from: AT('09:00') })];
  const found = of(plan(), round(), calls);
  assert.equal(clock(found.leaves!), '08:30');
  assert.equal(found.stops[0]!.waits, 0);
  assert.equal(found.stops[0]!.drives, 1_800);
  assert.equal(found.stops[0]!.metres, 50_000);
});

const wagon = plan({
  carriers: [carrier('wagon')],
  limits: [
    limit('Own limit', ['wagon'], [], 'wagon.carries'),
    limit('Pulled', ['wagon'], ['wagon.empty'], 'deck.pulls'),
  ],
});
const pulled = round({
  numbers: numbers({
    'wagon.carries': '12000',
    'wagon.empty': '4000',
    'deck.pulls': '14000',
  }),
});

test('a pulling limit: 14,000 less 4,000 empty is 10,000 on it', () => {
  const at = (weight: string) => of(wagon, pulled, [call('a', { weight })]);
  assert.equal(tripHolds(at('10000')), 'yes');
  const over = at('10000.5');
  assert.equal(tripHolds(over), 'no');
  assert.deepEqual(words(over), [
    '“Pulled” when it leaves: 14,000.5, 0.5 more than the 14,000 there may be.',
  ]);
});

const decks = plan({
  carriers: [
    carrier('deck', { when: { fieldId: 'on', optionId: 'deck' } }),
    carrier('wagon'),
  ],
  limits: [
    limit('Deck', ['deck'], [], 'deck.carries'),
    limit('Wagon', ['wagon'], [], 'wagon.carries'),
  ],
});
const twoDecks = round({
  numbers: numbers({ 'deck.carries': '8000', 'wagon.carries': '10000' }),
});

test('two decks are never added up', () => {
  const both = of(decks, twoDecks, [
    call('a', { on: 'deck', weight: '7000' }),
    call('b', { weight: '9000' }),
  ]);
  assert.equal(tripHolds(both), 'yes');
  for (const on of ['deck', 'wagon'])
    assert.equal(
      tripHolds(of(decks, twoDecks, [call('a', { on, weight: '12000' })])),
      'no',
    );
  // A link the trip leaves empty carries nothing.
  const none = of(decks, { ...twoDecks, carriers: new Set(['wagon']) }, [
    call('a', { on: 'deck', weight: '1' }),
  ]);
  assert.deepEqual(words(none), [
    'The load stands on “deck”, and “Round” has none.',
  ]);
  assert.equal(tripHolds(none), 'notKnown');
});

const combined = plan({
  carriers: decks.carriers,
  limits: [
    limit(
      'Together',
      ['deck', 'wagon'],
      ['deck.empty', 'wagon.empty'],
      'deck.all',
      {
        ungiven: 'say',
      },
    ),
  ],
});
const weights = { 'deck.empty': '10000', 'wagon.empty': '4000' };
const loaded = [
  call('a', { on: 'deck', weight: '5000' }),
  call('b', { weight: '10000' }),
];

test('all together 29,000 against 26,000: refused; not given: said', () => {
  const found = of(
    combined,
    round({ numbers: numbers({ ...weights, 'deck.all': '26000' }) }),
    loaded,
  );
  assert.deepEqual(words(found), [
    '“Together” when it leaves: 29,000, 3,000 more than the 26,000 there may be.',
  ]);
  const open = of(combined, round({ numbers: numbers(weights) }), loaded);
  assert.equal(tripHolds(open), 'yes');
  assert.deepEqual(words(open), [
    '“Together” is not checked: nobody gave the most.',
  ]);
  // No wagon goes along: nothing is there to weigh, which is not "not known".
  const alone = of(
    combined,
    round({
      carriers: new Set(['deck']),
      numbers: numbers({ 'deck.empty': '10000', 'deck.all': '15000' }),
    }),
    [loaded[0]!],
  );
  assert.equal(tripHolds(alone), 'yes');
  // One that goes along and has no empty weight is not known.
  const unknown = of(
    combined,
    round({
      numbers: numbers({ 'deck.empty': '10000', 'deck.all': '15000' }),
    }),
    [loaded[0]!],
  );
  assert.equal(tripHolds(unknown), 'notKnown');
  assert.match(words(unknown).join(), /“wagon\.empty”/u);
});

const deck = plan({
  carriers: [carrier('deck')],
  limits: [limit('Weight', ['deck'], [], 'deck.carries')],
});
const tenThousand = round({ numbers: numbers({ 'deck.carries': '10000' }) });
const board = (found: ReturnType<typeof planTrip>) =>
  found.stops.map(({ onBoard }) => onBoard);

test('on board after each stop: 9,000, 3,000, 10,000, 7,000', () => {
  const calls = [
    call('a', { weight: '6000' }),
    call('b', { what: 'fetch', weight: '7000' }),
    call('c', { weight: '3000' }),
  ];
  const found = of(deck, tenThousand, calls);
  assert.equal(tripHolds(found), 'yes');
  assert.deepEqual(board(found), [
    'Weight: 3,000 of 10,000',
    'Weight: 10,000 of 10,000',
    'Weight: 7,000 of 10,000',
  ]);
  // The same work, collected first: 16,000, and it is said at that stop.
  const first = of(deck, tenThousand, [
    { ...calls[1]!, order: 0 },
    calls[0]!,
    calls[2]!,
  ]);
  assert.equal(
    saidWords(first.stops[0]!.load),
    '“Weight” after it: 16,000, 6,000 more than the 10,000 there may be.',
  );
});

test('back to load: 18,000 cannot leave at once; three rounds can', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => call(id, { weight: '6000' }));
  assert.equal(tripHolds(of(deck, tenThousand, [a!, b!, c!])), 'no');
  const again = (id: string, order: number) =>
    call(id, { what: 'again', place: east(0), order });
  const found = of(deck, tenThousand, [
    a!,
    again('x', a!.order! + 0.1),
    b!,
    again('y', b!.order! + 0.1),
    c!,
  ]);
  assert.equal(tripHolds(found), 'yes');
  assert.deepEqual(
    found.stops.map(({ id, onBoard }) => `${id} ${onBoard!}`),
    ['a', 'x', 'b', 'y', 'c'].map(
      (id) => `${id} Weight: ${'xy'.includes(id) ? '6,000' : '0'} of 10,000`,
    ),
  );
});

test('what is empty is not known, and never zero', () => {
  const found = of(deck, tenThousand, [call('a', { weight: null })]);
  assert.equal(tripHolds(found), 'notKnown');
  assert.deepEqual(words(found), ['“Weight” is not known: “weight” is empty.']);
  assert.deepEqual(board(found), ['Weight: 0 of 10,000']);
  for (const [r, c, say] of [
    [{ leaves: null }, {}, /“sets off” of “Round” is empty/u],
    [{ start: null }, {}, /no pin set by a person/u],
    [{}, { place: null }, /“where” has no pin set by a person/u],
    [{}, { minutes: null }, /“takes” is empty/u],
    [{}, { order: null }, /“turn” is empty/u],
    [{}, { what: '' }, /“what” is empty/u],
    [{ numbers: new Map() }, { weight: '1' }, /“Weight” cannot be checked/u],
  ] as const) {
    const one = of(deck, { ...tenThousand, ...r }, [call('a', c)]);
    assert.equal(tripHolds(one), 'notKnown', String(say));
    assert.match(words(one).join(' '), say);
  }
  // Two with one number: which goes first is not known.
  const twice = of(deck, tenThousand, [
    call('a', { order: 1 }),
    call('b', { order: 1 }),
  ]);
  assert.equal(tripHolds(twice), 'notKnown');
  // Below zero is no weight.
  assert.equal(
    tripHolds(of(deck, tenThousand, [call('a', { weight: '-5' })])),
    'notKnown',
  );
});

/** Every time that is told of a trip and its stops. */
const told = (found: ReturnType<typeof planTrip>) =>
  Object.fromEntries(
    [
      ['the trip leaves', found.leaves],
      ['latest', found.latest],
      ['back', found.back],
      ...found.stops.flatMap((stop) =>
        (['arrives', 'begins', 'leaves', 'waits', 'late'] as const).map(
          (key) => [`${stop.id} ${key}`, stop[key]] as const,
        ),
      ),
    ].filter(([, value]) => value !== null),
  );

test('where a time is not known, no time is told', () => {
  // The first of two: all that comes after it would be told too early.
  const two = (more: object = {}) => [
    call('a', { order: 1, minutes: '30', until: AT('12:00'), ...more }),
    call('b', { order: 2, place: east(20), until: AT('13:00') }),
  ];
  const whole = of(deck, tenThousand, two());
  assert.equal(Object.keys(told(whole)).length, 13);
  for (const [why, r, c] of [
    ['empty minutes', {}, { minutes: null }],
    ['minutes below zero', {}, { minutes: '-5' }],
    ['empty leaving', { leaves: null }, {}],
    ['empty leaving, no windows', { leaves: null, back: null }, {}],
    ['no pin where it starts', { start: null }, {}],
    ['no pin of a stop', {}, { place: null }],
    ['an empty order number', {}, { order: null }],
    ['two equal order numbers', {}, { order: 2 }],
  ] as const) {
    const calls = two(c).map((one) =>
      why.endsWith('no windows') ? { ...one, until: null } : one,
    );
    const found = of(deck, { ...tenThousand, ...r }, calls);
    assert.equal(tripHolds(found), 'notKnown', why);
    assert.deepEqual(told(found), {}, why);
  }
  // Both numbers empty: nor is it known what is before what, or on board.
  const none = of(deck, tenThousand, [
    call('a', { order: null, what: 'fetch', weight: '6000' }),
    call('b', { order: null, weight: '6000' }),
  ]);
  assert.deepEqual(told(none), {});
  assert.deepEqual(
    none.stops.map(({ drives, metres, onBoard }) => [drives, metres, onBoard]),
    Array(2).fill([null, null, 'Weight: not known of 10,000']),
  );
  // Collected first it is too much, brought first it is not: nobody says so.
  assert.equal(tripHolds(none), 'notKnown');
});

test('a load that is not known: no latest leaving', () => {
  const window = { until: AT('12:00') };
  assert.notEqual(of(deck, tenThousand, [call('a', window)]).latest, null);
  for (const [p, c] of [
    [deck, { what: '' }],
    [deck, { weight: null }],
    [
      plan({
        carriers: [carrier('deck', { when: { fieldId: 'on' } })],
        limits: deck.limits,
      }),
      {},
    ],
  ] as const) {
    const found = of(p, tenThousand, [call('a', { ...window, ...c })]);
    assert.equal(tripHolds(found), 'notKnown');
    assert.equal(found.latest, null);
    assert.notEqual(found.stops[0]!.arrives, null);
  }
});

test('over midnight, and over the change of clocks', () => {
  const say = (p: PlanTripRow, calls: PlanStopRow[]) =>
    planTrip(plan(), p, calls, momentWords('America/New_York', p.leaves));
  // 23:30 in New York, half an hour there: 00:00, done 00:45 the next day.
  const night = round({
    leaves: Date.parse('2027-01-06T04:30:00Z') / 1000,
    back: null,
  });
  const late = say(night, [
    call('a', {
      place: east(50),
      minutes: '45',
      until: Date.parse('2027-01-06T05:30:00Z') / 1000,
    }),
  ]);
  assert.deepEqual(words(late), [
    '“home by” is empty: when it is back is not checked.',
    'It is done at 00:45 on 6 January, 15 minutes too late.',
  ]);
  // 14 March 2027: after 01:59 comes 03:00. One hour of driving from 01:30
  // is one hour, and the clock on the wall says 03:30.
  const spring = round({
    leaves: Date.parse('2027-03-14T06:30:00Z') / 1000,
    back: null,
  });
  const until = (iso: string) => [
    call('a', { place: east(100), until: Date.parse(iso) / 1000 }),
  ];
  const good = say(spring, until('2027-03-14T07:30:00Z'));
  assert.equal(tripHolds(good), 'yes');
  assert.equal(good.stops[0]!.arrives! - good.leaves!, 3_600);
  assert.equal(good.latest, spring.leaves);
  assert.match(
    words(say(spring, until('2027-03-14T07:00:00Z'))).join(' '),
    /It is done at 03:30, 30 minutes too late\./u,
  );
  // 7 November 2027: 01:30 comes twice, an hour apart.
  const autumn = round({
    leaves: Date.parse('2027-11-07T05:30:00Z') / 1000,
    back: null,
  });
  assert.match(
    words(say(autumn, until('2027-11-07T06:15:00Z'))).join(' '),
    /It is done at 01:30, 15 minutes too late\./u,
  );
});

test('moving a thing aside takes its minutes, or may not be done', () => {
  const calls = [
    call('front', { what: 'fetch', weight: '1' }),
    call('deep', { weight: '1' }),
  ];
  const at = (more: object) =>
    of(
      plan({
        carriers: [carrier('deck', { reach: 'end', ...more })],
        limits: deck.limits,
      }),
      tenThousand,
      calls,
    );
  const moved = at({ asideMinutes: 15 });
  assert.equal(tripHolds(moved), 'yes');
  assert.equal(moved.stops[1]!.leaves! - moved.stops[1]!.begins!, 900);
  const may = at({});
  assert.equal(
    saidWords(may.stops[1]!.load),
    'What comes off here stands behind the load of “front”, which may not be moved.',
  );
  // The times stand all the same.
  assert.notEqual(may.stops[1]!.arrives, null);
});

test('one piece alone, and a limit that only warns', () => {
  const tall = plan({
    carriers: [carrier('deck')],
    limits: [
      limit('Height', ['deck'], [], 'deck.high', {
        kind: 'piece',
        passing: 'warn',
      }),
    ],
  });
  const found = of(tall, round({ numbers: numbers({ 'deck.high': '4.1' }) }), [
    call('a', { weight: '4' }),
    call('b', { weight: '4.25' }),
  ]);
  assert.equal(tripHolds(found), 'yes');
  assert.deepEqual(words(found), [
    '“Height”: 4.25, 0.15 more than the 4.1 there may be.',
  ]);
});

test('no load at all, ending at the last stop, several late', () => {
  const well = plan({ within: 'begin', ends: 'lastStop' });
  const calls = [
    call('a', { place: east(100), minutes: '30', until: AT('08:00') }),
    call('b', { place: east(200), until: AT('09:00') }),
    call('c', { place: east(200), until: AT('10:00') }),
  ];
  const found = of(well, round({ back: AT('09:15') }), calls);
  assert.deepEqual(
    found.stops.map(({ late }) => late),
    [0, 1_800, 0],
  );
  assert.deepEqual(words(found), [
    'It is back at 09:30, 15 minutes too late.',
    'It begins at 09:30, 30 minutes too late.',
  ]);
  assert.equal(clock(of(well, round(), []).leaves!), '07:00');
});

test('nothing closes: no latest is invented', () => {
  const found = of(plan(), round({ back: null }), [call('a')]);
  assert.equal(found.latest, null);
  assert.equal(tripHolds(found), 'yes');
});

test('distance and minutes, by hand', () => {
  // One degree of latitude.
  assert.equal(
    straightMetres(
      { latitude: '50', longitude: '7' },
      { latitude: '51', longitude: '7' },
    ),
    111_195,
  );
  // Over the line where the days change: 2 degrees, not 358.
  assert.equal(
    straightMetres(
      { latitude: '0', longitude: '179' },
      { latitude: '0', longitude: '-179' },
    ),
    222_390,
  );
  assert.deepEqual([0, 61, 3_600, 5_400, 7_260].map(minutesWords), [
    '0 minutes',
    '2 minutes',
    '1 hour',
    '1 hour 30 minutes',
    '2 hours 1 minute',
  ]);
});

test('what is booked beside what the trip names and needs', () => {
  const booked = plan({
    books: [{ relationId: 'deck', slotId: 'deck role', label: 'Deck' }],
  });
  const calls = [call('a', { place: east(50), minutes: '30' })];
  const at = (
    named: string | null,
    live: readonly [string, string, string] | null,
    now = AT('00:00'),
  ) =>
    of(
      booked,
      round({
        leaves: AT('07:00'),
        booked: {
          now,
          roles: new Map([
            [
              'deck role',
              {
                named,
                live: live && {
                  unitId: live[0],
                  from: AT(live[1]),
                  until: AT(live[2]),
                },
              },
            ],
          ]),
        },
      }),
      calls,
    );
  // Half an hour out, half an hour there, half an hour back.
  for (const [found, holds, says] of [
    [at('x', ['x', '07:00', '08:30']), 'yes', undefined],
    [at(null, null), 'yes', undefined],
    [at('x', null), 'no', '“Deck” is chosen and not booked.'],
    [
      at(null, ['x', '07:00', '08:30']),
      'no',
      '“Deck” is empty, and something is booked for it.',
    ],
    [
      at('y', ['x', '07:00', '08:30']),
      'no',
      'Another “Deck” is booked than the one it names.',
    ],
    [
      at('x', ['x', '07:00', '08:00']),
      'no',
      '“Deck” is booked until 08:00, and it is back at 08:30.',
    ],
    [
      at('x', ['x', '07:15', '09:00']),
      'no',
      '“Deck” is booked from 07:15, and it leaves at 07:00.',
    ],
    // Booked for much longer: only said.
    [
      at('x', ['x', '07:00', '10:00']),
      'yes',
      '“Deck” is booked until 10:00, and it is back at 08:30: longer than it needs.',
    ],
    // It is over: nobody compares it any more.
    [at('x', null, AT('09:00')), 'yes', undefined],
  ] as const) {
    assert.equal(tripHolds(found), holds, says);
    assert.deepEqual(words(found), says ? [says] : []);
  }
});

test('the numbers that change are as few as can be', () => {
  const stops = [1, 2, 5].map((order, n) => ({ id: `s${String(n)}`, order }));
  const at = (n: number) =>
    ordersAt(stops, n, 'new').map(({ id, order }) => `${id} ${String(order)}`);
  assert.deepEqual(at(0), ['new 1', 's0 2', 's1 3']);
  assert.deepEqual(at(1), ['new 2', 's1 3']);
  // A number is free there, and at the end.
  assert.deepEqual(at(2), ['new 3']);
  assert.deepEqual(at(3), ['new 6']);
  assert.deepEqual(ordersAt([{ id: 's', order: 4 }], 0, 'new'), [
    { id: 'new', order: 3 },
  ]);
  assert.deepEqual(ordersAt([], 0, 'new'), [{ id: 'new', order: 1 }]);
});

test('of several, the one that may not be changed is always named', () => {
  assert.equal(whichOne('Mill', 'It is archived.'), '“Mill”: It is archived.');
  assert.match(
    whichOne('Mill'),
    /^“Mill”: it may not be changed as it stands/u,
  );
  assert.match(whichOne(''), /^“One without a name”: /u);
});

test('one more: every place is tried, and only what holds is one', () => {
  const calls = [
    call('a', { order: 1, place: east(50), weight: '6000' }),
    call('b', {
      order: 2,
      place: east(100),
      weight: '3000',
      until: AT('08:05'),
    }),
  ];
  const fresh = (more: Parameters<typeof call>[1]) =>
    call('new', { order: null, weight: '1000', ...more });
  const place = (one: PlanStopRow, r = tenThousand) =>
    placeIn(deck, r, calls, one, clock);
  // On the way: ten minutes there, but after it b would be too late; so it is
  // done on the way back.
  const back = place(fresh({ place: east(75), minutes: '10' }));
  assert.ok(back.kind === 'fits');
  assert.equal(back.place.at, 2);
  assert.equal(back.place.added, 600);
  assert.deepEqual(back.place.orders, [{ id: 'new', order: 3 }]);
  // Five minutes: it fits between them, the first of the places that cost the same.
  const between = place(fresh({ place: east(75), minutes: '5' }));
  assert.ok(between.kind === 'fits');
  assert.equal(between.place.at, 1);
  // Too heavy wherever it is put, and by how much.
  const heavy = place(fresh({ place: east(75), weight: '1500' }));
  assert.ok(heavy.kind === 'not');
  assert.match(heavy.why.join(' '), /10,500, 500 more than the 10,000/u);
  // What is not known is no place.
  assert.equal(place(fresh({ place: null })).kind, 'not');
  assert.deepEqual(
    [
      workGaps(deck, fresh({ place: null })),
      workGaps(deck, fresh({ minutes: null })),
      workGaps(deck, fresh({ weight: null })),
      workGaps(deck, fresh({ order: null })),
    ].map((one) => one.length),
    [1, 1, 1, 0],
  );
  // The least way more: on the line it is none, beyond it twice the way.
  assert.equal(
    leastDetour(deck, tenThousand, calls, fresh({ place: east(75) })),
    0,
  );
  assert.equal(
    leastDetour(deck, tenThousand, calls, fresh({ place: east(110) })),
    20_000,
  );
});
