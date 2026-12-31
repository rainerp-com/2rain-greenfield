// postgres-suite: postgres-952 (estimate 200 s)
/**
 * ROUTES-3A on PostgreSQL: people put stops in order with ordinary edits, and a
 * list tells for each when it is reached, what is on board after it and what
 * does not hold. Two trades and one made-up type, and whoever may not read one
 * part of it is told nothing by it.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test, { before } from 'node:test';

import { needsBeside } from '../helpers/needs-beside.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  at,
  HAULAGE,
  local,
  MADE_UP,
  names,
  REPAIRS,
} from '../helpers/place-plan-fixture.js';
import {
  COMPANY,
  KEPT,
  moment,
  pinned,
  placeWorld,
  type PlaceWorld,
} from '../helpers/place-plan-world.js';

needsBeside(['planHolds']);

let w: PlaceWorld;
let day: string;
before(async () => {
  w = await placeWorld('place-plan');
  day = await w.day(3);
});
const time = (clock: string) => moment(`${day}T${clock}`);
const may = (id: string) =>
  id.includes(':permission.custom_') ||
  id.includes('northstar.runtime:') ||
  id.includes('legal_entity');

const HOLDS_BESIDE = 'northstar.routes:figure.holds_custom_drops';
const LATEST_BESIDE = 'northstar.routes:figure.latest_custom_drops';
const does = (trade: typeof HAULAGE, what: string) => names(trade).does(what);
const lorry = {
  carries: '8000',
  empty: '10000',
  pulls: '14000',
  whole: '40000',
};
let run: string;
let drops: Record<'a' | 'b' | 'c', string>;
let digger: string;
let madeUp: string;

test('a run of three: times, what is on board, and the latest leaving', async () => {
  const truck = await w.make('Runs things', { name: 'Blue lorry', ...lorry });
  const trailer = await w.make('Runs things', {
    name: 'Trailer 3',
    carries: '12000',
    empty: '4000',
  });
  const model = await w.make('Diggers models', {
    name: 'X9',
    weight: '6000',
  });
  // The unit has no weight of its own: its model has.
  digger = await w.make('Diggers', { name: 'Digger 1' }, { model });
  const light = await w.make('Diggers', {
    name: 'Pump',
    own_weight: '3000',
  });
  const heavy = await w.make(
    'Diggers',
    { name: 'Crane', own_weight: '7000' },
    { model },
  );
  run = await w.make(
    'Runs',
    {
      name: 'North',
      leaves: time('07:00'),
      home_by: time('18:00'),
      base: pinned(0),
    },
    { lorry: truck, trailer },
  );
  const drop = (
    name: string,
    turn: number,
    km: number,
    what: string,
    thing: string,
    more = {},
  ) =>
    w.make(
      'Drops',
      {
        name,
        turn,
        takes: 15,
        what: does(HAULAGE, what),
        where: pinned(km),
        ...more,
      },
      { goes_with: run, thing },
    );
  drops = {
    a: await drop('Mill Road', 1, 50, 'Deliver', digger, {
      shuts: time('10:00'),
    }),
    b: await drop('Quay', 2, 100, 'Pick up', heavy),
    c: await drop('School', 3, 150, 'Deliver', light),
  };
  const { rows, partly } = await w.rows(HAULAGE);
  assert.equal(partly, false);
  assert.deepEqual(
    rows.map((one) => [
      one.title,
      one.at,
      one.drives,
      one.distance,
      one.on_board,
      one.holds,
    ]),
    [
      ['Mill Road', '3,000'],
      ['Quay', '10,000'],
      ['School', '7,000'],
    ].map(([title, sum], n) => [
      title,
      String(n + 1),
      '30',
      '50',
      `On the Lorry: 0 of 8,000; On the Trailer: ${sum!} of 12,000; Pulled: ${{ '3,000': '7,000', '10,000': '14,000', '7,000': '11,000' }[sum!]!} of 14,000; All together: ${{ '3,000': '17,000', '10,000': '24,000', '7,000': '21,000' }[sum!]!} of 40,000`,
      'northstar.routes:holds.yes',
    ]),
  );
  // 07:00, half an hour each, a quarter there: done at 07:45, 08:30, and the
  // pump stands behind the crane at the last one: 15 minutes more.
  const clocks = rows.map((one) =>
    [one.arrives, one.leaves].map(
      (at) =>
        (Date.parse(String(at)) - Date.parse(String(one.leaves_from))) / 60_000,
    ),
  );
  assert.deepEqual(clocks, [
    [30, 45],
    [75, 90],
    [120, 150],
  ]);
  // Mill Road has to be done by 10:00: 45 minutes before that at the latest.
  assert.equal(
    (Date.parse(String(rows[0]!.latest)) -
      Date.parse(String(rows[0]!.leaves_from))) /
      60_000,
    135,
  );
});

test('an ordinary edit is worked out at the next look', async () => {
  // Collected first: 9,000 on board and 7,000 more, over the pulling limit.
  await w.edit('Drops', drops.b, { turn: 0 });
  const { rows } = await w.rows(HAULAGE, w.ana, COMPANY, 'Does not hold');
  assert.deepEqual(
    rows.map(({ title }) => title),
    ['Quay', 'Mill Road', 'School'],
  );
  assert.equal(
    rows[0]!.load_why,
    '“On the Trailer” after it: 16,000, 4,000 more than the 12,000 there may be. “Pulled” after it: 20,000, 6,000 more than the 14,000 there may be.',
  );
  assert.equal(rows[0]!.latest, null);
  // The same beside the trip itself.
  const beside = async () =>
    (
      await w.list(w.ana, 'custom_runs', {
        engine: [HOLDS_BESIDE, LATEST_BESIDE],
      })
    ).records.find(({ recordId }) => recordId === run)!.values;
  assert.equal((await beside())[HOLDS_BESIDE], 'northstar.routes:holds.no');
  assert.equal((await beside())[LATEST_BESIDE] ?? null, null);
  await w.edit('Drops', drops.b, { turn: 2 });
  assert.equal((await beside())[HOLDS_BESIDE], 'northstar.routes:holds.yes');
  assert.ok((await beside())[LATEST_BESIDE]);
  // Too late, and by how much: the times stand all the same.
  await w.edit('Runs', run, { leaves: time('09:30') });
  const late = (await w.rows(HAULAGE)).rows;
  assert.equal(late[0]!.why, 'It is done at 10:15, 15 minutes too late.');
  assert.deepEqual(
    late.map(({ late: by }) => by),
    ['15', '0', '0'],
  );
  await w.edit('Runs', run, { leaves: time('07:00') });
  // Called off: nobody goes there, and its load is not on board.
  await w.act(w.ana, 'custom_drops', 'action_mark_called_off', drops.a);
  assert.deepEqual(
    (await w.rows(HAULAGE)).rows.map(({ title }) => title),
    ['Quay', 'School'],
  );
});

test('what nobody filled in is not known, and never zero', async () => {
  const model = await w.make('Diggers models', { name: 'New' });
  const thing = await w.make('Diggers', { name: 'Nobody weighed' }, { model });
  const id = await w.make(
    'Drops',
    {
      name: 'Farm',
      turn: 4,
      takes: 5,
      what: does(HAULAGE, 'Deliver'),
      where: { schemaVersion: 'northstar.address-value/v1', text: 'No pin' },
    },
    { goes_with: run, thing },
  );
  const farm = (await w.rows(HAULAGE, w.ana, COMPANY, 'Not known')).rows.at(
    -1,
  )!;
  assert.equal(farm.recordId, id);
  assert.equal(farm.why, '“Where” has no pin set by a person.');
  assert.match(
    String(farm.load_why),
    /“On the Trailer” is not known: “Thing: Own weight” and “Model: Weight” are empty\./u,
  );
  assert.deepEqual([farm.arrives, farm.drives], [null, null]);
  await w.act(w.ana, 'custom_drops', 'action_mark_called_off', id);
});

test('another trade, with nothing on board', async () => {
  const out = await w.make('Days out', {
    name: 'Tuesday',
    leaves: time('08:00'),
    base: pinned(0),
  });
  for (const [n, name] of ['Boiler', 'Tap'].entries())
    await w.make(
      'House calls',
      { name, turn: n, takes: 30, where: pinned(50), opens: time('09:00') },
      { goes_with: out },
    );
  const { rows } = await w.rows(REPAIRS);
  assert.deepEqual(
    rows.map(({ title, waits, on_board }) => [title, waits, on_board]),
    ['Boiler', 'Tap'].map((one) => [one, '0', undefined]),
  );
  // Leaves at 08:30, not 08:00: nobody waits at the door.
  assert.match(rows[0]!.text.arrives ?? '', /9:00/u);
});

test('a made-up type, by its lines: none is not known, and not 0', async () => {
  const quax = await w.make('Flims things', {
    name: 'Quax 1',
    carries: '10',
  });
  const flim = await w.make(
    'Flims',
    { name: 'F', leaves: time('07:00'), base: pinned(0) },
    { quax },
  );
  const plonk = await w.make('Plonks', { name: 'P', own_weight: '1' });
  const zorb = await w.make(
    'Zorbs',
    {
      name: 'Z',
      turn: 1,
      takes: 1,
      what: does(MADE_UP, 'Wib'),
      up_front: true,
      where: pinned(10),
    },
    { goes_with: flim, thing: plonk },
  );
  const why = async () => (await w.rows(MADE_UP)).rows[0]!;
  assert.match(String((await why()).load_why), /“By its lines” is not known/u);
  let number = 0;
  const line = (heft: string) =>
    w.make(
      'Zorbs lines',
      { what_it_is: 'x', heft, line_number: (number += 1) },
      { parent: zorb },
    );
  await line('4');
  await line('7.5');
  assert.match(
    String((await why()).load_why),
    /“By its lines” when it leaves: 11\.5, 1\.5 more than the 10 there may be\./u,
  );
  assert.equal((await why()).holds, 'northstar.routes:holds.no');
  madeUp = flim;
});

const leave = (trade: typeof HAULAGE, id: string, who = w.ana) =>
  w.said(
    w.act(
      who,
      `custom_${local(trade.trip)}`,
      `action_${local(trade.leave)}`,
      id,
    ),
  );
const stage = async (trip: string, id: string) =>
  Object.entries(
    (await w.get(w.ana, `custom_${local(trip)}`, id))!.values,
  ).find(([key]) => key.includes('derived_state'))?.[1];

test('nobody leaves with an order that does not hold, or is not known', async () => {
  await w.edit('Drops', drops.b, { turn: 0 });
  await w.edit('Drops', drops.c, { takes: null });
  const before = await stage('Runs', run);
  // What is known to fail is said before what is not known.
  assert.equal(
    await leave(HAULAGE, run),
    'Set off is not possible now. Whether “Drops” holds on North is not known: School: “Takes” is empty or no time. Nothing was changed.',
  );
  await w.edit('Drops', drops.c, { takes: 15 });
  await w.edit('Diggers', digger, { own_weight: '20000' });
  await w.edit('Drops', drops.b, { turn: 2 });
  const spare = await w.make(
    'Drops',
    {
      name: 'Hill',
      turn: 1,
      takes: 15,
      what: does(HAULAGE, 'Deliver'),
      where: pinned(20),
    },
    { goes_with: run, thing: digger },
  );
  const heavy = await leave(HAULAGE, run);
  assert.match(
    heavy,
    /^Set off is not possible now\. “Drops” does not hold on North: “On the Trailer” when it leaves: 23,000, 11,000 more than the 12,000 there may be\./u,
  );
  assert.equal(await stage('Runs', run), before);
  // Ben may not read what a machine weighs: only that something is in the way.
  await w.holdsOnly(w.ben, { key: KEPT.weight, may });
  assert.equal(
    await leave(HAULAGE, run, w.ben),
    'Set off is not possible now. North waits for something you cannot see. Nothing was changed.',
  );
  await w.act(w.ana, 'custom_drops', 'action_mark_called_off', spare);
  assert.equal(await leave(HAULAGE, run), 'succeeded');
  assert.notEqual(await stage('Runs', run), before);
});

/** What the page of a trip says “Set off” still needs, as this person reads it. */
const needsOf = async (who: PlaceWorld['ana'], trip: string) => {
  const told = await w.run(who.actor, (view) =>
    w.world.runtime.operationGateway.whatIsNeeded(
      view as never,
      { entityId: names(HAULAGE).tripType, recordId: trip },
      [
        at(
          'operation',
          `${local(HAULAGE.trip)}_action_${local(HAULAGE.leave)}`,
        ),
      ],
      COMPANY,
    ),
  );
  return told![0]!.needs;
};

