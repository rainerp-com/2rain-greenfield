// postgres-suite: postgres-900 (estimate 150 s)
/**
 * ROUTES-3C on PostgreSQL: the work of one day is put into what goes out on it,
 * with one yes for every link and number of it, or nothing; and nothing that is
 * booked changes. The record types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import test, { before } from 'node:test';

import {
  NORP,
  QUAX,
  setTimesWorld,
  type Hours,
  type SetTimesWorld,
} from '../helpers/booking-set-times-world.js';
import { engineGateway, partOf } from '../helpers/engine-press.js';
import { MADE_UP, names } from '../helpers/place-plan-fixture.js';
import { datesFollow, plannedDays } from '../helpers/place-plan-bookings.js';
import { COMPANY, KEPT, moment, pinned } from '../helpers/place-plan-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const n = names(MADE_UP);
let w: SetTimesWorld;
let gateway: ReturnType<typeof engineGateway>;
let plonk: string;
let actionId: string;
before(async () => {
  w = await setTimesWorld(
    'place-plan-day',
    // Who goes along is named by no link, and stands by the same dates.
    datesFollow(QUAX),
    datesFollow(NORP),
    ...plannedDays,
    // A stage in which nothing of it is changed any more.
    {
      kind: 'extendLifecycle',
      entity: n.stopType,
      states: [{ label: 'Sealed' }],
      transitions: [{ label: 'Seal', from: 'Raw', to: 'Sealed' }],
    },
    {
      kind: 'declareRoleReads',
      roleKey: KEPT.minutes,
      entity: n.stopType,
      hiddenFields: [n.stop('Rush')],
    },
  );
  gateway = engineGateway(w.world.runtime as never);
  plonk = await w.make('Plonks', { name: 'Plonk', own_weight: '1' });
  actionId = (await buttons()).find(
    ({ label }) => label === 'Sort out a day',
  )!.actionId;
});
const run = <T>(who: Person, body: (view: never) => Promise<T>) =>
  w.run(who.actor, (view) => body(view as never));
const LIST = `${N}surface.custom_zorbs_list`;
const buttons = (who: Person = w.ana) =>
  run(who, (view) =>
    w.world.runtime.stepButtons.offered(view, {
      surfaceId: LIST,
      company: COMPANY,
      recordId: null,
    }),
  );
const press = () => ({
  surfaceId: LIST,
  actionId,
  company: COMPANY,
  recordId: null,
  rowId: null,
});
const look = (day: string, who: Person = w.ana) =>
  run(who, (view) => gateway.read(view, press(), { day }));
async function review(day: string) {
  const seen = await look(day);
  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
  const key = randomUUID();
  return {
    seen,
    told: JSON.stringify(seen),
    yes: () =>
      run(w.ana, (view) => gateway.agree(view, press(), { day }, seen, key)),
  };
}

let turns = 0;
/** A stop; of a trip, or of none. It brings what weighs one, or so much. */
async function zorb(
  name: string,
  km: number | null,
  {
    trip,
    day,
    takes = 15,
    heft = '1',
    turn = (turns += 1),
    ...more
  }: {
    readonly trip?: string;
    /** It has to be done by the end of this day. */
    readonly day?: string;
    readonly takes?: number | null;
    readonly heft?: string;
    readonly turn?: number;
    readonly rush?: number;
    readonly stuck?: boolean;
  } = {},
) {
  const id = await w.make(
    'Zorbs',
    {
      name,
      turn,
      ...(takes !== null && { takes }),
      what: n.does('Wib'),
      up_front: true,
      ...(km !== null && { where: pinned(km) }),
      ...(day && {
        opens: moment(`${day}T00:30`),
        shuts: moment(`${day}T23:00`),
      }),
      ...more,
    },
    { ...(trip && { goes_with: trip }), thing: plonk },
  );
  await w.make(
    'Zorbs lines',
    { what_it_is: 'x', heft, line_number: 1 },
    { parent: id },
  );
  return id;
}
const quax = (name: string, carries = '10') =>
  w.make('Flims things', {
    name,
    carries,
    empty: '1',
    pulls: '1000',
    whole: '1000',
  });
