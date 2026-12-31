// postgres-suite: postgres-108 (estimate 141 s)
/**
 * ROUTES-3B on PostgreSQL: one more stop is fitted into a trip that is there,
 * with one yes for its order and for all that is booked, or nothing; and what
 * is booked is compared with the trip wherever its plan is told. The record
 * types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import test, { before } from 'node:test';

import {
  DRELL,
  memberOp,
  NORP,
  QUAX,
  setTimesWorld,
  type Hours,
  type SetTimesWorld,
} from '../helpers/booking-set-times-world.js';
import { engineGateway, partOf } from '../helpers/engine-press.js';
import { MADE_UP, names } from '../helpers/place-plan-fixture.js';
import {
  datesFollow,
  fittedIn,
  onlyWhile,
  SET,
} from '../helpers/place-plan-bookings.js';
import { COMPANY, moment, pinned } from '../helpers/place-plan-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const n = names(MADE_UP);
let w: SetTimesWorld;
let own: Record<string, string>;
let gateway: ReturnType<typeof engineGateway>;
before(async () => {
  w = await setTimesWorld(
    'place-plan-fit',
    datesFollow(QUAX),
    datesFollow(DRELL),
    // Once it is out, what it booked in this role may not be moved.
    onlyWhile(QUAX, 'Planned'),
    ...fittedIn,
  );
  gateway = engineGateway(w.world.runtime as never);
  own = { norp: await w.norp('Norp') };
  // Its button stands on the page of a stop that is in no trip.
  const probe = await zorb('Probe', 1);
  fitId = (await actionId('fit', probe))!;
  assert.ok(fitId, 'no button');
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', probe);
});
const at = (clock: string) => moment(`${w.dayOf}T${clock}`);
/** The company's own time so many seconds from now, by the database. */
const inSeconds = async (seconds: number) =>
  (
    await w.admin.query<{ at: string }>(
      `SELECT to_char((clock_timestamp() + $1 * interval '1 second') AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI:SS') AS at`,
      [seconds, w.zone],
    )
  ).rows[0]!.at;
/** Until the clock of the database says that this has passed. */
const passed = (civil: string) =>
  w.admin.query(
    `SELECT pg_sleep(greatest(0, extract(epoch FROM ($1::timestamp AT TIME ZONE $2) - clock_timestamp())) + 1)`,
    [civil, w.zone],
  );

/** A thing that can carry so much, and more than enough of all else. */
const quax = (name: string, carries = '10') =>
  w.make('Flims things', {
    name,
    carries,
    empty: '1',
    pulls: '1000',
    whole: '1000',
  });
let turns = 0;
/** A stop; of a trip, or of none. What it brings weighs so much. */
async function zorb(
  name: string,
  km: number | null,
  {
    trip,
    turn = (turns += 1),
    heft,
    takes = 15,
    shuts,
  }: {
    readonly trip?: string;
    readonly turn?: number;
    readonly heft?: string;
    readonly takes?: number | null;
    readonly shuts?: string;
  } = {},
) {
  const plonk = await w.make('Plonks', {
    name: `Plonk of ${name}`,
    own_weight: heft ?? '1',
  });
  const id = await w.make(
    'Zorbs',
    {
      name,
      turn,
      ...(takes !== null && { takes }),
      // Without a load it only goes there.
      what: n.does(heft === undefined ? 'Wub' : 'Wib'),
      up_front: true,
      ...(km !== null && { where: pinned(km) }),
      ...(shuts && { shuts: at(shuts) }),
    },
    { ...(trip && { goes_with: trip }), thing: plonk },
  );
  if (heft !== undefined)
    await w.make(
      'Zorbs lines',
      { what_it_is: 'x', heft, line_number: 1 },
      { parent: id },
    );
  return id;
}
/** A trip from 07:00 with what goes along, held and confirmed for its hours. */
async function flim(
  name: string,
  hours: Hours,
  {
    leaves = hours[0],
    who = own.norp!,
    carries = '10',
    drell,
  }: {
    readonly leaves?: string;
    readonly who?: string;
    readonly carries?: string;
    readonly drell?: string;
  } = {},
) {
  const thing = await quax(`Quax of ${name}`, carries);
  const id = await w.make(
    'Flims',
    {
      name,
      leaves: at(leaves),
      home_by: at(hours[1]),
      base: pinned(0),
    },
    { quax: thing, ...(drell && { drell }) },
  );
  await w.hold(id, {
    [QUAX]: [thing, hours],
    ...(drell && { [DRELL]: [drell, hours] }),
    [NORP]: [who, hours],
  });
  await w.change(id, 'confirm');
  return { id, thing };
}
const run = <T>(who: Person, body: (view: never) => Promise<T>) =>
  w.run(who.actor, (view) => body(view as never));
