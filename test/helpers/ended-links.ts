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

/** All pages of the one question, and the answer for each link judged by itself
 * with the functions that judge one: what the sender would be told of it. */
export const bothWays = (
  pool: Pool,
  scope: Scope,
  principalId: string,
  company: string,
  entity: string,
) =>
  as(pool, scope, principalId, async (client) => {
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
    const pages: { link: string; may_go: string | null }[][] = [];
    const before = await designsRead();
    for (let after: string | null = null; ;) {
      const { rows } = await client.query<{
        link: string;
        may_go: string | null;
      }>(
        `SELECT grant_id::text AS link,CASE WHEN record_id IS NOT NULL THEN coalesce(version_id::text,'changed') END AS may_go
           FROM platform.contact_links_ended($1,$2,$3)`,
        [company, entity, after],
      );
      pages.push(rows);
      if (rows.length < 50) break;
      after = rows.at(-1)!.link;
    }
    const read = (await designsRead()) - before;
    const { rows: alone } = await client.query<{
      link: string;
      may_go: string | null;
    }>(
      `SELECT g.grant_id::text AS link,CASE WHEN stands.said='waiting' AND platform.contact_version_allowed(again.one,l.link) THEN g.version_id::text
          WHEN stands.said IS NOT NULL THEN 'changed' END AS may_go
         FROM platform.document_identity() i JOIN platform.active_release_pointers p USING(tenant_id,environment_id),
           platform.contact_grants_ended($1,$2,platform.staff_observed_time()) g
           CROSS JOIN LATERAL (SELECT value AS link FROM jsonb_array_elements(platform.document_app(p.tenant_id,p.environment_id)->'customerLinks')
             WHERE value->>'definitionId'=g.definition_id AND value->>'entityId'=$2) l
           CROSS JOIN LATERAL (SELECT jsonb_populate_record(g,jsonb_build_object('release_id',p.release_id)) AS now,
             jsonb_populate_record(g,jsonb_build_object('release_id',p.release_id,'grant_id',NULL)) AS one) again
           CROSS JOIN LATERAL (SELECT platform.contact_version_stands(again.now) AS said) stands
        WHERE (SELECT can_issue FROM platform.contact_command_authority($1,$2,g.record_id))
        ORDER BY g.issued_at DESC,g.grant_id DESC`,
      [company, entity],
    );
    return { pages, alone, read };
  });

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
       FROM pg_proc p WHERE p.pronamespace='platform'::regnamespace AND p.proname LIKE '%\\_on\\_page' ORDER BY 1`,
  );
  const readings = [
    'document_app_on_page',
    'document_storage_on_page',
    'document_fields_on_page',
    'document_granted_on_page',
  ];
  return {
    names: rows.map(({ name }) => name),
    others: rows.flatMap(({ name, said, alone }) =>
      readings.includes(name) ||
      said
        .replace('_on_page(page jsonb[], ', '(')
        .replaceAll('_on_page(page,', '(')
        .replaceAll('(page[4])', 'platform.live_role_reads()') === alone
        ? []
        : [name],
    ),
    open: rows.flatMap(({ name, open }) => (open ? [name] : [])),
  };
}
