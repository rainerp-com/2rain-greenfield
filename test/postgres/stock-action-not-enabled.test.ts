// postgres-suite: postgres-252 (estimate 70 s)
/**
 * STOCK-BOOKS-CARRY-2 slice 2: who is told that stock accounting is not
 * switched on for an action. Only a person who may press the action and
 * holds every read its cost needs, in that company. Everyone else gets, to
 * the letter, the answer they get while the action is enabled.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { STOCK_ACTION_NOT_ENABLED_SENTENCE } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';

test(
  'only a person who could post is told that stock accounting is off for the action',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      false,
      async (w) => {
        const { f, pool, runtime, world, field, ns, item, location } = w;
        const operation = f.operation.operationId;
        const books = await actualReceiptBooks(pool, w.scope);
        const id = await w.createHeader();
        const line = await world.invoke(f.name + '_line_create', {
          recordId: crypto.randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [field(f.name + '_line_number')]: '1',
            [field(f.name + '_line_side')]:
              ns + 'option.' + f.name + '_line_side_debit',
            [f.block.roles.quantity]: '5',
            [f.block.roles.unit]: 'EA',
            [f.block.roles.unitCost]: '4',
          },
          relations: {
            [f.block.lines.relation]: id,
            [f.block.roles.item]: item,
            [f.block.roles.location]: location,
            [f.block.roles.costObject]: id,
          },
        });
        assert.equal(line.outcome, 'succeeded');
        const ready = await world.invoke(f.name + '_ready', {
          recordId: id,
          expectedRevision: 1,
        });
        assert.equal(ready.outcome, 'succeeded');

        const principal = await runtime.entry.run(w.manager, (view) =>
          Promise.resolve(view.principalId),
        );
        const answer = () =>
          w.review(id).then(
            () => 'reviewed',
            (error: unknown) =>
              `${String((error as { code?: unknown }).code)} ${(error as Error).message}`,
          );
        /** The answer while the person lacks `permission`. */
        const without = async (permission: string) => {
          const held = await pool.query<{ grant: string }>(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
              WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL
                AND role_id IN (SELECT role_id FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL)
              RETURNING ctid::text AS grant`,
            [w.scope.t, w.scope.e, permission, principal],
          );
          assert.ok(held.rowCount, 'the person never held ' + permission);
          try {
            return await answer();
          } finally {
            const back = await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE ctid=ANY($1::tid[])',
              [held.rows.map((r) => r.grant)],
            );
            assert.equal(back.rowCount, held.rowCount);
          }
        };
        const plan = f.storage.documentStock!.operations.find(
          (o) => o.operationId === operation,
        )!;
        const reads = [...new Set(plan.reads.map((r) => r.permissionId!))];
        assert.ok(reads.length > 3);
        const own = ns + 'permission.' + operation.split('operation.')[1]!;
        const answers = async () => {
          const out: Record<string, string> = {};
          for (const permission of [own, ...reads])
            out[permission] = await without(permission);
          return out;
        };

        // Off: the person who could post is told, in words, what to do.
        assert.equal(
          await answer(),
          'INVENTORY_STOCK_ACTION_NOT_ENABLED INVENTORY_STOCK_ACTION_NOT_ENABLED: ' +
            STOCK_ACTION_NOT_ENABLED_SENTENCE,
        );
        const off = await answers();
        await books.enable(operation);
        assert.equal(await answer(), 'reviewed');
        const on = await answers();
        assert.deepEqual(
          off,
          on,
          'a person who lacks a permission learned whether accounting is on',
        );
        for (const [permission, said] of Object.entries(on))
          assert.match(
            said,
            permission === own
              ? /^SEMANTIC_OPERATION_POLICY_DENIED /u
              : /^(?:INVENTORY_DOCUMENT_UNAVAILABLE Unavailable$|SEMANTIC_)/u,
            permission,
          );
        const stock = await pool.query(
          'SELECT 1 FROM platform.inventory_movement_facts',
        );
        assert.equal(stock.rowCount, 0, 'a refused review moved stock');
      },
      true,
      'enrol',
      'receive',
    ),
);
