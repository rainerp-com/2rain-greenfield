// postgres-suite: postgres-73 (estimate 150 s)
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
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';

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
          await ai.setState(OWNER, rae, 'resume');
          await ai.open(BUYER, rae, COMPANY);
        },
      );
    } finally {
      await admin.end();
      await world.close();
    }
  });
});
