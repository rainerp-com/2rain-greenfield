/** BATCH-283 (note 76 j): many links that a published change ended, and what
 * the database says of each of them asked by itself. */
import type { Pool, PoolClient } from 'pg';

type Scope = readonly [tenantId: string, environmentId: string];

/** One transaction as this person, without the rights of the superuser's own
 * session taken away: the functions ask for the person by the session. */
async function as<T>(
  pool: Pool,
  scope: Scope,
  principalId: string,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true)`,
      [...scope, principalId],
    );
    return await work(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

/** The ended link of one record again, on so many more records like it: each has
 * its own lines and its own paper. `company`: they stand in that one. */
export async function manyMore(
  pool: Pool,
  scope: Scope,
  like: { readonly record: string; readonly line: string },
  tables: { readonly record: string; readonly line: string },
  names: readonly string[],
  company?: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Copies of rows the product wrote: its triggers have run on the first.
    await client.query("SET LOCAL session_replication_role='replica'");
    const copy = async (
      table: string,
      where: string,
      key: string,
      swaps: readonly (readonly [string, string])[],
      more: Record<string, unknown> = {},
    ) => {
      const { rows } = await client.query<{ names: string }>(
        `SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS names FROM pg_attribute
          WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
        [table],
      );
      const columns = rows[0]!.names;
      const text = swaps.reduce(
        (said, _swap, n) =>
          `replace(${said},$${String(2 * n + 3)},$${String(2 * n + 4)})`,
        'to_jsonb(t)::text',
      );
      const done = await client.query(
        `INSERT INTO ${table}(${columns}) SELECT ${columns
          .split(',')
          .map((name) => `(made.one).${name}`)
          .join(',')}
           FROM (SELECT jsonb_populate_record(t,${text}::jsonb || $2::jsonb) AS one FROM ${table} t WHERE ${where}=$1::uuid
                  ORDER BY to_jsonb(t)->>'issued_at' DESC NULLS LAST LIMIT 1) made`,
        [key, JSON.stringify(more), ...swaps.flat()],
      );
      if (done.rowCount !== 1) throw new Error(`nothing to copy in ${table}`);
    };
    const {
      rows: [first],
    } = await client.query<{
      grant: string;
      version: string;
      name: string;
      company: string;
    }>(
      `SELECT g.grant_id::text AS grant,g.version_id::text AS version,v.generated_source->>'issuedIdentity' AS name,g.company_id::text AS company
         FROM platform.contact_grants g JOIN platform.document_versions v USING(tenant_id,environment_id,version_id)
        WHERE (g.tenant_id,g.environment_id,g.record_id)=($1,$2,$3) ORDER BY g.issued_at DESC LIMIT 1`,
      [...scope, like.record],
    );
    const id = () =>
      client
        .query<{ id: string }>('SELECT gen_random_uuid()::text AS id')
        .then(({ rows }) => rows[0]!.id);
    for (const name of names) {
      const [record, line, grant, version] = [
        await id(),
        await id(),
        await id(),
        await id(),
      ];
      const swaps: (readonly [string, string])[] = [
        [like.record, record],
        [like.line, line],
        [first!.grant, grant],
        [first!.version, version],
        [`"${first!.name}"`, JSON.stringify(name)],
        ...(company ? [[first!.company, company] as const] : []),
      ];
      await copy(tables.record, 'record_id', like.record, swaps);
      await copy(tables.line, 'record_id', like.line, swaps);
      await copy(
        'platform.document_versions',
        'version_id',
        first!.version,
        swaps,
        { link_id: await id(), upload_id: await id() },
      );
      await copy('platform.contact_grants', 'grant_id', first!.grant, swaps);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** The version that may be sent again, 'changed', or nothing to send; and what
 * its record and the person who gets it are called. */
interface Told {
  readonly link: string;
  readonly may_go: string | null;
  readonly record: string | null;
  readonly person: string | null;
}

/** All pages of the one question, and the answer for each link judged by itself
 * with the functions that judge one: what the sender would be told of it. */
export const bothWays = (
  pool: Pool,
  scope: Scope,
  principalId: string,
  company: string,
  entity: string,
  /** What the rights are first, for this question alone. */
  given: (client: PoolClient) => Promise<unknown> = () => Promise.resolve(),
) =>
  as(pool, scope, principalId, async (client) => {
    await given(client);
    await client.query("SET LOCAL track_functions='all'");
    const designsRead = async () =>
      Number(
        (
          await client.query<{ calls: string }>(
            `SELECT coalesce(sum(calls),0) AS calls FROM pg_stat_xact_user_functions
              WHERE schemaname='platform' AND funcname IN ('document_app','document_storage')`,
          )
        ).rows[0]!.calls,
      );
    const pages: Told[][] = [];
    const before = await designsRead();
    for (let after: string | null = null; ;) {
      const { rows }: { rows: Told[] } = await client.query<Told>(
        `SELECT grant_id::text AS link,CASE WHEN record_id IS NOT NULL THEN coalesce(version_id::text,'changed') END AS may_go,
                record_label AS record,recipient AS person
           FROM platform.contact_links_ended($1,$2,$3)`,
        [company, entity, after],
      );
      pages.push(rows);
      if (rows.length < 50) break;
      after = rows.at(-1)!.link;
    }
    const read = (await designsRead()) - before;
    const { rows: alone } = await client.query<Told>(
      `SELECT g.grant_id::text AS link,CASE WHEN stands.said='waiting' AND platform.contact_version_allowed(again.one,l.link) THEN g.version_id::text
          WHEN stands.said IS NOT NULL THEN 'changed' END AS may_go,
          CASE WHEN stands.said IS NOT NULL THEN coalesce(platform.contact_record_caption(p.tenant_id,p.environment_id,$1,$2,g.record_id,p.release_id),g.record_id::text) END AS record,
          CASE WHEN stands.said IS NOT NULL THEN coalesce(platform.contact_record_caption(p.tenant_id,p.environment_id,$1,a.contact_type,a.contact_id,p.release_id),a.contact_id::text) END AS person
         FROM platform.document_identity() i JOIN platform.active_release_pointers p USING(tenant_id,environment_id),
           platform.contact_grants_ended($1,$2,platform.staff_observed_time()) g
           CROSS JOIN LATERAL (SELECT value AS link FROM jsonb_array_elements(platform.document_app(p.tenant_id,p.environment_id)->'customerLinks')
             WHERE value->>'definitionId'=g.definition_id AND value->>'entityId'=$2) l
           CROSS JOIN LATERAL (SELECT jsonb_populate_record(g,jsonb_build_object('release_id',p.release_id)) AS now,
             jsonb_populate_record(g,jsonb_build_object('release_id',p.release_id,'grant_id',NULL)) AS one) again
           CROSS JOIN LATERAL (SELECT platform.contact_version_stands(again.now) AS said) stands
           LEFT JOIN platform.contact_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(g.tenant_id,g.environment_id,g.company_id,g.account_id)
        WHERE (SELECT can_issue FROM platform.contact_command_authority($1,$2,g.record_id))
        ORDER BY g.issued_at DESC,g.grant_id DESC`,
      [company, entity],
    );
    return { pages, alone, read };
  });

/** Nobody in this company may send a link any more. */
export const withoutSending = (scope: Scope) => (client: PoolClient) =>
  client.query(
    `DELETE FROM platform.current_policy_permission_grants
      WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue')`,
    [...scope],
  );

/** `other` has the roles of `like`, in this one company alone. */
export const inOneCompany =
  (scope: Scope, other: string, like: string, company: string) =>
  (client: PoolClient) =>
    client.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       SELECT tenant_id,environment_id,gen_random_uuid(),$3::uuid,role_id,$5::uuid FROM platform.current_policy_memberships
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL`,
      [...scope, other, like, company],
    );

/** How many links the database counts for this person. */
export const linksCounted = (
  pool: Pool,
  scope: Scope,
  principalId: string,
  company: string,
  entity: string,
): Promise<number> =>
  as(pool, scope, principalId, async (client) => {
    const { rows } = await client.query<{ count: number }>(
      'SELECT platform.contact_links_ended_count($1,$2) AS count',
      [company, entity],
    );
    return rows[0]!.count;
  });

/** The rights a page reads at once against the question for one right, for each
 * stored right: a person with a role in one company, one with a role in all,
 * one whose role ended and one who lost a single right. Which differ, and how
 * many rights each of them has in `company`. */
export async function rightsAsOne(
  pool: Pool,
  scope: Scope,
  like: string,
  company: string,
): Promise<{
  readonly differ: readonly string[];
  readonly has: Readonly<Record<string, number>>;
}> {
  const has: Record<string, number> = {};
  const differ: string[] = [];
  const elsewhere = '11111111-1111-4111-8111-111111111111';
  for (const who of ['one company', 'all', 'role ended', 'one right ended'])
    await as(pool, scope, like, async (client) => {
      const run = (text: string, values: unknown[] = []) =>
        client.query(text, [...scope, ...values]);
      if (who === 'one company')
        await run(
          `UPDATE platform.current_policy_memberships SET legal_entity_id=$4
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
          [like, company],
        );
      if (who === 'role ended')
        await run(
          `UPDATE platform.current_policy_roles SET revoked_at=now() WHERE (tenant_id,environment_id)=($1,$2)
              AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$3)`,
          [like],
        );
      if (who === 'one right ended')
        await run(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue')`,
        );
      for (const at of [company, elsewhere, 'shared']) {
        const { rows } = await client.query<{ has: number; off: number }>(
          `SELECT count(*) FILTER (WHERE one)::int AS has,
                  count(*) FILTER (WHERE one IS DISTINCT FROM (page.rights ? (permission_id || ' ' || resource_id))
                    OR one IS DISTINCT FROM platform.document_granted_on_page(
                      ARRAY[jsonb_build_object('company',$2::text),NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
                        platform.document_grants_of_page($2),platform.document_grants_of_page('shared')],$1,permission_id,resource_id))::int AS off
             FROM platform.document_grants_of_page($1) page(rights),
               (SELECT permission_id,resource_id,platform.document_granted($1,permission_id,resource_id) AS one
                  FROM (SELECT DISTINCT permission_id,resource_id FROM platform.current_policy_permission_grants) g) asked`,
          [at, company],
        );
        const { has: own, off } = rows[0]!;
        if (off) differ.push(`${who}: ${at}`);
        if (at === company) has[who] = own;
        else has[`${who}, ${at === elsewhere ? 'elsewhere' : at}`] = own;
      }
    });
  return { differ, has };
}