test('from whom a field of the plan is kept: the page does not say whether it holds', async () => {
  const machine = await w.make('Diggers', { name: 'Dumper', own_weight: '1' });
  const truck = await w.make('Runs things', { name: 'Red lorry', ...lorry });
  const trailer = await w.make('Runs things', {
    name: 'Trailer 4',
    carries: '12000',
    empty: '4000',
  });
  const east = await w.make(
    'Runs',
    { name: 'East', leaves: time('07:00'), base: pinned(0) },
    { lorry: truck, trailer },
  );
  await w.make(
    'Drops',
    {
      name: 'Mill',
      turn: 1,
      takes: 5,
      what: does(HAULAGE, 'Deliver'),
      where: pinned(5),
    },
    { goes_with: east, thing: machine },
  );
  for (const [weight, stands] of [
    ['1', 'met'],
    ['90000', 'missing'],
  ] as const) {
    await w.edit('Diggers', machine, { own_weight: weight });
    const own = await needsOf(w.ana, east);
    assert.deepEqual(
      own.map(({ state }) => state),
      [stands],
      JSON.stringify(own),
    );
    for (const key of [KEPT.weight, KEPT.minutes]) {
      await w.holdsOnly(w.ben, { key, may });
      const [told, ...more] = await needsOf(w.ben, east);
      assert.deepEqual(more, []);
      assert.equal(
        told!.state,
        'looked',
        `BATCH-303 ${key} reads ${told!.state} where it is ${stands}`,
      );
      // Neither which plan it is nor why.
      assert.doesNotMatch(JSON.stringify(told), /Drops|Trailer|sentence/u);
    }
  }
});

