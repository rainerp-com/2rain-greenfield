// postgres-suite: postgres-303 (estimate 200 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';

// TASKS-SURVIVE-2 (ruling 3): the attested stock doors keep single use where
// it is today. A stock document reviewed on a server with issuing on (a
// stored `g2.` grant) is posted on a second server, pressed again there, on
// the first and after a "restart" (a fresh runtime): every press returns the
// one committed posting; one movement, one consumed attestation. Another
// person's press is refused.

const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };

function databaseUrl(pool: Pool): string {
  const o = pool.options as {
    user: string;
    host: string;
    port: number;
    database: string;
  };
  return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}

for (const effect of ['issue', 'receive'] as const)
  test(
    `TASKS-SURVIVE-2: a reviewed stock document (${effect === 'issue' ? 'Take from stock' : 'Receive stock'}) is posted once from a stored grant on any server`,
    { timeout: 900_000 },
    async (t) =>
      withStockDocuments(
        false,
        async ({ f, pool, manager, draft, review, post }) => {
          const slug =
            effect === 'receive' ? 'document-stock-receive' : 'document-stock';
          const counts = async () =>
            (
              await pool.query(
                `SELECT (SELECT count(*)::int FROM platform.inventory_movement_facts WHERE source_record_id=$1) AS facts,
                    (SELECT count(*)::int FROM platform.inventory_document_grants WHERE source_record_id=$1 AND consumed_at IS NOT NULL) AS posts`,
                [d.id],
              )
            ).rows[0];
          const server = () =>
            createComposedApplicationRuntime({
              compiledApplication: f.application,
              databaseUrl: databaseUrl(pool),
              tenantSlug: slug,
              migrationsDirectory,
              localDemoIdentity: true,
              inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
              capabilityOperationExecutorFactories:
                CAPABILITY_EXECUTOR_FACTORIES,
              providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
              writeInvariants: INVENTORY_WRITE_INVARIANTS,
            });
          type Server = Awaited<ReturnType<typeof server>>;
          const d = await draft('2', undefined, true);
          const ready = await review(d.id);
          assert.match(ready.grant, /^g2\.[A-Za-z0-9_-]{43}$/u);
          const pressOn = (
            other: Server,
            key: string,
            who: typeof manager = manager,
          ) =>
            other.entry.run(who, (view) =>
              other.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: f.operation.operationId,
                  input: ready.review.input,
                  confirmationGrant: ready.grant,
                  idempotencyKey: key,
                },
                other.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
          let second = await server();
          try {
            await t.test(
              'another person cannot post the reviewed page',
              async () => {
                await assert.rejects(
                  pressOn(second, randomUUID(), BUYER),
                  /confirmation grant is expired or unknown/u,
                );
                assert.deepEqual(await counts(), { facts: 0, posts: 0 });
              },
            );
            const key = randomUUID();
            const first = await pressOn(second, key);
            assert.equal(first.outcome, 'succeeded');
            await t.test(
              'pressed again on the same server, on the first and after a restart: one posting',
              async () => {
                assert.deepEqual(
                  (await pressOn(second, key)).trust,
                  first.trust,
                );
                assert.deepEqual((await post(ready, key)).trust, first.trust);
                await second.close();
                second = await server();
                assert.deepEqual(
                  (await pressOn(second, key)).trust,
                  first.trust,
                );
                assert.deepEqual(await counts(), { facts: 1, posts: 1 });
                const {
                  rows: [fact],
                } = await pool.query(
                  'SELECT quantity_delta::text AS q FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                  [d.id],
                );
                assert.equal(
                  fact?.q,
                  effect === 'issue'
                    ? '-2.000000000000000000'
                    : '2.000000000000000000',
                );
              },
            );
          } finally {
            await second.close();
          }
        },
        false,
        false,
        effect,
        'issue',
      ),
  );