const pressOn = (page: string, actionId: string, recordId: string) => ({
  surfaceId: `${N}surface.${page}_detail`,
  actionId,
  company: COMPANY,
  recordId,
  rowId: null,
});
const buttons = (page: string, recordId: string, who: Person = w.ana) =>
  run(who, (view) =>
    w.world.runtime.stepButtons.offered(view, {
      surfaceId: `${N}surface.${page}_detail`,
      company: COMPANY,
      recordId,
    }),
  );
async function actionId(kind: 'fit' | 'book', recordId: string) {
  const [page, label] =
    kind === 'fit'
      ? ['custom_zorbs', 'Squeeze it in']
      : ['custom_flims', 'Book it anew'];
  return (await buttons(page!, recordId)).find((one) => one.label === label)
    ?.actionId;
}
let fitId: string;
let bookId: string;
const pressFit = (recordId: string) => pressOn('custom_zorbs', fitId, recordId);
const pressBook = (recordId: string) =>
  pressOn('custom_flims', bookId, recordId);
const ask = async (recordId: string, who: Person = w.ana) =>
  run(who, (view) => gateway.read(view, pressFit(recordId), null));
/** The offers, by what they say. */
async function offers(recordId: string) {
  const seen = await ask(recordId);
  assert.ok(seen?.kind === 'ask', JSON.stringify(seen));
  const [place] = seen.asks;
  assert.ok(place?.type === 'choice');
  return { seen, places: place.choices! };
}
async function fit(recordId: string, place: string, who: Person = w.ana) {
  const seen = await run(who, (view) =>
    gateway.read(view, pressFit(recordId), { place }),
  );
  const key = randomUUID();
  return {
    seen,
    yes: () => {
      assert.ok(seen?.kind === 'review', JSON.stringify(seen));
      return run(who, (view) =>
        gateway.agree(view, pressFit(recordId), { place }, seen, key),
      );
    },
  };
}
const hoursOf = async (trip: string) =>
  Object.fromEntries(
    (await w.live(trip)).map(({ slotId, hours }) => [
      slotId.split('_').at(-1)!,
      hours,
    ]),
  );
const orderOf = async (trip: string) =>
  (await w.rows(MADE_UP)).rows
    .filter(({ trip: of }) => String(of).endsWith(trip))
    .map(({ title }) => title);
const rowOf = async (trip: string) =>
  (await w.rows(MADE_UP)).rows.find(({ trip: of }) =>
    String(of).endsWith(trip),
  )!;

/** The trip's own dates in a review: now, and then. */
const ownDates = (seen: Awaited<ReturnType<typeof ask>>) => {
  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
  return partOf(seen, 'changes').rows.flatMap(({ label, now, becomes }) =>
    label.startsWith('Flims: ')
      ? [[label.slice('Flims: '.length), now, becomes]]
      : [],
  );
};

let north: { id: string; thing: string };
test('what is booked is compared with the trip, in words', async () => {
  // 50 and 100 km out, 15 minutes at each, 100 km back: 2:30 from 07:00.
  const thing = await quax('Quax of North');
  const id = await w.make(
    'Flims',
    {
      name: 'North',
      leaves: at('07:00'),
      home_by: at('09:30'),
      base: pinned(0),
    },
    { quax: thing },
  );
  north = { id, thing };
  await zorb('A', 50, { trip: id, turn: 1 });
  await zorb('C', 100, { trip: id, turn: 2 });
  assert.equal((await rowOf(id)).why, '“Quax” is chosen and not booked.');
  assert.equal((await rowOf(id)).holds, 'northstar.routes:holds.no');
  const hours: Hours = ['07:00', '09:30'];
  await w.hold(id, { [QUAX]: [thing, hours], [NORP]: [own.norp!, hours] });
  await w.change(id, 'confirm');
  assert.equal((await rowOf(id)).holds, 'northstar.routes:holds.yes');
  // Somebody names another one: checked is that one, booked is this.
  const other = await quax('Quax of nobody');
  await w.linkTo(id, thing, other);
  assert.equal(
    (await rowOf(id)).why,
    'Another “Quax” is booked than the one it names.',
  );
  // And the action that waits for the plan says the same.
  assert.match(
    await w.refused(w.act(w.ana, 'custom_flims', 'action_flum', id)),
    /Another “Quax” is booked than the one it names\./u,
  );
  await w.linkTo(id, other, thing);
  assert.equal((await rowOf(id)).holds, 'northstar.routes:holds.yes');
});

