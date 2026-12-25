/**
 * DELIVER-UNIT-1: pressing Done on a record that returns the unit of each
 * rental it links to, as the person's page does.
 */
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { manager } from './booking-slot-ui-world.js';
import { doneOf } from './collected-unit-fixture.js';
import type { returnedUnitWorld } from './returned-unit-world.js';

interface Prepared {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
}
/** A record whose Done returns the unit of each rental it links to. */
export async function returningJob(
  { world }: Awaited<ReturnType<typeof returnedUnitWorld>>,
  type: string,
  links: Readonly<Record<string, string>>,
) {
  const { recordId } = await world.create(type, { name: type }, links);
  return {
    recordId,
    review: (): Promise<Prepared> =>
      world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.prepareMoveReview(
          view,
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
          doneOf(type),
          recordId,
          COMPANY,
        ),
      ),
    confirm: (prepared: Prepared, idempotencyKey: string = randomUUID()) =>
      world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: doneOf(type),
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
          },
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      ),
  };
}
