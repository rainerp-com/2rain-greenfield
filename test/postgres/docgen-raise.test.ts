// postgres-suite: postgres-58 (estimate 240 s)
/**
 * X5-DOCGEN slice 1, Raise, on PostgreSQL through the Customize service a
 * person uses (`docs/design-notes/X5-DOCGEN.md` §3 "Record target", N1):
 *
 * - D1: an inspection raises one repair order through the repair order's own
 *   create: linked back, the name copied, its findings copied as lines whose
 *   calculated Amount (Hours x Rate) is DERIVED by the line create path on a
 *   target with NO record template binding (N1); a second press names it.
 * - D2: the repair order's company is the inspection's STORED company.
 * - D3: a role holding the generation grant but not the inspection's read
 *   grant is refused by the gateway; with the read grant it may press.
 * - A stale revision refuses, and writes nothing.
 *
 * Inspections and repair orders are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  DOCGEN,
  docgenTypes,
  raiseRepairOrder,
} from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const f = DOCGEN.field;
const local = (operationId: string) => operationId.split(':operation.')[1]!;

test(
  'X5-DOCGEN slice 1: an inspection raises one repair order with derived lines, in its own company, under both grants',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'docgen-raise',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'docgen-raise',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(activated.status, 'activated');
          };
          await ship(docgenTypes());
          await t.test(
            'the service refuses a button that carries its own IDs',
            async () => {
              const refused = await opened.service.draft(
                {
                  ...raiseRepairOrder(),
                  ids: {
                    stem: 'inspection_repair_order',
                    operationId: DOCGEN.operation,
                    permissionId: DOCGEN.permission,
                  },
                },
                'visualBuilder',
              );
              assert.deepEqual(
                refused.status === 'refused'
                  ? { code: refused.code, message: refused.message }
                  : refused,
                {
                  code: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID',
                  message: 'Button IDs are assigned when the change is saved.',
                },
              );
            },
          );
          await ship(raiseRepairOrder());

          const world = worldOver(app.runtime, String(connection.database));
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const companyB = randomUUID();
          succeeded(
            await world.invoke('legal_entity_create', {
              recordId: companyB,
              relations: {},
              values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: 'DOCGB',
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
              },
            }),
          );
          const inspection = async (
            name: string,
            company: string,
            findings: readonly [string, string, string][],
          ) => {
            const head = succeeded(
              await world.invoke('custom_inspection_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: { [f('inspection_name')]: name },
                relations: {},
              }),
            );
            let n = 0;
            for (const [part, hours, rate] of findings)
              succeeded(
                await world.invoke('custom_inspection_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: company,
                  values: {
                    [f('inspection_lines_line_number')]: String(++n),
                    [f('inspection_lines_part')]: part,
                    [f('inspection_lines_hours')]: hours,
                    [f('inspection_lines_rate')]: rate,
                  },
                  relations: { [DOCGEN.findingsParent]: head.recordId },
                }),
              );
            // A line write never moves the header's revision (A3).
            return head;
          };
          const press = (
            head: { recordId: string; revision: number },
            actor: 'manager' | 'buyer' = 'manager',
          ) =>
            world.invoke(
              local(DOCGEN.operation),
              { recordId: head.recordId, expectedRevision: head.revision },
              { actor },
            );

          // Storage, read as the test owner (never through the runtime).
          const plan = (
            await pool.query<{
              plan: {
                entities: {
                  entityId: string;
                  physicalTableName: string;
                  legalEntity?: { column: string };
                  columns: { canonicalFieldId: string; physicalName: string }[];
                }[];
                relations: {
                  relationId: string;
                  relationColumn: { physicalName: string };
                }[];
              };
            }>(
              `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
              [app.runtime.identity.tenantId],
            )
          ).rows[0]!.plan;
          const table = (entityId: string) =>
            plan.entities.find((e) => e.entityId === entityId)!;
          const tableName = (entityId: string) =>
            `north_star_module.${escapeIdentifier(table(entityId).physicalTableName)}`;
          const col = (entityId: string, fieldId: string) =>
            escapeIdentifier(
              table(entityId).columns.find(
                (c) => c.canonicalFieldId === fieldId,
              )!.physicalName,
            );
          const rel = (relationId: string) =>
            escapeIdentifier(
              plan.relations.find((r) => r.relationId === relationId)!
                .relationColumn.physicalName,
            );
          const raised = async (inspectionId: string) => {
            const heads = await pool.query<{
              record_id: string;
              name: string;
              company: string;
            }>(
              `SELECT record_id::text, ${col(DOCGEN.repair, f('repair_order_name'))} AS name,
                      ${escapeIdentifier(table(DOCGEN.repair).legalEntity!.column)}::text AS company
                 FROM ${tableName(DOCGEN.repair)}
                WHERE tenant_id = $1 AND ${rel(DOCGEN.backLink)} = $2 AND archived_at IS NULL`,
              [app.runtime.identity.tenantId, inspectionId],
            );
            const lines = heads.rows[0]
              ? (
                  await pool.query<{
                    number: string;
                    part: string;
                    amount: string | null;
                  }>(
                    `SELECT ${col(DOCGEN.repairLines, f('repair_order_lines_line_number'))}::text AS number,
                            ${col(DOCGEN.repairLines, f('repair_order_lines_part'))} AS part,
                            ${col(DOCGEN.repairLines, f('repair_order_lines_amount'))}::text AS amount
                       FROM ${tableName(DOCGEN.repairLines)}
                      WHERE tenant_id = $1 AND ${rel(DOCGEN.repairLinesParent)} = $2 AND archived_at IS NULL
                      ORDER BY 1`,
                    [app.runtime.identity.tenantId, heads.rows[0].record_id],
                  )
                ).rows
              : [];
            return { heads: heads.rows, lines };
          };

          const ins9 = await inspection('INS-9 excavator EX-7', COMPANY, [
            ['Hose', '1.5', '90'],
            ['Clamp', '1', '10.25'],
          ]);

          await t.test(
            'a stale revision refuses and creates nothing',
            async () => {
              await assert.rejects(
                press({ recordId: ins9.recordId, revision: ins9.revision + 1 }),
                /Something changed on this record/u,
                'a stale revision must refuse and create nothing',
              );
              assert.deepEqual((await raised(ins9.recordId)).heads, []);
            },
          );

          await t.test(
            'D1: INS-9 raises RP-4 once, linked, its name and findings copied; a calculated Amount on the target line is derived (no template binding)',
            async () => {
              succeeded(await press(ins9));
              const made = await raised(ins9.recordId);
              assert.equal(made.heads.length, 1, 'one repair order links back');
              assert.equal(made.heads[0]!.name, 'INS-9 excavator EX-7');
              assert.deepEqual(
                made.lines.map((l) => [l.number, l.part, l.amount]),
                [
                  ['1', 'Hose', '135.00'],
                  ['2', 'Clamp', '10.25'],
                ],
                'each line is numbered and its Amount derived as Hours x Rate by the line create path',
              );
            },
          );

          await t.test(
            'D1: a second press names the repair order it made and creates nothing',
            async () => {
              await assert.rejects(
                press(ins9),
                /already raised one/u,
                'a second press must refuse while the repair order links back',
              );
              assert.equal((await raised(ins9.recordId)).heads.length, 1);
            },
          );

          await t.test(
            'D2: an inspection stored in company B raises its repair order in company B, from a screen that sees both',
            async () => {
              const insB = await inspection('INS-12 loader', companyB, [
                ['Filter', '0.5', '80'],
              ]);
              succeeded(await press(insB));
              const made = await raised(insB.recordId);
              assert.deepEqual(
                made.heads.map((h) => h.company),
                [companyB],
                "the repair order's company is the inspection's stored company",
              );
              assert.deepEqual(
                made.lines.map((l) => l.amount),
                ['40.00'],
                'the company B line Amount is derived as well',
              );
            },
          );

          await t.test(
            "D3: the generation grant without the inspection's read grant is refused; with it the press runs",
            async () => {
              const admin = pool;
              const scope = (
                await admin.query<{ tenant: string; environment: string }>(
                  `SELECT tenant_id::text AS tenant, environment_id::text AS environment
                     FROM platform.active_release_pointers WHERE tenant_id = $1`,
                  [app.runtime.identity.tenantId],
                )
              ).rows[0]!;
              // The buyer's demo role holds every released grant, these two
              // included; its inspection read grant is revoked, then restored.
              const grant = (permissionId: string, revoked: boolean) =>
                admin.query(
                  `UPDATE platform.current_policy_permission_grants g
                      SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
                     FROM platform.current_policy_roles r
                    WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                      AND r.role_key = 'local-demo-full-release'
                      AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`,
                  [scope.tenant, scope.environment, permissionId],
                );
              const held = await admin.query(
                `SELECT g.permission_id FROM platform.current_policy_permission_grants g
                   JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                  WHERE r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL
                    AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = ANY($3)`,
                [
                  scope.tenant,
                  scope.environment,
                  [DOCGEN.permission, `${NS}permission.custom_inspection_read`],
                ],
              );
              assert.equal(
                held.rowCount,
                2,
                'the buyer holds the generation grant and the inspection read grant',
              );
              await grant(`${NS}permission.custom_inspection_read`, true);
              const insBuyer = await inspection('INS-14 pump', COMPANY, [
                ['Seal', '1', '30'],
              ]);
              await assert.rejects(
                press(insBuyer, 'buyer'),
                (error: unknown) =>
                  /denied|policy/iu.test(
                    `${String((error as { code?: unknown }).code)} ${String(error)}`,
                  ),
                'without the inspection read grant the gateway refuses',
              );
              assert.deepEqual(
                (await raised(insBuyer.recordId)).heads,
                [],
                'nothing is raised without the inspection read grant',
              );
              await grant(`${NS}permission.custom_inspection_read`, false);
              succeeded(await press(insBuyer, 'buyer'));
              assert.equal((await raised(insBuyer.recordId)).heads.length, 1);
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