test('a stop that is being changed at that moment: nobody waits, and it is said', async () => {
  const south = await w.make('Runs', {
    name: 'South',
    leaves: time('07:00'),
    base: pinned(0),
  });
  const stop = await w.make(
    'Drops',
    {
      name: 'Mill',
      turn: 1,
      takes: 5,
      what: does(HAULAGE, 'Load again'),
      where: pinned(5),
    },
    { goes_with: south },
  );
  const held = await w.admin.connect();
  try {
    await held.query('BEGIN');
    const { name, id } = await w.stored(stop);
    await held.query(
      `SELECT 1 FROM north_star_module."${name}" WHERE "${id}" = $1 FOR UPDATE`,
      [stop],
    );
    // BATCH-303: who only looks at what "Set off" still needs holds nothing
    // still, so nobody is in the way and the answer is there.
    const look = needsOf(w.ana, south);
    await assert.doesNotReject(look, 'BATCH-303 a look holds nothing');
    const looked = await look;
    assert.deepEqual(
      looked.map(({ kind, state }) => [kind, state]),
      [['planHolds', 'met']],
    );
    assert.equal(
      await leave(HAULAGE, south),
      'Something that belongs to South is being changed by somebody else at this moment. Nothing was changed. Try again.',
    );
  } finally {
    await held.query('ROLLBACK');
    held.release();
  }
  assert.equal(await leave(HAULAGE, south), 'succeeded');
});