test("a role's own Hold books another one, or one for an empty link: told as well", async () => {
  // That Hold does not look at the link; every live booking is compared.
  const [thing, other, third] = [
    await quax('Quax alone'),
    await quax('Quax beside'),
    await quax('Quax of none'),
  ];
  const alone = async (name: string, books: string, links = {}) => {
    const id = await w.make(
      'Flims',
      { name, leaves: at('19:00'), home_by: at('20:00'), base: pinned(0) },
      links,
    );
    await w.invokeAs(w.ana, memberOp(QUAX, 'hold').split(':operation.')[1]!, {
      recordId: id,
      expectedRevision: await w.revision(id),
      arguments: {
        resourceId: books,
        quantity: '1',
        interval: {
          kind: 'time',
          start: `${w.dayOf}T19:00`,
          end: `${w.dayOf}T20:00`,
        },
      },
    });
    await zorb(`${name} 1`, 5, { trip: id, turn: 1 });
    assert.deepEqual(
      (await w.live(id)).map(({ unit, groupId }) => [unit, groupId]),
      [[books, null]],
    );
    return (await rowOf(id)).why;
  };
  assert.equal(
    await alone('Beside', other, { quax: thing }),
    'Another “Quax” is booked than the one it names.',
  );
  assert.equal(
    await alone('Nameless', third),
    '“Quax” is empty, and something is booked for it.',
  );
});

test('one more stop: the best place, one yes for its order and all that is booked', async () => {
  const b = await zorb('B', 75);
  const { places, seen } = await offers(b);
  assert.deepEqual(
    places.map(({ label, detail }) => [label, detail]),
    [['North: 15 minutes more', 'after A, before C; leaves 07:00, back 09:45']],
  );
  assert.match(JSON.stringify(seen), /estimates: a straight line/u);
  // Reading it changed nothing.
  assert.deepEqual(await hoursOf(north.id), {
    norp: '07:00-09:30',
    quax: '07:00-09:30',
  });
  const { seen: review, yes } = await fit(b, places[0]!.id);
  const told = JSON.stringify(review);
  assert.match(told, /07:00 to 09:30.*07:00 to 09:45/u);
  // Its own dates are written with the booking: said, old and new.
  assert.deepEqual(ownDates(review), [
    ['Leaves', '07:00', '07:00'],
    ['Home by', '09:30', '09:45'],
  ]);
  assert.match(told, /The own dates of this Flims change with it\./u);
  assert.match(told, /Nobody is told of this by itself/u);
  // What an undo by the other button does not give back, with its time.
  assert.match(
    told,
    /It does not set back “Norp”: change that by itself to 07:00 to 09:30\./u,
  );
  assert.doesNotMatch(
    told,
    /does not set back “Quax”|longer than it needs now/u,
  );
  assert.deepEqual(await orderOf(north.id), ['A', 'C']);
  const done = await yes();
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  assert.deepEqual(await orderOf(north.id), ['A', 'B', 'C']);
  assert.deepEqual(await hoursOf(north.id), {
    norp: '07:00-09:45',
    quax: '07:00-09:45',
  });
  assert.equal((await rowOf(north.id)).holds, 'northstar.routes:holds.yes');
  // The same yes once more says so, and there is no button any more.
  const again = await yes();
  assert.ok(again?.kind === 'done', JSON.stringify(again));
  assert.equal(await actionId('fit', b), undefined);
  assert.deepEqual(await orderOf(north.id), ['A', 'B', 'C']);
});

