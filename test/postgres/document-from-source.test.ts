// postgres-suite: postgres-486 (estimate 272 s)
/**
 * DOCUMENT-FROM-SOURCE-1 on PostgreSQL, through the Customize service a
 * person uses. Both buttons are drafted from the shared catalog (the choice
 * the screen form and the AI drafter submit), approved and activated, then
 * pressed by a person:
 *
 * - A job-like record raises one draft purchase order, through the purchase
 *   order's own create, for only the lines short of what they need, each
 *   ordered for the difference; a second press raises nothing; a retry of
 *   the made press replays it; a record with nothing short refuses.
 * - A contract-like record raises one draft sales order with its lines.
 * - Without the sales order's own create grant, or its line create grant,
 *   the press is refused and nothing is created.
 * - A line stored in another company under the job is never copied.
 *
 * "Service job" and "Service contract" are test names only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { draftDocumentGeneration } from '../../packages/customization/src/index.js';
import { NAMES } from '../agent/arrange.js';
import { COMPANY, seededId, worldOver } from '../agent/agent-world.js';
import { priceDemoNotebook } from '../helpers/price-demo-notebook.js';
import {
  FROM_SOURCE as S,
  fromSourceChoice,
  fromSourceTypes,
  raiseContractOrder,
  raiseShortParts,
} from '../helpers/document-from-source-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const c = S.custom;
const a = S.app;
const local = (operationId: string) => operationId.split(':operation.')[1]!;

test(
  'DOCUMENT-FROM-SOURCE-1: owner-built records raise a draft purchase order for their short lines and a draft sales order',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'document-from-source',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'document-from-source',
        };
        // The seeded demo company: a sales order prices a real catalog item
        // for a real customer through its own create.
        const app = await startComposedApplication({
          ...options,
          port: 0,
          seedProfile: 'distributor',
        });
        await priceDemoNotebook(app.runtime);
        const customer = seededId(NAMES.lethbridge);
        const notebook = seededId(NAMES.notebook);
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(activated.status, 'activated');
          };
          await ship(fromSourceTypes());
          // The buttons as the form and the drafter make them: from the
          // live catalog of the active release.
          const offered = (await opened.service.targets()).documentGenerations;
          assert.ok(offered?.length, 'the live catalog lists the buttons');
          await ship({
            kind: 'changeSet',
            patches: [raiseShortParts(), raiseContractOrder()].map((member) =>
              draftDocumentGeneration(offered, fromSourceChoice(member)),
            ),
          });

          const world = worldOver(app.runtime, String(connection.database));
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const raisedBy = (outcome: unknown) => {
            succeeded(outcome as { outcome: string });
            return (
              outcome as {
                capabilityResult: { raised: string[]; notes: string[] };
              }
            ).capabilityResult;
          };
          const companyB = randomUUID();
          succeeded(
            await world.invoke('legal_entity_create', {
              recordId: companyB,
              relations: {},
              values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: 'DFSB',
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
              },
            }),
          );

          const job = async (
            name: string,
            lines: readonly [string, string, string | null][],
          ) => {
            const head = succeeded(
              await world.invoke('custom_service_job_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [c('service_job_name')]: name,
                  [c('service_job_supplier_id')]: 'SUP-7',
                  [c('service_job_currency_code')]: 'CAD',
                },
                relations: {},
              }),
            );
            const ids: string[] = [];
            let n = 0;
            for (const [item, needed, have] of lines)
              ids.push(
                succeeded(
                  await world.invoke('custom_service_job_lines_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [c('service_job_lines_line_number')]: String(++n),
                      [c('service_job_lines_item')]: item,
                      [c('service_job_lines_needed')]: needed,
                      ...(have !== null && {
                        [c('service_job_lines_on_hand')]: have,
                      }),
                    },
                    relations: { [S.jobLinesParent]: head.recordId },
                  }),
                ).recordId,
              );
            return { ...head, lines: ids };
          };
          const contract = async (
            name: string,
            lines: readonly [string, string, string, string][],
          ) => {
            const head = succeeded(
              await world.invoke('custom_service_contract_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [c('service_contract_name')]: name,
                  [c('service_contract_customer_id')]: customer,
                  [c('service_contract_currency_code')]: 'CAD',
                },
                relations: {},
              }),
            );
            let n = 0;
            for (const [item, unit, quantity, rate] of lines)
              succeeded(
                await world.invoke('custom_service_contract_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [c('service_contract_lines_line_number')]: String(++n),
                    [c('service_contract_lines_item')]: item,
                    [c('service_contract_lines_unit')]: unit,
                    [c('service_contract_lines_quantity')]: quantity,
                    [c('service_contract_lines_rate')]: rate,
                  },
                  relations: { [S.contractLinesParent]: head.recordId },
                }),
              );
            return head;
          };
          const press = (
            head: { recordId: string; revision: number },
            operation: string,
            idempotencyKey: string = randomUUID(),
          ) =>
            world.invoke(
              local(operation),
              { recordId: head.recordId, expectedRevision: head.revision },
              { actor: 'buyer', idempotencyKey },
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
                (x) => x.canonicalFieldId === fieldId,
              )!.physicalName,
            );
          const stateCol = (entityId: string) =>
            escapeIdentifier(
              table(entityId).columns.find((x) =>
                x.canonicalFieldId.startsWith(`${NS}derived_state_field.`),
              )!.physicalName,
            );
          const rel = (relationId: string) =>
            escapeIdentifier(
              plan.relations.find((r) => r.relationId === relationId)!
                .relationColumn.physicalName,
            );
          const companyCol = (entityId: string) =>
            escapeIdentifier(table(entityId).legalEntity!.column);
          /** The made documents' heads and lines (item, quantity, price). */
          const documents = async (
            kind: 'purchase' | 'sales',
            recordIds: readonly string[],
          ) => {
            const head = kind === 'purchase' ? S.purchaseOrder : S.salesOrder;
            const lines =
              kind === 'purchase' ? S.purchaseOrderLines : S.salesOrderLines;
            const parent =
              kind === 'purchase'
                ? S.purchaseOrderLinesParent
                : S.salesOrderLinesParent;
            const p = kind === 'purchase' ? 'purchase_order' : 'sales_order';
            const party =
              kind === 'purchase'
                ? 'purchase_order_supplier_party_id'
                : 'sales_order_customer_party_id';
            const heads = await pool.query<{
              record_id: string;
              state: string;
              party: string;
              currency: string;
              notes: string;
              dated: boolean;
              company: string;
            }>(
              `SELECT record_id::text, ${stateCol(head)}::text AS state,
                      ${col(head, a(party))} AS party,
                      ${col(head, a(`${p}_currency`))} AS currency,
                      ${col(head, a(`${p}_notes`))} AS notes,
                      ${col(head, a(`${p}_order_date`))} IS NOT NULL AS dated,
                      ${companyCol(head)}::text AS company
                 FROM ${tableName(head)}
                WHERE tenant_id = $1 AND record_id = ANY($2::uuid[]) AND archived_at IS NULL`,
              [app.runtime.identity.tenantId, recordIds],
            );
            const rows = await pool.query<{
              item: string;
              qty: string;
              price: string | null;
            }>(
              `SELECT ${col(lines, a(`${p}_line_item_id`))} AS item,
                      ${col(lines, a(`${p}_line_ordered_quantity`))}::numeric::text AS qty,
                      ${kind === 'sales' ? `${col(lines, a('sales_order_line_unit_price'))}::numeric::text` : 'NULL::text'} AS price
                 FROM ${tableName(lines)}
                WHERE tenant_id = $1 AND ${rel(parent)} = ANY($2::uuid[]) AND archived_at IS NULL
                ORDER BY ${col(lines, a(`${p}_line_line_number`))}`,
              [app.runtime.identity.tenantId, recordIds],
            );
            return {
              heads: heads.rows,
              lines: rows.rows.map((r) => [
                r.item,
                Number(r.qty),
                ...(kind === 'sales' ? [Number(r.price)] : []),
              ]),
            };
          };
          const countOf = async (entityId: string) =>
            Number(
              (
                await pool.query<{ n: string }>(
                  `SELECT count(*)::text AS n FROM ${tableName(entityId)} WHERE tenant_id = $1`,
                  [app.runtime.identity.tenantId],
                )
              ).rows[0]!.n,
            );
          const policyScope = async () =>
            (
              await pool.query<{ tenant: string; environment: string }>(
                `SELECT tenant_id::text AS tenant, environment_id::text AS environment
                   FROM platform.active_release_pointers WHERE tenant_id = $1`,
                [app.runtime.identity.tenantId],
              )
            ).rows[0]!;
          // Revokes (or restores) one grant of the buyer's demo role, which
          // holds every released grant.
          const grant = async (permissionId: string, revoked: boolean) => {
            const scope = await policyScope();
            const changed = await pool.query(
              `UPDATE platform.current_policy_permission_grants g
                  SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                  AND r.role_key = 'local-demo-full-release'
                  AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`,
              [scope.tenant, scope.environment, permissionId],
            );
            assert.equal(
              changed.rowCount,
              1,
              `the buyer holds ${permissionId}`,
            );
          };

          await t.test(
            'a job raises one draft purchase order for only the lines it lacks, each for the difference; a second press raises nothing',
            async () => {
              const j = await job('JOB-1 pump overhaul', [
                ['SEAL-4', '5', '2'],
                ['BOLT-10', '3', '3'],
                ['GASKET-2', '4', null],
                ['RING-8', '1', '6'],
              ]);
              const result = raisedBy(await press(j, S.poOperation));
              assert.match(result.notes[0]!, /^Raised PO-\d+\.$/u);
              const made = await documents('purchase', result.raised);
              assert.deepEqual(
                made.heads.map((h) => [
                  h.state.endsWith('purchase_order_draft'),
                  h.party,
                  h.currency,
                  h.notes,
                  h.dated,
                  h.company,
                ]),
                [[true, 'SUP-7', 'CAD', 'JOB-1 pump overhaul', true, COMPANY]],
                'one draft purchase order in the job company',
              );
              assert.deepEqual(
                made.lines,
                [
                  ['SEAL-4', 3],
                  ['GASKET-2', 4],
                ],
                'only the short lines, each ordered for what it lacks',
              );
              const orders = await countOf(S.purchaseOrder);
              await assert.rejects(
                press(j, S.poOperation),
                /Order missing parts: this record already raised one\./u,
                'a second press raises no second purchase order',
              );
              assert.equal(await countOf(S.purchaseOrder), orders);
            },
          );

          await t.test(
            'a retry of a made press replays it; a job with nothing short refuses and creates nothing',
            async () => {
              const j = await job('JOB-2 retry', [['SEAL-4', '2', '0']]);
              const key = randomUUID();
              const first = raisedBy(await press(j, S.poOperation, key));
              const orders = await countOf(S.purchaseOrder);
              const again = raisedBy(await press(j, S.poOperation, key));
              assert.deepEqual(again, first, 'the retry names the same order');
              assert.equal(await countOf(S.purchaseOrder), orders);
              const covered = await job('JOB-3 covered', [
                ['SEAL-4', '2', '2'],
                ['BOLT-10', '1', '5'],
              ]);
              await assert.rejects(
                press(covered, S.poOperation),
                /Order missing parts: no line of this record is short\./u,
              );
              assert.equal(await countOf(S.purchaseOrder), orders);
            },
          );

          await t.test(
            'a contract raises one draft sales order with its lines, in its company, priced by the sales order itself',
            async () => {
              const k = await contract('CON-1 maintenance', [
                [notebook, 'EA', '2', '10'],
                [notebook, 'EA', '3', '10'],
              ]);
              const result = raisedBy(await press(k, S.soOperation));
              const made = await documents('sales', result.raised);
              assert.deepEqual(
                made.heads.map((h) => [
                  h.state.endsWith('sales_order_draft'),
                  h.party,
                  h.currency,
                  h.notes,
                  h.dated,
                  h.company,
                ]),
                [[true, customer, 'CAD', 'CON-1 maintenance', true, COMPANY]],
              );
              assert.deepEqual(made.lines, [
                [notebook, 2, 10],
                [notebook, 3, 10],
              ]);
              // The sales order's own pricing still decides: a copied rate
              // that differs from the catalog price is an override the
              // person must be allowed to make, and nothing is created.
              const orders = await countOf(S.salesOrder);
              const off = await contract('CON-3 other rate', [
                [notebook, 'EA', '1', '150'],
              ]);
              await assert.rejects(
                press(off, S.soOperation),
                /Permission to override this value is required/u,
              );
              assert.equal(await countOf(S.salesOrder), orders);
            },
          );

          await t.test(
            "without the sales order's own create grant, or its line create grant, the press is refused and nothing is created",
            async () => {
              for (const permission of [
                S.soCreatePermission,
                S.soLineCreatePermission,
              ]) {
                const orders = await countOf(S.salesOrder);
                await grant(permission, true);
                try {
                  const k = await contract('CON-2 no grant', [
                    [notebook, 'EA', '1', '10'],
                  ]);
                  await assert.rejects(
                    press(k, S.soOperation),
                    /you need permission to create this record in this company/u,
                    `without ${permission} the press is refused`,
                  );
                } finally {
                  await grant(permission, false);
                }
                assert.equal(await countOf(S.salesOrder), orders);
              }
            },
          );

          await t.test(
            'a line stored in another company under the job is never copied',
            async () => {
              const j = await job('JOB-4 crossed', [
                ['SEAL-4', '2', '0'],
                ['FOREIGN-1', '9', '0'],
              ]);
              // The second line is moved to company B behind the runtime's
              // back (the owner connection, triggers off for this write).
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SET LOCAL session_replication_role = 'replica'",
                );
                const moved = await client.query(
                  `UPDATE ${tableName(S.jobLines)} SET ${companyCol(S.jobLines)} = $1
                    WHERE tenant_id = $2 AND record_id = $3`,
                  [companyB, app.runtime.identity.tenantId, j.lines[1]],
                );
                assert.equal(moved.rowCount, 1);
                await client.query('COMMIT');
              } finally {
                client.release();
              }
              const result = raisedBy(await press(j, S.poOperation));
              assert.deepEqual(
                (await documents('purchase', result.raised)).lines,
                [['SEAL-4', 2]],
                "only the job company's own lines are copied",
              );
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
