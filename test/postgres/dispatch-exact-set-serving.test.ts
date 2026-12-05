// postgres-suite: postgres-54 (estimate 70 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { COMPANY } from '../agent/agent-world.js';
import { businesses, id } from '../helpers/dispatch-definition.js';
import { withDispatchDay, manager } from '../helpers/dispatch-journey.js';

test('the operating assistant waits for the dispatcher to approve all five positions', async () => {
  await withDispatchDay(
    businesses[0]!,
    async ({ app, definition, admin, calendar, owner, ids }) => {
      const { job } = definition;
      const hours = [
        ['08:00', '11:00'],
        ['08:00', '11:00'],
        ['07:30', '11:30'],
        ['08:30', '10:30'],
        ['08:30', '10:30'],
      ];
      const members = ids.map((resourceId, i) => {
        const [start, end] = hours[i]!.map((h) => '2030-11-04T' + h);
        return {
          operationId: id('operation', job + '_hold_' + i),
          recordId: owner.recordId,
          expectedOwnerRevision: owner.revision,
          resourceId,
          quantity: '1',
          interval: { kind: 'time', start: start!, end: end! },
          reviewed: { start: start + ':00-05:00', end: end + ':00-05:00' },
        };
      });
      const count = async () =>
        (
          await admin.query<{ n: number }>(
            'SELECT count(*)::int AS n FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=$1',
            [owner.recordId],
          )
        ).rows[0]!.n;
      for (const consent of [false, true]) {
        let asked = 0;
        const assistant = new OperationsAgentSession({
          immediateEdits: firstPartyImmediateEdits(),
          runtime: app.runtime,
          personHeaders: manager,
          companyId: COMPANY,
          businessCalendar: {
            timeZone: 'America/New_York',
            businessDayBoundary: '00:00',
          },
          autoApproveReversible: true,
          approve: async (plan) => {
            asked++;
            assert.match(JSON.stringify(plan), /07:30/u);
            return consent;
          },
        });
        const seen = await assistant.call('erp_query', {
          queryId: id('query', job + '_get'),
          arguments: { recordId: owner.recordId },
        });
        assert.equal(seen.isError, false, JSON.stringify(seen.content));
        const plan = await assistant.call('erp_plan', {
          intents: [
            {
              operationId: id('operation', job + '_set_hold'),
              target: owner.recordId,
              arguments: {
                companyId: COMPANY,
                calendar: { id: calendar, version: 1 },
                members,
              },
            },
          ],
        });
        assert.equal(plan.isError, false, JSON.stringify(plan.content));
        assert.equal(assistant.approvals[0]?.riskClass, 'needsYes');
        assert.equal(
          asked,
          1,
          'the assistant skipped the dispatcher’s decision',
        );
        assert.equal(await count(), 0);
        const result = await assistant.call('erp_execute', {
          planId: (plan.content as { planId: string }).planId,
          executionIdempotencyKey: 'dispatch-' + String(consent),
        });
        assert.equal(result.isError, !consent, JSON.stringify(result.content));
        assert.equal(await count(), consent ? 5 : 0);
      }
    },
    'exactSet',
  );
});