test('a second company sees nothing, and gets nothing', async () => {
  for (const trade of [HAULAGE, REPAIRS, MADE_UP])
    assert.deepEqual((await w.rows(trade, w.ana, w.companyB)).rows, []);
});

test('who may not read one part of it is told nothing by it', async () => {
  const refused = async (key: string, allowed = may) => {
    await w.holdsOnly(w.ben, { key, may: allowed });
    const said = await w.said(w.rows(HAULAGE, w.ben));
    assert.notEqual(said, 'succeeded', key);
    // The words of a list that is not theirs to open: not which part it was.
    assert.match(said, /^current policy denied query \S+drops_list for/u, key);
    // Another plan that rests on none of it is told.
    assert.equal(await w.said(w.rows(REPAIRS, w.ben)), 'succeeded', key);
  };
  await refused(KEPT.weight);
  await refused(KEPT.minutes);
  await refused(
    KEPT.vehicle,
    (id) => may(id) && !id.includes(`custom_${local('Runs things')}`),
  );
});

test('who may not read the lines is told no sum of them', async () => {
  const lines = local('Zorbs lines');
  const without = (id: string) => may(id) && !id.includes(`custom_${lines}`);
  const words = '11.5, 1.5 more than the 10 there may be';
  // The list, and the refusal of the action, for who may read them ...
  await w.holdsOnly(w.ben, { key: 'reads-all', may });
  const [seen] = (await w.rows(MADE_UP, w.ben)).rows;
  assert.ok(String(seen!.load_why).includes(words));
  assert.ok((await leave(MADE_UP, madeUp, w.ben)).includes(words));
  // ... and for who may not.
  await w.holdsOnly(w.ben, { key: 'no-lines', may: without });
  const list = await w.said(w.rows(MADE_UP, w.ben));
  assert.match(list, /^current policy denied query \S+zorbs_list for/u);
  assert.equal(
    await leave(MADE_UP, madeUp, w.ben),
    'Flum is not possible now. F waits for something you cannot see. Nothing was changed.',
  );
  // Another plan without lines is told as ever.
  assert.equal(await w.said(w.rows(REPAIRS, w.ben)), 'succeeded');
});

