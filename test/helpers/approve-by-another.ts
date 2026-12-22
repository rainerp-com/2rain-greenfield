/**
 * BOOKED-STAGES-1: the decision on a record's Approve by somebody other than
 * the person who asks, through the approval service. The second person and
 * their right are made by SQL here; owner-clicks-contract clicks them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, type AgentWorld } from '../agent/agent-world.js';

/** Somebody else, who holds the approval's own right, approves it. */
export async function approveByAnother(
  world: AgentWorld,
  admin: pg.Pool,
  pool: pg.Pool,
  recordId: string,
  expectedRevision: number,
  /** The record type's own name, and the approval of its Approve. */
  type: string,
) {
  const view = <T>(run: (v: RequestRuntimeView) => Promise<T>) =>
    world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      run,
    );
  const [tenantId, environmentId, managerId] = await view(async (v) => [
    v.tenantId,
    v.environmentId,
    v.principalId,
  ]);
  const [principalId, roleId] = [randomUUID(), randomUUID()];
  await admin.query(
    'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)',
    [tenantId, environmentId, roleId, `bs-${roleId.slice(0, 8)}`],
  );
  await admin.query(
    'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)',
    [
      tenantId,
      environmentId,
      roleId,
      `${NS}:permission.${type}_approve_approve`,
      `${NS}:entity.${type}`,
    ],
  );
  await admin.query(
    'INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)',
    [tenantId, environmentId, randomUUID(), principalId, roleId, COMPANY],
  );
  const contextFor = (id: string) =>
    new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId: tenantId!,
      environmentId: environmentId!,
      principalId: id,
    })).enter({});
  const approvals = new PostgresMoveApprovalService(pool);
  const at = {
    operationId: `${NS}:operation.${type}_action_approve`,
    recordId,
  };
  const approvalId = await view(async (v) =>
    approvals.request(v, await contextFor(managerId!), {
      ...at,
      expectedRevision,
    }),
  );
  assert.equal(
    await view(async (v) =>
      approvals.decide(v, await contextFor(managerId!), {
        ...at,
        approvalId,
        decision: 'APPROVED',
      }),
    ),
    'selfRefused',
    'the person who asked approved their own request',
  );
  assert.equal(
    await view(async (v) =>
      approvals.decide(v, await contextFor(principalId), {
        ...at,
        approvalId,
        decision: 'APPROVED',
      }),
    ),
    'decided',
  );
}
