// postgres-suite: postgres-714 (estimate 80 s)
/**
 * STOCK-REASON-1: what a company chose stands through a start, a new version of
 * the application, a change of its own and the way back; and who was asked
 * before this came is asked after it. A new company alone begins without.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { provisionInventoryScope } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withOurs } from '../helpers/shipped-version.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';

/** The application, and a version of ours that follows it. */
const older = readCompiledRelease('apps/web/release/app.compiled') as unknown;
const newer = nextPlatformRelease(
  older,
  withOurs([{ label: 'Crate count' }], '1.0.0'),
);
const N = 'northstar.app:';
const SECOND = randomUUID();
const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;

test(
  'a start, an upgrade and the way back keep what each company chose',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'stock-reason-versions',
      async ({ connection, pool }) => {
        const at = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'stock-reason',
        };
        /** What each company asks, on the version that is live. */
        const stand = async (when: string, first: boolean, second: boolean) => {
          const { rows } = await pool.query<{ words: boolean; live: boolean }>(
            `SELECT c.adjustment_reason_requirement='codeAndNarrative' AS words,c.contract_release_root=r.content_hash AS live
                 FROM platform.inventory_posting_configurations c
                 JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
                 JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
                ORDER BY c.legal_entity_id<>$1`,
            [COMPANY],
          );
          assert.deepEqual(
            rows,
            [first, second].map((words) => ({ words, live: true })),
            when,
          );
        };
        const versions = async () =>
          (
            await pool.query<{ id: string }>(
              'SELECT release_id::text AS id FROM platform.active_release_pointers',
            )
          ).rows[0]!.id;
        const first = await startComposedApplication({
          ...at,
          compiledApplication: older as never,
          port: 0,
        });
        const { tenantId, environmentId } = first.runtime.identity;
        const owner = await seatStaffAccount(
          pool,
          { tenantId, environmentId },
          'staff-owner',
        );
        const choose = async (company: string, ask: boolean) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL ROLE north_star_runtime');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [tenantId, environmentId, owner],
            );
            await client.query('SELECT platform.stock_reason_set($1,$2)', [
              company,
              ask,
            ]);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        try {
          assert.deepEqual(
            (
              await pool.query(
                'SELECT adjustment_reason_requirement AS asked FROM platform.inventory_posting_configurations',
              )
            ).rows,
            [{ asked: 'codeOnly' }],
            'how a new one begins',
          );
          // What every installer before this one wrote, and no history of it;
          // and a second company beside it, which chose for itself.
          await pool.query(
            "UPDATE platform.inventory_posting_configurations SET adjustment_reason_requirement='codeAndNarrative'",
          );
          const { operationGateway, operationMediation, entry } = first.runtime;
          await entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: `${N}operation.legal_entity_create`,
                  input: {
                    recordId: SECOND,
                    values: {
                      [`${N}field.legal_entity_code`]: 'HARBOUR',
                      [`${N}field.legal_entity_name`]: 'Harbour Kites',
                      [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
                      [`${N}field.legal_entity_is_default`]: false,
                    },
                    relations: {},
                  },
                  idempotencyKey: randomUUID(),
                  confirmationGrant: null,
                },
                operationMediation.issueInvocation(view, 'UI'),
              ),
          );
          await pool.query(
            `INSERT INTO platform.inventory_posting_configurations
                 SELECT (jsonb_populate_record(NULL::platform.inventory_posting_configurations,to_jsonb(c)||jsonb_build_object('legal_entity_id',$1::text))).*
                   FROM platform.inventory_posting_configurations c`,
            [SECOND],
          );
          await choose(SECOND, false);
        } finally {
          await first.close();
        }
        const again = await startComposedApplication({
          ...at,
          compiledApplication: older as never,
          port: 0,
        });
        await again.close();
        await stand('after a start', true, false);
        // The application of before asks for words at every start.
        for (const adjustmentReasonRequirement of [
          'codeAndNarrative',
          'codeOnly',
        ] as const)
          await provisionInventoryScope(
            pool,
            { tenantId, environmentId } as never,
            '0'.repeat(64),
            {
              ...COMPOSED_APPLICATION_INVENTORY_SCOPE,
              adjustmentReasonRequirement,
            },
          );
        await stand('whatever an installer asks for', true, false);
        // Every other setting is still compared.
        await assert.rejects(
          provisionInventoryScope(
            pool,
            { tenantId, environmentId } as never,
            '0'.repeat(64),
            {
              ...COMPOSED_APPLICATION_INVENTORY_SCOPE,
              transferReasonRequirement: 'codeAndNarrative',
            },
          ),
          /INVENTORY_POSTING_CONFIGURATION_CONFLICT/u,
        );

        const old = await versions();
        const next = await startComposedApplication({
          ...at,
          compiledApplication: newer,
          port: 0,
        });
        await next.close();
        assert.notEqual(await versions(), old, 'no new version was taken');
        await stand('after an upgrade', true, false);

        // A change of its own, chosen anew on it, and one version back.
        const upgraded = await versions();
        const opened = await openCustomizeService({
          ...at,
          compiledApplication: newer,
        });
        try {
          const drafted = await opened.service.draft(
            {
              kind: 'addField',
              entity: 'northstar.app:entity.party',
              screens: 'record',
              field: { type: 'text', label: 'Dock note' },
            },
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          await opened.service.activate(drafted.patchId);
          assert.notEqual(await versions(), upgraded);
          await stand('after a change', true, false);
          // Each chooses otherwise on it: the way back takes nothing of that.
          await choose(COMPANY, false);
          await choose(SECOND, true);
          await opened.service.rollback();
        } finally {
          await opened.close();
        }
        assert.equal(await versions(), upgraded, 'it did not go back');
        await stand('after the way back', false, true);
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
