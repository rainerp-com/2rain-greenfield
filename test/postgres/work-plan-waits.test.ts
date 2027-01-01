// postgres-suite: postgres-879 (estimate 120 s)
/**
 * SHOP-PLAN-3 on PostgreSQL: a workshop and a bakery, both built of Customize
 * members in one release. The workshop's plan counts in days and its work
 * waits for several others; in the bakery time must pass too, and what
 * is baked stands on a trolley, so its plan counts in hours. The plans are read through the real gateway,
 * grants and booking engine and compared with dates written by hand. All work
 * is “not before” a Monday two weeks ahead, whatever the time of the run.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import type { WorkPlanLine } from '../../packages/canonical-model/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { headers, type TimeWorld } from '../helpers/time-clock-world.js';
import { BAKED, PAINTED } from '../helpers/waiting-shop.js';
import {
  workshop,
  H,
  MONDAY,
  day,
  world,
  baked,
  bakery,
  thing,
  twoHoursAgo,
  revisionOf,
  press,
  work,
  plan,
  line,
  start,
  edit,
  without,
  stored,
  changedAt,
  hoursUntil,
  type Made,
} from '../helpers/waiting-world.js';
import {
  local,
  stateOf,
  type Row,
  type Shop,
} from '../helpers/work-plan-shop.js';

/** A frame of three pieces, each on a machine of its own. */
async function frame(
  w: TimeWorld,
  shop: Shop,
  said: 'list' | 'into',
  more: Partial<Made> = {},
) {
  const machine = local(shop.resource);
  const on = await Promise.all(
    [1, 2, 3, 4, 5].map((n) => thing(w, machine, `Machine ${String(n)}`)),
  );
  const pieces: string[] = [];
  const last = { on: on[3]!, hours: '4', ...more };
  const make = async (into?: string) => {
    for (const [n, hours] of ['8', '16', '32'].entries())
      pieces.push(
        await work(w, shop, `Piece ${String(n + 1)}`, {
          on: on[n]!,
          hours,
          ...(into && { into }),
        }),
      );
  };
  if (said === 'list') await make();
  const whole = await work(w, shop, 'Whole', {
    ...last,
    ...(said === 'list' && { pieces }),
  });
  if (said === 'into') await make(whole);
  return { on, pieces, whole };
}

test('it starts after its last piece, said by a list or by the pieces; two trades', async () => {
  const w = await world();
  for (const [shop, said] of [
    [PAINTED.shop, 'list'],
    [PAINTED.shop, 'into'],
    [BAKED.shop, 'list'],
    [BAKED.shop, 'into'],
  ] as const) {
    const { on, pieces, whole } = await frame(w, shop, said);
    const page = await plan(w, shop);
    assert.deepEqual(
      [...pieces, whole]
        .map((one) => line(page, one))
        .map((l) => [l.start, l.end]),
      [
        [day(0), day(0)],
        [day(0), day(1)],
        [day(0), day(3)],
        [day(4), day(4)],
      ],
      `${shop.work} ${said}`,
    );
    assert.deepEqual(line(page, whole).after, {
      recordId: pieces[2],
      label: 'Piece 3',
      end: day(3),
    });
    assert.deepEqual(line(page, whole).waits, { count: 3, other: false });
    // A quote of 40 hours that goes into it: still Friday, and it is said.
    const cover = await work(w, shop, 'Cover', {
      on: on[4]!,
      hours: '40',
      into: whole,
      quoted: true,
    });
    for (const ask of [{}, { withoutQuoted: true }]) {
      const now = line(await plan(w, shop, ask), whole);
      assert.equal(now.start, day(4));
      assert.deepEqual(now.quotes, {
        work: [{ recordId: cover, label: 'Cover' }],
        other: false,
      });
    }
    // Agreed, it holds it: 40 hours end the Friday, so the Monday after.
    await press(w, local(shop.work), 'accept', cover, 1);
    assert.equal(line(await plan(w, shop), whole).start, day(7));
  }
});