/** The functions that judge a link over a page that was read before, each made
 * back into the one it was made from; and whether anybody else may call them. */
export async function judgesAsOne(pool: Pool): Promise<{
  readonly names: readonly string[];
  readonly others: readonly string[];
  readonly open: readonly string[];
}> {
  const { rows } = await pool.query<{
    name: string;
    said: string;
    alone: string | null;
    open: boolean;
  }>(
    `SELECT p.proname AS name,pg_get_functiondef(p.oid) AS said,
            has_function_privilege('north_star_runtime',p.oid,'EXECUTE') AS open,
            (SELECT pg_get_functiondef(o.oid) FROM pg_proc o WHERE o.pronamespace=p.pronamespace
              AND o.proname=left(p.proname,-length('_on_page'))) AS alone
       FROM pg_proc p WHERE p.pronamespace='platform'::regnamespace
        AND (p.proname LIKE '%\\_on\\_page' OR p.proname IN ('document_grants_of_page','contact_design_cut','contact_storage_cut','contact_names_cut')) ORDER BY 1`,
  );
  const readings = [
    'document_app_on_page',
    'document_app_cut_on_page',
    'document_app_named_on_page',
    'document_storage_on_page',
    'document_storage_cut_on_page',
    'document_fields_on_page',
    'document_granted_on_page',
    'contact_decision_edge_on_page',
    'contact_design_cut',
    'contact_storage_cut',
    'contact_names_cut',
    // `rightsAsOne` compares it with the question it was made from.
    'document_grants_of_page',
  ];
  return {
    names: rows.map(({ name }) => name),
    others: rows.flatMap(({ name, said, alone }) =>
      readings.includes(name) ||
      said
        .replace('_on_page(page jsonb[], ', '(')
        .replaceAll(/(?:_cut|_named)?_on_page\(page,/gu, '(')
        .replaceAll('(page[4])', 'platform.live_role_reads()') === alone
        ? []
        : [name],
    ),
    open: rows.flatMap(({ name, open }) => (open ? [name] : [])),
  };
}
