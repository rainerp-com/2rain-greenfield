// postgres-suite: postgres-54 (estimate 150 s)
/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §10, test P), served on a
 * release whose Visit -> Equipment role is built by the Customize members
 * (`bookingRuleRelease`, test/helpers/booking-rule-fixture.ts).
 *
 * Charter note 3 first: the minted availability permission is granted by an
 * administrator through the current-policy grant rows (the same rows the
 * local demo provisions at publish); without a live grant the read is denied.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import {
  bookingRuleRelease,
  holdId,
  statusValue,
} from '../helpers/booking-rule-fixture.js';

const availabilityPermission = `${NS}:permission.custom_equipment_availability`;
const day = '2031-03-04';
const interval = (start: string, end: string) => ({
  kind: 'time',
  start: `${day}T${start}`,
  end: `${day}T${end}`,
});

test('an administrator grants the minted availability read; a second order hold of U-7 is booking.noLongerAvailable', async () => {
  await withAgentWorlds('booking-slot-customize', async (worlds) => {
    const world = await worlds.fresh('booking-slot', bookingRuleRelease());
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const unit = await world.create('custom_equipment', {
        name: 'U-7',
        status: statusValue('ready'),
        zone: 'East',
      });
      const first = await world.create('custom_visit', { name: 'Order A' });
      const second = await world.create('custom_visit', { name: 'Order B' });
      const availability = () =>
        world.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            world.runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${NS}:query.custom_equipment_availability`,
              arguments: {
                recordId: unit.recordId,
                [`${NS}:parameter.custom_equipment_get_legal_entity_scope`]:
                  COMPANY,
                availability: {
                  from: `${day}T09:00:00Z`,
                  until: `${day}T10:00:00Z`,
                  work: {
                    operationId: holdId,
                    recordId: first.recordId,
                    companyId: COMPANY,
                  },
                },
              },
            }),
        );
      const tenant = world.runtime.identity.tenantId;
      // The grant rows an administrator writes; the local demo wrote them at
      // publish for its full-release roles.
      const rows = await admin.query<{ role_id: string; resource_id: string }>(
        'SELECT role_id, resource_id FROM platform.current_policy_permission_grants WHERE tenant_id=$1 AND permission_id=$2',
        [tenant, availabilityPermission],
      );
      assert.ok(rows.rows.length > 0, 'no role holds the minted permission');
      for (const row of rows.rows)
        assert.equal(row.resource_id, `${NS}:entity.custom_equipment`);
      await admin.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id=$2',
        [tenant, availabilityPermission],
      );
      await assert.rejects(
        availability(),
        'an ungranted availability read was served',
      );
      // The administrator grants it again: the same row, live.
      await admin.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND permission_id=$2',
        [tenant, availabilityPermission],
      );
      assert.equal((await availability()).outcome, 'exact');

      const hold = (work: typeof first, start: string, end: string) =>
        world.invoke('custom_visit_equipment_hold', {
          recordId: work.recordId,
          expectedRevision: work.revision,
          arguments: {
            resourceId: unit.recordId,
            quantity: '1',
            interval: interval(start, end),
          },
        });
      const held = (await hold(first, '09:00', '12:00')).capabilityResult as {
        bookingId: string;
        revision: number;
        state: string;
      };
      assert.equal(held.state, 'hold');
      const confirmed = (
        await world.invoke('custom_visit_equipment_confirm', {
          recordId: first.recordId,
          expectedRevision: (await world.read('custom_visit', first.recordId))
            .revision,
          arguments: {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
          },
        })
      ).capabilityResult as { state: string };
      assert.equal(confirmed.state, 'confirmed');
      await assert.rejects(hold(second, '11:00', '13:00'), {
        message: 'booking.noLongerAvailable',
      });
      // A hold that does not overlap is admitted.
      assert.equal(
        (
          (await hold(second, '12:00', '13:00')).capabilityResult as {
            state: string;
          }
        ).state,
        'hold',
      );
    } finally {
      await admin.end();
      await world.close();
    }
  });
});