test('who may not read the list has the same dates, and only “other work”', async () => {
  const w = await world();
  const { pieces, whole } = await frame(w, PAINTED.shop, 'list');
  const all = await plan(w, PAINTED.shop);
  const page = await without(w, 'custom_job_lines_read', () =>
    plan(w, PAINTED.shop),
  );
  const mine = line(page, whole);
  assert.deepEqual(
    page.lines.map((l) => [l.recordId, l.start, l.end]),
    all.lines.map((l) => [l.recordId, l.start, l.end]),
  );
  assert.deepEqual(mine.after, { recordId: null, label: null, end: null });
  assert.deepEqual(mine.waits, { count: 0, other: true });
  assert.ok(!/Piece/u.test(JSON.stringify(mine)));
  // Nor is what stops it named to them.
  await press(w, 'job', 'give_up', pieces[1]!);
  const [told, hidden] = [
    line(await plan(w, PAINTED.shop), whole),
    await without(w, 'custom_job_lines_read', async () =>
      line(await plan(w, PAINTED.shop), whole),
    ),
  ];
  assert.equal(told.notPlanned, 'waitsOutside');
  assert.deepEqual(told.stoppedBy, {
    work: [{ recordId: pieces[1], label: 'Piece 2' }],
    other: false,
  });
  assert.equal(hidden.notPlanned, 'waitsOutside');
  assert.deepEqual(hidden.stoppedBy, { work: [], other: true });
});

test('done and archived pieces hold nothing; one that is given up stops it and is named', async () => {
  const w = await world();
  const { on, pieces, whole } = await frame(w, PAINTED.shop, 'into');
  await press(w, 'job', 'start', pieces[2]!);
  await press(w, 'job', 'finish', pieces[2]!);
  const page = await plan(w, PAINTED.shop);
  assert.equal(line(page, whole).start, day(2));
  assert.deepEqual(line(page, whole).waits, { count: 2, other: false });
  // Archived: it no longer goes into anything.
  const gone = await w.world.invoke('custom_job_archive', {
    recordId: pieces[1]!,
    expectedRevision: await revisionOf(w, 'job', pieces[1]!),
  });
  assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
  assert.equal(line(await plan(w, PAINTED.shop), whole).start, day(1));
  await press(w, 'job', 'give_up', pieces[0]!);
  const stopped = line(await plan(w, PAINTED.shop), whole);
  assert.equal(stopped.notPlanned, 'waitsOutside');
  assert.deepEqual(stopped.stoppedBy?.work, [
    { recordId: pieces[0], label: 'Piece 1' },
  ]);
  void on;
});

