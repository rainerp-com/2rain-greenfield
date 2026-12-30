// postgres-suite: postgres-inventory-counts
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { stockMovesOf } from '../../packages/postgres-provider/src/inventory-posting-service.js';
import {
  executeStockCountChange,
  stockCountBinding,
} from '../../packages/postgres-provider/src/stock-count-route.js';
import { TrustedActorEnvelopeIssuer } from '../../packages/postgres-provider/src/trust/trusted-actor-envelope.js';
import {
  QUERY_BOUNDARY_PERMISSION_ID,
  SemanticQueryPolicyDeniedError,
  registeredQueryFromPinnedView,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  OPERATION_BOUNDARY_PERMISSION_ID,
  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
  SemanticOperationPolicyDeniedError,
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  trustedContextForRequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  ns,
  VANCOUVER_WAREHOUSE,
  lineField,
  state,
  refusal,
  commandDenied,
  canonical,
  storage,
  listed,
  counts,
  buyerPolicy,
  countLinesOf,
} from '../helpers/stock-counts-suite.js';

test(
  'STOCK-COUNTS: a blind counter can enter counts but cannot read the book or supervise',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const count = counts(fixture);
      const created = await count.create(fixture.location, { mode: 'blind' });
      const started = await count.command(
        'start',
        created.recordId,
        created.revision,
      );
      const parent = countLinesOf(created.recordId);
      const lineIn = (rows: Awaited<ReturnType<typeof listed>>['records']) => {
        const line = rows.find(
          (row) => row.values[lineField('item_id')] === fixture.item,
        );
        assert.ok(line);
        return line;
      };
      assert.ok(
        (await listed(fixture, 'posted_stock_balance_list')).records.length,
      );
      const before = lineIn(
        (await listed(fixture, 'stock_count_count_lines', parent)).records,
      );
      assert.equal(
        before.values[`${ns}:metric.count_book`],
        null,
        'the blind projection hides the book even when stock read is granted',
      );

      const buyer = await buyerPolicy(fixture);
      await buyer.scope(fixture.scope);
      await buyer.only([
        QUERY_BOUNDARY_PERMISSION_ID,
        OPERATION_BOUNDARY_PERMISSION_ID,
        LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
        ...[
          'stock_count_read',
          'stock_count_line_read',
          'stock_count_line_update',
        ].map((name) => `${ns}:permission.${name}`),
      ]);
      const line = lineIn(
        (await listed(fixture, 'stock_count_count_lines', parent)).records,
      );
      assert.equal(line.values[`${ns}:metric.count_book`], null);
      assert.equal(line.values[`${ns}:metric.count_variance`], null);
      const saved = await count.enter(line, '2');
      assert.equal(
        canonical(saved.readBack?.values[lineField('physical_quantity')]),
        '2',
      );
      for (const query of [
        'posted_stock_balance_list',
        'item_stock_positions',
      ]) {
        await assert.rejects(
          listed(
            fixture,
            query,
            query === 'item_stock_positions'
              ? {
                  fieldFilters: [
                    {
                      fieldId: `${ns}:field.posted_stock_balance_item_id`,
                      value: fixture.item,
                    },
                  ],
                }
              : {},
          ),
          (error: unknown) =>
            error instanceof SemanticQueryPolicyDeniedError &&
            error.queryId === `${ns}:query.${query}`,
        );
      }
      const revision = started.readBack!.revision;
      await assert.rejects(
        count.command('review', created.recordId, revision),
        SemanticOperationPolicyDeniedError,
      );
      const manager = (action: string, expectedRevision: number) =>
        fixture.invoke(
          `stock_count_${action}`,
          { recordId: created.recordId, expectedRevision },
          randomUUID(),
          'manager',
        );
      for (const other of (
        await listed(fixture, 'stock_count_count_lines', parent)
      ).records)
        if (other.recordId !== line.recordId) await count.enter(other, '0');
      const reviewed = await manager('review', revision);
      await assert.rejects(
        count.command('reopen', created.recordId, reviewed.readBack!.revision),
        SemanticOperationPolicyDeniedError,
      );
      await manager('reopen', reviewed.readBack!.revision);
      const recount = lineIn(
        (await listed(fixture, 'stock_count_line_list', parent)).records,
      );
      for (const field of [
        'expected_quantity',
        'counted_quantity',
        'variance_quantity',
      ])
        assert.equal(canonical(recount.values[lineField(field)]), '0');
      assert.equal(
        canonical(recount.values[lineField('physical_quantity')]),
        '2',
      );
    });
  },
);

