// postgres-suite: postgres-176 (estimate 195 s)
/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §10, test P), served on a
 * release whose Visit -> Equipment role is built by the Customize members
 * (`bookingRuleRelease`, test/helpers/booking-rule-fixture.ts).
 *
 * Charter note 3 first: the evaluator obeys the current-policy grant rows for
 * the minted availability permission (the local demo writes them at publish
 * for its all-permission roles); with every row revoked the read is denied.
 * This proves the evaluator, not an administrator's path to grant: no
 * Customize member grants a permission to a chosen staff role yet (owed).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
} from '../../apps/web/src/surface-contract.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import {
  bookingRuleRelease,
  holdId,
  statusValue,
  visitId,
} from '../helpers/booking-rule-fixture.js';

// Observed answers (review NOTE 6), asserted so a change is seen.
const CROSS_ORDER_CANCEL = { message: 'booking.endpointUnavailable' };
const EXPIRED_CONFIRM = { message: 'booking.closed' };
const availabilityPermission = `${NS}:permission.custom_equipment_availability`;
const day = '2031-03-04';
const interval = (start: string, end: string) => ({
  kind: 'time',
  start: `${day}T${start}`,
  end: `${day}T${end}`,
});

test('the minted availability read obeys its grant rows; a second order hold of U-7 is booking.noLongerAvailable', async () => {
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
      // Review DEFECT 2: a bare button cannot supply a unit, hours or the
      // current booking, so no record page offers the unit commands as plain
      // buttons (permanent; Tasks read the operation catalog).
      const ownerOperations = await world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) =>
          readCompiledSurfaceManifest(view)
            .surfaces.filter((s) => surfaceSourceEntityId(view, s) === visitId)
            .flatMap((s) => readCompiledSurfaceDataBinding(view, s).operations),
      );
      assert.ok(ownerOperations.length > 0, 'no Visit surface binds commands');
      const bare = ownerOperations.filter(
        (o) =>
          /^(Hold|Confirm|Cancel) Equipment$/u.test(o.label) ||
          o.operationId.includes('custom_visit_equipment_'),
      );
      assert.deepEqual(
        bare.map((o) => o.label),
        [],
        'the owner record page offers a bare booking button',
      );
      const tenant = world.runtime.identity.tenantId;
      // The grant rows; the local demo wrote them at publish for its
      // all-permission roles.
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
      // The same row, live again.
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
      const later = (await hold(second, '12:00', '13:00')).capabilityResult as {
        bookingId: string;
        revision: number;
        state: string;
      };
      assert.equal(later.state, 'hold');

      // Review NOTE 6, on this member-built role.
      const state = async (bookingId: string) =>
        (
          await admin.query<{ state: string; revision: number }>(
            'SELECT state, revision FROM platform.booking_commitments WHERE booking_id=$1',
            [bookingId],
          )
        ).rows[0];
      const verb = async (
        name: 'confirm' | 'cancel',
        work: typeof first,
        bookingId: string,
        bookingRevision: number,
      ) =>
        world.invoke('custom_visit_equipment_' + name, {
          recordId: work.recordId,
          expectedRevision: (await world.read('custom_visit', work.recordId))
            .revision,
          arguments: { bookingId, bookingRevision },
        });
      // A Confirm carrying the revision seen before an earlier Confirm.
      await assert.rejects(
        verb('confirm', first, held.bookingId, held.revision),
        {
          message: 'booking.staleRevision',
        },
      );
      // Order B cannot cancel order A's booking, even with its live revision.
      const before = await state(held.bookingId);
      assert.deepEqual(before, { state: 'confirmed', revision: 2 });
      await assert.rejects(
        verb('cancel', second, held.bookingId, before!.revision),
        CROSS_ORDER_CANCEL,
      );
      assert.deepEqual(
        await state(held.bookingId),
        before,
        "another order's Cancel changed this order's booking",
      );
      // A Confirm after the hold's deadline: the hold has lapsed.
      await admin.query(
        'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
      );
      await admin.query(
        "INSERT INTO public.booking_test_clock VALUES (clock_timestamp() + interval '1 day')",
      );
      await admin.query(
        'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
      );
      await assert.rejects(
        verb('confirm', second, later.bookingId, later.revision),
        EXPIRED_CONFIRM,
      );
      assert.equal((await state(later.bookingId))?.state, 'cancelled');
    } finally {
      await admin.end();
      await world.close();
    }
  });
});