test('the page of the plan says it in words', async () => {
  const w = await world();
  const { whole } = await frame(w, PAINTED.shop, 'list');
  const { surfaceId, body } = workshop.revision;
  const scope = `${body.listQuery.queryId.replace(':query.', ':parameter.')}_legal_entity_scope`;
  const { html } = await w.world.runtime.entry.run(headers('manager'), (view) =>
    renderSurfaceRuntimeWithData(
      view,
      `/?surface=${encodeURIComponent(surfaceId)}&date=${MONDAY}&days=14&${encodeURIComponent(scope)}=${COMPANY}`,
      {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
      } as never,
    ),
  );
  const row = new RegExp(`<tr data-record="${whole}">(.*?)</tr>`, 'su').exec(
    html,
  )![1]!;
  assert.match(row, /Piece 3<\/a> \(ends /u);
  assert.match(row, /The last of 3 it waits for/u);
});

test('time that must pass goes on over nights and days off, and after it is done', async () => {
  const w = await world();
  const { shop } = BAKED;
  const oven = await thing(w, 'oven', 'Oven');
  const other = await thing(w, 'oven', 'Other');
  // Seven hours from Tuesday: it ends at 15:00.
  const glaze = await work(w, shop, 'Glaze', {
    on: oven,
    hours: '7',
    // It stands nowhere afterwards, whatever must pass.
    more: { not_before: day(1), hours_after_it: '16', hours_it_stands: '0' },
  });
  const next = await work(w, shop, 'Next', { on: other, after: glaze });
  assert.equal(start(await plan(w, shop), next), '2 08:00');
  await edit(w, 'batch', glaze, { hours_after_it: '20' });
  assert.equal(start(await plan(w, shop), next), '2 11:00');
  await edit(w, 'batch', glaze, {
    not_before: day(4),
    hours_after_it: '16',
    next_within: '48',
  });
  const page = await plan(w, shop);
  assert.equal(start(page, next), '7 08:00');
  assert.deepEqual(line(page, next).tooLate, [
    { recordId: glaze, label: 'Glaze', within: 48 * H, after: 65 * H },
  ]);

  // Done two hours ago; its time is made to end on Thursday at 09:30.
  await press(w, 'batch', 'start', glaze);
  await press(w, 'batch', 'finish', glaze);
  await twoHoursAgo(w, glaze, '_finish');
  const hours = await hoursUntil(
    w,
    await changedAt(w, glaze, '_finish'),
    day(3) + 'T09:30:00',
  );
  await edit(w, 'batch', glaze, {
    hours_after_it: hours,
    next_within: null,
  });
  // To the hundredth of an hour: within the minute before 09:30, or at it.
  const held = await plan(w, shop);
  assert.match(start(held, next), /^3 09:(29|30)$/u);
  const { after, waits } = line(held, next);
  assert.equal(after!.label, 'Glaze');
  assert.ok(after!.passes!.done);
  assert.equal(after!.passes!.until.day, day(3));
  assert.deepEqual(waits, { count: 1, other: false });
  // A date and time of its own says it instead: exactly then.
  await edit(w, 'batch', glaze, {
    dry_from: {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: day(1) + 'T09:30:00',
    },
    hours_after_it: '49.5',
  });
  assert.equal(start(await plan(w, shop), next), '3 11:00');
  // A second stage that means done, two hours later, does not start it again.
  await edit(w, 'batch', glaze, {
    dry_from: null,
    hours_after_it: hours,
  });
  await press(w, 'batch', 'invoice', glaze);
  assert.equal(start(await plan(w, shop), next), start(held, next));
  // Typed or read in as done, without a move: from its first change.
  const sweet = await work(w, shop, 'Read in', {
    on: oven,
    quoted: true,
    more: {
      hours_after_it: await hoursUntil(
        w,
        Date.now() / 1000,
        day(3) + 'T09:30:00',
      ),
      hours_it_stands: '0',
    },
  });
  const fresh = await work(w, shop, 'Fresh', { on: other, after: sweet });
  const { table, state } = await stored(w, 'batch');
  await w.admin.query(
    `UPDATE north_star_module."${table}" SET "${state}"=$1 WHERE record_id=$2`,
    [stateOf(shop, 'Baked'), sweet],
  );
  assert.match(start(await plan(w, shop), fresh), /^3 09:(29|3\d)$/u);
});

test('nothing is baked that has no place at its end, round the clock', async () => {
  const w = await world();
  const { shop } = BAKED;
  const oven = await thing(w, 'oven', 'Booth');
  const two = await thing(w, 'trolley', 'Two places', { places: '2' });
  const stands = {
    hours: '2',
    on: oven,
    links: { trolley: two },
    more: { hours_it_stands: '24' },
  };
  const three = [];
  for (const name of ['A', 'B', 'C'])
    three.push(await work(w, shop, name, stands));
  const page = await plan(w, shop);
  assert.deepEqual(
    three.map((one) => start(page, one)),
    ['0 08:00', '0 10:00', '1 08:00'],
  );
  assert.equal(line(page, three[2]!).stands!.waited, true);
  const at = (l: WorkPlanLine) => l.stands!.at.map((s) => s.until);
  assert.deepEqual(at(line(page, three[0]!)), [{ day: day(1), at: '10:00' }]);
  const days = page.rows.find((r) => r.recordId === two)!.days;
  assert.deepEqual(
    days.slice(0, 4).map((d) => d.stands?.work.map((x) => x.label)),
    [['A', 'B'], ['A', 'B', 'C'], ['C'], undefined],
  );
  // More places than there are, and as many as it says.
  await edit(w, 'batch', three[0]!, { places_it_takes: '3' });
  await edit(w, 'batch', three[1]!, { places_it_takes: '2' });
  const more = await plan(w, shop);
  assert.equal(line(more, three[0]!).notPlanned, 'tooFewPlaces');
  assert.deepEqual(
    [three[1]!, three[2]!].map((one) => start(more, one)),
    ['0 08:00', '1 08:00'],
  );
  // A place booked from 17:00 to 22:00 is not free from 16:00 on.
  const night = await thing(w, 'trolley', 'By night');
  const other = await work(w, shop, 'Booker', { on: oven });
  const held = await w.world.invoke('custom_batch_trolley_hold', {
    recordId: other,
    expectedRevision: 2,
    arguments: {
      resourceId: night,
      quantity: '1',
      interval: {
        kind: 'time',
        start: `${day(0)}T17:00`,
        end: `${day(0)}T22:00`,
      },
    },
  });
  assert.equal(held.outcome, 'succeeded', JSON.stringify(held));
  const free = await thing(w, 'oven', 'Free oven');
  const late = await work(w, shop, 'Late', {
    on: free,
    hours: '8',
    links: { trolley: night },
    more: { hours_it_stands: '3' },
  });
  assert.equal(start(await plan(w, shop), late), '0 08:15');
  await edit(w, 'batch', late, { hours_it_stands: '1' });
  assert.equal(start(await plan(w, shop), late), '0 08:00');
  // An oven that keeps it 16 hours is not free before Tuesday.
  const keeps = await thing(w, 'oven', 'Keeps');
  const [one, next] = [
    await work(w, shop, 'K1', {
      on: keeps,
      hours: '2',
      more: { hours_it_stays: '16' },
    }),
    await work(w, shop, 'K2', { on: keeps, hours: '2' }),
  ];
  const kept = await plan(w, shop);
  assert.deepEqual(
    [one, next].map((x) => start(kept, x)),
    ['0 08:00', '1 08:00'],
  );
});

test('what is done still stands in its place: also hidden, with its own booking once, and where nobody wrote down which', async () => {
  const w = await world();
  const { shop } = BAKED;
  const until = day(1) + 'T10:30:00';
  const start2 = async (trolley: string | undefined, more: Row = {}) => {
    const oven = await thing(w, 'oven', 'Fresh oven');
    const recordId = await work(w, shop, 'Next', {
      on: oven,
      hours: '2',
      ...(trolley && { links: { trolley } }),
      more: { hours_it_stands: '24', ...more },
    });
    const page = await plan(w, shop);
    const at = start(page, recordId);
    await press(w, 'batch', 'give_up', recordId);
    return { page, at };
  };
  const single = (name: string, more: Row = {}) =>
    thing(w, 'trolley', name, more);
  const oven = await thing(w, 'oven', 'Old oven');
  const trolley = await single('Only one');
  assert.equal((await start2(trolley)).at, '0 08:00');
  const door = await baked(w, 'Door', { on: oven, links: { trolley } }, until);
  // To the hundredth of an hour, rounded down: up to 36 seconds before.
  const held = await start2(trolley);
  assert.match(held.at, /^1 08:(29|30)$/u);
  const told = held.page.standing!.find((s) => s.recordId === door)!;
  assert.equal(told.label, 'Door');
  assert.equal(told.resourceId, trolley);
  assert.equal(told.unknown, undefined);
  // Archived, it is gone.
  const gone = await w.world.invoke('custom_batch_archive', {
    recordId: door,
    expectedRevision: await revisionOf(w, 'batch', door),
  });
  assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
  assert.equal((await start2(trolley)).at, '0 08:00');

  // Of another company: the same dates, no name, no number and no moment.
  const theirs = await single('Shared');
  await baked(
    w,
    'HIDDEN-BATCH',
    { on: oven, company: w.companyB, links: { trolley: theirs } },
    until,
  );
  const hidden = await start2(theirs);
  assert.match(hidden.at, /^1 08:(29|30)$/u);
  assert.ok(!/HIDDEN/u.test(JSON.stringify(hidden.page)));
  assert.deepEqual(
    hidden.page.rows.find((r) => r.recordId === theirs)!.days[0]!.stands,
    { work: [], other: true },
  );

  // The plan had chosen: it takes a clean one, and the page says so.
  const clean = await single('Clean', { clean: true });
  const lost = await baked(w, 'Lost', { on: oven }, until);
  const unknown = await start2(clean);
  assert.match(unknown.at, /^1 08:(29|30)$/u);
  assert.deepEqual(
    unknown.page
      .standing!.filter((s) => s.unknown)
      .map((s) => [s.recordId, s.resourceId]),
    [[lost, clean]],
  );
  // Where nobody is chosen for the next one either, it waits for that place.
  assert.match((await start2(undefined)).at, /^1 08:(29|30)$/u);

  // Its own booking of the place, by night too, is not a second one.
  const booked = await single('Booked', { places: '2' });
  const own = await work(w, shop, 'Own', {
    on: oven,
    links: { trolley: booked },
  });
  const hold = await w.world.invoke('custom_batch_trolley_hold', {
    recordId: own,
    expectedRevision: 2,
    arguments: {
      resourceId: booked,
      quantity: '1',
      interval: {
        kind: 'time',
        start: `${day(0)}T00:00`,
        end: `${day(1)}T10:00`,
      },
    },
  });
  assert.equal(hold.outcome, 'succeeded', JSON.stringify(hold));
  await press(w, 'batch', 'start', own);
  await press(w, 'batch', 'finish', own);
  await edit(w, 'batch', own, {
    hours_it_stands: await hoursUntil(
      w,
      await changedAt(w, own, '_finish'),
      until,
    ),
  });
  assert.equal((await start2(booked)).at, '0 08:00');
  assert.match(
    (await start2(booked, { places_it_takes: '2' })).at,
    /^1 08:(29|30)$/u,
  );
});

test('a bar code typed as hours stops nobody’s plan: over a hundred years are as good as for ever', async () => {
  const w = await world();
  const { shop } = BAKED;
  const code = '5901234123457';
  const oven = await thing(w, 'oven', 'Scanned oven');
  const [ours, theirs, clear] = [
    await thing(w, 'trolley', 'Scanned'),
    await thing(w, 'trolley', 'Scanned by others'),
    await thing(w, 'trolley', 'Not scanned'),
  ];
  const soon = day(1) + 'T10:30:00';
  const door = await baked(
    w,
    'Scanned door',
    { on: oven, links: { trolley: ours } },
    soon,
  );
  await edit(w, 'batch', door, { hours_it_stands: code });
  // Of another company, whose records nobody here can see or mend.
  const other = await baked(
    w,
    'HIDDEN-SCAN',
    { on: oven, company: w.companyB, links: { trolley: theirs } },
    soon,
  );
  const { table, field } = await stored(w, 'batch');
  const typed = (value: string) =>
    w.admin.query(
      `UPDATE north_star_module."${table}" SET "${field('hours_it_stands')}"=$1 WHERE record_id=$2`,
      [value, other],
    );
  await typed(code);
  const next = async (trolley: string) =>
    work(w, shop, 'Beside it', {
      on: await thing(w, 'oven', 'Another oven'),
      links: { trolley },
      more: { hours_it_stands: '24' },
    });
  const three = [await next(ours), await next(theirs), await next(clear)];
  const page = await plan(w, shop);
  assert.equal(page.noPlan, null);
  assert.deepEqual(
    three.slice(0, 2).map((x) => line(page, x).notPlanned),
    ['placeNever', 'placeNever'],
  );
  assert.equal(start(page, three[2]!), '0 08:00');
  const told = page.standing!.find((s) => s.recordId === door)!;
  assert.match(told.until.day, /^21\d\d-\d\d-\d\d$/u);
  assert.match(told.until.at, /^\d\d:\d\d$/u);
  assert.ok(!/HIDDEN/u.test(JSON.stringify(page)));
  // The same for the time that must pass, and less than nothing is none.
  await edit(w, 'batch', door, { hours_it_stands: '-5' });
  await typed('-5');
  await edit(w, 'batch', three[2]!, { hours_after_it: code });
  const behind = await work(w, shop, 'Behind', { on: oven, after: three[2]! });
  const again = await plan(w, shop);
  assert.equal(again.noPlan, null);
  assert.deepEqual(
    three.map((x) => start(again, x)),
    ['0 08:00', '0 08:00', '0 08:00'],
  );
  assert.ok(line(again, behind).notPlanned);
});

test('in the real sign-in each part stays closed by its own word, alone and inside a set', async () => {
  const w = await world();
  const closed = async (member: Row) =>
    (
      await w.admin.query<{ alone: boolean; inSet: boolean }>(
        `SELECT north_star_internal.staff_member_closed_part($3::jsonb) AS alone,
                north_star_internal.staff_part_waits($1, $2, jsonb_build_object('kind','changeSet','patches',jsonb_build_array($3::jsonb))) AS "inSet"`,
        [w.tenant, w.environment, JSON.stringify(member)],
      )
    ).rows[0]!;
  const source = bakery.revision.body.sources[0] as unknown as Row;
  const parts = ['afterRows', 'intoRelationId', 'passing', 'stands'];
  const only = (part: string | null) => ({
    kind: 'addWorkPlan',
    body: {
      sources: [
        Object.fromEntries(
          Object.entries(source).filter(
            ([key]) => key !== 'also' && (key === part || !parts.includes(key)),
          ),
        ),
      ],
    },
  });
  for (const part of parts) {
    assert.ok(part in source, part);
    assert.deepEqual(await closed(only(part)), { alone: true, inSet: true });
  }
  // A place that is needed only afterwards stands in the list of the others.
  assert.deepEqual(
    await closed({
      kind: 'addWorkPlan',
      body: { sources: [{ also: source.also }] },
    }),
    { alone: true, inSet: true },
  );
  assert.deepEqual(await closed(only(null)), { alone: false, inSet: false });
});
