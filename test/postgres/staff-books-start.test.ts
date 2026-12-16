// postgres-suite: postgres-111 (estimate 120 s)
/**
 * BUILDER-STAFF-BOOKS-START-1. Whether the signed-in staff owner, using the
 * published bookkeeping operations of the installed release, can start the
 * books and create the stock accounts (inventory asset, accrued liability,
 * cost of sales) in the owner company. No test grant, book, account or
 * mapping is written here: the owner has exactly the fixture's installed
 * grants. The ledger checks a second, engine permission
 * (`northstar.ledger:permission.books_configure`, 0074 `ledger_may`) that no
 * product path grants to a staff role, so both operations are admitted by the
 * gateway and refused by the ledger, and nothing persists.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { planningSession } from '../helpers/staff-planning-session.js';

const NS = 'northstar.app:';
const BOOKS_START = NS + 'operation.bookkeeping_books_start_set';
const ACCOUNT_PUT = NS + 'operation.bookkeeping_account_put';
const CAPABILITIES = {
  [BOOKS_START]: 'northstar.ledger:capability.ledger_books_start',
  [ACCOUNT_PUT]: 'northstar.ledger:capability.ledger_account_put',
};
const BOOKS_CONFIGURE = 'northstar.ledger:permission.books_configure';

test('the signed-in staff owner cannot start books or put stock accounts without the ledger grant', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { handle, pool, tenantId, environmentId, actor } = session;
      const scope = [tenantId, environmentId, f.company];
      const { entry, operationGateway, operationMediation } =
        await staffDocumentGateway(f, handle);

      // The installed release publishes both operations, bound to the
      // ledger's own capabilities and confirmed by a person.
      const catalog = await entry.run({}, (view) => {
        assert.equal(view.principalId, actor.principalId);
        return Promise.resolve(
          parsePinnedOperationCatalog(view.projections.operation.payload),
        );
      });
      for (const [operationId, capability] of Object.entries(CAPABILITIES)) {
        const operation = catalog.find((op) => op.operationId === operationId);
        assert.ok(operation, 'the release does not publish ' + operationId);
        assert.equal(operation.lifecycle, 'active');
        assert.equal(operation.confirmation, 'humanRequired');
        const effect = operation.effect;
        assert.ok(
          effect.kind === 'registeredCapabilityEffect',
          operationId + ' is not a capability operation',
        );
        assert.equal(effect.capability.targetId, capability);
      }

      // The signed-in principal's held permissions, read independently.
      const held = async (permission: string) =>
        (
          await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM platform.current_policy_memberships m
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
             JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
             WHERE (m.tenant_id,m.environment_id,m.principal_id,g.permission_id)=($1,$2,$3,$4)
               AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
               AND (m.legal_entity_id IS NULL OR m.legal_entity_id=$5)`,
            [tenantId, environmentId, actor.principalId, permission, f.company],
          )
        ).rows[0]!.n > 0;
      assert.equal(
        await held(NS + 'permission.bookkeeping_books_start_set'),
        true,
        'the owner lacks the published books-start permission',
      );
      assert.equal(
        await held(NS + 'permission.bookkeeping_account_put'),
        true,
        'the owner lacks the published account-put permission',
      );
      assert.equal(
        await held(BOOKS_CONFIGURE),
        false,
        'the staff owner unexpectedly holds the ledger books grant',
      );

      // The company record's stored revision, from the released master.
      const master = (
        await pool.query<{ tableName: string; column: string }>(
          `SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
             FROM platform.active_release_pointers p
             JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
             JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
             JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
               AND blob.artifact_kind = 'projectionChunk'
             CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
            WHERE (p.tenant_id, p.environment_id) = ($1,$2)
              AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
              AND v ? 'legalEntityMaster'`,
          [tenantId, environmentId],
        )
      ).rows;
      assert.equal(master.length, 1, 'one released legal-entity master');
      const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
      const revision = Number(
        (
          await pool.query<{ revision: string }>(
            `SELECT ${quoted(master[0]!.column)}::text AS revision
               FROM north_star_module.${quoted(master[0]!.tableName)}
              WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
            scope,
          )
        ).rows[0]!.revision,
      );
      assert.ok(revision >= 1, 'the owner company has no stored revision');

      // Everything a books start or an account put could persist.
      const books = async () => ({
        companies: (
          await pool.query(
            `SELECT to_char(books_start,'YYYY-MM-DD') AS start FROM platform.ledger_companies
             WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`,
            scope,
          )
        ).rows,
        accounts: (
          await pool.query(
            `SELECT account_id,account_code,kind_role_id,active,label FROM platform.ledger_accounts
             WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) ORDER BY account_id`,
            scope,
          )
        ).rows,
        consumed: (
          await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM platform.ledger_approval_grants
             WHERE (tenant_id,environment_id)=($1,$2) AND consumed_at IS NOT NULL`,
            [tenantId, environmentId],
          )
        ).rows[0]!.n,
      });
      const before = await books();
      assert.equal(before.consumed, 0, 'a ledger grant was already spent');

      // The owner's confirmed request through the signed-in gateway:
      // 'succeeded', or the refusal's message and code.
      const confirmed = (operationId: string, input: ImmutableJsonValue) =>
        entry
          .run({}, (view) =>
            operationGateway.invoke(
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
              operationMediation.issueInvocation(view, 'UI'),
            ),
          )
          .then(
            (result) =>
              result.outcome === 'succeeded'
                ? 'succeeded'
                : `${result.outcome} ${JSON.stringify(result)}`,
            (error: unknown) =>
              `${String((error as Error).message)} ${String((error as { code?: unknown }).code)}`,
          );

      const started = await confirmed(BOOKS_START, {
        recordId: f.company,
        expectedRevision: revision,
        arguments: {
          date: '2026-01-01',
          expectedPrior: before.companies[0]?.start ?? null,
        },
      });
      assert.match(
        started,
        /ledger\.unavailable/u,
        'the staff owner started the books without the ledger grant: ' +
          started,
      );
      for (const [code, kind, label] of [
        ['1300', 'inventory_asset', 'Inventory'],
        ['2400', 'accrued_liability', 'Received not billed'],
        ['5000', 'cost_of_sales', 'Cost of sales'],
      ] as const) {
        const put = await confirmed(ACCOUNT_PUT, {
          recordId: f.company,
          expectedRevision: revision,
          arguments: {
            code,
            kind,
            label,
            active: 'yes',
            expectedLabel: null,
            expectedActive: null,
          },
        });
        assert.match(
          put,
          /ledger\.unavailable/u,
          'the staff owner created a ' + kind + ' account: ' + put,
        );
      }
      assert.deepEqual(
        await books(),
        before,
        'a refused books start or account put persisted',
      );
    },
    { drafts: true },
  );
});
