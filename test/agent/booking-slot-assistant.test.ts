/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §8, E2): the operating
 * assistant on a release whose Visit -> Equipment role is built by the
 * Customize members. Q6 holds more strictly than the design assumed: on main
 * the assistant cannot plan a unit Hold (its interval is a nested argument)
 * nor Confirm or Cancel (no child-read coverage for tenant booking
 * operations), so nothing is planned, asked or run; without a person's
 * server-issued grant the gateway refuses Confirm and Cancel; with it, the
 * person confirms.
 * Guards: the planner (`operations-agent/src/session.ts` #planStep and
 * #children), `risk.ts` (every o1 step needs a yes once planning exists) and
 * the operation gateway (no server-issued confirmation grant, no command).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  bookingRuleRelease,
  statusValue,
} from '../helpers/booking-rule-fixture.js';
import { COMPANY, NS, withAgentWorlds } from './agent-world.js';

const op = (verb: string) => `${NS}:operation.custom_visit_equipment_${verb}`;
const manager = { cookie: 'northstar-demo-actor=manager' };

test("assistant cannot plan Hold, Confirm or Cancel; without a person's grant the gateway refuses Confirm and Cancel; with it the person confirms", async () => {
  await withAgentWorlds('booking-slot-assistant', async (worlds) => {
    const world = await worlds.fresh('slot-assistant', bookingRuleRelease());
    try {
      const unit = await world.create('custom_equipment', {
        name: 'U-7',
        status: statusValue('ready'),
        zone: 'East',
      });
      const visit = await world.create('custom_visit', { name: 'Order A' });
      const asked: string[] = [];
      const assistant = new OperationsAgentSession({
        immediateEdits: firstPartyImmediateEdits(),
        runtime: world.runtime,
        personHeaders: manager,
        companyId: COMPANY,
        businessCalendar: {
          timeZone: 'America/New_York',
          businessDayBoundary: '00:00',
        },
        autoApproveReversible: true,
        approve: async (plan) => {
          asked.push(JSON.stringify(plan));
          return false;
        },
      });
      const seen = await assistant.call('erp_query', {
        queryId: `${NS}:query.custom_visit_get`,
        arguments: { recordId: visit.recordId },
      });
      assert.equal(seen.isError, false, JSON.stringify(seen.content));
      const holdArgs = {
        resourceId: unit.recordId,
        quantity: '1',
        interval: {
          kind: 'time',
          start: '2031-03-05T09:00',
          end: '2031-03-05T10:00',
        },
      };
      // On main the assistant cannot plan a unit Hold (its interval is a
      // nested argument): refused at planning, before any approval, so it
      // never holds before the person approves the plan.
      const planned = await assistant.call('erp_plan', {
        intents: [
          {
            operationId: op('hold'),
            target: visit.recordId,
            arguments: holdArgs,
          },
        ],
      });
      assert.equal(planned.isError, true, 'the assistant planned a unit Hold');
      assert.equal(asked.length, 0, 'a refused Hold still asked the person');
      // The person holds the unit on the UI channel.
      const held = (
        await world.invoke('custom_visit_equipment_hold', {
          recordId: visit.recordId,
          expectedRevision: visit.revision,
          arguments: holdArgs,
        })
      ).capabilityResult as {
        bookingId: string;
        revision: number;
        state: string;
      };
      assert.equal(held.state, 'hold');
      const current = {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
      };
      // Without a person's grant the gateway refuses Confirm and Cancel before
      // Booking (which would answer booking.approvalRequired).
      for (const verb of ['confirm', 'cancel'])
        await assert.rejects(
          world.runtime.entry.run({ headers: manager }, async (view) =>
            world.runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: op(verb),
                input: {
                  recordId: visit.recordId,
                  expectedRevision: (
                    await world.read('custom_visit', visit.recordId)
                  ).revision,
                  arguments: {
                    ...current,
                    ...(verb === 'cancel' && { reason: 'Customer declined' }),
                  },
                },
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              },
              world.runtime.operationMediation.issueInvocation(view, 'AGENT'),
            ),
          ),
          /requires a server-issued confirmation grant/u,
        );
      // The assistant cannot plan Confirm or Cancel either (no child-read
      // coverage for tenant booking operations): refused before any approval.
      for (const verb of ['confirm', 'cancel']) {
        const plan = await assistant.call('erp_plan', {
          intents: [
            {
              operationId: op(verb),
              target: visit.recordId,
              arguments: {
                ...current,
                ...(verb === 'cancel' && { reason: 'Customer declined' }),
              },
            },
          ],
        });
        assert.ok(
          plan.isError ||
            (plan.content as { outcome?: string }).outcome === 'refused',
          `the assistant planned ${verb}: ${JSON.stringify(plan.content)}`,
        );
      }
      assert.equal(asked.length, 0, 'a refused plan asked the person');
      assert.equal(assistant.approvals.length, 0);
      // The person confirms with a server-issued grant on the UI channel.
      const confirmed = (
        await world.invoke('custom_visit_equipment_confirm', {
          recordId: visit.recordId,
          expectedRevision: (await world.read('custom_visit', visit.recordId))
            .revision,
          arguments: current,
        })
      ).capabilityResult as { state: string };
      assert.equal(confirmed.state, 'confirmed');
    } finally {
      await world.close();
    }
  });
});
