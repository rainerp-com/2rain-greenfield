// postgres-suite: postgres-64 (estimate 120 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// BUDGET-1 (record half): a budget is a Books record a person enters through
// the product's gateway. Amounts are exact to the cent (a finer amount is
// refused, never rounded); an Approved or Superseded budget and its lines are
// frozen; seeing and editing are separate grants; and nothing a budget does
// writes the journal.

const NS = 'northstar.app:';
const field = (local: string) => `${NS}field.${local}`;
const option = (local: string) => `${NS}option.${local}`;
const RELATION = `${NS}relation.bookkeeping_budget_line_budget`;
const BUDGET_ENTITY = `${NS}entity.bookkeeping_budget`;
const LINE_ENTITY = `${NS}entity.bookkeeping_budget_line`;
const STATE_FIELD = `${NS}derived_state_field.machine.bookkeeping_budget_lifecycle`;

interface StorageEntity {
  physicalTableName: string;
  columns: { canonicalFieldId: string; physicalName: string }[];
  optimisticRevision: { column: string };
}
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

test(
  'ledger budget: a budget is entered exact to the cent, frozen once approved, permissioned, and never posts',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'ledger-budget',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const tenantSlug = 'ledger-budget';
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug,
        });
        try {
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment
                 FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
                WHERE tn.slug = $1`,
              [tenantSlug],
            )
          ).rows[0]!;
          const storage = async (entityId: string) =>
            (
              await pool.query<{ entity: StorageEntity }>(
                `SELECT v AS entity FROM platform.active_release_pointers p
                   JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                   JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                   JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                     AND blob.artifact_kind = 'projectionChunk'
                   CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
                  WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                    AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                    AND v->>'entityId' = $3`,
                [tenant, environment, entityId],
              )
            ).rows[0]!.entity;
          const budgetTable = await storage(BUDGET_ENTITY);
          const lineTable = await storage(LINE_ENTITY);
          const column = (entity: StorageEntity, fieldId: string) =>
            quoted(
              entity.columns.find((col) => col.canonicalFieldId === fieldId)!
                .physicalName,
            );
          const budgetRow = async (budget: string) =>
            (
              await pool.query<{ revision: string; state: string }>(
                `SELECT ${quoted(budgetTable.optimisticRevision.column)}::text AS revision,
                        ${column(budgetTable, STATE_FIELD)} AS state
                   FROM north_star_module.${quoted(budgetTable.physicalTableName)}
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [tenant, environment, budget],
              )
            ).rows[0]!;
          const revisionOf = async (budget: string) =>
            Number((await budgetRow(budget)).revision);
          const lineRow = async (line: string) =>
            (
              await pool.query<{ amount: string; revision: string }>(
                `SELECT ${column(lineTable, field('bookkeeping_budget_line_amount'))}::text AS amount,
                        ${quoted(lineTable.optimisticRevision.column)}::text AS revision
                   FROM north_star_module.${quoted(lineTable.physicalTableName)}
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [tenant, environment, line],
              )
            ).rows[0];
          const journal = async () =>
            (
              await pool.query<{ entries: number; lines: number }>(
                `SELECT (SELECT count(*)::int FROM platform.ledger_entries) AS entries,
                        (SELECT count(*)::int FROM platform.ledger_lines) AS lines`,
              )
            ).rows[0]!;
          const revoke = (permission: string, revoked: boolean) =>
            pool.query(
              `UPDATE platform.current_policy_permission_grants
                  SET revoked_at = CASE WHEN $4 THEN clock_timestamp() ELSE NULL END
                WHERE (tenant_id, environment_id, permission_id) = ($1,$2,$3)`,
              [tenant, environment, `${NS}permission.${permission}`, revoked],
            );

          const local = { headers: { authorization: 'local' } };
          const viaGateway = (local_: string, input: object) =>
            app.runtime.entry
              .run(local, async (view) => {
                const operationId = `${NS}operation.${local_}`;
                return app.runtime.operationGateway.invoke(
                  view,
                  {
                    confirmationGrant: local_.endsWith('_archive')
                      ? app.runtime.operationMediation.issueConfirmationGrant(
                          view,
                          operationId,
                          input as never,
                        )
                      : null,
                    idempotencyKey: randomUUID(),
                    input: input as never,
                    operationId,
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  },
                  app.runtime.operationMediation.issueInvocation(view, 'UI'),
                );
              })
              .then(
                (result) =>
                  result.outcome === 'succeeded'
                    ? 'succeeded'
                    : `${result.outcome} ${String(result.unsupportedReason)}`,
                (error: unknown) =>
                  `${String((error as Error).message)} ${String((error as { code?: unknown }).code)}`,
              );
          const listBudgets = () =>
            app.runtime.entry
              .run(local, (view) =>
                app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}query.bookkeeping_budget_list`,
                  arguments: {
                    includeArchived: false,
                    [`${NS}parameter.bookkeeping_budget_list_legal_entity_scope`]:
                      COMPANY,
                    list: {
                      cursor: null,
                      matchMode: 'substring',
                      pageSize: 100,
                      relationLabels: [],
                      schemaVersion: SHARED_LIST_QUERY_VERSION,
                      search: '',
                      sort: [],
                    },
                  },
                }),
              )
              .then(
                (result) => result.records.map((record) => record.recordId),
                (error: unknown) =>
                  `refused ${String((error as Error).message)}`,
              );
          const ok = (outcome: string, label: string) =>
            assert.equal(outcome, 'succeeded', `${label}: ${outcome}`);
          const budgetOf = async (name = 'FY2026 plan') => {
            const budget = randomUUID();
            ok(
              await viaGateway('bookkeeping_budget_create', {
                recordId: budget,
                legalEntityId: COMPANY,
                relations: {},
                values: {
                  [field('bookkeeping_budget_name')]: name,
                  [field('bookkeeping_budget_fiscal_year')]: '2026',
                  [field('bookkeeping_budget_scenario')]: 'Base',
                  [field('bookkeeping_budget_currency')]: 'CAD',
                },
              }),
              'a budget was not created',
            );
            return budget;
          };
          const lineCreate = (
            budget: string,
            amount: string,
            period = 1,
            recordId = randomUUID(),
          ) =>
            viaGateway('bookkeeping_budget_line_create', {
              recordId,
              legalEntityId: COMPANY,
              relations: { [RELATION]: budget },
              values: {
                [field('bookkeeping_budget_line_account_code')]: '5100',
                [field('bookkeeping_budget_line_cost_object')]: 'PRJ-7',
                [field('bookkeeping_budget_line_period')]: option(
                  `bookkeeping_budget_line_period_${String(period)}`,
                ),
                [field('bookkeeping_budget_line_amount')]: amount,
              },
            });
          const before = await journal();

          await t.test(
            'an amount is stored exactly to the cent; a finer amount is refused, never rounded',
            async () => {
              const budget = await budgetOf();
              const line = randomUUID();
              ok(await lineCreate(budget, '1200.55', 1, line), 'cent line');
              assert.equal((await lineRow(line))!.amount, '1200.55');
              const negative = randomUUID();
              ok(
                await lineCreate(budget, '-0.01', 2, negative),
                'a negative cent',
              );
              assert.equal((await lineRow(negative))!.amount, '-0.01');
              const finer = randomUUID();
              assert.notEqual(
                await lineCreate(budget, '10.005', 3, finer),
                'succeeded',
                'an amount finer than the cent was admitted',
              );
              assert.equal(await lineRow(finer), undefined);
              assert.notEqual(
                await lineCreate(budget, '1', 13),
                'succeeded',
                'a period outside 1-12 was admitted',
              );
            },
          );

          await t.test(
            'an Approved budget and its lines are frozen; Superseded is final',
            async () => {
              const budget = await budgetOf('Frozen plan');
              const line = randomUUID();
              ok(await lineCreate(budget, '500', 4, line), 'line');
              ok(
                await viaGateway('bookkeeping_budget_approve', {
                  recordId: budget,
                  expectedRevision: await revisionOf(budget),
                }),
                'approve',
              );
              assert.equal(
                (await budgetRow(budget)).state,
                `${NS}state.bookkeeping_budget_state_approved`,
              );
              const attempts = async (label: string) => {
                const stored = (await lineRow(line))!;
                const outcomes = {
                  header: await viaGateway('bookkeeping_budget_update', {
                    recordId: budget,
                    expectedRevision: await revisionOf(budget),
                    patch: { [field('bookkeeping_budget_name')]: 'Changed' },
                  }),
                  lineCreate: await lineCreate(budget, '1', 5),
                  lineUpdate: await viaGateway(
                    'bookkeeping_budget_line_update',
                    {
                      recordId: line,
                      expectedRevision: Number(stored.revision),
                      patch: {
                        [field('bookkeeping_budget_line_amount')]: '999',
                      },
                    },
                  ),
                  lineArchive: await viaGateway(
                    'bookkeeping_budget_line_archive',
                    {
                      recordId: line,
                      expectedRevision: Number(stored.revision),
                    },
                  ),
                };
                for (const [write, outcome] of Object.entries(outcomes))
                  assert.notEqual(
                    outcome,
                    'succeeded',
                    `${write} on a ${label} budget was admitted`,
                  );
                assert.equal((await lineRow(line))!.amount, '500.00');
              };
              await attempts('Approved');
              ok(
                await viaGateway('bookkeeping_budget_supersede', {
                  recordId: budget,
                  expectedRevision: await revisionOf(budget),
                }),
                'supersede',
              );
              await attempts('Superseded');
              assert.notEqual(
                await viaGateway('bookkeeping_budget_approve', {
                  recordId: budget,
                  expectedRevision: await revisionOf(budget),
                }),
                'succeeded',
                'a superseded budget was approved again',
              );
            },
          );

          await t.test(
            'seeing and editing budgets are separate grants',
            async () => {
              const budget = await budgetOf('Visible plan');
              assert.ok(
                (await listBudgets()).includes(budget),
                'the budget is not listed',
              );
              await revoke('bookkeeping_budget_read', true);
              try {
                const hidden = await listBudgets();
                assert.ok(
                  typeof hidden === 'string' || !hidden.includes(budget),
                  'a budget was listed without the read grant',
                );
              } finally {
                await revoke('bookkeeping_budget_read', false);
              }
              await revoke('bookkeeping_budget_line_create', true);
              try {
                assert.notEqual(
                  await lineCreate(budget, '1'),
                  'succeeded',
                  'a line was entered without the line create grant',
                );
                assert.ok(
                  (await listBudgets()).includes(budget),
                  'the read grant alone no longer lists budgets',
                );
              } finally {
                await revoke('bookkeeping_budget_line_create', false);
              }
              await revoke('bookkeeping_budget_approve', true);
              try {
                assert.notEqual(
                  await viaGateway('bookkeeping_budget_approve', {
                    recordId: budget,
                    expectedRevision: await revisionOf(budget),
                  }),
                  'succeeded',
                  'a budget was approved without the approve grant',
                );
              } finally {
                await revoke('bookkeeping_budget_approve', false);
              }
              ok(await lineCreate(budget, '1'), 'the grants are restored');
            },
          );

          await t.test('nothing a budget does writes the journal', async () => {
            assert.deepEqual(await journal(), before);
          });
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