/** What goes out on a day, with what goes along held and confirmed. */
async function flim(
  name: string,
  day: string,
  [from, until]: Hours,
  { km = 0, booked = false, home = true } = {},
) {
  const thing = await quax(`Quax of ${name}`);
  const id = await w.make(
    'Flims',
    {
      name,
      leaves: moment(`${day}T${from}`),
      ...(home && { home_by: moment(`${day}T${until}`) }),
      base: pinned(km),
    },
    { quax: thing },
  );
  if (booked) {
    assert.equal(day, w.dayOf);
    const hours: Hours = [from, until];
    await w.hold(id, {
      [QUAX]: [thing, hours],
      [NORP]: [await w.norp(`Norp of ${name}`), hours],
    });
    await w.change(id, 'confirm');
  }
  return id;
}
const stopsOf = async (trip: string) =>
  (await w.rows(MADE_UP)).rows
    .filter(({ trip: of }) => String(of).endsWith(trip))
    .map(({ title }) => title);
/** Who has it, its number, and its revision, as it is stored. */
const stands = async (...ids: string[]) =>
  Promise.all(
    ids.map(async (id) => {
      const record = (await w.get(w.ana, 'custom_zorbs', id))!;
      return [record.revision, JSON.stringify(record.values)];
    }),
  );

test('a day is planned: read beside what stands, and written by one yes', async () => {
  const day = w.dayOf;
  // Out from 07:00; the one is booked until 10:00, and the other names nothing
  // that is booked, so it has to be back when it says.
  const near = await flim('Near', day, ['07:00', '10:00'], { booked: true });
  const far = await flim('Far', day, ['07:00', '11:00'], { km: 400 });
  const [a, b] = [
    await zorb('A', 50, { trip: near, turn: 1 }),
    await zorb('B', 390, { trip: near, turn: 2, takes: 5 }),
  ];
  // Free, and to be done on that day; one near each of the two.
  const c = await zorb('C', 60, { day });
  const d = await zorb('D', 420, { day });
  // Another day, called off, and nothing known of where it is.
  const other = await zorb('Other day', 55, { day: await w.day(9) });
  const off = await zorb('Moot one', 55, { day });
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', off);
  const lost = await zorb('Lost', null, { day });
  const ids = [a, b, c, d, other, off, lost];
  const before = await stands(...ids);
  const booked = await w.booked(near);

  const { seen, told, yes } = await review(day);
  const table = partOf(seen, 'table');
  assert.deepEqual(table.columns.map(({ label }) => label).slice(0, 5), [
    'Flims',
    'Turn',
    'Zorbs',
    'Arrives',
    'Where it is now',
  ]);
  const at = new Map(
    table.rows.map((row) => [row[2], [row[0], row[4]] as const]),
  );
  assert.deepEqual([...at.keys()].sort(), ['A', 'B', 'C', 'D']);
  assert.deepEqual(at.get('B')![0], '“Far”');
  assert.match(String(at.get('B')![1]), /^“Near”, “Turn” 2, /u);
  assert.match(String(at.get('C')![1]), /^in none, “Turn” \d+$/u);
  assert.equal(at.get('C')![0], '“Near”');
  assert.equal(at.get('D')![0], '“Far”');
  assert.match(told, /“Lost”: “Where” has no pin set by a person\./u);
  assert.doesNotMatch(told, /Other day|Moot one/u);
  assert.match(told, /Nothing that is booked changes/u);
  assert.match(told, /“Far” names something that is not booked yet/u);
  assert.match(told, /Put each one back by its link and its “Turn”/u);
  // Reading it changed nothing.
  assert.deepEqual(await stands(...ids), before);

  const done = await yes();
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  assert.deepEqual((await stopsOf(near)).sort(), ['A', 'C']);
  assert.deepEqual((await stopsOf(far)).sort(), ['B', 'D']);
  assert.deepEqual(await w.booked(near), booked);
  const { rows } = await w.rows(MADE_UP);
  assert.equal(
    rows.find(({ trip }) => String(trip).endsWith(near))!.holds,
    'northstar.routes:holds.yes',
  );
  // The same yes once more says so, and another look finds nothing to do.
  const then = await stands(...ids);
  const again = await yes();
  assert.ok(again?.kind === 'done', JSON.stringify(again));
  assert.match(again.says.join(' '), /done already/u);
  const next = await look(day);
  assert.ok(next?.kind === 'refused', JSON.stringify(next));
  assert.equal(next.reason, 'nothingBetter');
  assert.match(JSON.stringify(next.parts), /“Lost”/u);
  assert.deepEqual(await stands(...ids), then);
  assert.deepEqual(then[4], before[4]);
});

