/**
 * BOOKING-SLOT-1 (docs/design-notes/BOOKING-SLOT.md §8, E2): the operating
 * assistant on a release whose Visit -> Equipment role is built by the
 * Customize members. A Hold runs only after the person approves the plan;
 * Confirm and Cancel reach Booking only with a person's confirmation grant.
 * The guard is `operations-agent/src/risk.ts` (every o1 step needs a yes) and
 * the Booking executor (`booking.approvalRequired` without a verified grant).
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

test("assistant holds a unit only after plan approval; confirm and cancel carry a person's grant", async () => {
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
      let consent = false;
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
          return consent;
        },
      });
      const run = async (
        operationId: string,
        args: Record<string, unknown>,
        key: string,
      ) => {
        const plan = await assistant.call('erp_plan', {
          intents: [{ operationId, target: visit.recordId, arguments: args }],
        });
        assert.equal(plan.isError, false, JSON.stringify(plan.content));
        return assistant.call('erp_execute', {
          planId: (plan.content as { planId: string }).planId,
          executionIdempotencyKey: key,
        });
      };
      const holdArgs = {
        resourceId: unit.recordId,
        quantity: '1',
        interval: {
          kind: 'time',
          start: '2031-03-05T09:00',
          end: '2031-03-05T10:00',
        },
      };
      // Declined: the Hold never reaches Booking.
      const declined = await run(op('hold'), holdArgs, 'hold-declined');
      assert.equal(asked.length, 1, 'the Hold ran without asking the person');
      assert.equal(assistant.approvals.at(-1)?.riskClass, 'needsYes');
      assert.equal(declined.isError, true);
      // Approved: the Hold runs once the plan is approved.
      consent = true;
      const held = await run(op('hold'), holdArgs, 'hold-approved');
      assert.equal(held.isError, false, JSON.stringify(held.content));
      assert.equal(asked.length, 2);
      const booking = JSON.stringify(held.content).match(
        /"bookingId":"([0-9a-f-]{36})"/u,
      )?.[1];
      assert.ok(booking, JSON.stringify(held.content));
      // Without a person's grant Booking refuses Confirm and Cancel outright.
      for (const verb of ['confirm', 'cancel'])
        await assert.rejects(
          world.runtime.entry.run({ headers: manager }, (view) =>
            world.runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: op(verb),
                input: {
                  recordId: visit.recordId,
                  expectedRevision: visit.revision,
                  arguments: {
                    bookingId: booking,
                    bookingRevision: 1,
                    ...(verb === 'cancel' && { reason: 'Customer declined' }),
                  },
                },
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              },
              world.runtime.operationMediation.issueInvocation(view, 'AGENT'),
            ),
          ),
          verb,
        );
      // Through the assistant, Confirm asks the person and then carries the grant.
      const confirmed = await run(
        op('confirm'),
        { bookingId: booking, bookingRevision: 1 },
        'confirm',
      );
      assert.equal(asked.length, 3, 'Confirm ran without asking the person');
      assert.equal(confirmed.isError, false, JSON.stringify(confirmed.content));
      assert.match(JSON.stringify(confirmed.content), /confirmed/u);
    } finally {
      await world.close();
    }
  });
});
