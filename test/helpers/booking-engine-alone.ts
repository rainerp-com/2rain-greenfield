/**
 * UNIT-EXCHANGE-1: a booking command that reaches the database without the
 * runtime around it, as a door that forgot the stock would. It is left open:
 * the caller commits, and reads what the commit says.
 */
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

import type { AgentWorld } from '../agent/agent-world.js';

export const bookingEngineAlone = async (
  w: { readonly admin: pg.Pool; readonly world: Pick<AgentWorld, 'read'> },
  client: pg.PoolClient,
  v: { readonly visit: string; readonly bookingId: string },
  operationId: string,
  input: Readonly<Record<string, unknown>>,
  before?: (key: string) => Promise<unknown>,
) => {
  const { rows } = await w.admin.query<{ s: Record<string, string> }>(
    `SELECT to_jsonb(x) AS s FROM (SELECT p.tenant_id AS t,p.environment_id AS e,p.release_id AS r,p.fence::text AS f,
        g.principal_id AS principal,c.policy_version::text AS epoch
       FROM platform.active_release_pointers p JOIN platform.booking_approval_grants g USING (tenant_id,environment_id)
       JOIN platform.current_policy_epochs c USING (tenant_id,environment_id) LIMIT 1) x`,
  );
  const scope = rows[0]!.s;
  const [grant, key, request] = [randomUUID(), randomUUID(), randomUUID()];
  const sent = {
    recordId: v.visit,
    expectedOwnerRevision: (await w.world.read('custom_visit', v.visit))
      .revision,
    bookingId: v.bookingId,
    reason: null,
    ...input,
  };
  await client.query('BEGIN');
  for (const [name, value] of [
    ['tenant_id', scope.t],
    ['environment_id', scope.e],
    ['principal_id', scope.principal],
    ['request_id', request],
  ])
    await client.query('SELECT set_config($1,$2,true)', [
      `north_star.${name!}`,
      value,
    ]);
  await client.query(
    'SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [
      grant,
      scope.t,
      scope.e,
      scope.principal,
      scope.principal,
      scope.r,
      scope.f,
      operationId,
      key,
      sent,
      'UI',
    ],
  );
  await before?.(key);
  const applied = await client.query<{ a: { state?: string } }>(
    'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS a',
    [
      scope.r,
      scope.f,
      operationId,
      key,
      sent,
      {
        executionPrincipal: { kind: 'HUMAN', principalId: scope.principal },
        initiatingHumanId: scope.principal,
        approvingHumanId: scope.principal,
        approvalGrantId: grant,
        requestId: request,
        channel: 'UI',
        policyVersion: `northstar.current-policy/${scope.epoch!}`,
      },
    ],
  );
  return applied.rows[0]!.a.state;
};