test('the more urgent goes first, what stays stays, and what goes out is named', async () => {
  const day = await w.day(11);
  // An hour: 24 minutes of driving and 15 there, so one of them.
  const one = await flim('One', day, ['08:00', '08:45']);
  const slow = await zorb('Slow', 20, { trip: one, turn: 1 });
  const fast = await zorb('Fast', 20, { day, rush: 3 });
  const two = await flim('Two', day, ['08:00', '08:45'], { km: 900 });
  const fixed = await zorb('Fixed', 920, { trip: two, turn: 1, stuck: true });
  await zorb('Faster', 920, { day, rush: 9 });
  const { seen, told, yes } = await review(day);
  assert.deepEqual(
    partOf(seen, 'table').rows.map((row) => row.slice(0, 3)),
    [['“One”', '1', 'Fast']],
  );
  assert.match(told, /“Slow” comes out: no room was found/u);
  assert.match(told, /It is now in “One”, “Turn” 1, 08:12\./u);
  assert.match(told, /“Faster”: no room was found/u);
  const done = await yes();
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  assert.deepEqual(await stopsOf(one), ['Fast']);
  assert.deepEqual(await stopsOf(two), ['Fixed']);
  assert.ok(fast && fixed);
  // It says no day: left there, it would go along on every other one.
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', slow);
});