test('what changed since it was read is not written over', async () => {
  const d = await zorb('D', 90);
  const { places } = await offers(d);
  const { yes } = await fit(d, places[0]!.id);
  const { rows } = await w.rows(MADE_UP);
  const a = rows.find(({ title }) => title === 'A')!;
  await w.edit('Zorbs', a.recordId, { takes: 14 });
  const before = await hoursOf(north.id);
  const late = await yes();
  assert.ok(late?.kind === 'refused', JSON.stringify(late));
  assert.equal(late.reason, 'changed');
  assert.deepEqual(await hoursOf(north.id), before);
  await w.edit('Zorbs', a.recordId, { takes: 15 });
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', d);
});

test('it left between the look and the yes: nothing goes into it', async () => {
  const v = await zorb('Too late', 20);
  const leaves = await inSeconds(20);
  const gone = await w.make('Flims', {
    name: 'Gone',
    leaves: moment(leaves),
    base: pinned(0),
  });
  const { places } = await offers(v);
  const place = places.find(({ label }) => label.startsWith('Gone'))!.id;
  const { seen, yes } = await fit(v, place);
  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
  await passed(leaves);
  // The yes to what was read, and the place chosen from the older list.
  for (const late of [await yes(), (await fit(v, place)).seen]) {
    assert.ok(late?.kind === 'refused', JSON.stringify(late));
    assert.match(late.sentence, /“Gone” has left already/u);
  }
  assert.deepEqual(await orderOf(gone), []);
  assert.doesNotMatch(JSON.stringify(await ask(v)), /Gone/u);
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', v);
});

test('marked as out before its time: no stop more, also where no booking would change', async () => {
  const { id } = await flim('Out', ['01:00', '03:00'], {
    who: await w.norp('Norp O'),
  });
  await zorb('Oa', 20, { trip: id, turn: 1 });
  const v = await zorb('Fits in', 20, { shuts: '03:00' });
  const { places } = await offers(v);
  const place = places.find(({ label }) => label.startsWith('Out'))!.id;
  const { seen, yes } = await fit(v, place);
  // It fits into the booked time: no booking changes, and no date of it.
  assert.deepEqual(ownDates(seen), []);
  assert.doesNotMatch(JSON.stringify(seen), /Booked: /u);
  assert.match(
    JSON.stringify(seen),
    /The own dates of this Flims stay as they are\./u,
  );
  await w.act(w.ana, 'custom_flims', 'action_flum', id);
  for (const late of [await yes(), (await fit(v, place)).seen]) {
    assert.ok(late?.kind === 'refused', JSON.stringify(late));
    assert.match(late.sentence, /“Out” stands in a stage in which/u);
  }
  assert.deepEqual(await orderOf(id), ['Oa']);
  // It is not offered, and the list says why.
  const again = JSON.stringify(await ask(v));
  assert.doesNotMatch(again, /Out: \d/u);
  assert.match(again, /“Out” stands in a stage in which/u);
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', v);
});

test('two people, 5 and 4 into what has room for 5: one of them', async () => {
  const south = await flim('South', ['10:00', '14:00']);
  await zorb('S', 10, { trip: south.id, turn: 1, heft: '5' });
  const [x, y] = [
    await zorb('X', 11, { heft: '5' }),
    await zorb('Y', 12, { heft: '4' }),
  ];
  const review = async (id: string) => {
    const { places } = await offers(id);
    return fit(id, places.find(({ label }) => label.startsWith('South'))!.id);
  };
  const [one, two] = [await review(x), await review(y)];
  const said = await Promise.all([one.yes(), two.yes()]);
  assert.equal(
    said.filter((answer) => answer?.kind === 'done').length,
    1,
    JSON.stringify(said),
  );
  assert.equal((await orderOf(south.id)).length, 2);
  assert.equal((await rowOf(south.id)).holds, 'northstar.routes:holds.yes');
  // Who comes after reads that there is no room, and by how much.
  const left = (await orderOf(south.id)).includes('X') ? y : x;
  const none = await ask(left);
  assert.match(JSON.stringify(none), /more than the 10 there may be/u);
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', left);
});

