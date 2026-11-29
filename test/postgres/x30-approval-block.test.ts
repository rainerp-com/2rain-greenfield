// postgres-suite: postgres-commercial
/**
 * X30-APPROVAL-BLOCK (skeleton): approval as a general block on a lifecycle
 * move of a tenant record type built in Customize.
 *
 * The move needs a decision bound to the record's revision image, decided by
 * a holder of the declared decider permission in the RECORD's company, never
 * by the requester. Cases: refused without a decision; allowed with one;
 * voided by an edit after the decision; a decider from another company is
 * refused (the same answer as an unknown request).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const expense = `${NS}:entity.custom_expense`;
const expenseName = `${NS}:field.custom_expense_name`;
const expenseAmount = `${NS}:field.custom_expense_amount`;
const expenseState = `${NS}:derived_state_field.machine.custom_expense`;
const pay = `${NS}:operation.custom_expense_action_pay`;
const decider = `${NS}:permission.custom_expense_approve_pay`;
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';

async function outcomeOf(run: () => Promise<{ outcome: string }>) {
  try {
    return `accepted:${(await run()).outcome}`;
  } catch (error) {
    return String((error as { code?: unknown }).code ?? error);
  }
}

test(
  'a declared move approval binds a decision to the revision image, in the record company (X30)',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'x30-approval-block',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'x30-approval-block',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const runtimePool = new pg.Pool({
          ...connection,
          max: 3,
          user: 'north_star_runtime',
        });
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const drafted = await service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Expense',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Amount', type: 'number' },
                  ],
                },
                {
                  kind: 'declareLifecycle',
                  entity: expense,
                  initial: 'Draft',
                  states: [{ label: 'Draft' }, { label: 'Paid' }],
                  transitions: [{ label: 'Pay', from: 'Draft', to: 'Paid' }],
                },
                { kind: 'requireApproval', entity: expense, action: 'Pay' },
              ],
            } as Parameters<typeof service.draft>[0],
            'declarativeEditor',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await service.approve(drafted.patchId);
          await service.activate(drafted.patchId);

          const approvals = new PostgresMoveApprovalService(runtimePool);
          const managerView = <T>(
            run: (view: RequestRuntimeView) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              run,
            );
          const [tenantId, environmentId, managerId] = await managerView(
            async (view) => [
              view.tenantId,
              view.environmentId,
              view.principalId,
            ],
          );
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })).enter({});

          // A second company, and a decider whose ONLY membership holds the
          // decider permission in company A.
          const otherCompany = randomUUID();
          const company = await world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              [`${NS}:field.legal_entity_code`]: 'X30-B',
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
          const deciderA = randomUUID();
          const roleId = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3, 'x30-decider-a')`,
            [tenantId, environmentId, roleId],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [tenantId, environmentId, roleId, decider, expense],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [tenantId, environmentId, randomUUID(), deciderA, roleId, COMPANY],
          );

          const createExpense = async (
            legalEntityId: string,
            amount: number,
          ) => {
            const result = await world.invoke('custom_expense_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [expenseName]: `Expense ${amount}`,
                [expenseAmount]: String(amount),
              },
            });
            assert.ok(result.readBack, JSON.stringify(result));
            return result.readBack;
          };
          const move = (record: { recordId: string; revision: number }) =>
            outcomeOf(() =>
              world.invoke('custom_expense_action_pay', {
                recordId: record.recordId,
                expectedRevision: record.revision,
              }),
            );
          const stateOf = async (recordId: string) =>
            (await world.read('custom_expense_get', recordId)).values[
              expenseState
            ];
          const submit = (record: { recordId: string; revision: number }) =>
            managerView(async (view) =>
              approvals.request(view, await contextFor(managerId), {
                operationId: pay,
                recordId: record.recordId,
                expectedRevision: record.revision,
              }),
            );
          const decide = (
            principalId: string,
            recordId: string,
            approvalId: string,
            decision: 'APPROVED' | 'DECLINED' = 'APPROVED',
          ) =>
            managerView(async (view) =>
              approvals.decide(view, await contextFor(principalId), {
                operationId: pay,
                recordId,
                approvalId,
                decision,
              }),
            );

          await t.test(
            'refused without a decision; nothing is written',
            async () => {
              const record = await createExpense(COMPANY, 40);
              assert.equal(await move(record), REQUIRED);
              const pending = await submit(record);
              assert.equal(
                await move(record),
                REQUIRED,
                'a pending request is no decision',
              );
              assert.equal(
                await decide(deciderA, record.recordId, pending, 'DECLINED'),
                'decided',
              );
              assert.equal(
                await move(record),
                REQUIRED,
                'a declined request is no decision',
              );
              assert.notEqual(
                await stateOf(record.recordId),
                `${NS}:state.custom_expense_paid`,
              );
            },
          );

          await t.test(
            'allowed with a decision, once; the requester cannot decide',
            async () => {
              const record = await createExpense(COMPANY, 50);
              const approval = await submit(record);
              assert.equal(
                await decide(managerId, record.recordId, approval),
                'selfRefused',
                'X30 self-approval: the requester decided their own request',
              );
              assert.equal(
                await decide(deciderA, record.recordId, approval),
                'decided',
              );
              assert.equal(await move(record), 'accepted:succeeded');
              assert.equal(
                await stateOf(record.recordId),
                `${NS}:state.custom_expense_paid`,
              );
              const row = await pool.query<{
                status: string;
                decided_by: string;
                requested_by: string;
              }>(
                'SELECT status, decided_by, requested_by FROM platform.record_move_approvals WHERE approval_id = $1',
                [approval],
              );
              assert.deepEqual(row.rows[0], {
                status: 'CONSUMED',
                decided_by: deciderA,
                requested_by: managerId,
              });
            },
          );

          await t.test('an edit after the decision voids it', async () => {
            const record = await createExpense(COMPANY, 60);
            const approval = await submit(record);
            assert.equal(
              await decide(deciderA, record.recordId, approval),
              'decided',
            );
            const edited = await world.invoke('custom_expense_update', {
              recordId: record.recordId,
              expectedRevision: record.revision,
              patch: { [expenseAmount]: '6000' },
            });
            assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
            assert.equal(
              await move({
                recordId: record.recordId,
                revision: edited.readBack!.revision,
              }),
              REQUIRED,
              'X30 reuse: an approval survived an edit of the record',
            );
            // A request made before the edit cannot be decided after it.
            const second = await createExpense(COMPANY, 70);
            const stale = await submit(second);
            const changed = await world.invoke('custom_expense_update', {
              recordId: second.recordId,
              expectedRevision: second.revision,
              patch: { [expenseAmount]: '7000' },
            });
            assert.equal(changed.outcome, 'succeeded', JSON.stringify(changed));
            assert.equal(
              await decide(deciderA, second.recordId, stale),
              'stale',
            );
          });

          await t.test(
            'a decider from another company is refused, as an unknown request',
            async () => {
              const record = await createExpense(otherCompany, 80);
              const approval = await submit(record);
              const foreign = await decide(deciderA, record.recordId, approval);
              const unknown = await decide(
                deciderA,
                record.recordId,
                randomUUID(),
              );
              assert.equal(
                foreign,
                'notDecidable',
                'X30 cross-company: a decider in A decided B',
              );
              assert.equal(
                unknown,
                foreign,
                'a foreign request answers as an unknown one',
              );
              assert.equal(await move(record), REQUIRED);
            },
          );
        } finally {
          await runtimePool.end();
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