test('put back as the page says, the old order stands again', async () => {
  const day = await w.day(15);
  // Three of ten minutes at one place, 24 minutes of driving: no room for more.
  const id = await flim('Gaps', day, ['08:00', '08:55']);
  const was = [];
  for (const [name, turn] of [
    ['G1', 10],
    ['G2', 20],
    ['G3', 30],
  ] as const)
    was.push(
      await zorb(name, 20, {
        trip: id,
        turn,
        takes: 10,
        rush: name === 'G2' ? 0 : 5,
      }),
    );
  const rush = await zorb('Rushed', 20, { day, turn: 7, takes: 10, rush: 9 });
  const { seen, told, yes } = await review(day);
  assert.match(told, /“G2” comes out/u);
  /** What the page says of each: its number, and whether it is in one. */
  const says = new Map(
    [
      ...partOf(seen, 'table').rows.map((row) => [row[2], row[4]]),
      ['G2', /“G2” comes out[^"]*/u.exec(told)![0]],
    ].map(([name, where]) => [
      String(name),
      {
        turn: Number(/“Turn” (\d+)/u.exec(String(where))![1]),
        inOne: String(where).includes('“Gaps”'),
      },
    ]),
  );
  assert.deepEqual(says.get('G2'), { turn: 20, inOne: true });
  assert.deepEqual(says.get('Rushed'), { turn: 7, inOne: false });
  const link = Object.entries((await w.stored(was[0]!)).row).find(
    ([, value]) => value === id,
  )![0];
  const done = await yes();
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  assert.equal((await stopsOf(id)).includes('Rushed'), true);
  for (const [name, stop] of [
    ['G1', was[0]!],
    ['G2', was[1]!],
    ['G3', was[2]!],
    ['Rushed', rush],
  ] as const) {
    const { turn, inOne } = says.get(name)!;
    await w.edit('Zorbs', stop, { turn });
    const { name: table, id: key } = await w.stored(stop);
    await w.admin.query(
      `UPDATE north_star_module."${table}" SET "${link}" = $2 WHERE "${key}" = $1`,
      [stop, inOne ? id : null],
    );
  }
  assert.deepEqual(await stopsOf(id), ['G1', 'G2', 'G3']);
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', was[1]!);
});

test('one that may not be changed by its stage stops nobody else, and is named', async () => {
  const day = await w.day(16);
  const [open, shut] = [
    await flim('Open', day, ['08:00', '12:00']),
    await flim('Has one', day, ['08:00', '12:00'], { km: 690 }),
  ];
  const inside = await zorb('Sealed in', 700, { trip: shut, turn: 5 });
  // The one place it can go to lies beyond the one that is closed.
  const beside = await zorb('Goes too', 710, { day });
  const free = await zorb('Sealed out', 20, { day });
  await zorb('Goes', 25, { day });
  const bare = await zorb('No day, no pin', null);
  for (const id of [inside, free])
    await w.act(w.ana, 'custom_zorbs', 'action_seal', id);
  const { told, yes } = await review(day);
  assert.match(
    told,
    /“Sealed out” stands in a stage in which it may not be changed\./u,
  );
  assert.match(told, /1 of it cannot be planned yet: something is not filled/u);
  const done = await yes();
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  assert.deepEqual(await stopsOf(open), ['Goes']);
  assert.deepEqual(await stopsOf(shut), ['Sealed in', 'Goes too']);
  const [[, sealed]] = (await stands(inside)) as [[number, string]];
  assert.match(sealed, /custom_zorbs_turn":"?5\b/u);
  assert.ok(beside);
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', bare);
});

test('what cannot be planned is left as it is, and said with why', async () => {
  const day = await w.day(12);
  const loads = await flim('Loads twice', day, ['08:00', '18:00']);
  await w.make(
    'Zorbs',
    {
      name: 'Again',
      turn: 1,
      takes: 5,
      what: n.does('Wub'),
      where: pinned(0),
    },
    { goes_with: loads },
  );
  const blank = await flim('Blank', day, ['08:00', '18:00']);
  await zorb('No time', 30, { trip: blank, takes: null });
  const free = await zorb('Free', 20, { day });
  const seen = await look(day);
  assert.ok(seen?.kind === 'refused', JSON.stringify(seen));
  assert.equal(seen.reason, 'nothingBetter');
  const told = JSON.stringify(seen.parts);
  assert.match(told, /“Loads twice”: it goes back to load again/u);
  assert.match(
    told,
    /“Blank”: something of it is not known: “Takes” is empty/u,
  );
  assert.match(told, /“Free”: nothing goes out that it could go with\./u);
  assert.equal((await look(await w.day(-1)))?.kind, 'refused');
  const past = await look(await w.day(-1));
  assert.equal(past?.kind === 'refused' && past.reason, 'past');
  const none = await look(await w.day(40));
  assert.equal(none?.kind === 'refused' && none.reason, 'noTrips');
  assert.ok(free);
});

test('something changed since, or one of them is refused: nothing of it is written', async () => {
  const day = await w.day(13);
  const [left, right] = [
    await flim('Left', day, ['08:00', '10:00']),
    await flim('Right', day, ['08:00', '10:00'], { km: 700 }),
  ];
  const ids = [
    await zorb('L', 20, { day }),
    await zorb('R', 720, { day }),
    await zorb('RR', 730, { day }),
  ];
  // Somebody changes one of them between the look and the yes.
  const first = await review(day);
  await w.edit('Zorbs', ids[1]!, { takes: 16 });
  const changed = await first.yes();
  assert.equal(changed?.kind === 'refused' && changed.reason, 'changed');
  // The last number of all is refused by the table itself.
  const second = await review(day);
  const { name, id } = await w.stored(ids[0]!);
  const before = await stands(...ids);
  const last = partOf(second.seen, 'table').rows.at(-1)![2];
  const refusing = ids[['L', 'R', 'RR'].indexOf(String(last))]!;
  await w.admin.query(
    `CREATE FUNCTION pg_temp_refuses() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN IF OLD."${id}" = '${refusing}' THEN RAISE EXCEPTION 'not this one'; END IF; RETURN NEW; END $$`,
  );
  await w.admin.query(
    `CREATE TRIGGER refuses_one BEFORE UPDATE ON north_star_module."${name}" FOR EACH ROW EXECUTE FUNCTION pg_temp_refuses()`,
  );
  try {
    const said = await second.yes().catch((error: unknown) => error);
    assert.notEqual((said as { kind?: string } | null)?.kind, 'done');
  } finally {
    await w.admin.query(
      `DROP TRIGGER refuses_one ON north_star_module."${name}"`,
    );
    await w.admin.query('DROP FUNCTION pg_temp_refuses()');
  }
  assert.deepEqual(await stands(...ids), before);
  assert.deepEqual([await stopsOf(left), await stopsOf(right)], [[], []]);
  // And without that it is written.
  const third = await (await review(day)).yes();
  assert.ok(third?.kind === 'done', JSON.stringify(third));
  assert.equal((await stopsOf(right)).length, 2);
});

test('it left between the look and the yes: it gets nothing, and loses nothing', async () => {
  const day = await w.day(0);
  const { rows } = await w.admin.query<{ at: string }>(
    `SELECT to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS') AS at
       FROM (SELECT (clock_timestamp() + interval '25 seconds') AT TIME ZONE $1 AS t) one`,
    [w.zone],
  );
  const leaves = rows[0]!.at;
  const id = await w.make(
    'Flims',
    {
      name: 'Soon gone',
      leaves: moment(leaves),
      base: pinned(0),
    },
    { quax: await quax('Quax of soon') },
  );
  const v = await zorb('Too late', 1, { takes: 1 });
  const { yes } = await review(day);
  await w.admin.query(
    `SELECT pg_sleep(greatest(0, extract(epoch FROM ($1::timestamp AT TIME ZONE $2) - clock_timestamp())) + 1)`,
    [leaves, w.zone],
  );
  const late = await yes();
  assert.ok(late?.kind === 'refused', JSON.stringify(late));
  const seen = await look(day);
  assert.match(JSON.stringify(seen), /“Soon gone” has left already/u);
  assert.deepEqual(await stopsOf(id), []);
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', v);
});

test('two people plan the same day: one plan stands', async () => {
  const day = await w.day(14);
  const id = await flim('Both', day, ['08:00', '12:00']);
  await zorb('B1', 20, { day });
  await zorb('B2', 30, { day });
  const both = [await review(day), await review(day)];
  const said = await Promise.all(both.map(({ yes }) => yes()));
  assert.equal(
    said.filter((one) => one?.kind === 'done').length,
    1,
    JSON.stringify(said),
  );
  assert.equal((await stopsOf(id)).length, 2);
});

test('who may not read how urgent it is has no button, and reads nothing', async () => {
  const day = await w.day(11);
  const all = (one: string) =>
    one.includes('custom_') ||
    one.includes('northstar.runtime:') ||
    one.includes('legal_entity');
  const offered = async () =>
    (await buttons(w.ben)).some(({ label }) => label === 'Sort out a day');
  await w.holdsOnly(w.ben, { key: 'plans-all', may: all });
  assert.equal(await offered(), true);
  await w.holdsOnly(w.ben, { key: KEPT.minutes, may: all });
  assert.equal(await offered(), false);
  const said = await look(day, w.ben);
  assert.doesNotMatch(JSON.stringify(said ?? null), /Fast|“One”/u);
});

test('a role the plan does not name moves along where it stands by the same dates', async () => {
  const day = w.dayOf;
  const id = await flim('West', day, ['12:00', '13:00'], { booked: true });
  const stop = await zorb('Wa', 25, { trip: id, turn: 1, takes: 90 });
  const page = `${N}surface.custom_flims_detail`;
  const on = { surfaceId: page, company: COMPANY, recordId: id };
  const button = (
    await run(w.ana, (view) => w.world.runtime.stepButtons.offered(view, on))
  ).find(({ label }) => label === 'Book it anew')!;
  const pressed = { ...on, actionId: button.actionId, rowId: null };
  const seen = await run(w.ana, (view) => gateway.read(view, pressed, {}));
  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
  assert.doesNotMatch(JSON.stringify(seen), /is not named by the plan/u);
  const done = await run(w.ana, (view) =>
    gateway.agree(view, pressed, {}, seen),
  );
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  assert.deepEqual(
    (await w.live(id)).map(({ hours }) => hours),
    ['12:00-14:00', '12:00-14:00'],
  );
  assert.ok(stop);
});

test('more than one yes takes: the first forty, and the rest the next time', async (t) => {
  const day = await w.day(20);
  await Promise.all(
    Array.from({ length: 20 }, (_, k) =>
      flim(`M${String(k)}`, day, ['06:00', '18:00'], { km: k * 10 }),
    ),
  );
  for (let k = 0; k < 45; k += 5)
    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        zorb(`S${String(k + i)}`, ((k + i) * 37) % 200, {
          day,
          takes: 10,
          heft: '0.5',
          rush: 100 - k - i,
        }),
      ),
    );
  const began = performance.now();
  const { seen, told, yes } = await review(day);
  const read = performance.now();
  assert.match(told, /5 more of “Zorbs” can be done on that day/u);
  const names = partOf(seen, 'table').rows.map((row) => String(row[2]));
  assert.equal(names.length, 40);
  assert.ok(!names.includes('S40'));
  const done = await yes();
  t.diagnostic(
    `40 of 45 into 20: read ${String(Math.round(read - began))} ms, yes ${String(Math.round(performance.now() - read))} ms`,
  );
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  const rest = await review(day);
  assert.match(rest.told, /S40/u);
  assert.doesNotMatch(rest.told, /more of “Zorbs” can be done/u);
});