test('two people put one stop into two trips: it is in one', async () => {
  // Two vehicles and two people, so no booking of the one meets the other.
  const [q, r] = [
    await flim('Q', ['15:00', '18:00'], { who: await w.norp('Norp Q') }),
    await flim('R', ['15:00', '18:00'], { who: await w.norp('Norp R') }),
  ];
  for (const [trip, name] of [
    [q, 'Qa'],
    [r, 'Ra'],
  ] as const)
    await zorb(name, 20, { trip: trip.id, turn: 1 });
  const v = await zorb('V', 21);
  const { places } = await offers(v);
  const [into, over] = ['Q:', 'R:'].map(
    (name) => places.find(({ label }) => label.startsWith(name))!.id,
  );
  const both = [await fit(v, into!), await fit(v, over!)];
  const said = await Promise.all(both.map(({ yes }) => yes()));
  assert.equal(
    said.filter((answer) => answer?.kind === 'done').length,
    1,
    JSON.stringify(said),
  );
  const [inQ, inR] = [await orderOf(q.id), await orderOf(r.id)];
  assert.equal([...inQ, ...inR].filter((name) => name === 'V').length, 1);
});

test('two people into a trip that is empty and books nothing: one of them', async () => {
  const bare = await w.make('Flims', {
    name: 'Bare',
    leaves: at('21:00'),
    home_by: at('22:00'),
    base: pinned(0),
  });
  // 24 minutes of driving and 20 there: a second one does not fit in the hour.
  const [x, y] = [
    await zorb('Bx', 20, { takes: 20 }),
    await zorb('By', 20, { takes: 20 }),
  ];
  const both = await Promise.all(
    [x, y].map(async (id) => {
      const { places } = await offers(id);
      return fit(id, places.find(({ label }) => label.startsWith('Bare'))!.id);
    }),
  );
  // While somebody is changing the trip itself nobody is put into it.
  const changing = await w.admin.connect();
  try {
    await changing.query('BEGIN');
    const { name, id: key } = await w.stored(bare);
    await changing.query(
      `SELECT 1 FROM north_star_module."${name}" WHERE "${key}" = $1 FOR NO KEY UPDATE`,
      [bare],
    );
    const said = await both[0]!.yes();
    assert.equal(said?.kind === 'refused' ? said.reason : said?.kind, 'held');
  } finally {
    await changing.query('ROLLBACK');
    changing.release();
  }
  assert.deepEqual(await orderOf(bare), []);
  const said = await Promise.all(both.map(({ yes }) => yes()));
  assert.equal(
    said.filter((answer) => answer?.kind === 'done').length,
    1,
    JSON.stringify(said),
  );
  assert.equal((await orderOf(bare)).length, 1);
  assert.equal((await rowOf(bare)).holds, 'northstar.routes:holds.yes');
  assert.deepEqual(await w.booked(bare), []);
  for (const id of [x, y])
    if (!(await orderOf(bare)).includes(id === x ? 'Bx' : 'By'))
      await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', id);
});