test('with any one list away: the same, or nothing', async () => {
  const { asked } = await oneListAway({
    admin: w.admin,
    gateway: w.world.runtime.queryGateway,
    run: (work) => w.run(w.ana.actor, (view) => work(view as never)),
    company: COMPANY,
  });
  assert.deepEqual([...asked].sort(), [
    'northstar.routes:figure.holds_custom_drops',
    'northstar.routes:figure.latest_custom_drops',
    'northstar.routes:source.stops_custom_drops',
    'northstar.routes:source.stops_custom_house_calls',
    'northstar.routes:source.stops_custom_zorbs',
  ]);
});

test('five thousand stops are worked out, and more is refused in words', async (t) => {
  const trip = await w.make('Days out', {
    name: 'Many',
    leaves: time('08:00'),
    base: pinned(0),
  });
  const stop = await w.make(
    'House calls',
    { name: 'One of many', turn: 777, takes: 5, where: pinned(1) },
    { goes_with: trip },
  );
  await w.many(trip, stop, 990, 5);
  const began = performance.now();
  const { rows } = await w.rows(REPAIRS);
  t.diagnostic(
    `one page of 4,953 stops: ${String(Math.round(performance.now() - began))} ms`,
  );
  assert.equal(rows.length, 100);
  await w.many(trip, stop, 10, 5);
  assert.equal(await w.said(w.rows(REPAIRS)), 'SOURCE_LIST_TOO_MANY');
});
