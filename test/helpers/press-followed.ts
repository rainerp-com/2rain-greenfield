/**
 * RECORD-FOLLOWS-1: a press as its page does it, on any world: what follows is
 * read first, and the yes is given to exactly that.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** What the person read before the yes. */
export const pressFollowed = (
  runtime: AgentWorld['runtime'],
  operationId: string,
  input: ImmutableJsonValue,
): Promise<readonly string[]> =>
  runtime.entry.run(MANAGER, async (view) => {
    const confirmed = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).some(
      (op) =>
        op.operationId === operationId && op.confirmation === 'humanRequired',
    );
    const request = () => ({
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId,
      input,
      confirmationGrant: confirmed
        ? runtime.operationMediation.issueOrdinaryGrant(
            view,
            operationId,
            input,
          )
        : null,
      idempotencyKey: randomUUID(),
    });
    const ui = (follows?: string) =>
      runtime.operationMediation.issueInvocation(
        view,
        'UI',
        COMPANY,
        undefined,
        follows,
      );
    const read = await runtime.operationGateway.previewFollows(
      view,
      request(),
      ui(),
    );
    const done = await runtime.operationGateway.invoke(
      view,
      request(),
      ui(read?.digest),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return read?.sentences ?? [];
  });
