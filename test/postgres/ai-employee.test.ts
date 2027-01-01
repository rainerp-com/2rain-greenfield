// postgres-suite: postgres-328 (estimate 132 s)
/**
 * AI-EMPLOYEE-S1 (docs/design-notes/AI-EMPLOYEE.md §14 S1): an AI employee is
 * a principal of its own that acts across operations for the person who asks.
 * One seeded world. The owner is the demo manager (it holds the manage
 * permission); the asking person is the demo buyer.
 *
 * Claims proved here, each with a control in
 * test/evidence/AI-EMPLOYEE-S1.expected-red.json:
 * - every AI write is attributed AGENT, with the person as initiating human
 *   and delegator and the issuance as delegation, and the approving human is
 *   the person only when they said yes;
 * - the owner's settings decide whether a plan asks (seeded default: create
 *   and update run, money-moving asks);
 * - the AI cannot write its own settings or role, even holding the manager's
 *   role, nor any policy row;
 * - the off switch stops issuance and refuses the next write in SQL;
 * - another tenant cannot see or act through the account;
 * - the AI holds its role intersected with the person's grants.
 */
import '../helpers/use-orders-design.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  OperationsAgentSession,
  type ConfirmationSettings,
} from '../../packages/operations-agent/src/index.js';
import {
  AI_APPROVED_BY_PERSON_ARGUMENT,
  type AiEmployeeSession,
} from '../../packages/postgres-provider/src/ai-employees.js';
import {
  BUSINESS_CALENDAR,
  COMPANY,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { f, ids, NAMES, op, rel } from '../agent/arrange.js';

const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const OWNER = { headers: { cookie: 'northstar-demo-actor=manager' } };

interface TrustRow {
  action_id: string;
  channel: string;
  outcome: string;
  execution_principal_kind: string;
  execution_principal_id: string;
  initiating_human_id: string | null;
  approving_human_id: string | null;
  delegation_id: string | null;
  delegating_principal_kind: string | null;
  delegating_principal_id: string | null;
}

function aiSession(
  world: AgentWorld,
  employee: AiEmployeeSession,
  asked: string[],
) {
  return new OperationsAgentSession({
    immediateEdits: firstPartyImmediateEdits(),
    runtime: { ...world.runtime, entry: employee.entry },
    personHeaders: { cookie: 'northstar-demo-actor=buyer' },
    companyId: COMPANY,
    businessCalendar: BUSINESS_CALENDAR,
    aiEmployee: {
      confirmation: async () =>
        (await employee.settings()).settings
          .confirmation as ConfirmationSettings,
      approvedArgument: AI_APPROVED_BY_PERSON_ARGUMENT,
    },
    approve: (plan) => {
      asked.push(plan.planId);
      return Promise.resolve(true);
    },
  });
}

async function lookUp(agent: OperationsAgentSession): Promise<void> {
  for (const [entity, name] of [
    ['party', NAMES.cascade],
    ['item', NAMES.notebook],
  ] as const) {
    const found = await agent.call('erp_discover', {
      mode: 'resolve',
      canonicalIds: [entity],
      search: name,
    });
    assert.equal(found.isError, false, JSON.stringify(found.content));
    assert.match(
      JSON.stringify(found.content),
      new RegExp(name, 'u'),
      JSON.stringify(found.content),
    );
  }
}

function orderIntents() {
  const { cascade, notebook } = ids();
  return [
    {
      operationId: op('purchase_order_create'),
      values: {
        [f('purchase_order_supplier_party_id')]: cascade,
        [f('purchase_order_order_date')]: new Date().toISOString(),
        [f('purchase_order_currency')]: 'CAD',
      },
    },
    {
      operationId: op('purchase_order_line_create'),
      values: {
        [f('purchase_order_line_line_number')]: '1',
        [f('purchase_order_line_item_id')]: notebook,
        [f('purchase_order_line_ordered_quantity')]: '1',
        [f('purchase_order_line_unit_price')]: '1',
      },
      relations: { [rel('purchase_order_line_order')]: { fromStep: 1 } },
    },
  ];
}

/** Runs SQL as the runtime role in a trusted context naming `principal`. */
async function asPrincipal<T>(
  admin: pg.Pool,
  scope: { tenantId: string; environmentId: string },
  principal: string,
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE north_star_runtime');
    await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true), set_config('north_star.request_id',$4,true)`,
      [scope.tenantId, scope.environmentId, principal, randomUUID()],
    );
    const result = await client.query(sql, values);
    await client.query('COMMIT');
    return result.rows as T[];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

test('AI-EMPLOYEE-S1: an AI employee acts across operations, attributed, under the owner settings, with an off switch', async (t) => {
  await withAgentWorlds('ai-employee', async (worlds) => {
    const world = await worlds.fresh('ai-employee');
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const scope = world.runtime.identity;
      const buyer = scope.principalId;
      const ai = world.runtime.aiEmployees;
      const rae = await ai.create(OWNER, 'Rae');
      await ai.assignRole(OWNER, rae, 'local-demo-full-release', null);
      const trustRows = () =>
        admin
          .query<TrustRow>(
            `SELECT action_id, channel, outcome, execution_principal_kind, execution_principal_id,
                    initiating_human_id, approving_human_id, delegation_id,
                    delegating_principal_kind, delegating_principal_id
               FROM platform.trust_action_invocations
              WHERE execution_principal_id = $1 ORDER BY recorded_at`,
            [rae],
          )
          .then((result) => result.rows);

      await t.test(
        'S1 attribution: a plan the setting runs is written as AGENT Rae for the buyer, and a yes names the buyer as approver',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const asked: string[] = [];
          const agent = aiSession(world, employee, asked);
          await lookUp(agent);
          const plan = await agent.call('erp_plan', {
            intents: orderIntents(),
          });
          assert.equal(plan.isError, false, JSON.stringify(plan.content));
          const planId = (plan.content as { planId: string }).planId;
          assert.equal(typeof planId, 'string', JSON.stringify(plan.content));
          assert.deepEqual(asked, [], 'create and update must run unasked');
          assert.equal(agent.approvals[0]?.by, 'setting');
          assert.equal(agent.approvals[0]?.confirmationClass, 'createUpdate');
          const run = await agent.call('erp_execute', {
            planId,
            executionIdempotencyKey: randomUUID(),
          });
          assert.equal(run.isError, false, JSON.stringify(run.content));
          const written = (await trustRows()).filter(
            (row) => row.outcome === 'SUCCEEDED',
          );
          assert.equal(written.length, 2, JSON.stringify(written));
          for (const row of written)
            assert.deepEqual(
              {
                kind: row.execution_principal_kind,
                channel: row.channel,
                initiating: row.initiating_human_id,
                approving: row.approving_human_id,
                delegation: row.delegation_id,
                delegator: [
                  row.delegating_principal_kind,
                  row.delegating_principal_id,
                ],
              },
              {
                kind: 'AGENT',
                channel: 'AGENT',
                initiating: buyer,
                approving: null,
                delegation: employee.issuanceId,
                delegator: ['HUMAN', buyer],
              },
              'an AI write must be attributed to the AI account',
            );
          // A plan the person approves records them as approving human.
          await ai.setSettings(OWNER, rae, 'recommended');
          const again = await agent.call('erp_plan', {
            intents: orderIntents(),
          });
          assert.equal(again.isError, false, JSON.stringify(again.content));
          // Recommended keeps create/update running; switch it to ask.
          const settings = (await ai.settings(OWNER, rae)).settings;
          await ai.setSettings(OWNER, rae, {
            ...settings,
            confirmation: { ...settings.confirmation, createUpdate: 'ask' },
          });
          const askPlan = await agent.call('erp_plan', {
            intents: orderIntents(),
          });
          const askId = (askPlan.content as { planId: string }).planId;
          assert.deepEqual(asked, [askId], 'the ask setting must ask');
          const yes = await agent.call('erp_execute', {
            planId: askId,
            executionIdempotencyKey: randomUUID(),
          });
          assert.equal(yes.isError, false, JSON.stringify(yes.content));
          const approved = (await trustRows()).filter(
            (row) => row.outcome === 'SUCCEEDED' && row.approving_human_id,
          );
          assert.equal(approved.length, 2);
          assert.ok(approved.every((row) => row.approving_human_id === buyer));
          await ai.setSettings(OWNER, rae, 'default');
        },
      );

      await t.test(
        'S1 attribution in SQL: an AGENT row that does not name the issuance person is refused',
        async () => {
          const [row] = await trustRows();
          assert.ok(row);
          await assert.rejects(
            admin.query(
              `INSERT INTO platform.trust_action_invocations
               SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                 to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid(),
                   'initiating_human_id', gen_random_uuid()))).*
                 FROM platform.trust_action_invocations i
                WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
              [rae],
            ),
            /ai_employee\.attribution/u,
            'an AGENT row naming another person was accepted',
          );
          await assert.rejects(
            admin.query(
              `INSERT INTO platform.trust_action_invocations
               SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                 to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid(),
                   'execution_principal_kind', 'HUMAN', 'delegation_id', NULL,
                   'delegating_principal_kind', NULL, 'delegating_principal_id', NULL,
                   'delegated_to_principal_kind', NULL, 'delegated_to_principal_id', NULL))).*
                 FROM platform.trust_action_invocations i
                WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
              [rae],
            ),
            /ai_employee\.attribution/u,
            'an AI employee was recorded as a person',
          );
        },
      );

      await t.test(
        'S1 intersection: Rae with the manager role still holds only what the buyer holds',
        async () => {
          await ai.assignRole(OWNER, rae, 'local-demo-manager', null);
          const employee = await ai.open(BUYER, rae, COMPANY);
          // Rae holds only the manager role; the buyer's own role loses the
          // order-create permission for this test. Rae must lose it too.
          await ai.revokeRole(OWNER, rae, 'local-demo-full-release', null);
          const narrowed = await admin.query<{ permission_id: string }>(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                AND r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL
                AND g.permission_id = $1
             RETURNING g.permission_id`,
            ['northstar.app:permission.purchase_order_create'],
          );
          assert.equal(narrowed.rowCount, 1);
          try {
            const [creatable, lines] = await employee.entry.run(
              BUYER,
              async (view) => {
                const gateway = world.runtime.operationGateway;
                return Promise.all([
                  gateway.previewTaskEligibility(
                    view,
                    [op('purchase_order_create')],
                    COMPANY,
                  ),
                  gateway.previewTaskEligibility(
                    view,
                    [op('purchase_order_line_create')],
                    COMPANY,
                  ),
                ]);
              },
            );
            assert.equal(lines, 'eligible', 'both still hold line create');
            assert.equal(
              creatable,
              'ineligible',
              'the AI held a permission the asking person lacks',
            );
          } finally {
            await admin.query(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at = NULL
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                  AND r.role_key = 'local-demo-full-release' AND g.permission_id = $1`,
              ['northstar.app:permission.purchase_order_create'],
            );
            await ai.assignRole(OWNER, rae, 'local-demo-full-release', null);
          }
          await ai.revokeRole(OWNER, rae, 'local-demo-manager', null);
        },
      );

      await t.test(
        'S1 own power: the AI cannot write its own settings or role, even holding the manager role, nor any policy row',
        async () => {
          await ai.assignRole(OWNER, rae, 'local-demo-manager', null);
          try {
            // The environment default governs every AI employee without a
            // row of its own.
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                'SELECT platform.ai_settings_set(NULL, platform.ai_settings_recommended())',
              ),
              /ai_employee\.ownerOnly/u,
              'the AI wrote the settings that govern it',
            );
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                'SELECT platform.ai_settings_set($1, platform.ai_settings_seeded_default())',
                [rae],
              ),
              /ai_employee\.ownerOnly/u,
              'the AI wrote its own settings',
            );
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                "SELECT platform.ai_employee_assign_role($1, 'local-demo-manager', NULL)",
                [rae],
              ),
              /ai_employee\.ownerOnly/u,
              'the AI assigned its own role',
            );
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                `SELECT platform.ai_employee_set_state($1, 'resume')`,
                [rae],
              ),
              /ai_employee\.ownerOnly/u,
            );
            await assert.rejects(
              admin.connect().then(async (client) => {
                try {
                  await client.query('BEGIN');
                  await client.query(
                    `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                            set_config('north_star.principal_id',$3,true)`,
                    [scope.tenantId, scope.environmentId, rae],
                  );
                  await client.query(
                    `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id)
                     SELECT tenant_id, environment_id, gen_random_uuid(), $1, role_id FROM platform.current_policy_roles
                      WHERE tenant_id = $2 AND role_key = 'local-demo-manager'`,
                    [buyer, scope.tenantId],
                  );
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              }),
              /ai_employee\.ownPolicy/u,
              'the AI wrote a policy row',
            );
          } finally {
            await ai.revokeRole(OWNER, rae, 'local-demo-manager', null);
          }
          // The person is refused too: only the owner decides.
          await assert.rejects(
            ai.setSettings(BUYER, rae, 'recommended'),
            /ai_employee\.ownerOnly/u,
          );
        },
      );

      await t.test(
        'S1 tenant isolation: another tenant sees no AI employee and cannot act through its issuance',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const foreign = {
            tenantId: randomUUID(),
            environmentId: randomUUID(),
          };
          assert.deepEqual(
            await asPrincipal(
              admin,
              foreign,
              buyer,
              'SELECT * FROM platform.ai_employees()',
            ),
            [],
          );
          const [mine] = await asPrincipal<{ live: boolean }>(
            admin,
            scope,
            rae,
            'SELECT platform.ai_employee_may_act($1,$2,$3) AS live',
            [employee.issuanceId, buyer, COMPANY],
          );
          assert.equal(mine?.live, true);
          const [theirs] = await asPrincipal<{ live: boolean }>(
            admin,
            foreign,
            rae,
            'SELECT platform.ai_employee_may_act($1,$2,$3) AS live',
            [employee.issuanceId, buyer, COMPANY],
          );
          assert.equal(
            theirs?.live,
            false,
            'another tenant acted through the AI account',
          );
        },
      );

      await t.test(
        'S1 off switch: a stopped AI is not issued, and a write recorded after the stop is refused in SQL',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          await ai.setState(OWNER, rae, 'stop');
          // Rae is resumed whatever this test finds, so a red here stays here.
          try {
            await assert.rejects(
              ai.open(BUYER, rae, COMPANY),
              /ai_employee\.stopped/u,
              'a stopped AI employee was issued',
            );
            // In SQL, whatever the host does: an accepted write naming the
            // stopped AI is refused in its own transaction.
            await assert.rejects(
              admin.query(
                `INSERT INTO platform.trust_action_invocations
               SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                 to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid(),
                   'delegation_id', $2::uuid, 'approving_human_id', NULL))).*
                 FROM platform.trust_action_invocations i
                WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
                [rae, employee.issuanceId],
              ),
              /ai_employee\.stopped/u,
              'a write was accepted after the off switch',
            );
          } finally {
            await ai.setState(OWNER, rae, 'resume');
          }
          await ai.open(BUYER, rae, COMPANY);
        },
      );

      /** Runs `work` in one superuser transaction that is always rolled back. */
      const rolledBack = async <T>(
        work: (client: pg.PoolClient) => Promise<T>,
        settings: Record<string, string> = {},
      ): Promise<T> => {
        const client = await admin.connect();
        try {
          await client.query('BEGIN');
          for (const [name, value] of Object.entries(settings))
            await client.query('SELECT set_config($1, $2, true)', [
              name,
              value,
            ]);
          return await work(client);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const trustSettings = (principal: string) => ({
        'north_star.tenant_id': scope.tenantId,
        'north_star.environment_id': scope.environmentId,
        'north_star.principal_id': principal,
      });
      /** Inserts a copy of one of Rae's accepted trust rows with `changes`. */
      const cloneRaeRow = (
        client: pg.PoolClient,
        changes: Record<string, unknown>,
      ) =>
        client.query(
          `INSERT INTO platform.trust_action_invocations
           SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
             to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid()) || $2::jsonb)).*
             FROM platform.trust_action_invocations i
            WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
          [rae, JSON.stringify(changes)],
        );
      const [{ owner }] = (
        await admin.query<{ owner: string }>(
          'SELECT created_by AS owner FROM platform.ai_employee_accounts WHERE principal_id = $1',
          [rae],
        )
      ).rows as [{ owner: string }];

      await t.test(
        'S1 fix 1: an AI submission is requested by its person; an AI never has staff decision authority nor decides an approval or a retry',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const [release] = (
            await admin.query<{ release_id: string }>(
              'SELECT release_id FROM platform.tenant_releases WHERE tenant_id = $1 AND environment_id = $2 LIMIT 1',
              [scope.tenantId, scope.environmentId],
            )
          ).rows;
          assert.ok(release);
          const hex = 'a'.repeat(64);
          const request = (requestedBy: string, decidedBy: string | null) =>
            `INSERT INTO platform.record_move_approvals (tenant_id, environment_id, approval_id, approval_kind,
               record_type, record_id, legal_entity_id, operation_id, transition_id, arguments_digest, release_id,
               pointer_fence, decider_permission_id, decider_resource_id, requester_may_decide, image_digest,
               requested_by, status, decided_by, decided_at)
             VALUES ('${scope.tenantId}', '${scope.environmentId}', gen_random_uuid(), 'move',
               'northstar.app:entity.purchase_order', gen_random_uuid(), '${COMPANY}',
               'northstar.app:operation.purchase_order_release', 'northstar.app:transition.release', '${hex}',
               '${release.release_id}', 0, 'northstar.app:permission.purchase_order_approve',
               'northstar.app:entity.purchase_order', false, '${hex}', '${requestedBy}',
               ${decidedBy ? `'APPROVED', '${decidedBy}', clock_timestamp()` : `'PENDING', NULL, NULL`})
             RETURNING requested_by`;
          const requested = await rolledBack(
            (client) =>
              client.query<{ requested_by: string }>(request(rae, null)),
            {
              ...trustSettings(rae),
              'north_star.ai_issuance_id': employee.issuanceId,
            },
          );
          assert.equal(
            requested.rows[0]?.requested_by,
            buyer,
            "an AI submission was not recorded as its person's request",
          );
          await assert.rejects(
            rolledBack(
              (client) => client.query(request(rae, null)),
              trustSettings(rae),
            ),
            /ai_employee\.requesterUnknown/u,
          );
          await assert.rejects(
            rolledBack((client) => client.query(request(buyer, rae))),
            /ai_employee\.notADecider/u,
            'an AI decided a record approval',
          );
          await assert.rejects(
            rolledBack((client) =>
              client.query(
                `INSERT INTO platform.workflow_retry_decisions
                   (tenant_id, environment_id, run_id, fence, previous_fence, decided_by, request_id)
                 VALUES ($1, $2, gen_random_uuid(), 2, 1, $3, gen_random_uuid())`,
                [scope.tenantId, scope.environmentId, rae],
              ),
            ),
            /ai_employee\.notADecider/u,
            'an AI decided a workflow retry',
          );
          // Staff decision authority: Rae holds the manager role tenant-wide and an
          // eligibility event names it; it is still refused.
          await ai.assignRole(OWNER, rae, 'local-demo-manager', null);
          try {
            await assert.rejects(
              rolledBack(async (client) => {
                await client.query(
                  `INSERT INTO platform.release_approver_eligibility_events
                     (tenant_id, policy_version, authority_event_id, principal_id, eligible, changed_by)
                   SELECT $1, coalesce(max(policy_version), 0) + 1000, gen_random_uuid(), $2, true, $3
                     FROM platform.release_approver_eligibility_events WHERE tenant_id = $1`,
                  [scope.tenantId, rae, owner],
                );
                await client.query(
                  'SELECT north_star_internal.staff_require_decision_authority($1, $2, $3, $4)',
                  [scope.tenantId, scope.environmentId, rae, COMPANY],
                );
              }),
              /decision authority refused/u,
              'an AI employee had staff decision authority',
            );
          } finally {
            await ai.revokeRole(OWNER, rae, 'local-demo-manager', null);
          }
        },
      );

      await t.test(
        'S1 fix 4: no row names an AI as its person, whatever the kind; a stop waits for a write in flight',
        async () => {
          await assert.rejects(
            rolledBack((client) =>
              client.query(
                `INSERT INTO platform.trust_action_invocations
                 SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                   to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid(),
                     'execution_principal_kind', 'AGENT', 'execution_principal_id', gen_random_uuid(),
                     'initiating_human_id', $1::uuid))).*
                   FROM platform.trust_action_invocations i
                  WHERE (i.tenant_id, i.environment_id) = ($2, $3)
                    AND execution_principal_kind = 'HUMAN' AND outcome = 'SUCCEEDED' LIMIT 1`,
                [rae, scope.tenantId, scope.environmentId],
              ),
            ),
            /ai_employee\.attribution/u,
            'another agent recorded an AI employee as its person',
          );
          await assert.rejects(
            rolledBack((client) =>
              client.query(
                `INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
                 SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents,
                   to_jsonb(d) || jsonb_build_object('change_document_id', gen_random_uuid(),
                     'execution_principal_kind', 'HUMAN', 'execution_principal_id', $1::uuid))).*
                   FROM platform.trust_business_change_documents d
                  WHERE (d.tenant_id, d.environment_id) = ($2, $3) LIMIT 1`,
                [rae, scope.tenantId, scope.environmentId],
              ),
            ),
            /ai_employee\.attribution/u,
          );
          // A write holds the account FOR SHARE: the owner's stop waits for it.
          const employee = await ai.open(BUYER, rae, COMPANY);
          const writer = await admin.connect();
          try {
            await writer.query('BEGIN');
            await cloneRaeRow(writer, {
              delegation_id: employee.issuanceId,
              approving_human_id: null,
            });
            await assert.rejects(
              rolledBack(async (client) => {
                await client.query("SET LOCAL lock_timeout = '500ms'");
                await client.query(
                  'SELECT platform.ai_employee_set_state($1, $2)',
                  [rae, 'stop'],
                );
              }, trustSettings(owner)),
              /lock timeout/u,
              'a stop committed while a write was past the off-switch check',
            );
          } finally {
            await writer.query('ROLLBACK');
            writer.release();
          }
        },
      );

      await t.test(
        'S1 confirm rulings 1, 2, 3, 6 (TRAIN-10): an end waits for a write in flight; an AI never decides a workflow approval; the change-document guard; a request in another company',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          // Ruling 1: the write holds its issuance FOR SHARE, so ending the
          // issuance waits for it (a write past the check never commits after
          // its issuance ends).
          const writer = await admin.connect();
          try {
            await writer.query('BEGIN');
            await cloneRaeRow(writer, {
              delegation_id: employee.issuanceId,
              approving_human_id: null,
            });
            await assert.rejects(
              rolledBack(async (client) => {
                await client.query("SET LOCAL lock_timeout = '500ms'");
                await client.query(
                  'SELECT platform.ai_employee_end_issuance($1)',
                  [employee.issuanceId],
                );
              }, trustSettings(buyer)),
              /lock timeout/u,
              'an issuance ended while a write under it was past the check',
            );
          } finally {
            await writer.query('ROLLBACK');
            writer.release();
          }
          // Ruling 2: the decider bar on workflow approvals. The run foreign
          // key is dropped inside the rolled-back transaction, so a person's
          // decision is admitted and only the AI's is refused, by name.
          const pendingApproval = (decidedBy: string) =>
            rolledBack(async (client) => {
              const fk = await client.query<{ conname: string }>(
                `SELECT conname FROM pg_catalog.pg_constraint
                  WHERE conrelid = 'platform.workflow_pending_approvals'::regclass AND contype = 'f'`,
              );
              for (const { conname } of fk.rows)
                await client.query(
                  `ALTER TABLE platform.workflow_pending_approvals DROP CONSTRAINT ${pg.escapeIdentifier(conname)}`,
                );
              await client.query(
                `INSERT INTO platform.workflow_pending_approvals
                   (tenant_id, environment_id, run_id, cursor, fence, plan, plan_digest, status, decided_by, decided_at,
                    decision_request_id)
                 VALUES ($1, $2, gen_random_uuid(), 0, 1, '\\x7b7d'::bytea, encode(sha256('\\x7b7d'::bytea), 'hex'),
                   'APPROVED', $3, clock_timestamp(), gen_random_uuid())`,
                [scope.tenantId, scope.environmentId, decidedBy],
              );
            });
          await pendingApproval(buyer);
          await assert.rejects(
            pendingApproval(rae),
            /ai_employee\.notADecider/u,
            'an AI decided a workflow approval',
          );
          // Ruling 3: the change-document guard. The same copy recorded with a
          // person as executor is admitted; with the AI as a person, refused.
          // A change document names its own invocation (one each), so the copy
          // gets a copy of that invocation under a fresh ID.
          const changeDocument = (executor: string) =>
            rolledBack(async (client) => {
              const invocation = randomUUID();
              await client.query(
                `INSERT INTO platform.trust_action_invocations
                 SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                   to_jsonb(i) || jsonb_build_object('invocation_id', $1::uuid))).*
                   FROM platform.trust_action_invocations i
                  WHERE i.invocation_id = (SELECT d.invocation_id FROM platform.trust_business_change_documents d
                    WHERE (d.tenant_id, d.environment_id) = ($2, $3)
                      AND d.execution_principal_kind = 'HUMAN' LIMIT 1)`,
                [invocation, scope.tenantId, scope.environmentId],
              );
              await client.query(
                `INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
                 SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents,
                   to_jsonb(d) || jsonb_build_object('change_document_id', gen_random_uuid(),
                     'invocation_id', $2::uuid,
                     'execution_principal_kind', 'HUMAN', 'execution_principal_id', $1::uuid))).*
                   FROM platform.trust_business_change_documents d
                  WHERE (d.tenant_id, d.environment_id) = ($3, $4)
                    AND d.execution_principal_kind = 'HUMAN' LIMIT 1`,
                [executor, invocation, scope.tenantId, scope.environmentId],
              );
            });
          await changeDocument(buyer);
          await assert.rejects(
            changeDocument(rae),
            /ai_employee\.attribution/u,
            'a change document recorded an AI employee as a person',
          );
          // Ruling 6: the issuance's company is the request's company.
          const [release] = (
            await admin.query<{ release_id: string }>(
              'SELECT release_id FROM platform.tenant_releases WHERE tenant_id = $1 AND environment_id = $2 LIMIT 1',
              [scope.tenantId, scope.environmentId],
            )
          ).rows;
          assert.ok(release);
          const hex = 'b'.repeat(64);
          const aiRequest = (company: string) =>
            rolledBack(
              (client) =>
                client.query<{ requested_by: string }>(
                  `INSERT INTO platform.record_move_approvals (tenant_id, environment_id, approval_id, approval_kind,
                     record_type, record_id, legal_entity_id, operation_id, transition_id, arguments_digest, release_id,
                     pointer_fence, decider_permission_id, decider_resource_id, requester_may_decide, image_digest,
                     requested_by, status)
                   VALUES ($1, $2, gen_random_uuid(), 'move', 'northstar.app:entity.purchase_order', gen_random_uuid(),
                     $3, 'northstar.app:operation.purchase_order_release', 'northstar.app:transition.release', $4,
                     $5, 0, 'northstar.app:permission.purchase_order_approve', 'northstar.app:entity.purchase_order',
                     false, $4, $6, 'PENDING')
                   RETURNING requested_by`,
                  [
                    scope.tenantId,
                    scope.environmentId,
                    company,
                    hex,
                    release.release_id,
                    rae,
                  ],
                ),
              {
                ...trustSettings(rae),
                'north_star.ai_issuance_id': employee.issuanceId,
              },
            );
          assert.equal(
            (await aiRequest(COMPANY)).rows[0]?.requested_by,
            buyer,
            "an AI submission in the issuance's company was not its person's request",
          );
          await assert.rejects(
            aiRequest(randomUUID()),
            /ai_employee\.requesterUnknown/u,
            "an AI submission outside its issuance's company was accepted",
          );
        },
      );

      await t.test(
        'S1 fix 5: company, ended issuance, approving person, disjoint accounts, retire, issuance without membership',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          await assert.rejects(
            rolledBack((client) =>
              cloneRaeRow(client, {
                delegation_id: employee.issuanceId,
                approving_human_id: null,
                policy_inputs: {
                  legalEntityId: {
                    classification: 'INTERNAL',
                    representation: 'VALUE',
                    value: randomUUID(),
                  },
                },
              }),
            ),
            /ai_employee\.attribution/u,
            'an AI write into another company was accepted',
          );
          await assert.rejects(
            rolledBack((client) =>
              cloneRaeRow(client, {
                delegation_id: employee.issuanceId,
                approving_human_id: randomUUID(),
              }),
            ),
            /ai_employee\.attribution/u,
          );
          await employee.end();
          await assert.rejects(
            rolledBack((client) =>
              cloneRaeRow(client, {
                delegation_id: employee.issuanceId,
                approving_human_id: null,
              }),
            ),
            /ai_employee\.stopped/u,
            'a write was accepted under an ended issuance',
          );
          // Disjoint accounts, both ways.
          await assert.rejects(
            rolledBack((client) =>
              client.query(
                `INSERT INTO platform.staff_accounts (tenant_id, environment_id, principal_id, user_handle,
                   display_name, recovery_contact, status)
                 VALUES ($1, $2, $3, decode(md5(random()::text) || md5(random()::text), 'hex'), 'Rae', 'rae@example.test', 'active')`,
                [scope.tenantId, scope.environmentId, rae],
              ),
            ),
            /ai_employee\.notAPerson/u,
          );
          await assert.rejects(
            rolledBack(async (client) => {
              const person = randomUUID();
              await client.query(
                `INSERT INTO platform.staff_accounts (tenant_id, environment_id, principal_id, user_handle,
                   display_name, recovery_contact, status)
                 VALUES ($1, $2, $3, decode(md5(random()::text) || md5(random()::text), 'hex'), 'Ana', 'ana@example.test', 'active')`,
                [scope.tenantId, scope.environmentId, person],
              );
              await client.query(
                `INSERT INTO platform.ai_employee_accounts (tenant_id, environment_id, principal_id, display_name, created_by)
                 VALUES ($1, $2, $3, 'Ana', $4)`,
                [scope.tenantId, scope.environmentId, person, owner],
              );
            }),
            /ai_employee\.notAPerson/u,
          );
          // Retire is final; a stopped AI may not act through an open issuance.
          const sam = await ai.create(OWNER, 'Sam');
          await ai.assignRole(OWNER, sam, 'local-demo-full-release', null);
          const samAtWork = await ai.open(BUYER, sam, COMPANY);
          await ai.setState(OWNER, sam, 'stop');
          const [live] = await asPrincipal<{ live: boolean }>(
            admin,
            scope,
            sam,
            'SELECT platform.ai_employee_may_act($1,$2,$3) AS live',
            [samAtWork.issuanceId, buyer, COMPANY],
          );
          assert.equal(live?.live, false, 'a stopped AI may still act');
          await ai.setState(OWNER, sam, 'retire');
          await assert.rejects(
            ai.setState(OWNER, sam, 'resume'),
            /ai_employee\.unknown/u,
          );
          await assert.rejects(
            ai.open(BUYER, sam, COMPANY),
            /ai_employee\.stopped/u,
          );
          // Issuance needs a person with a membership covering the company.
          await assert.rejects(
            asPrincipal(
              admin,
              scope,
              randomUUID(),
              'SELECT platform.ai_employee_issue($1, $2)',
              [rae, COMPANY],
            ),
            /ai_employee\.issuanceRefused/u,
          );
        },
      );
    } finally {
      await admin.end();
      await world.close();
    }
  });
});
