// postgres-suite: postgres-221 (estimate 123 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { AI_APPROVED_BY_PERSON_ARGUMENT } from '../../packages/postgres-provider/src/ai-employees.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { NS, withAgentWorlds } from '../agent/agent-world.js';

const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const owner = { headers: { cookie: 'northstar-demo-actor=manager' } };
const close = {
  date: '2026-01-31',
  expectedPrior: '',
  span: 'period',
  acknowledged: '',
};
const reopen = {
  date: '2026-01-15',
  expectedPrior: close.date,
  reason: 'Late supplier bill',
};

test("TRAIN-10: a delegated ledger move needs the asking person's engine grants", async (t) => {
  await withAgentWorlds('delegated-ledger', async (worlds) => {
    for (const scenario of [
      {
        name: "delegated close requires the asking person's journal read grant",
        action: 'close',
        args: close,
        permission: 'journal_read',
        refusal: 'ledger.closeCoverageUnknown',
        message: 'delegated close borrowed journal read',
      },
      {
        name: "delegated reopen requires the asking person's ledger grant",
        action: 'reopen',
        args: reopen,
        permission: 'books_reopen',
        refusal: 'ledger.unavailable',
        message: 'delegated reopen borrowed ledger reopen',
      },
    ] as const) {
      await t.test(scenario.name, async () => {
        const world = await worlds.fresh('ledger-' + scenario.action);
        const pool = new pg.Pool({ connectionString: world.databaseUrl });
        try {
          const { runtime } = world;
          const { tenantId, environmentId, principalId } = runtime.identity;
          const company = randomUUID();
          const created = await world.invoke('legal_entity_create', {
            recordId: company,
            relations: {},
            values: {
              [NS + ':field.legal_entity_name']: 'Ledger delegation',
              [NS + ':field.legal_entity_code']: 'DELEGATE',
              [NS + ':field.legal_entity_is_default']: false,
              [NS + ':field.legal_entity_status']:
                NS + ':option.legal_entity_status_active',
            },
          });
          assert.equal(created.outcome, 'succeeded');
          const companyView = await runtime.entry.run(buyer, (view) =>
            runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: NS + ':query.legal_entity_get',
              arguments: { recordId: company },
            }),
          );
          assert.equal(companyView.records[0]?.recordId, company);
          const target = {
            recordId: company,
            expectedRevision: companyView.records[0]!.revision,
          };
          const started = await world.invoke('bookkeeping_books_start_set', {
            ...target,
            arguments: { date: '2026-01-01', expectedPrior: '' },
          });
          assert.equal(started.outcome, 'succeeded');
          if (scenario.action === 'reopen') {
            const closed = await world.invoke('bookkeeping_books_close', {
              ...target,
              arguments: close,
            });
            assert.equal(closed.outcome, 'succeeded');
          }

          const ai = runtime.aiEmployees;
          const agent = await ai.create(owner, 'Rae');
          await ai.assignRole(owner, agent, 'local-demo-manager', null);
          const employee = await ai.open(buyer, agent, company);
          const local = 'bookkeeping_books_' + scenario.action;
          const operationId = NS + ':operation.' + local;
          const input = { ...target, arguments: scenario.args };
          const delegated = () =>
            employee.entry.run(
              {
                ...buyer,
                arguments: { [AI_APPROVED_BY_PERSON_ARGUMENT]: true },
              },
              (view) =>
                runtime.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    idempotencyKey: randomUUID(),
                    confirmationGrant:
                      runtime.operationMediation.issueOrdinaryGrant(
                        view,
                        operationId,
                        input,
                      ),
                  },
                  runtime.operationMediation.issueInvocation(view, 'AGENT'),
                ),
            );

          const scope = [tenantId, environmentId, company];
          const boundary = async () =>
            (
              await pool.query(
                `SELECT to_char(c.closed_through,'YYYY-MM-DD') AS day,
                      (SELECT count(*)::integer FROM platform.boundary_lock_events b
                        WHERE (b.tenant_id,b.environment_id,b.scope_id) = ($1,$2,$3)
                          AND b.owner_engine = 'northstar.ledger' AND b.boundary = 'closedThrough') AS events
                 FROM platform.ledger_companies c
                WHERE (c.tenant_id,c.environment_id,c.company_id) = ($1,$2,$3)`,
                scope,
              )
            ).rows[0];
          const before = await boundary();
          assert.deepEqual(before, {
            day: scenario.args.expectedPrior || null,
            events: scenario.action === 'close' ? 0 : 1,
          });

          // Introduce the mismatch below the gateway. The real approval and
          // invocation stay with the buyer throughout. The first probe lends
          // the manager's active session at consumption. The second substitutes
          // another session of the same buyer only on the audit row.
          const mismatch = async (stage: 'grant' | 'receipt') => {
            const grant = stage === 'grant';
            const other = await ai.open(grant ? owner : buyer, agent, company);
            assert.notEqual(other.issuanceId, employee.issuanceId);
            const table = grant
              ? 'ledger_approval_grants'
              : 'trust_action_invocations';
            try {
              await pool.query(`
                CREATE FUNCTION platform.test_change_issuance() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                  ${
                    grant
                      ? "PERFORM set_config('north_star.ai_issuance_id', TG_ARGV[0], true);"
                      : 'NEW.delegation_id := TG_ARGV[0]::uuid;'
                  }
                  RETURN NEW;
                END $$;
                CREATE TRIGGER aaa_change_issuance BEFORE ${grant ? 'UPDATE' : 'INSERT'}
                  ON platform.${table} FOR EACH ROW
                  EXECUTE FUNCTION platform.test_change_issuance('${other.issuanceId}');
              `);
              try {
                await assert.rejects(
                  delegated(),
                  {
                    message: grant
                      ? 'ledger.approvalDelegation'
                      : 'ledger.receiptUnverified',
                  },
                  'delegated reopen accepted a different ' +
                    stage +
                    ' issuance',
                );
                assert.deepEqual(await boundary(), before);
              } finally {
                await pool.query(`DROP TRIGGER aaa_change_issuance ON platform.${table};
                  DROP FUNCTION platform.test_change_issuance()`);
              }
            } finally {
              await other.end();
            }
          };
          // Keep both application permissions and the employee's separate
          // manager role intact. Only the buyer's engine grant changes.
          const permission =
            'northstar.ledger:permission.' + scenario.permission;
          const revoked = await pool.query<{ role_id: string }>(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
              FROM platform.current_policy_roles r
             WHERE (r.tenant_id,r.environment_id,r.role_id) = (g.tenant_id,g.environment_id,g.role_id)
               AND (g.tenant_id,g.environment_id,g.permission_id) = ($1,$2,$3)
               AND r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL
             RETURNING g.role_id`,
            [tenantId, environmentId, permission],
          );
          assert.equal(revoked.rowCount, 1);
          try {
            await assert.rejects(
              world.invoke(local, input, { actor: 'buyer' }),
              { message: scenario.refusal },
            );
            assert.deepEqual(await boundary(), before);
            await assert.rejects(
              delegated(),
              { message: scenario.refusal },
              scenario.message,
            );
            assert.deepEqual(await boundary(), before, scenario.message);
            if (scenario.action === 'reopen') await mismatch('grant');
          } finally {
            const restored = await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                WHERE (tenant_id,environment_id,permission_id,role_id) = ($1,$2,$3,$4)`,
              [tenantId, environmentId, permission, revoked.rows[0]!.role_id],
            );
            assert.equal(restored.rowCount, 1);
          }

          if (scenario.action === 'reopen') await mismatch('receipt');
          // The same issuance and the same approval path now commit exactly once.
          const result = await delegated();
          assert.equal(result.outcome, 'succeeded');
          assert.deepEqual(await boundary(), {
            day: scenario.args.date,
            events: before.events + 1,
          });
          const audit = await pool.query(
            `SELECT b.action, b.principal_id, i.approving_human_id, i.delegation_id
               FROM platform.boundary_lock_events b
               JOIN platform.trust_action_invocations i USING (tenant_id, environment_id, invocation_id)
              WHERE (b.tenant_id,b.environment_id,b.scope_id,b.invocation_id) = ($1,$2,$3,$4)
                AND i.outcome = 'SUCCEEDED' AND i.channel = 'AGENT' AND i.execution_principal_kind = 'AGENT'`,
            [...scope, result.trust!.invocationId],
          );
          assert.deepEqual(audit.rows, [
            {
              action: scenario.action,
              principal_id: agent,
              approving_human_id: principalId,
              delegation_id: employee.issuanceId,
            },
          ]);
          await employee.end();
        } finally {
          await pool.end();
          await world.close();
        }
      });
    }
  });
});
