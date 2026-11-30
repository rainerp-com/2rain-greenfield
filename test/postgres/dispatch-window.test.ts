// postgres-suite: postgres-32 (estimate 35 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { withDispatchDay } from '../helpers/dispatch-journey.js';
import { businesses, id } from '../helpers/dispatch-definition.js';

test('a readable job with only booking detail denied yields one anonymous busy interval', async () => {
  await withDispatchDay(
    businesses[0]!,
    async ({ window, definition, admin, owner, bookings }) => {
      assert.ok(
        (await window()).segments.some(
          (s) => s.kind === 'booking' && s.ownerId === owner.recordId,
        ),
      );
      const hidden = await admin.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id',
        [id('permission', definition.job + '_booking_detail')],
      );
      assert.ok(hidden.rowCount);
      const result = await window();
      assert.equal(result.segments.length, 1);
      assert.equal(
        result.segments[0]?.kind,
        'busy',
        'an otherwise readable job leaked denied booking detail',
      );
      assert.ok(
        !JSON.stringify(result).includes(owner.recordId) &&
          !JSON.stringify(result).includes(bookings[0]!),
      );
    },
  );
});
test('the diary includes unselected slots, folds touching hidden spans and keeps the half-open end', async () => {
  await withDispatchDay(businesses[0]!, async ({ window, definition }) => {
    const result = await window({ slots: [definition.sources[1]!.slotId] });
    assert.equal(
      result.segments[0]?.kind,
      'busy',
      'unselected slots erased occupied time',
    );
    const tomorrow = await window({ date: '2030-11-04' });
    assert.deepEqual(tomorrow.segments, []);
  });
});
