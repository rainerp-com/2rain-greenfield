import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

interface Question {
  readonly tenant: string;
  readonly environment: string;
  readonly company: string;
  readonly entity: string;
  readonly part: string;
  readonly what: string;
}

/** CHANGE-COUNT-1. Only the fixture owner calls this function. It cannot
 * confer rights, and nobody signing in has an execute grant. */
async function withoutGrants(pool: Pool, signature: string) {
  const {
    rows: [routine],
  } = await pool.query<{ definer: boolean; others: boolean }>(
    `
   SELECT p.prosecdef AS definer, EXISTS(
     SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) x
      WHERE x.grantee<>p.proowner AND x.privilege_type='EXECUTE'
   ) AS others FROM pg_catalog.pg_proc p
   WHERE p.oid=$1::regprocedure`,
    [signature],
  );
  assert.deepEqual(
    routine,
    { definer: false, others: false },
    'the count must stay private',
  );
}
async function livePointer(
  pool: Pool,
  question: Pick<Question, 'tenant' | 'environment'>,
) {
  const {
    rows: [current],
  } = await pool.query<{ release: string; fence: string }>(
    `
   SELECT release_id AS release, fence::text FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=($1,$2)`,
    [question.tenant, question.environment],
  );
  assert.ok(current?.release);
  return current;
}

export async function privateCount(pool: Pool, question: Question) {
  await withoutGrants(
    pool,
    'north_star_internal.change_under_way(uuid,uuid,uuid,uuid,bigint,text,text,text)',
  );
  const current = await livePointer(pool, question);
  const count = async (
    overrides: Partial<Question & { release: string; fence: string }> = {},
  ) => {
    const q = { ...question, ...current, ...overrides };
    return (
      await pool.query<{ many: string | null }>(
        'SELECT north_star_internal.change_under_way($1,$2,$3,$4,$5,$6,$7,$8)::text AS many',
        [
          q.tenant,
          q.environment,
          q.company,
          q.release,
          q.fence,
          q.what,
          q.entity,
          q.part,
        ],
      )
    ).rows[0]!.many;
  };
  for (const wrong of [
    { tenant: randomUUID() },
    { environment: randomUUID() },
    { release: randomUUID() },
    { fence: String(BigInt(current.fence) + 1n) },
    { what: 'unsupported' },
    { part: '' },
  ])
    assert.equal(await count(wrong), null, 'an unknown scope became a count');
  return count;
}

export async function paperCounts(
  pool: Pool,
  scope: Pick<Question, 'tenant' | 'environment' | 'company'>,
) {
  await withoutGrants(
    pool,
    'north_star_internal.change_count_place(jsonb,text,boolean)',
  );
  await withoutGrants(
    pool,
    'north_star_internal.change_open_work(uuid,uuid,uuid,uuid,bigint,text,text,text,text)',
  );
  const current = await livePointer(pool, scope);
  return async (
    input: {
      what: string;
      entity: string;
      giving?: string;
      receiving?: string;
    } & Partial<typeof scope & typeof current>,
  ) => {
    const q = { ...scope, ...current, ...input };
    const {
      rows: [result],
    } = await pool.query<{ many: string | null }>(
      'SELECT north_star_internal.change_open_work($1,$2,$3,$4,$5,$6,$7,$8,$9)::text AS many',
      [
        q.tenant,
        q.environment,
        q.company,
        q.release,
        q.fence,
        q.what,
        q.entity,
        q.giving ?? null,
        q.receiving ?? null,
      ],
    );
    return result!.many === null ? null : BigInt(result!.many);
  };
}

export async function preparedCount(
  pool: Pool,
  scope: Pick<Question, 'tenant' | 'environment' | 'company' | 'entity'> & {
    generate: string;
    invoice: string;
  },
) {
  await withoutGrants(
    pool,
    'north_star_internal.change_prepared_binding(uuid,uuid,uuid,text,text,text)',
  );
  await withoutGrants(
    pool,
    'north_star_internal.change_prepared_work(uuid,uuid,uuid,uuid,bigint,text,text,text,text)',
  );
  const current = await livePointer(pool, scope);
  return async (
    overrides: Partial<typeof scope & typeof current & { what: string }> = {},
    client: Pick<Pool, 'query'> = pool,
  ) => {
    const q = { what: 'draft', ...scope, ...current, ...overrides };
    const {
      rows: [result],
    } = await client.query<{ many: string | null }>(
      'SELECT north_star_internal.change_prepared_work($1,$2,$3,$4,$5,$6,$7,$8,$9)::text AS many',
      [
        q.tenant,
        q.environment,
        q.company,
        q.release,
        q.fence,
        q.what,
        q.entity,
        q.generate,
        q.invoice,
      ],
    );
    return result!.many === null ? null : BigInt(result!.many);
  };
}

export async function stockCount(
  pool: Pool,
  scope: Pick<Question, 'tenant' | 'environment' | 'company' | 'entity'> & {
    line: string;
    take: string;
  },
  what: 'taken' | 'reserved' = 'taken',
) {
  const reader =
    what === 'taken'
      ? 'north_star_internal.change_stock_work'
      : 'north_star_internal.change_reserved_work';
  await withoutGrants(
    pool,
    `${reader}(uuid,uuid,uuid,uuid,bigint,text,text,text,text)`,
  );
  const current = await livePointer(pool, scope);
  const count = async (
    overrides: Partial<typeof scope & typeof current & { what: string }> = {},
    client: Pick<Pool, 'query'> = pool,
  ) => {
    const q = { what, ...scope, ...current, ...overrides };
    const {
      rows: [result],
    } = await client.query<{ many: string | null }>(
      `SELECT ${reader}($1,$2,$3,$4,$5,$6,$7,$8,$9)::text AS many`,
      [
        q.tenant,
        q.environment,
        q.company,
        q.release,
        q.fence,
        q.what,
        q.entity,
        q.line,
        q.take,
      ],
    );
    return result!.many === null ? null : BigInt(result!.many);
  };
  for (const wrong of [
    { tenant: randomUUID() },
    { environment: randomUUID() },
    { release: randomUUID() },
    { fence: String(BigInt(current.fence) + 1n) },
    { company: randomUUID() },
    { entity: scope.line },
    { line: scope.entity },
    { take: '' },
    { what: what === 'taken' ? 'reserved' : 'taken' },
  ])
    assert.equal(
      await count(wrong),
      null,
      'uncertain stock work supplied a count',
    );
  return count;
}
