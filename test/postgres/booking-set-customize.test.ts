// postgres-suite: postgres-241 (estimate 132 s)
/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §2, §5, §6): a booking set built only
 * by Customize members, served through the merged X17-S3 writer and the
 * owner's record page; the 20-position retire and block journeys are in
 * booking-set-customize-retire (shard 72). Control H6 is in
 * test/evidence/X17-S4B1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingSetIds } from '../../packages/customization/src/index.js';
import {
  HELPER_SLOT,
  addRoles,
  setFixture,
} from '../helpers/booking-set-fixture.js';
import { setDay, withSetDispatch } from '../helpers/booking-set-dispatch.js';
import { DELIVERY, NS } from '../helpers/resource-rows-fixture.js';

const ids = bookingSetIds(DELIVERY, 'crew');
const BOOKINGS = `${NS}:permission.custom_delivery_work_order_bookings`;
const UNITS = [
  ['custom_truck', 'T-12'],
  ['custom_truck', 'T-14'],
  ['custom_technician', 'Bea'],
  ['custom_technician', 'Ivo'],
] as const;
const hours = (from: string, to: string, n: number) =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      ['start' + String(i), setDay + 'T' + from],
      ['end' + String(i), setDay + 'T' + to],
    ]).flat(),
  );
const live = (states: readonly string[] | undefined) =>
  !!states?.length && states.every((s) => s === 'hold' || s === 'confirmed');

test('rollback past the set keeps the confirmed group occupied; re-activation offers Cancel on the same group', async () => {
  const f = setFixture();
  const viewed = [...f.chain, f.calendar];
  await withSetDispatch(viewed, UNITS, ['D-32', 'D-33'], async (d) => {
    assert.ok(
      !(await d.page('D-32')).includes(d.button(ids.operationIds.hold)),
    );
    const setPatch = await d.publish(f.crew);
    assert.ok(
      (await d.page('D-32')).includes(d.button(ids.operationIds.hold)),
      'the published set offers Hold Delivery crew',
    );
    const held = await d.approve('D-32', {
      bookingSet: ids.operationIds.hold,
      day: setDay,
      resource0: d.units['T-12']!,
      resource1: d.units['Bea']!,
      ...hours('08:00', '11:00', 2),
    });
    assert.equal(held.status, 200, held.html.slice(-1600));
    const [groupId, states] = [...(await d.groups('D-32'))][0]!;
    assert.deepEqual(states, ['hold', 'hold']);
    const confirmed = await d.approve('D-32', {
      bookingSet: ids.operationIds.confirm,
      groupId: groupId!,
      day: setDay,
    });
    assert.equal(confirmed.status, 200, confirmed.html.slice(-1600));
    assert.deepEqual((await d.groups('D-32')).get(groupId!), [
      'confirmed',
      'confirmed',
    ]);
    // Roll back past the set: the page says before the press that nobody can call
    // it off meanwhile; the group stays occupied, no set button shows.
    assert.deepEqual((await d.service.status()).rollbackLeaves, [
      '1 booking of “Delivery crew” is still to come and cannot be called off until the newer version is live again.',
    ]);
    assert.equal((await d.service.rollback()).status, 'rolledBack');
    assert.deepEqual((await d.groups('D-32')).get(groupId!), [
      'confirmed',
      'confirmed',
    ]);
    const without = await d.page('D-32');
    for (const verb of ['hold', 'confirm', 'cancel'] as const)
      assert.ok(!without.includes(d.button(ids.operationIds[verb])));
    // Re-activating offers Cancel on the same group (same set ID and pin).
    await d.service.approve(setPatch);
    const again = await d.service.activate(setPatch);
    assert.equal(again.status, 'activated', JSON.stringify(again));
    const back = await d.page('D-32');
    assert.ok(
      back.includes(
        `<input type="hidden" name="groupId" value="${groupId!}"><button name="bookingSet" value="${ids.operationIds.cancel}">`,
      ),
      're-activation must offer Cancel Delivery crew on the confirmed group',
    );
    const cancelled = await d.approve('D-32', {
      bookingSet: ids.operationIds.cancel,
      groupId: groupId!,
      day: setDay,
    });
    assert.equal(cancelled.status, 200, cancelled.html.slice(-1600));
    assert.ok(!live((await d.groups('D-32')).get(groupId!)));
    // Amendment 6: without See Delivery work order bookings no set button
    // shows, Hold included (the Task could not read the groups).
    assert.ok((await d.page('D-33')).includes(d.button(ids.operationIds.hold)));
    const revoked = await d.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
      [BOOKINGS],
    );
    assert.ok(revoked.rowCount);
    assert.ok(
      !(await d.page('D-33')).includes(d.button(ids.operationIds.hold)),
      'Hold Delivery crew is offered without See Delivery work order bookings',
    );
  });
});

test('held group stays cancellable after a set revision adds a role', async () => {
  const f = setFixture();
  await withSetDispatch(
    [...f.chain, f.calendar, f.crew],
    UNITS,
    ['D-33'],
    async (d) => {
      const held = await d.approve('D-33', {
        bookingSet: ids.operationIds.hold,
        day: setDay,
        resource0: d.units['T-14']!,
        resource1: d.units['Ivo']!,
        ...hours('13:00', '15:00', 2),
      });
      assert.equal(held.status, 200, held.html.slice(-1600));
      const [groupId, states] = [...(await d.groups('D-33'))][0]!;
      assert.deepEqual(states, ['hold', 'hold']);
      await d.publish(addRoles(f.published, [HELPER_SLOT]));
      const open = await d.post('D-33', {
        bookingSet: ids.operationIds.hold,
        day: setDay,
      });
      assert.equal(
        (open.html.match(/<fieldset>/gu) ?? []).length,
        3,
        'Hold Delivery crew now asks for Truck, Technician and Helper',
      );
      const cancelled = await d.approve('D-33', {
        bookingSet: ids.operationIds.cancel,
        groupId: groupId!,
        day: setDay,
      });
      assert.equal(cancelled.status, 200, cancelled.html.slice(-1600));
      assert.ok(
        !live((await d.groups('D-33')).get(groupId!)),
        'the group held before the revision was not released',
      );
    },
  );
});
