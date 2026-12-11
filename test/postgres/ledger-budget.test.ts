// postgres-suite: postgres-64 (estimate 120 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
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
        // The release compiled from the declarations in this checkout (the
        // pinned release is the same bytes, `check:app-release`), so a change
        // to `budget.ts` is the change this test serves.
        const app = await startComposedApplication({
          compiledApplication: rentalApplication(
            composedApplicationDefinition() as Record<string, unknown>,
            [],
          ),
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
          interface Outcome {
            readonly outcome: string;
            readonly code?: string;
            readonly subject?: string;
            readonly message?: string;
          }
          const viaGateway = (
            local_: string,
            input: object,
          ): Promise<Outcome> =>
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
                    ? { outcome: 'succeeded' }
                    : {
                        outcome: result.outcome,
                        code: String(result.unsupportedReason),
                      },
                (error: unknown) => {
                  const failure = error as {
                    code?: unknown;
                    subjectId?: unknown;
                    message?: unknown;
                  };
                  return {
                    outcome: 'refused',
                    code: String(failure.code),
                    subject: String(failure.subjectId),
                    message: String(failure.message),
                  };
                },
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
                  `refused ${String((error as { code?: unknown }).code)}`,
              );
          const ok = (outcome: Outcome, label: string) =>
            assert.equal(
              outcome.outcome,
              'succeeded',
              `${label}: ${JSON.stringify(outcome)}`,
            );
          /**
           * The refusal is the one named, not any failure: a malformed
           * request, a stale revision or a missing grant would carry another
           * code, and `label` is the message when a write was admitted.
           */
          const refused = (
            outcome: Outcome,
            code: string,
            label: string,
            detail: { subject?: string; image?: string } = {},
          ) => {
            assert.notEqual(outcome.outcome, 'succeeded', label);
            assert.equal(
              outcome.code,
              code,
              `${label}: ${JSON.stringify(outcome)}`,
            );
            if (detail.subject)
              assert.equal(outcome.subject, detail.subject, label);
            if (detail.image)
              assert.match(
                String(outcome.message),
                new RegExp(`on the ${detail.image} image`, 'u'),
                label,
              );
          };
          const PRECONDITION = 'MODULE_OPERATION_PRECONDITION_REFUSED';
          const year = (value: number) =>
            option(`bookkeeping_budget_fiscal_year_${String(value)}`);
          const budgetCreate = (
            name: string,
            fiscalYear = year(2026),
            budget = randomUUID(),
          ) =>
            viaGateway('bookkeeping_budget_create', {
              recordId: budget,
              legalEntityId: COMPANY,
              relations: {},
              values: {
                [field('bookkeeping_budget_name')]: name,
                [field('bookkeeping_budget_fiscal_year')]: fiscalYear,
                [field('bookkeeping_budget_scenario')]: 'Base',
              },
            });
          const budgetOf = async (name = 'FY2026 plan') => {
            const budget = randomUUID();
            ok(
              await budgetCreate(name, year(2026), budget),
              'a budget was not created',
            );
            return budget;
          };
          const lineCreate = (
            budget: string,
            amount: string,
            period = 1,
            recordId = randomUUID(),
            company: string = COMPANY,
          ) =>
            viaGateway('bookkeeping_budget_line_create', {
              recordId,
              legalEntityId: company,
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
          const lineWrite = async (
            action: 'update' | 'archive' | 'restore',
            line: string,
            amount = '999',
          ) =>
            viaGateway(`bookkeeping_budget_line_${action}`, {
              recordId: line,
              expectedRevision: Number((await lineRow(line))!.revision),
              ...(action === 'update'
                ? {
                    patch: {
                      [field('bookkeeping_budget_line_amount')]: amount,
                    },
                  }
                : {}),
            });
          const budgetWrite = async (
            action: 'update' | 'archive' | 'restore' | 'approve' | 'supersede',
            budget: string,
            name = 'Changed',
          ) =>
            viaGateway(`bookkeeping_budget_${action}`, {
              recordId: budget,
              expectedRevision: await revisionOf(budget),
              ...(action === 'update'
                ? { patch: { [field('bookkeeping_budget_name')]: name } }
                : {}),
            });
          const before = await journal();

          await t.test(
            'an amount is stored exactly to the cent; a finer amount, a period outside 1-12 and a fiscal year outside 2000-2099 are refused',
            async () => {
              const budget = await budgetOf();
              const finer = randomUUID();
              refused(
                await lineCreate(budget, '10.005', 3, finer),
                'MODULE_FIELD_VALUE_INVALID',
                'an amount finer than the cent was admitted',
                { subject: field('bookkeeping_budget_line_amount') },
              );
              assert.equal(await lineRow(finer), undefined);
              const line = randomUUID();
              ok(await lineCreate(budget, '1200.55', 1, line), 'cent line');
              assert.equal((await lineRow(line))!.amount, '1200.55');
              const negative = randomUUID();
              ok(
                await lineCreate(budget, '-0.01', 2, negative),
                'a negative cent',
              );
              assert.equal((await lineRow(negative))!.amount, '-0.01');
              refused(
                await lineCreate(budget, '1', 13),
                'MODULE_ENUM_VALUE_INVALID',
                'a period outside 1-12 was admitted',
                { subject: field('bookkeeping_budget_line_period') },
              );
              for (const fiscalYear of [year(1999), year(2100), '2026', '-5'])
                refused(
                  await budgetCreate('Out of range', fiscalYear),
                  'MODULE_ENUM_VALUE_INVALID',
                  `a fiscal year outside 2000-2099 was admitted (${fiscalYear})`,
                  { subject: field('bookkeeping_budget_fiscal_year') },
                );
              ok(await budgetCreate('Last year', year(2099)), 'year 2099');
            },
          );

          await t.test(
            'a Draft budget and its lines are edited; an Approved one is frozen; Superseded is final',
            async () => {
              const budget = await budgetOf('Frozen plan');
              const line = randomUUID();
              ok(await lineCreate(budget, '500', 4, line), 'line');
              // Draft: every request shape below is admitted, so a refusal
              // after Approve is the freeze and not a malformed request.
              ok(await budgetWrite('update', budget, 'Frozen plan'), 'rename');
              ok(await lineWrite('update', line, '500'), 'line update');
              const removed = randomUUID();
              ok(await lineCreate(budget, '7', 6, removed), 'line to remove');
              ok(await lineWrite('archive', removed), 'line archive');
              ok(await lineWrite('restore', removed), 'line restore');
              ok(await lineWrite('archive', removed), 'line archived again');
              const planned = (await lineRow(line))!.amount;
              ok(await budgetWrite('approve', budget), 'approve');
              assert.equal(
                (await budgetRow(budget)).state,
                `${NS}state.bookkeeping_budget_state_approved`,
              );
              const attempts = async (label: string) => {
                refused(
                  await lineCreate(budget, '1', 5),
                  PRECONDITION,
                  `lineCreate on ${label} budget was admitted`,
                  { image: 'parent' },
                );
                refused(
                  await lineWrite('update', line),
                  PRECONDITION,
                  `lineUpdate on ${label} budget was admitted`,
                  { image: 'parent' },
                );
                refused(
                  await lineWrite('archive', line),
                  PRECONDITION,
                  `lineArchive on ${label} budget was admitted`,
                  { image: 'parent' },
                );
                refused(
                  await lineWrite('restore', removed),
                  PRECONDITION,
                  `lineRestore on ${label} budget was admitted`,
                  { image: 'parent' },
                );
                refused(
                  await budgetWrite('update', budget),
                  PRECONDITION,
                  `header update on ${label} budget was admitted`,
                  { image: 'prior' },
                );
                refused(
                  await budgetWrite('archive', budget),
                  PRECONDITION,
                  `header archive on ${label} budget was admitted`,
                  { image: 'prior' },
                );
                assert.equal(
                  (await lineRow(line))!.amount,
                  planned,
                  'a frozen line amount changed',
                );
              };
              await attempts('an Approved');
              ok(await budgetWrite('supersede', budget), 'supersede');
              await attempts('a Superseded');
              refused(
                await budgetWrite('approve', budget),
                PRECONDITION,
                'a superseded budget was approved again',
                { image: 'prior' },
              );
              // An archived budget whose stored state is Approved (written
              // here directly: no gateway route archives an Approved budget)
              // is not restored.
              const archived = await budgetOf('Archived plan');
              ok(await budgetWrite('archive', archived), 'archive in Draft');
              await pool.query(
                `UPDATE north_star_module.${quoted(budgetTable.physicalTableName)}
                    SET ${column(budgetTable, STATE_FIELD)} = $4
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [
                  tenant,
                  environment,
                  archived,
                  `${NS}state.bookkeeping_budget_state_approved`,
                ],
              );
              refused(
                await budgetWrite('restore', archived),
                PRECONDITION,
                'header restore on an Approved budget was admitted',
                { image: 'prior' },
              );
            },
          );

          await t.test("a line belongs to its budget's company", async () => {
            const other = randomUUID();
            ok(
              await viaGateway('legal_entity_create', {
                recordId: other,
                values: {
                  [field('legal_entity_code')]: 'BUDGET-B',
                  [field('legal_entity_name')]: 'Budget B',
                  [field('legal_entity_is_default')]: false,
                  [field('legal_entity_status')]: option(
                    'legal_entity_status_active',
                  ),
                },
              }),
              'a second company',
            );
            const budget = await budgetOf('Company A plan');
            const line = randomUUID();
            refused(
              await lineCreate(budget, '1', 1, line, other),
              'MODULE_RELATION_TARGET_NOT_FOUND',
              "a line was entered under another company's budget",
              { subject: RELATION },
            );
            assert.equal(await lineRow(line), undefined);
          });

          await t.test(
            'seeing, editing and approving budgets are separate grants',
            async () => {
              const budget = await budgetOf('Visible plan');
              assert.ok(
                (await listBudgets()).includes(budget),
                'the budget is not listed',
              );
              await revoke('bookkeeping_budget_read', true);
              try {
                assert.equal(
                  await listBudgets(),
                  'refused SEMANTIC_QUERY_POLICY_DENIED',
                  'a budget was listed without the read grant',
                );
              } finally {
                await revoke('bookkeeping_budget_read', false);
              }
              await revoke('bookkeeping_budget_line_create', true);
              try {
                refused(
                  await lineCreate(budget, '1'),
                  'SEMANTIC_OPERATION_POLICY_DENIED',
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
                refused(
                  await budgetWrite('approve', budget),
                  'SEMANTIC_OPERATION_POLICY_DENIED',
                  'a budget was approved without the approve grant',
                );
              } finally {
                await revoke('bookkeeping_budget_approve', false);
              }
              ok(await lineCreate(budget, '1'), 'the grants are restored');
              ok(await budgetWrite('approve', budget), 'approve restored');
            },
          );

          await t.test(
            'after all budget actions the journal is unchanged',
            async () => {
              assert.deepEqual(await journal(), before);
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