test(
  'STOCK-COUNTS: commands and count-line reads use the stored company within one tenant and environment',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const other = await fixture.create(
        'legal_entity',
        {
          code: 'COUNT-B',
          name: 'Count company B',
          is_default: false,
          status: `${ns}:option.legal_entity_status_active`,
        },
        {},
        false,
      );
      const count = counts(fixture);
      const otherCompany = counts(fixture, other.recordId);
      const foreign = await otherCompany.create(fixture.location, {
        type: 'opening',
      });
      await otherCompany.found(foreign.recordId, fixture.item, '1', '4');
      const home = await count.create(fixture.location);
      const readForeign = await storage(fixture, other.recordId);
      const before = await readForeign.stored(foreign.recordId);
      assert.equal(
        (
          await listed(
            fixture,
            'stock_count_count_lines',
            countLinesOf(foreign.recordId),
            other.recordId,
          )
        ).records.length,
        1,
      );
      const buyer = await buyerPolicy(fixture);
      assert.equal((await buyer.scope(fixture.scope)).rowCount, 1);

      await assert.rejects(
        count.command('start', foreign.recordId, foreign.revision),
        commandDenied('start'),
      );
      await assert.rejects(
        listed(
          fixture,
          'stock_count_count_lines',
          countLinesOf(foreign.recordId),
          other.recordId,
        ),
        SemanticQueryPolicyDeniedError,
      );
      // Even using an authorized scope cannot return the foreign count's lines.
      assert.deepEqual(
        (
          await listed(
            fixture,
            'stock_count_count_lines',
            countLinesOf(foreign.recordId),
          )
        ).records,
        [],
      );
      assert.equal(
        (await count.command('start', home.recordId, home.revision)).outcome,
        'succeeded',
      );
      assert.ok(
        (
          await listed(
            fixture,
            'stock_count_count_lines',
            countLinesOf(home.recordId),
          )
        ).records.length,
      );
      assert.deepEqual(await readForeign.stored(foreign.recordId), before);

      // Isolate execution's locked-row check from the gateway's earlier decision.
      // The stored owner is B while the authorization handed to the route is A.
      const runtime = fixture.app.runtime;
      const binding = stockCountBinding(await governedStorageTarget());
      assert.ok(binding);
      const { user, host, port, database } = fixture.pool.options;
      const runtimePool = rolePool(
        `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
        'north_star_runtime',
        1,
      );
      try {
        await runtime.entry.run({ headers: {} }, async (view) => {
          const context = trustedContextForRequestRuntimeView(view);
          const input = {
            expectedRevision: foreign.revision,
            recordId: foreign.recordId,
          };
          const definition = parsePinnedOperationCatalog(
            view.projections.operation.payload,
          ).find(
            (operation) =>
              operation.operationId === `${ns}:operation.stock_count_start`,
          );
          assert.equal(definition?.effect.kind, 'registeredCapabilityEffect');
          const readBackDefinition = registeredQueryFromPinnedView(
            view,
            `${ns}:query.stock_count_get`,
          );
          assert.ok(readBackDefinition);
          const actorIssuer = new TrustedActorEnvelopeIssuer({
            async resolve() {
              return {
                approvingHumanId: null,
                delegation: null,
                executionPrincipal: {
                  kind: 'HUMAN',
                  principalId: context.principalId,
                },
                initiatingHumanId: context.principalId,
                subject: null,
              };
            },
          });
          await assert.rejects(
            executeStockCountChange(
              {
                actorIssuer,
                currentInstant: () => new Date().toISOString(),
                pool: runtimePool,
                projection: () => {
                  throw new Error('Start uses the resolved storage binding');
                },
                queryGateway: runtime.queryGateway,
                releaseId: view.release.releaseId,
                releaseContentHash: view.release.contentHash,
              },
              binding,
              stockMovesOf(await governedStorageTarget()),
              {
                authorization: {
                  decisionInput: { legalEntityId: fixture.scope },
                  legalEntityReadScopeIds: [fixture.scope],
                  readBackArguments: { recordId: input.recordId },
                },
                channel: 'UI',
                context,
                definition:
                  definition as RegisteredCapabilityOperationDefinition,
                idempotencyKey: randomUUID(),
                input,
                inputDigest: 'a'.repeat(64),
                policyVersion: view.entryPolicyVersion,
                policyEvaluatorVersion:
                  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
                readBackDefinition,
                view,
              },
              'start',
              input,
              fixture.scope,
            ),
            refusal(
              'INVENTORY_POSTING_INPUT_INVALID',
              /the count scope changed after authorization/u,
            ),
            'the route must recheck the company under the row lock',
          );
        });
      } finally {
        await runtimePool.end();
      }
      assert.deepEqual(await readForeign.stored(foreign.recordId), before);
    });
  },
);

for (const [scenario, second, message] of [
  [
    'a repeated product',
    'duplicate',
    /counts a product another line already counts/u,
  ],
  [
    'a negative physical quantity',
    'negative',
    /a physical count is never negative/u,
  ],
] as const) {
  test(
    `STOCK-COUNTS: Review refuses ${scenario}`,
    { timeout: 300_000 },
    async () => {
      await withOrderEntryFixture(async (fixture) => {
        const count = counts(fixture);
        const read = await storage(fixture);
        const created = await count.create(fixture.location, {
          type: 'opening',
        });
        const started = await count.command(
          'start',
          created.recordId,
          created.revision,
        );
        if (second === 'duplicate') {
          await count.found(created.recordId, fixture.item, '1', '2');
          await count.found(created.recordId, fixture.item, '2', '1');
        } else {
          await count.found(created.recordId, fixture.item, '1', '-1');
        }
        const before = await read.lines(created.recordId);
        await assert.rejects(
          count.command('review', created.recordId, started.readBack!.revision),
          refusal('INVENTORY_POSTING_INPUT_INVALID', message),
          `Review must refuse ${scenario}`,
        );
        assert.equal(
          (await read.stored(created.recordId))?.state,
          state('counting'),
        );
        assert.deepEqual(await read.lines(created.recordId), before);
      });
    },
  );
}

test(
  'STOCK-COUNTS: reversal Review refuses a movement missing from the original lines',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const count = counts(fixture);
      const read = await storage(fixture);
      const original = await count.create(VANCOUVER_WAREHOUSE, {
        type: 'opening',
      });
      const started = await count.command(
        'start',
        original.recordId,
        original.revision,
      );
      const line = await count.found(original.recordId, fixture.item, '1', '2');
      const reviewed = await count.command(
        'review',
        original.recordId,
        started.readBack!.revision,
      );
      await count.command(
        'post',
        original.recordId,
        reviewed.readBack!.revision,
      );
      assert.equal((await read.movements(original.recordId)).length, 1);
      // Simulate an incomplete original read-back without changing its ledger.
      const binding = stockCountBinding(await governedStorageTarget());
      assert.ok(binding);
      const archived = await fixture.pool.query(
        `UPDATE ${fulfillmentTable(binding.line)}
          SET ${binding.line.archive.archivedAtColumn} = now()
        WHERE tenant_id = $1 AND environment_id = $2 AND ${binding.legalEntityColumn} = $3
          AND ${binding.line.recordIdentity.column} = $4`,
        [
          fixture.app.runtime.identity.tenantId,
          fixture.app.runtime.identity.environmentId,
          fixture.scope,
          line.recordId,
        ],
      );
      assert.equal(archived.rowCount, 1);

      const reversal = await count.create(VANCOUVER_WAREHOUSE, {
        kind: 'reversal',
        state: 'counting',
        supersedes: original.recordId,
      });
      await assert.rejects(
        count.command('review', reversal.recordId, reversal.revision),
        refusal(
          'INVENTORY_POSTING_INPUT_INVALID',
          /the reversed count does not read back as it posted/u,
        ),
        'reversal must cover every original movement',
      );
      assert.equal(
        (await read.stored(reversal.recordId))?.state,
        state('counting'),
      );
      assert.deepEqual(await read.lines(reversal.recordId), []);
    });
  },
);

test(
  'STOCK-COUNTS: each transition refuses when its own permission is absent',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const count = counts(fixture);
      const read = await storage(fixture);
      const buyer = await buyerPolicy(fixture);
      const created = await count.create(fixture.location, { type: 'opening' });
      const attempt = async (
        action: Parameters<typeof count.command>[0],
        revision: number,
        id = created.recordId,
      ) => {
        const before = {
          header: await read.stored(id),
          lines: await read.lines(id),
          movements: await read.movements(id),
        };
        assert.equal((await buyer.revoke(action, true)).rowCount, 1);
        await assert.rejects(
          count.command(action, id, revision),
          commandDenied(action),
          `missing ${action} grant must refuse`,
        );
        assert.deepEqual(
          {
            header: await read.stored(id),
            lines: await read.lines(id),
            movements: await read.movements(id),
          },
          before,
        );
        assert.equal((await buyer.revoke(action, false)).rowCount, 1);
        return count.command(action, id, revision);
      };
      const started = await attempt('start', created.revision);
      await count.found(created.recordId, fixture.item, '1', '2');
      const reviewed = await attempt('review', started.readBack!.revision);
      const reopened = await attempt('reopen', reviewed.readBack!.revision);
      const readyToPost = await count.command(
        'review',
        created.recordId,
        reopened.readBack!.revision,
      );
      await attempt('post', readyToPost.readBack!.revision);
      const draft = await count.create(fixture.location);
      await attempt('cancel', draft.revision, draft.recordId);
    });
  },
);
