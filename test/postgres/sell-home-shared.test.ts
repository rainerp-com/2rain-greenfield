// postgres-suite: postgres-642 (estimate 150 s)
/**
 * SELL-HOME-1: a van that two companies share. What one company's trip has is
 * never named to the other, before the yes and at the press; it is refused all
 * the same. Its times are told also where no company's calendar can say them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
} from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, field, N, type Json } from '../helpers/proof-names.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import { free } from '../helpers/sell-home-steps.js';
import { recordType, set, type Step } from '../helpers/three-in-one-setup.js';
import { needsBeside } from '../helpers/needs-beside.js';

// OUTSIDE-1-A2: before each press the page says what it still needs.
needsBeside(['notBooked']);

const VAN = 'custom_vans';
const TRIP = 'custom_trips';
const named = { label: 'Name', type: 'text', required: true };
const steps: readonly Step[] = [
  {
    name: 'Vans that every company uses, and trips of one company',
    draft: () =>
      set([
        {
          kind: 'addRecordType',
          label: 'Vans',
          companyOwnership: 'tenantShared',
          fields: [named],
        },
        {
          kind: 'declareLifecycle',
          entity: entity(VAN),
          initial: 'In use',
          states: [
            { label: 'In use' },
            { label: 'Retired', role: 'blocked' },
            { label: 'Noted' },
          ],
          transitions: [
            { label: 'Retire', from: 'In use', to: 'Retired' },
            { label: 'Note', from: 'In use', to: 'Noted' },
          ],
        },
        recordType('Trips', [named]),
      ]),
  },
  {
    name: 'A trip books a van',
    draft: (authored) => {
      const resources = bookableResourceTargets(authored as never);
      const resource = draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(VAN) },
      });
      return set([
        resource,
        draftBookingSlot(
          resources,
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entity(TRIP),
              resourceEntityId: entity(VAN),
              role: 'van',
              roleLabel: 'Van',
              fulfilment: 'tracked',
              maxBackdateDays: 31,
            },
          },
          [resource],
        ),
      ]);
    },
  },
  {
    name: 'Retired only while free',
    draft: () => free('Retire', undefined, undefined, VAN),
  },
  {
    name: 'The older rule, as a warning',
    draft: () => ({
      kind: 'guardMove',
      entity: entity(VAN),
      action: 'Note',
      requires: { kind: 'notBooked' },
      otherwise: 'warn',
    }),
  },
];

test('a van two companies share', { timeout: 600_000 }, (t) =>
  withRepairWorld('sell-home-shared', steps, async (w) => {
    const north = w.over(await w.secondCompany('North', 'NORTH'));
    const { runtime } = w.app;
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const van = async (name: string) => {
      const recordId = randomUUID();
      await w.press(`${VAN}_create`, {
        recordId,
        values: { [field(`${VAN}_name`)]: name },
      });
      return recordId;
    };
    const day = (n: number) =>
      `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T09:00`;
    /** A trip of the company that holds the van. */
    const held = async (
      of: typeof north,
      name: string,
      resourceId: string,
      interval: Json,
    ) => {
      const trip = await of.create(TRIP, { name });
      const done = await of.press(`${TRIP}_van_hold`, {
        ...(await of.onRecord(TRIP, trip)),
        arguments: { resourceId, quantity: '1', interval },
      });
      return done.capabilityResult as unknown as { bookingId: string };
    };
    const op = (action: string) => `${N}operation.${VAN}_action_${action}`;
    const stop = (id: string, company: string) =>
      runtime.entry.run(manager, (view) =>
        runtime.operationGateway.previewMoveStop(
          view,
          op('retire'),
          id,
          company,
        ),
      );
    const warned = async (action: string, id: string, company: string | null) =>
      (
        await runtime.entry.run(manager, (view) =>
          runtime.operationGateway.previewMoveWarnings(
            view,
            op(action),
            id,
            company,
          ),
        )
      ).join(' ');
    const retire = async (id: string) =>
      refusal(
        w.press(`${VAN}_action_retire`, {
          recordId: id,
          expectedRevision: await w.revision(VAN, id),
        }),
      );

    await t.test(
      'what another company has it for is named to nobody here',
      async () => {
        const id = await van('Van 1');
        await held(north, 'Secret trip', id, {
          kind: 'time',
          start: day(3),
          end: day(4),
        });
        const own = await stop(id, north.company);
        assert.match(String(own), /Trips Secret trip, held, /u);
        for (const said of [
          await stop(id, COMPANY),
          await retire(id),
          await warned('note', id, COMPANY),
        ]) {
          assert.doesNotMatch(
            String(said),
            /Secret trip|\d{4}-\d\d-\d\d/u,
            'a trip of the other company was named',
          );
          assert.match(String(said), /not shown to you|You cannot see/u);
        }
      },
    );

    await t.test(
      'booked from now: refused in words, without a company',
      async () => {
        const id = await van('Van 2');
        await held(north, 'Now', id, { kind: 'now', end: day(1) });
        assert.match(
          await retire(id),
          /MODULE_TRANSITION_GUARD_REFUSED .*Van 2 is not free: a record that is not shown to you/u,
        );
      },
    );

    await t.test(
      'a time out of service is said and stops nothing',
      async () => {
        const id = await van('Van 3');
        const { bookingId } = await held(w as never, 'Garage', id, {
          kind: 'time',
          start: day(3),
          end: day(4),
        });
        // No change of Customize records such a time yet: the engine's own row.
        const db = await w.pool.connect();
        try {
          await db.query("SET session_replication_role='replica'");
          const { rowCount } = await db.query(
            `UPDATE platform.booking_commitments SET state='confirmed',binding=jsonb_set(binding,'{operation}','"recordOutage"') WHERE booking_id=$1`,
            [bookingId],
          );
          assert.equal(rowCount, 1);
        } finally {
          await db.query("SET session_replication_role='origin'");
          db.release();
        }
        assert.match(
          await warned('retire', id, null),
          /Van 3 is recorded as out of service: \d{4}-\d\d-\d\d \d\d:\d\d(?: UTC)? to \d{4}-\d\d-\d\d \d\d:\d\d(?: UTC)?\./u,
        );
        assert.equal(await retire(id), 'done');
      },
    );
  }),
);
