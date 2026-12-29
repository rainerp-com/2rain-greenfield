// postgres-suite: postgres-576 (estimate 200 s)
/**
 * ROLE-CHOICES-1: "Reads figures in reports" on a role held in one company. A
 * report over invoices by customer, asked through the real gateway: with the
 * tick and the reads it is answered, for its own company only; without the
 * tick, without the read of the invoices or without the customers' tick it is
 * withheld or its customers are, and no tick exports it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  ReportChoicesSchema,
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import { draftReport } from '../../packages/customization/src/report-revision.js';
import type { ReportRequest } from '../../packages/runtime/src/declared-report.js';
import { COMPANY } from '../agent/agent-world.js';
import { singleTransitionApplication } from '../helpers/application-before-stock-count-workflow.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';

test(
  'a tick reads the figures of a report only over what the same role may read',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'role-figures',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://postgres@127.0.0.1:${connection.port}/postgres`,
          tenantSlug: 'role-figures',
          compiledApplication:
            singleTransitionApplication(firstPartyAuthored).release,
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const target = (await opened.service.targets()).reports!.find((one) =>
            one.source.entityId.endsWith(':entity.customer_invoice'),
          )!;
          const id = (suffix: string) =>
            target.fields.find((one) =>
              one.operand.fieldId.endsWith(`_${suffix}`),
            )!.operand.fieldId;
          const report = draftReport(
            target,
            'Balance by customer',
            ReportChoicesSchema.parse({
              dimensions: [
                { kind: 'direct', fieldId: id('customer_party_id') },
              ],
              filters: [],
              measures: [
                {
                  kind: 'inline',
                  operator: { kind: 'sum', fieldId: id('balance') },
                  measureId: `${NS}measure.custom_balance`,
                  label: 'Balance',
                },
              ],
              outputs: [{ kind: 'table' }, { kind: 'csv' }],
            }),
          );
          const draft = await opened.service.draft(report, 'visualBuilder');
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await opened.service.approve(draft.patchId);
          await opened.service.activate(draft.patchId);

          const { tenantId, environmentId, principalId } = app.runtime.identity;
          const { app: live } = (
            await pool.query<{ app: Record<string, unknown> }>(
              `SELECT platform.document_app($1, $2, release_id) AS app
                 FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1, $2)`,
              [tenantId, environmentId],
            )
          ).rows[0]!;
          const boundary = [
            ['semantic-query-boundary', 'gateway.semantic-query'],
            ['semantic-operation-boundary', 'gateway.semantic-operation'],
            ['legal-entity-read-scope', 'scope.legal-entity'],
          ].map(([permission, resource]) => [
            `northstar.runtime:permission.${permission}`,
            `northstar.runtime:${resource}`,
          ]);
          const hold = async (
            reads: readonly string[],
            choices: readonly RoleChoice[],
          ) => {
            await pool.query(
              `UPDATE platform.current_policy_memberships SET revoked_at = now()
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
              [tenantId, environmentId, principalId],
            );
            const role = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)',
              [tenantId, environmentId, role, `figures-${role}`],
            );
            const permissions = reads.map(
              (type) => `${NS}permission.${type}_read`,
            );
            for (const [permission, resource] of [
              ...boundary,
              ...reads.map((type, index) => [
                permissions[index],
                `${NS}entity.${type}`,
              ]),
              ...roleChoiceGrants(live, {
                applicationPermissions: permissions,
                choices,
              }),
            ])
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)',
                [tenantId, environmentId, role, permission, resource],
              );
            await pool.query(
              `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
               VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
              [tenantId, environmentId, principalId, role, COMPANY],
            );
          };
          const run = (more: Partial<ReportRequest> = {}) =>
            app.runtime.entry.run({}, (view) =>
              app.runtime.queryGateway.invokeGrouped(view, {
                queryId: reportQueryId(report.reportId),
                company: COMPANY,
                parameters: {},
                pageSize: 5,
                ...more,
              }),
            );
          const withheld = { kind: 'unavailable' };

          await t.test('without the tick it is withheld', async () => {
            await hold(['customer_invoice'], []);
            assert.deepEqual(await run(), withheld);
          });
          await t.test('with it, over what the role reads', async () => {
            await hold(['customer_invoice'], ['customers', 'reportFigures']);
            const page = await run();
            assert.equal(page.kind, 'page', JSON.stringify(page));
            assert.ok(page.kind === 'page');
            // Never as a file, and never for another company.
            assert.deepEqual(
              await run({ export: { resultDigest: page.resultDigest } }),
              withheld,
            );
            assert.deepEqual(await run({ company: randomUUID() }), withheld);
          });
          await t.test('not over invoices the role may not read', async () => {
            await hold(['sales_order'], ['customers', 'reportFigures']);
            assert.deepEqual(await run(), withheld);
          });
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
