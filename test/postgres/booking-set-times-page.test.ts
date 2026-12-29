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
  draftBookingSet,
} from '../../packages/customization/src/index.js';
import {
  applied,
  setFixture,
  TECH_SLOT,
  TRUCK_SLOT,
} from '../helpers/booking-set-fixture.js';
import { setDay, withSetDispatch } from '../helpers/booking-set-dispatch.js';
import { DELIVERY, NS, TRUCK } from '../helpers/resource-rows-fixture.js';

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
      // A link that names nothing: said in words, and nothing is held.
      const none = await d.post('Nameless', { bookingSet: hold, day: setDay });
      assert.equal(none.status, 200);
      const refused = await d.approve('Nameless', {
        bookingSet: hold,
        day: setDay,
        resource0: d.units['T-14']!,
        resource1: d.units['Bea']!,
        ...hours('13:00', '14:00', 0),
        ...hours('13:00', '14:00', 1),
      });
      assert.match(refused.html, /does not say yet what to book/u);
      assert.equal((await d.groups('Nameless')).size, 0);
    },
  );
});
