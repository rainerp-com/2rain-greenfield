/**
 * READ-SCOPE-1, part 3: Ben as a technician of a company set up through
 * Customize, who may read everything but what an item costs.
 */
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { rolesOf } from './item-cost-people.js';
import type { ProofWorld } from './proof-world.js';
import { PARTS } from './starting-values-fixture.js';

const N = 'northstar.app:';
export const BEN = 'buyer';

export async function technicianOf(w: ProofWorld) {
  const run = <T>(actor: string, body: (view: never) => Promise<T>) =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      body as never,
    ) as Promise<T>;
  const at = await run(BEN, async (view) => {
    const { tenantId, environmentId, principalId } = view as never as {
      tenantId: string;
      environmentId: string;
      principalId: string;
    };
    return { tenantId, environmentId, principalId };
  });
  const give = await rolesOf(w.pool, at, at.principalId);
  /** Ben is a technician in these companies, and has no cost right. */
  const technician = async (
    company: string | null = null,
    /** One more role, with this right alone. */
    also?: string,
    /** What the role lacks beside the cost right. */
    without: readonly string[] = [],
  ) => {
    await give(
      { company, without: ['vendor_bill_read', ...without] },
      ...(also ? [{ company, only: [also] }] : []),
    );
    await w.pool.query(
      `UPDATE platform.current_policy_roles r
          SET role_key = 'staff-business:technician:' || r.role_id::text
         FROM platform.current_policy_memberships m
        WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
          AND (r.tenant_id, r.environment_id) = ($1, $2)
          AND m.principal_id = $3 AND m.revoked_at IS NULL
          AND (SELECT count(*) FROM platform.current_policy_permission_grants g
                WHERE g.role_id = r.role_id) > 1`,
      [at.tenantId, at.environmentId, at.principalId],
    );
  };
  const ship = async (name: string, draft: unknown) => {
    await w.ship([{ name, draft: () => draft }]);
    await technician();
  };
  const ask = (query: string, args: Record<string, unknown>) =>
    run(BEN, (view) =>
      w.app.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${N}query.${query}`,
        arguments: args,
      } as never),
    );
  const read = async (type: string, recordId: string) =>
    (
      await ask(`${type}_get`, {
        recordId,
        ...(type === 'item'
          ? {}
          : {
              [`${N}parameter.${type}_get_legal_entity_scope`]: COMPANY,
            }),
      })
    ).records[0]!;
  const list = (more: Record<string, unknown>) =>
    ask(`${PARTS}_list`, {
      [`${N}parameter.${PARTS}_list_legal_entity_scope`]: COMPANY,
      includeArchived: false,
      list: {
        cursor: null,
        matchMode: 'substring',
        pageSize: 25,
        relationLabels: [],
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        search: '',
        sort: [],
        ...more,
      },
    });
  return { give, technician, ship, read, list };
}