test('what goes along is not free for longer: not offered, and nothing is told of whom', async () => {
  const who = await w.norp('Norp busy');
  const early = await flim('Early', ['04:00', '05:00'], { who });
  await zorb('Ea', 25, { trip: early.id, turn: 1, takes: 0 });
  // The same person goes out again right after.
  const next = await flim('Next', ['05:00', '06:00'], { who });
  await zorb('Na', 25, { trip: next.id, turn: 1, takes: 0 });
  // Fits only into the first, and makes it longer.
  const t = await zorb('T', 26, { takes: 30, shuts: '05:00' });
  const seen = await ask(t);
  const told = JSON.stringify(seen);
  assert.match(told, /“Early”: what goes along is not free/u);
  assert.doesNotMatch(told, /Norp busy|“Early”[^"]*06:00/u);
  assert.deepEqual(await hoursOf(early.id), {
    norp: '04:00-05:00',
    quax: '04:00-05:00',
  });
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', t);
});

test('what is not known is not offered', async () => {
  for (const [id, says] of [
    [await zorb('No pin', null), /“Where” has no pin/u],
    [await zorb('No time', 30, { takes: null }), /“Takes” is empty/u],
  ] as const) {
    const seen = await ask(id);
    assert.ok(seen?.kind === 'refused', JSON.stringify(seen));
    assert.equal(seen.reason, 'missing');
    assert.match(seen.sentence, says);
  }
  // A trip that does not hold as it stands gets nothing, and is named with why.
  const odd = await w.make('Flims', { name: 'Odd', leaves: at('20:00') });
  const p = await zorb('P', 30);
  assert.match(
    JSON.stringify(await ask(p)),
    /“Odd” does not hold as it stands: “Base” of “Flims” has no pin/u,
  );
  await w.act(w.ana, 'custom_zorbs', 'action_mark_moot', p);
  assert.ok(odd);
});

test('an ordinary edit makes it longer: it stands, says so, and one press books anew', async () => {
  const { id } = await flim('West', ['12:00', '13:00'], {
    who: await w.norp('Norp W'),
  });
  const stop = await zorb('Wa', 25, { trip: id, turn: 1, takes: 15 });
  await w.edit('Zorbs', stop, { takes: 90 });
  const row = await rowOf(id);
  assert.match(
    String(row.why),
    /“Quax” is booked until 13:00, and it is back at 14:00\./u,
  );
  bookId = (await actionId('book', id))!;
  assert.ok(bookId, 'no button');
  const read = () =>
    run(w.ana, (view) => gateway.read(view, pressBook(id), {}));
  const seen = await read();
  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
  assert.match(JSON.stringify(seen), /12:00 to 13:00.*12:00 to 14:00/u);
  assert.deepEqual(ownDates(seen), [
    ['Leaves', '12:00', '12:00'],
    ['Home by', '13:00', '14:00'],
  ]);
  // Whoever the plan does not name keeps their time, and that is said.
  assert.match(
    JSON.stringify(seen),
    /“Norp” is not named by the plan and stays booked from 12:00 to 13:00/u,
  );
  const done = await run(w.ana, (view) =>
    gateway.agree(view, pressBook(id), {}, seen),
  );
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  assert.deepEqual(await hoursOf(id), {
    norp: '12:00-13:00',
    quax: '12:00-14:00',
  });
  assert.equal((await rowOf(id)).holds, 'northstar.routes:holds.yes');
  assert.equal(await actionId('book', id), undefined);
  // Taken back the same way: the edit, and the press.
  await w.edit('Zorbs', stop, { takes: 15 });
  const back = await read();
  assert.ok(back?.kind === 'review', JSON.stringify(back));
  await run(w.ana, (view) => gateway.agree(view, pressBook(id), {}, back));
  // Shorter: whoever is booked for longer keeps that too.
  assert.deepEqual(await hoursOf(id), {
    norp: '12:00-13:00',
    quax: '12:00-12:45',
  });
});

test('what is booked has begun: its start stays, and only the end changes', async () => {
  const thing = await quax('Quax begun');
  const alone = async (id: string, role: string, unit: string, from: string) =>
    w.invokeAs(w.ana, memberOp(role, 'hold').split(':operation.')[1]!, {
      recordId: id,
      expectedRevision: await w.revision(id),
      arguments: {
        resourceId: unit,
        quantity: '1',
        interval: {
          kind: 'time',
          start: from,
          end: (await inSeconds(3_600)).slice(0, 16),
        },
      },
    });
  const leaves = (await inSeconds(1_800)).slice(0, 16);
  const id = await w.make(
    'Flims',
    { name: 'Begun', leaves: moment(leaves), base: pinned(0) },
    { quax: thing },
  );
  await zorb('Begun 1', 25, { trip: id, turn: 1, takes: 120 });
  const read = () =>
    run(w.ana, (view) => gateway.read(view, pressBook(id), {}));
  // Only somebody whom the plan does not name is booked: that is not it.
  const from = await inSeconds(10);
  await alone(id, NORP, await w.norp('Norp begun'), from);
  const none = await read();
  assert.equal(
    none?.kind === 'refused' ? none.reason : none?.kind,
    'notBooked',
  );
  await alone(id, QUAX, thing, from);
  await passed(from);
  const seen = await read();
  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
  const done = await run(w.ana, (view) =>
    gateway.agree(view, pressBook(id), {}, seen),
  );
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  const { quax: hours } = await hoursOf(id);
  assert.equal(hours!.slice(0, 5), from.slice(11, 16));
});

test('somebody holds a stop at that moment: the booking goes back too', async () => {
  const { id } = await flim('Held', ['02:00', '03:00'], {
    who: await w.norp('Norp H'),
  });
  const stop = await zorb('Ha', 20, { trip: id, turn: 1 });
  // It shuts before the later ones leave: five places are offered, no more.
  const u = await zorb('U', 21, { takes: 45, shuts: '04:00' });
  const { places } = await offers(u);
  const { yes } = await fit(
    u,
    places.find(({ label }) => label.startsWith('Held'))!.id,
  );
  const held = await w.admin.connect();
  try {
    await held.query('BEGIN');
    const { name, id: key } = await w.stored(stop);
    await held.query(
      `SELECT 1 FROM north_star_module."${name}" WHERE "${key}" = $1 FOR UPDATE`,
      [stop],
    );
    const said = await yes();
    assert.ok(said?.kind === 'refused', JSON.stringify(said));
    assert.equal(said.reason, 'held');
  } finally {
    await held.query('ROLLBACK');
    held.release();
  }
  assert.deepEqual(await hoursOf(id), {
    norp: '02:00-03:00',
    quax: '02:00-03:00',
  });
  assert.deepEqual(await orderOf(id), ['Ha']);
});

test('who may not read one part of it has no button and learns nothing', async () => {
  const id = await zorb('Z', 75);
  const all = (one: string) =>
    one.includes('custom_') ||
    one.includes('northstar.runtime:') ||
    one.includes('legal_entity');
  const has = async (key: string, may: (one: string) => boolean) => {
    await w.holdsOnly(w.ben, { key, may });
    return (await buttons('custom_zorbs', id, w.ben)).some(
      ({ label }) => label === 'Squeeze it in',
    );
  };
  assert.equal(await has('fits-all', all), true);
  for (const [key, without] of [
    ['no-things', 'custom_flims_things_read'],
    ['no-lines', 'custom_zorbs_lines_read'],
    ['no-bookings', 'custom_flims_bookings'],
  ] as const) {
    assert.equal(
      await has(key, (one) => all(one) && !one.includes(without)),
      false,
      key,
    );
    const said = await run(w.ben, (view) =>
      gateway.read(view, pressFit(id), null),
    );
    assert.doesNotMatch(JSON.stringify(said ?? null), /North|South|Quax/u, key);
  }
  // Without the right to other times: read, and refused in words at that.
  await w.holdsOnly(w.ben, {
    key: 'no-times',
    may: (one) => all(one) && one !== SET.permissions.changeInterval,
  });
  const seen = await ask(id, w.ben);
  assert.doesNotMatch(JSON.stringify(seen), /North: \d/u);
  // A second company has none of it.
  assert.deepEqual((await w.rows(MADE_UP, w.ana, w.companyB)).rows, []);
});

test('booked before the company changed its time zone: moved to the very hours that are told', async () => {
  const { id } = await flim('Zone', ['12:00', '13:00'], {
    who: await w.norp('Norp Z'),
  });
  const stop = await zorb('Za', 25, { trip: id, turn: 1, takes: 15 });
  await w.edit('Zorbs', stop, { takes: 90 });
  // From a minute ago on the business has another zone, eleven hours away or so.
  const { rowCount } = await w.admin.query(
    `INSERT INTO platform.business_calendar_versions
       (tenant_id, calendar_id, version, effective_from, time_zone, business_day_boundary)
     SELECT tenant_id, calendar_id, max(version) + 1, clock_timestamp() - interval '1 minute', 'Asia/Tokyo', '00:00'
       FROM platform.business_calendar_versions GROUP BY tenant_id, calendar_id`,
  );
  assert.equal(rowCount, 1);
  const read = await run(w.ana, (view) =>
    gateway.read(view, pressBook(id), {}),
  );
  assert.ok(
    read?.kind === 'review',
    `BATCH-303 a trip booked before cannot be moved: ${JSON.stringify(read)}`,
  );
  const done = await run(w.ana, (view) =>
    gateway.agree(view, pressBook(id), {}, read),
  );
  assert.ok(done?.kind === 'done', JSON.stringify(done));
  // The very hours, as they were told when it was booked.
  assert.deepEqual(await hoursOf(id), {
    norp: '12:00-13:00',
    quax: '12:00-14:00',
  });
});

test('two hundred trips of ten, and one of sixty: how long it takes', async (t) => {
  const id = await w.make('Flims', {
    name: 'Many',
    leaves: at('08:00'),
    base: pinned(0),
  });
  const stop = await zorb('One of many', 10, { trip: id, turn: 777 });
  await w.many(id, stop, 200, 10);
  await w.many(id, stop, 1, 60);
  const u = await zorb('One more', 11);
  const began = performance.now();
  const { places, seen } = await offers(u);
  t.diagnostic(
    `200 trips of 10 and one of 60: ${String(Math.round(performance.now() - began))} ms, ${JSON.stringify(seen.hints)}`,
  );
  assert.equal(places.length, 5);
});
