import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

/** The fresh demo notebook needs a reference price before a sale can quote CAD 12.50. */
export async function priceDemoNotebook(
  runtime: ComposedApplicationRuntime,
): Promise<void> {
  await runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const updated = await runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: 'northstar.app:operation.item_update',
          confirmationGrant: null,
          idempotencyKey: randomUUID(),
          input: {
            recordId: '71000000-0000-4000-8000-000000000011',
            expectedRevision: 1,
            patch: { 'northstar.app:field.item_price_cad': '10' },
          },
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      );
      assert.equal(updated.outcome, 'succeeded');
    },
  );
}
