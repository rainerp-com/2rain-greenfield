// postgres-suite: postgres-857 (estimate 120 s)
/**
 * ROUTES-3B on PostgreSQL, by the record's own page: what a link names is held
 * without choosing it, and the times of all that is booked are changed at once,
 * read and approved by a person.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bookingSetIds,
  customizationTargets,
  draftBookingSet,
  draftResourceBlock,
} from '../../packages/customization/src/index.js';
import {
  applied,
  setFixture,
  TECH_SLOT,
  TRUCK_SLOT,
} from '../helpers/booking-set-fixture.js';
import { setDay, withSetDispatch } from '../helpers/booking-set-dispatch.js';
import {
  DELIVERY,
  NS,
  TECHNICIAN,
  TRUCK,
} from '../helpers/resource-rows-fixture.js';

const ids = bookingSetIds(DELIVERY, 'crew', true);
const TYPE = 'custom_delivery_work_order';
const LINK = `${NS}:relation.${TYPE}_goes_with`;
const chain = () => {
  const f = setFixture();
  const before = [
    ...f.chain,
    f.calendar,
    f.crew,
    {
      kind: 'addLink',
      entity: DELIVERY,
      label: 'Goes with',
      target: TRUCK,
      required: false,
    },
  ] as Parameters<typeof applied>[0][number][];
  for (const act of [
    { action: 'changeTimes', allowed: true },
    {
      action: 'followLink',
      slotId: TRUCK_SLOT,
      relationId: LINK,
      mayBeEmpty: false,
    },
  ])
    before.push(
      draftBookingSet(applied(before), {
        kind: 'declareBookingSet',
        bookingSet: { ...act, setId: ids.setId },
      }) as never,
    );
  return before;
};

test('held by its link, and moved from the page', async () => {
  await withSetDispatch(
    chain() as never,
    [
      ['custom_truck', 'T-12'],
      ['custom_truck', 'T-14'],
      ['custom_technician', 'Bea'],
    ],
    ['Nameless'],
    async (d) => {
      const { recordId } = await d.world.create(
        TYPE,
        { name: 'D-40' },
        { goes_with: d.units['T-12']! },
      );
      d.owners['D-40'] = recordId;
      const { hold, changeInterval } = ids.operationIds;
      const open = await d.post('D-40', { bookingSet: hold, day: setDay });
      // Nothing to choose for the truck: only the one that the link names.
      assert.ok(open.html.includes(d.units['T-12']!));
      assert.ok(!open.html.includes(d.units['T-14']!), open.html.slice(-1500));
      const hours = (from: string, to: string, at: number) => ({
        [`start${String(at)}`]: `${setDay}T${from}`,
        [`end${String(at)}`]: `${setDay}T${to}`,
      });
      const held = await d.approve('D-40', {
        bookingSet: hold,
        day: setDay,
        resource0: d.units['T-12']!,
        resource1: d.units['Bea']!,
        ...hours('08:00', '10:00', 0),
        ...hours('08:00', '10:00', 1),
      });
      assert.equal(held.status, 200, held.html.slice(-1600));
      const [groupId] = [...(await d.groups('D-40')).keys()];
      assert.ok(groupId, held.html.slice(-1600));
      const asked = {
        bookingSet: changeInterval!,
        groupId,
        day: setDay,
      };
      // The page says what stands now, to be changed.
      assert.ok((await d.page('D-40')).includes(d.button(changeInterval!)));
      const now = await d.post('D-40', asked);
      assert.ok(
        now.html.includes(`value="${setDay}T08:00"`),
        now.html.slice(-1600),
      );
      const moved = await d.approve('D-40', {
        ...asked,
        ...hours('09:00', '12:00', 0),
        ...hours('09:30', '11:00', 1),
      });
      assert.equal(moved.status, 200, moved.html.slice(-1600));
      assert.ok(moved.html.includes('booked for the new times'));
      const { rows } = await d.admin.query<{ slot: string; hours: string }>(
        `SELECT slot_id AS slot, to_char(lower(agreed_interval),'HH24:MI') || '-' || to_char(upper(agreed_interval),'HH24:MI') AS hours
           FROM platform.booking_commitments WHERE group_id = $1 ORDER BY slot_id`,
        [groupId],
      );
      assert.deepEqual(
        Object.fromEntries(rows.map((one) => [one.slot, one.hours])),
        { [TRUCK_SLOT]: '09:00-12:00', [TECH_SLOT]: '09:30-11:00' },
      );
      // A link that names nothing: said when the page opens, with nothing to
      // fill in; and sent all the same, nothing is held.
      const nameless = {
        bookingSet: hold,
        day: setDay,
        resource0: d.units['T-14']!,
        resource1: d.units['Bea']!,
        ...hours('13:00', '14:00', 0),
        ...hours('13:00', '14:00', 1),
      };
      for (const none of [
        await d.post('Nameless', { bookingSet: hold, day: setDay }),
        await d.post('Nameless', { ...nameless, review: 'yes' }),
      ]) {
        assert.equal(none.status, 200);
        assert.match(
          none.html,
          /does not say yet what to book for Truck\. Fill that in/u,
        );
        assert.ok(!none.html.includes('name="start0"'));
      }
      assert.equal((await d.groups('Nameless')).size, 0);
    },
  );
});

test('working hours published after the hold: still confirmed, and still moved', async () => {
  const built = chain();
  await withSetDispatch(
    built as never,
    [
      ['custom_truck', 'T-12'],
      ['custom_technician', 'Bea'],
    ],
    [],
    async (d) => {
      const { hold, confirm, changeInterval } = ids.operationIds;
      const all = (from: string, to: string) =>
        Object.fromEntries(
          [0, 1].flatMap((at) => [
            [`start${String(at)}`, `${setDay}T${from}`],
            [`end${String(at)}`, `${setDay}T${to}`],
          ]),
        );
      const groupOf = async (name: string) =>
        [...(await d.groups(name)).keys()][0]!;
      const act = async (name: string, bookingSet: string, times = {}) =>
        (
          await d.approve(name, {
            bookingSet,
            groupId: await groupOf(name),
            day: setDay,
            ...times,
          })
        ).html;
      const states = async (name: string) =>
        (await d.groups(name)).get(await groupOf(name));
      const hoursOf = async (name: string) =>
        (
          await d.admin.query<{ hours: string }>(
            `SELECT DISTINCT to_char(lower(agreed_interval),'HH24:MI') || '-' || to_char(upper(agreed_interval),'HH24:MI') AS hours
               FROM platform.booking_commitments WHERE group_id = $1`,
            [await groupOf(name)],
          )
        ).rows.map(({ hours }) => hours);
      const book = async (name: string, from: string, to: string) => {
        const { recordId } = await d.world.create(
          TYPE,
          { name },
          { goes_with: d.units['T-12']! },
        );
        d.owners[name] = recordId;
        const held = await d.approve(name, {
          bookingSet: hold,
          day: setDay,
          resource0: d.units['T-12']!,
          resource1: d.units['Bea']!,
          ...all(from, to),
        });
        assert.deepEqual(await states(name), ['hold', 'hold'], held.html);
      };
      // Who goes along works from this hour to that one, every day.
      const works = (from: string, to: string) =>
        d.publish(
          draftResourceBlock(
            customizationTargets(applied(built) as never).bookingRules!,
            {
              kind: 'declareResourceBlock',
              resourceBlock: {
                action: 'declare',
                resourceEntity: TECHNICIAN,
                plan: {
                  calendar: { days: [1, 2, 3, 4, 5, 6, 7], from, to },
                },
              },
            },
          ),
        );
      await book('Held', '08:00', '09:00');
      await book('Booked', '10:00', '11:00');
      await act('Booked', confirm!);
      await works('07:00', '18:00');
      // What was held before is confirmed, and what was booked is moved.
      const confirmed = await act('Held', confirm!);
      assert.deepEqual(
        await states('Held'),
        ['confirmed', 'confirmed'],
        confirmed.slice(-1600),
      );
      const moved = await act('Booked', changeInterval!, all('15:00', '17:00'));
      assert.deepEqual(
        await hoursOf('Booked'),
        ['15:00-17:00'],
        moved.slice(-1600),
      );
      // The new hours count: outside them it is refused, and nothing moves.
      const late = await act('Booked', changeInterval!, all('17:00', '19:00'));
      assert.match(late, /role="alert"/u);
      assert.deepEqual(await hoursOf('Booked'), ['15:00-17:00']);
    },
  );
});
