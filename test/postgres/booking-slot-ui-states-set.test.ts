// postgres-suite: postgres-93 (estimate 200 s)
/**
 * BOOKING-SLOT-UI slice 3 (docs/design-notes/BOOKING-SLOT-UI.md §3.6.3, S8):
 * an exact set cannot bypass a member role's state limit; booking_apply_kit
 * checks each member's own precondition at its own owner row. Split from
 * booking-slot-ui-states (shard 92) for the shard time budget. Control:
 * test/evidence/BOOKING-SLOT-UI-3.expected-red.json booking-state-limit-kit-members.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applied, lifecycle } from '../helpers/booking-states-fixture.js';
import {
  TECH_SLOT,
  TRUCK_SLOT,
  declare,
  setFixture,
} from '../helpers/booking-set-fixture.js';
import { setDay, withSetDispatch } from '../helpers/booking-set-dispatch.js';
import { DELIVERY, readBase } from '../helpers/resource-rows-fixture.js';
import {
  bookingSetIds,
  bookingStatesTargets,
  draftBookingStates,
  draftResourceRowsRevision,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

const SET_DAY_HOURS = (from: string, to: string) => ({
  start0: `${setDay}T${from}`,
  end0: `${setDay}T${to}`,
  start1: `${setDay}T${from}`,
  end1: `${setDay}T${to}`,
});
const deliveryLifecycle = {
  ...(lifecycle as unknown as Record<string, unknown>),
  entity: DELIVERY,
} as unknown as CustomizationPatch;

test('set hold of a Quote work order is refused; at Contract the set holds', async () => {
  const f = setFixture();
  const roles = [...f.chain, deliveryLifecycle];
  const typed = applied(readBase(), roles);
  const [limit] = draftBookingStates(bookingStatesTargets(typed), {
    kind: 'limitBookingStates',
    bookingStates: {
      action: 'limit',
      slotId: TRUCK_SLOT,
      states: ['Contract'],
    },
  });
  const limited = [...roles, limit!];
  const calendar = draftResourceRowsRevision(applied(readBase(), limited), {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Dispatch day',
    entity: DELIVERY,
  });
  const viewed = [...limited, calendar];
  const crew = declare(applied(readBase(), viewed), [TRUCK_SLOT, TECH_SLOT]);
  const ids = bookingSetIds(DELIVERY, 'crew');
  await withSetDispatch(
    [...viewed, crew],
    [
      ['custom_truck', 'T-12'],
      ['custom_technician', 'Bea'],
    ],
    ['D-40'],
    async (d) => {
      const fields = {
        bookingSet: ids.operationIds.hold,
        day: setDay,
        resource0: d.units['T-12']!,
        resource1: d.units['Bea']!,
        ...SET_DAY_HOURS('08:00', '11:00'),
      };
      const owner = d.owners['D-40']!;
      const refused = await d.approve('D-40', fields);
      assert.equal(
        (await d.groups('D-40')).size,
        0,
        'a set held a Quote work order',
      );
      assert.doesNotMatch(refused.html, /Hold Delivery crew: done/u);
      // The writer's refusal is booking.ownerStateNotAllowed, said in plain
      // words naming the limited member and the states its own precondition
      // allows (the set root's precondition is true).
      assert.match(
        refused.html,
        /<p role="alert" data-booking-refusal="booking\.ownerStateNotAllowed">Truck can be booked only while this Delivery work order is Contract\.<\/p>/u,
        refused.html.slice(-1600),
      );
      for (const verb of ['accept', 'sign'])
        await d.world.invoke(`custom_delivery_work_order_action_${verb}`, {
          recordId: owner,
          expectedRevision: (
            await d.world.read('custom_delivery_work_order', owner)
          ).revision,
        });
      const held = await d.approve('D-40', fields);
      assert.equal(held.status, 200, held.html.slice(-1600));
      assert.deepEqual(
        [...(await d.groups('D-40')).values()],
        [['hold', 'hold']],
      );
    },
  );
});
