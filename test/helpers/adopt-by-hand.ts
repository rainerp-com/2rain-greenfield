/**
 * ADOPT-1: a yes and its groups in one go, on the databases of tests that make
 * their company by hand and have no receipts (`open-item-carry-in.test.ts`). The
 * list, its accounts and its day are what stands in the database now. With the
 * receipts, as an act presses it: `older-papers-world.ts`.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

const ACT = 'northstar.app:operation.bring_older_papers_in';

export async function adoptByHand(
  pool: Pool,
  scope: {
    readonly tenant: string;
    readonly environment: string;
    readonly release: string;
  },
  company: string,
  groups: readonly (readonly (readonly [entity: string, record: string])[])[],
): Promise<void> {
  // The receipt row is the gateway's; these presses have none.
  await pool.query(
    'ALTER TABLE platform.ledger_approval_grants DISABLE TRIGGER ledger_approval_grants_receipt',
  );
  const { rows: pointer } = await pool.query<{ fence: string }>(
    'SELECT fence FROM platform.active_release_pointers WHERE tenant_id=$1',
    [scope.tenant],
  );
  const { fence } = pointer[0]!;
  // A person of this company who may set up its books and issue these kinds.
  const [principal, role] = [randomUUID(), randomUUID()];
  const at = [scope.tenant, scope.environment];
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
    [...at, role, `adopts-${role.slice(0, 8)}`],
  );
  for (const [permission, resource] of [
    [
      'northstar.ledger:permission.books_configure',
      'northstar.ledger:capability.books',
    ],
    ...[...new Set(groups.flat().map(([entity]) => entity))].map((entity) => [
      `${entity.replace(':entity.', ':permission.')}_action_issue`,
      entity,
    ]),
  ])
    await pool.query(
      'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
      [...at, role, permission, resource],
    );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
    [...at, principal, role, company],
  );
  const papers = groups.map((group) =>
    group.map(([entity, record]) => ({ entity, record })),
  );
  const pressed = async <T extends object>(
    sql: (policy: string) => readonly [string, readonly unknown[]],
  ): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [scope.tenant, scope.environment, principal],
      );
      const { rows: epoch } = await client.query<{ at: string }>(
        'SELECT platform.lock_current_policy_epoch($1,$2) AS at',
        [scope.tenant, scope.environment],
      );
      const [text, values] = sql(`northstar.current-policy/${epoch[0]!.at}`);
      const { rows } = await client.query<T>(text, [...values]);
      await client.query('COMMIT');
      return rows[0]!;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
  const { said } = await pressed<{ said: object }>(() => [
    `WITH listed AS (SELECT g.n AS at, p.n AS place, p.one->>'entity' AS entity, (p.one->>'record')::uuid AS record
          FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY g(one, n), jsonb_array_elements(g.one) WITH ORDINALITY p(one, n)),
       facts AS (SELECT r.*, l.at, l.place FROM listed l JOIN north_star_internal.open_item_adopt_read($1,
          (SELECT jsonb_agg(jsonb_build_object('entity', entity, 'record', record)) FROM listed), $3) r USING (entity, record)),
       kinds AS (SELECT DISTINCT item->>'direction' AS direction, currency FROM facts)
     SELECT jsonb_build_object('booksStart', (SELECT to_char(books_start, 'YYYY-MM-DD') FROM platform.ledger_companies WHERE company_id = $3),
       'accounts', (SELECT jsonb_agg(jsonb_build_object('direction', direction, 'currency', currency,
          'control', north_star_internal.open_item_adopt_account($3, 'northstar.ledger:role.' || direction, currency),
          'against', north_star_internal.open_item_adopt_account($3, north_star_internal.open_item_adopt_against(), currency))) FROM kinds),
       'groups', (SELECT jsonb_agg(g.papers ORDER BY g.at) FROM (SELECT at, jsonb_agg(jsonb_build_object('entity', entity, 'record', record,
          'revision', revision, 'total', total::text, 'left', balance::text) ORDER BY place) AS papers FROM facts GROUP BY at) g)) AS said`,
    [scope.release, JSON.stringify(papers), company],
  ]);
  const { revision } = await pressed<{ revision: string }>(() => [
    'SELECT north_star_internal.ledger_company_live($1, false) AS revision',
    [company],
  ]);
  const input = JSON.stringify({
    recordId: company,
    expectedRevision: Number(revision),
    arguments: said,
  });
  const [grant, key] = [randomUUID(), randomUUID()];
  await pool.query(
    `SELECT platform.ledger_attest_approval($1,'northstar.ledger:capability.ledger_older_papers',$2,$3,$4,$4,$5,$6,$7,$8,$9,'UI')`,
    [
      grant,
      scope.tenant,
      scope.environment,
      principal,
      scope.release,
      fence,
      ACT,
      key,
      input,
    ],
  );
  const { yes } = await pressed<{ yes: string }>((policy) => [
    `SELECT platform.open_item_adopt_agree($1,$2,$3,$4,$5,'UI',$6,$7)->>'yes' AS yes`,
    [grant, scope.release, fence, ACT, key, policy, input],
  ]);
  for (const place of groups.keys())
    await pressed((policy) => [
      `SELECT platform.open_item_adopt_group($1,$2,$3,$4,$5,$6,'UI',$7)`,
      [yes, place + 1, scope.release, fence, ACT, randomUUID(), policy],
    ]);
}
