// postgres-suite: postgres-421 (estimate 158 s)
/**
 * ROUTES-3B on PostgreSQL: all that a record books together moves together,
 * each to its own time, or nothing does; and a role books what a link names,
 * or is left out while that link is empty. The record types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
import { datesFollow, onlyWhile, SET } from '../helpers/place-plan-bookings.js';
import { moment, pinned } from '../helpers/place-plan-world.js';
import { MADE_UP, names } from '../helpers/place-plan-fixture.js';

let w: SetTimesWorld;
let [q1, q2, d1, n1, n2] = [] as unknown as [
  string,
  string,
  string,
  string,
  string,
];
before(async () => {
  w = await setTimesWorld(
    'booking-set-times',
    datesFollow(QUAX),
    datesFollow(DRELL),
    // Once it is out, nothing of it is moved any more.
    onlyWhile(NORP, 'Planned'),
  );
  [q1, q2, d1, n1, n2] = [
    await w.quax('Quax 1'),
    await w.quax('Quax 2'),
    await w.quax('Drell 1'),
    await w.norp('Norp 1'),
    await w.norp('Norp 2'),
  ];
});
const state = async (trip: string) =>
  (await w.booked(trip)).map(
    ({ slotId, state: at, hours, revision }) =>
      `${slotId.split('_').at(-1)!} ${at} ${hours} r${String(revision)}`,
  );
const early: Hours = ['06:00', '07:00'];

test('left out exactly while its link is empty', async () => {
  const trip = await w.flim('Alone', { quax: q1 });
  await w.hold(trip, { [QUAX]: [q1, early], [NORP]: [n1, early] });
  assert.deepEqual(await state(trip), [
    'norp hold 06:00-07:00 r1',
    'quax hold 06:00-07:00 r1',
  ]);
  // What was held is confirmed and cancelled as it was held.
  await w.change(trip, 'confirm');
  await w.change(trip, 'cancel');
  assert.deepEqual(await w.live(trip), []);

  const both = await w.flim('Both', { quax: q1, drell: d1 });
  const hold = (all: Parameters<typeof w.hold>[1], id = both) =>
    w.refused(w.hold(id, all));
  const [quax, norp] = [
    [q1, early],
    [n1, early],
  ] as const;
  // The link names one, and it is left out.
  assert.equal(
    await hold({ [QUAX]: quax, [NORP]: norp }),
    'booking.setLinkDiffers',
  );
  // Another one than the link names.
  assert.equal(
    await hold({ [QUAX]: quax, [DRELL]: [q2, early], [NORP]: norp }),
    'booking.setLinkDiffers',
  );
  // A role that has to be there is not.
  assert.equal(
    await hold({ [QUAX]: quax, [DRELL]: [d1, early] }),
    'booking.incompleteSlotSet',
  );
  // One that is booked although its link is empty, and one that nobody named.
  const empty = await w.flim('Empty', { quax: q1 });
  assert.equal(
    await hold({ [QUAX]: quax, [DRELL]: [d1, early], [NORP]: norp }, empty),
    'booking.setLinkDiffers',
  );
  const none = await w.flim('None', {});
  assert.equal(
    await hold({ [QUAX]: quax, [NORP]: norp }, none),
    'booking.setLinkEmpty',
  );
  for (const id of [both, empty, none])
    assert.deepEqual(await w.booked(id), []);
});

let trip: string;
test('nobody has the new right until it is given', async () => {
  trip = await w.flim('North', { quax: q1, drell: d1 });
  await w.hold(trip, {
    [QUAX]: [q1, ['08:00', '10:00']],
    [DRELL]: [d1, ['08:00', '10:00']],
    [NORP]: [n1, ['07:00', '11:00']],
  });
  await w.change(trip, 'confirm');
  const before = await state(trip);
  const asked = (who = w.ben) =>
    w.refused(
      w.change(trip, 'changeInterval', {
        times: { all: ['09:00', '12:00'] },
        more: { ownerDates: true },
        who,
      }),
    );
  const all = (id: string) =>
    id.includes('custom_') ||
    id.includes('northstar.runtime:') ||
    id.includes('legal_entity');
  // The new act has a right that is given by name; without it, no change.
  const own = SET.permissions.changeInterval!;
  await w.holdsOnly(w.ben, {
    key: 'no-times',
    may: (id) => all(id) && id !== own,
  });
  assert.match(await asked(), /current policy denied/u);
  // Each role's own right is asked as well.
  const { rows } = await w.admin.query<{ id: string }>(
    `SELECT DISTINCT p->>'permissionId' AS id
       FROM platform.active_release_pointers a,
            jsonb_array_elements(north_star_internal.booking_projection(a.tenant_id,a.environment_id,a.release_id,'operationCatalogPayload')->'operations') p
      WHERE p->>'operationId' = $1`,
    [memberOp(NORP, 'changeInterval')],
  );
  assert.equal(rows.length, 1);
  await w.holdsOnly(w.ben, {
    key: 'no-role',
    may: (id) => all(id) && id !== rows[0]!.id,
  });
  assert.equal(await asked(), 'booking.endpointUnavailable');
  // With all of them it is only the time that is not free.
  const busy = await w.flim('Busy', { quax: q2 });
  await w.hold(busy, {
    [QUAX]: [q2, ['11:30', '13:00']],
    [NORP]: [n1, ['11:30', '13:00']],
  });
  await w.holdsOnly(w.ben, { key: 'mover', may: all });
  assert.equal(await asked(), 'booking.noLongerAvailable');
  await w.change(busy, 'cancel');
  assert.deepEqual(await state(trip), before);
});

test('all of them move, each to its own time, and the dates of the record once', async () => {
  const key = randomUUID();
  const read = await w.live(trip);
  const move = () =>
    w.change(trip, 'changeInterval', {
      times: {
        [QUAX]: ['09:00', '12:00'],
        [DRELL]: ['09:00', '12:00'],
        [NORP]: ['08:30', '13:00'],
      },
      more: { ownerDates: true },
      key,
      members: read,
    });
  const at = await w.revision(trip);
  await move();
  const moved = [
    'drell confirmed 09:00-12:00 r3',
    'norp confirmed 08:30-13:00 r3',
    'quax confirmed 09:00-12:00 r3',
  ];
  assert.deepEqual(await state(trip), moved);
  // The two dates of the trip follow the two roles that say so: one edit.
  assert.equal(await w.revision(trip), at + 1);
  const { values } = (await w.get(w.ana, 'custom_flims', trip))!;
  const n = names(MADE_UP);
  const civil = (value: unknown) => (value as { civil: string }).civil;
  assert.deepEqual(
    [n.trip('Leaves'), n.trip('Home by')].map((id) =>
      civil(values[id]).slice(11, 16),
    ),
    ['09:00', '12:00'],
  );
  // One receipt, and what stood before is kept.
  const { rows } = await w.admin.query<{ receipts: number; before: string }>(
    `SELECT count(DISTINCT h.receipt_id)::int AS receipts, string_agg(DISTINCT h.before_fact->>'revision', ',') AS before
       FROM platform.booking_history h WHERE h.booking_id = ANY($1) AND h.revision = 3`,
    [read.map(({ bookingId }) => bookingId)],
  );
  assert.deepEqual(rows[0], { receipts: 1, before: '2' });
});

test('roles that stand by one date of the record get one time', async () => {
  const before = await state(trip);
  assert.equal(
    await w.refused(
      w.change(trip, 'changeInterval', {
        times: {
          [QUAX]: ['10:00', '12:00'],
          [DRELL]: ['09:00', '12:00'],
          [NORP]: ['08:30', '13:00'],
        },
        more: { ownerDates: true },
      }),
    ),
    'booking.datesShared',
  );
  // Nor without saying what happens to the dates.
  assert.equal(
    await w.refused(
      w.change(trip, 'changeInterval', { times: { all: ['10:00', '12:00'] } }),
    ),
    'booking.datesReviewRequired',
  );
  assert.deepEqual(await state(trip), before);
});

test('one of them is taken: nothing moves', async () => {
  const other = await w.flim('Other', { quax: q2 });
  await w.hold(other, {
    [QUAX]: [q2, ['14:00', '16:00']],
    [NORP]: [n1, ['14:00', '16:00']],
  });
  const before = await state(trip);
  assert.equal(
    await w.refused(
      w.change(trip, 'changeInterval', {
        times: {
          [QUAX]: ['09:00', '15:00'],
          [DRELL]: ['09:00', '15:00'],
          [NORP]: ['08:30', '15:00'],
        },
        more: { ownerDates: true },
      }),
    ),
    'booking.noLongerAvailable',
  );
  assert.deepEqual(await state(trip), before);
  await w.change(other, 'cancel');
});

test('two people at one moment: one of them, never both', async () => {
  const [a, b] = [
    await w.flim('A', { quax: q2 }),
    await w.flim('B', { quax: q2 }),
  ];
  const at = async (id: string, hours: Hours, who: string) =>
    w.hold(id, { [QUAX]: [q2, hours], [NORP]: [who, hours] });
  await at(a, ['15:00', '16:00'], n1);
  await at(b, ['18:00', '19:00'], n2);
  // Both want 16:30 to 17:30, each from its own side.
  const move = (id: string, hours: Hours) =>
    w.refused(
      w.change(id, 'changeInterval', {
        times: { all: hours },
        more: { ownerDates: true },
      }),
    );
  const said = await Promise.all([
    move(a, ['15:00', '17:30']),
    move(b, ['16:30', '19:00']),
  ]);
  assert.deepEqual([...said].sort(), [
    'booking.noLongerAvailable',
    'succeeded',
  ]);
  const hours = [...(await w.live(a)), ...(await w.live(b))].map(
    (one) => one.hours,
  );
  assert.deepEqual(
    [...new Set(hours)].sort(),
    said[0] === 'succeeded'
      ? ['15:00-17:30', '18:00-19:00']
      : ['15:00-16:00', '16:30-19:00'],
  );
  for (const id of [a, b]) await w.change(id, 'cancel');
});

test('one thing in two roles, one after the other, moves as well', async () => {
  // Here no date of the record follows a booking.
  const own = await setTimesWorld('booking-set-twice');
  const [one, who] = [await own.quax('One'), await own.norp('Who')];
  const twice = await own.flim('Twice', { quax: one, drell: one });
  await own.hold(twice, {
    [QUAX]: [one, ['08:00', '09:00']],
    [DRELL]: [one, ['09:00', '10:00']],
    [NORP]: [who, ['08:00', '10:00']],
  });
  const move = async (quax: Hours, drell: Hours) => {
    const said = await own.refused(
      own.change(twice, 'changeInterval', {
        times: { [QUAX]: quax, [DRELL]: drell, [NORP]: [quax[0], drell[1]] },
      }),
    );
    return [said, ...(await own.live(twice)).map(({ hours }) => hours)];
  };
  // Later, where the first takes the time that the second leaves; and back.
  assert.deepEqual(await move(['09:00', '10:00'], ['10:00', '11:00']), [
    'succeeded',
    '10:00-11:00',
    '09:00-11:00',
    '09:00-10:00',
  ]);
  assert.deepEqual(await move(['07:30', '09:15'], ['09:15', '10:30']), [
    'succeeded',
    '09:15-10:30',
    '07:30-10:30',
    '07:30-09:15',
  ]);
  // One over the other is still refused, and nothing moves.
  assert.deepEqual(await move(['08:00', '09:30'], ['09:15', '10:30']), [
    'booking.noLongerAvailable',
    '09:15-10:30',
    '07:30-10:30',
    '07:30-09:15',
  ]);
});

test('what the link names now is another one: no change and no yes, only Cancel', async () => {
  const swapped = await w.flim('Swapped', { quax: q2 });
  await w.hold(swapped, {
    [QUAX]: [q2, ['08:00', '09:00']],
    [NORP]: [n2, ['08:00', '09:00']],
  });
  await w.linkTo(swapped, q2, q1);
  const before = await state(swapped);
  const move = () =>
    w.refused(
      w.change(swapped, 'changeInterval', {
        times: { all: ['08:30', '09:30'] },
        more: { ownerDates: true },
      }),
    );
  assert.equal(await move(), 'booking.setLinkDiffers');
  assert.equal(
    await w.refused(w.change(swapped, 'confirm')),
    'booking.setLinkDiffers',
  );
  assert.deepEqual(await state(swapped), before);
  await w.change(swapped, 'cancel');
  assert.deepEqual(await w.live(swapped), []);
});

test('the company says in which stage; and a second company has none of it', async () => {
  const out = await w.flim('Out', { quax: q2 });
  await w.edit(MADE_UP.trip, out, {
    leaves: moment(`${w.dayOf}T08:00`),
    base: pinned(0),
  });
  await w.hold(out, {
    [QUAX]: [q2, ['08:00', '09:00']],
    [NORP]: [n2, ['08:00', '09:00']],
  });
  const move = (more = {}) =>
    w.refused(
      w.change(out, 'changeInterval', {
        times: { all: ['09:00', '10:00'] },
        more: { ownerDates: true, ...more },
      }),
    );
  const before = await state(out);
  // Asked for another company, it is not there.
  assert.notEqual(await move({ companyId: w.companyB }), 'succeeded');
  await w.act(w.ana, 'custom_flims', 'action_flum', out);
  assert.equal(await move(), 'booking.ownerStateNotAllowed');
  assert.deepEqual(await state(out), before);
  await w.act(w.ana, 'custom_flims', 'action_back_again', out);
  assert.equal(await move(), 'succeeded');
});
