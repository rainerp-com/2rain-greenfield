/**
 * LINES-FOLLOW-1: whether a person made this line. Only the write that made it
 * says who did: a line made together with its record has no such document, and
 * is nobody's own. Whoever acts for a person is that person, on both sides. It
 * answers yes or no and tells no value, no name and no day.
 */
import type { PoolClient } from 'pg';
import { ruleByActor, type TrustedRequestContext } from '@north-star/runtime';

export async function madeByPerson(
  client: PoolClient,
  context: TrustedRequestContext,
  line: { readonly entityId: string; readonly recordId: string },
): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT FROM platform.trust_business_change_documents d
      WHERE d.tenant_id = $1 AND d.environment_id = $2
        AND d.record_type = $3 AND d.record_id = $4 AND d.revision = 1
        AND d.invocation_outcome = 'SUCCEEDED'
        AND coalesce(d.initiating_human_id, d.execution_principal_id) = $5`,
    [
      context.tenantId,
      context.environmentId,
      line.entityId,
      line.recordId.toLowerCase(),
      ruleByActor(context, {
        person: () => context.principalId,
        aiEmployee: (claim) => claim.humanId,
        scheduledRun: (claim) => claim.holderId,
        // Its own lines, and nobody's else: no person stands behind it.
        program: () => context.principalId,
      }),
    ],
  );
  return rowCount !== 0;
}
