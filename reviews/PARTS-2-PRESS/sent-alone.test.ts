/**
 * READ-PARTS-2-PRESS, 1: eleven acts that come with the rows of a list stand as asked
 * everywhere ("only the register does it"), and the test of the closed list passes over
 * them, for they have no button. What they do can be sent without them: here a journal.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import { lendingPart } from '../../test/helpers/part-press-world.js';
import {
  firstOf,
  NS,
  withMonthlyBooks,
} from '../../test/helpers/monthly-books-world.js';

test(
  'a part with “postJournal” is refused a width, or a journal is not posted without it',
  { timeout: 600_000 },
  () =>
    withMonthlyBooks('sent-alone', [], async (w) => {
      const parts = await lendingPart(
        w.pool,
        { tenantId: w.tenantId, environmentId: w.environmentId },
        {
          acts: ['postJournal'],
          finishes: [],
        },
      ).catch((error: Error) => {
        console.log(`# ${error.message}`);
        return null;
      });
      if (!parts) return;
      // No company has the part: nobody began it.
      const id = await w.journal(firstOf(0), 'Rent', [
        ['6000', 'D', '350'],
        ['1010', 'C', '350'],
      ]);
      const ready = await w.world.invoke('bookkeeping_draft_ready', {
        recordId: id,
        expectedRevision: 1,
      } as never);
      assert.equal(ready.outcome, 'succeeded');
      const { entry, operationGateway, operationMediation } = w.world.runtime;
      const operationId = `${NS}:operation.bookkeeping_draft_post`;
      const answer = await entry
        .run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => {
            const input = { recordId: id, expectedRevision: 2 };
            return operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                ),
              },
              operationMediation.issueInvocation(view, 'UI', COMPANY),
            );
          },
        )
        .then(
          ({ outcome }) => outcome as string,
          (error: Error) => error.message,
        );
      console.log(`# post a journal in a company without the part: ${answer}`);
      assert.match(answer, /does not have/u);
    }),
);
