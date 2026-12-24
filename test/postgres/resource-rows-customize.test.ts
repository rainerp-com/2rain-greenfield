// postgres-suite: postgres-302 (estimate 106 s)
/**
 * X17-S4a (docs/design-notes/X17-S4.md §1.6, §6): a resource-row calendar
 * built only by Customize members serves D-31 on its truck and technician
 * rows; without See Delivery work order bookings only Busy remains.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withCustomizeDispatch } from '../helpers/dispatch-customize.js';

const BOOKINGS = 'northstar.app:permission.custom_delivery_work_order_bookings';

test('a member-built calendar shows the booking; without the bookings grant only Busy', async () => {
  await withCustomizeDispatch(async ({ admin, owner, units, window }) => {
    for (const [index, unit] of [
      [0, 'T-12'],
      [1, 'Bea'],
    ] as const) {
      const shown = await window(index, [units[unit]!]);
      assert.ok(
        shown.segments.some((s) => s.kind === 'booking' && s.ownerId === owner),
        JSON.stringify(shown),
      );
    }
    const idle = await window(0, [units['T-14']!]);
    assert.equal(idle.segments.length, 0, JSON.stringify(idle));
    const hidden = await admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id',
      [BOOKINGS],
    );
    assert.ok(
      hidden.rowCount,
      'the manager holds See Delivery work order bookings',
    );
    const busy = await window(0, [units['T-12']!]);
    assert.deepEqual(
      busy.segments.map((s) => s.kind),
      ['busy'],
      'without the bookings grant a viewer sees only Busy',
    );
    assert.ok(!JSON.stringify(busy).includes(owner));
  });
});
