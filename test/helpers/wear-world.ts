/**
 * WEAR-1: an asset register on an empty database: two companies with books from
 * January 2025, costs that are posted, and a person who may do everything with
 * assets. Everything is called as the program's own login, as this person.
 */
import { randomUUID } from 'node:crypto';
import pg, { type Pool, type PoolClient, type PoolConfig } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';

const role = (name: string) => `northstar.ledger:role.${name}`;
const ACCOUNTS = [
  ['cash', '1000', 'cash'],
  ['machines', '1500', 'fixed_asset'],
  ['vans', '1510', 'fixed_asset'],
  ['worn', '1590', 'accumulated_depreciation'],
  ['wear', '6100', 'expense'],
  ['sold', '6900', 'other_expense'],
] as const;
type Account = (typeof ACCOUNTS)[number][0];
export interface WearCompany extends Record<Account, string> {
  readonly id: string;
}
/** What is said of a choice, as the review takes it. */
export interface WearChoice {
  readonly wearAccountCode?: string;
  readonly wearAssetNumber?: string;
  readonly wearWay: string;
  readonly wearRate?: string;
  readonly wearHalfFirst?: 'yes' | 'no';
}
export interface WearPlan {
  readonly digest: string;
  readonly from: string;
  readonly fromPeriod: number;
  readonly before: readonly string[];
  readonly after: readonly string[];
  readonly example: readonly string[];
  readonly inUse: number;
}
export const FALLING = 'fallingBalance';
export const SAME = 'straightLine';
export const sumOf = (amounts: readonly (string | bigint)[]) =>
  amounts.reduce<bigint>((sum, one) => sum + BigInt(one), 0n);

export async function wearWorld(
  pool: Pool,
  connection: PoolConfig,
  /** The database as it was before this migration; `migrate` does the rest. */
  before = '',
) {
  const [tenant, environment, person, release, revision] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const admin = await pool.connect();
  const runtime = new pg.Pool({
    ...connection,
    user: 'north_star_runtime',
    max: 4,
  });
  const scope = [tenant, environment];
  await admin.query(
    "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
    scope,
  );
  const all = await loadMigrations('db/migrations');
  const first = before
    ? all.slice(
        0,
        all.findIndex(({ name }) => name.includes(before)),
      )
    : all;
  await runMigrations(admin, first);
  await admin.query(
    "INSERT INTO platform.tenants(id,slug) VALUES ($1,'wear')",
    [tenant],
  );
  await admin.query(
    "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'wear')",
    scope,
  );
  await seedBusinessCalendar(admin, {
    tenantId: tenant,
    timeZone: 'UTC',
    boundary: '00:00',
  });
  await admin.query(
    `INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,normalization_profile_version,
       canonicalization_profile_version,hash_algorithm,content_hash,desired_state,provenance,created_by)
     VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`,
    [tenant, revision, person],
  );
  await admin.query(
    `INSERT INTO platform.release_artifact_blobs VALUES(repeat('a',64),'releaseManifest','fixture',
       'application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`,
  );
  await admin.query(
    `INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
       compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
     VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',repeat('a',64),repeat('b',64),gen_random_uuid(),$5)`,
    [...scope, release, revision, person],
  );
  await admin.query(
    'UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE tenant_id=$1 AND environment_id=$2',
    [...scope, release],
  );
  const policyRole = randomUUID();
  await admin.query(
    "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'wear')",
    [...scope, policyRole],
  );
  for (const name of ['configure', 'depreciate', 'dispose'])
    await admin.query(
      "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,'northstar.ledger:capability.fixed_assets')",
      [...scope, policyRole, `northstar.ledger:permission.assets_${name}`],
    );
  await admin.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
    [...scope, person, policyRole],
  );

  const company = async (): Promise<WearCompany> => {
    const c = {
      id: randomUUID(),
      ...Object.fromEntries(ACCOUNTS.map(([name]) => [name, randomUUID()])),
    } as WearCompany;
    await admin.query(
      'SELECT north_star_internal.ledger_provision_company($1)',
      [c.id],
    );
    await admin.query(
      "SELECT north_star_internal.ledger_set_books_start($1,'2025-01-01')",
      [c.id],
    );
    for (const [name, code, kind] of ACCOUNTS)
      await admin.query(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [c.id, c[name], code, role(kind), name],
      );
    return c;
  };
  /** Statements of this person through the program's login, in one transaction. */
  const as = async <T>(work: (client: PoolClient) => Promise<T>) => {
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [...scope, person],
      );
      const done = await work(client);
      await client.query('COMMIT');
      return done;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** The same as the owner of the database: for what has no door of its own. */
  const inside = async <T extends object>(
    sql: string,
    values: readonly unknown[],
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [...scope, person],
      );
      const { rows } = await client.query<T>(sql, [...values]);
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const call = <T = Record<string, unknown>>(
    sql: string,
    values: readonly unknown[],
  ) =>
    as(
      async (client) =>
        (await client.query<{ r: T }>(`SELECT ${sql} AS r`, [...values]))
          .rows[0]!.r,
    );

  let number = 0;
  /** A cost is posted and put in service; it gets a number, as the page gives. */
  const asset = async (
    c: WearCompany,
    cost: number,
    more: Readonly<Record<string, unknown>> = {},
    on: 'machines' | 'vans' = 'machines',
  ) => {
    const inService = (more.inService as string | undefined) ?? '2025-01-10';
    const [{ entry }] = (await inside<{ entry: string }>(
      "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS entry",
      [
        release,
        c.id,
        JSON.stringify({ civil: inService }),
        JSON.stringify([
          { accountId: c[on], side: 'D', amount: cost },
          { accountId: c.cash, side: 'C', amount: cost },
        ]),
        JSON.stringify({ operationReceiptId: randomUUID(), entryOrdinal: 1 }),
      ],
    )) as [{ entry: string }];
    const id = randomUUID();
    await call('platform.fixed_asset_register($1,$2,$3)', [
      c.id,
      id,
      JSON.stringify({
        entityId: 'example.office:entity.thing',
        recordId: randomUUID(),
        sourceEntryId: entry,
        sourceLineNumber: 1,
        residual: '0',
        inService,
        lifeMonths: 24,
        accumulatedAccountId: c.worn,
        expenseAccountId: c.wear,
        disposalAccountId: c.sold,
        ...more,
      }),
    ]);
    number += 1;
    await inside(
      `INSERT INTO platform.fixed_asset_numbers(tenant_id,environment_id,company_id,asset_number,asset_id,description,invocation_id)
         VALUES($1,$2,$3,$4,$5,$6,gen_random_uuid())`,
      [...scope, c.id, number, id, `Thing ${String(number)}`],
    );
    return { id, number: String(number), entry, inService };
  };
  type Asset = Awaited<ReturnType<typeof asset>>;
  const months = async (one: Asset) =>
    (
      await inside<{ all: string[] }>(
        `SELECT north_star_internal.fixed_asset_months(a,1,north_star_internal.fixed_asset_last_month(a))::text[] AS all
           FROM platform.fixed_assets a WHERE asset_id=$1`,
        [one.id],
      )
    )[0]!.all.map(BigInt);
  const monthOf = (one: Asset, k: number) => {
    const at =
      Number(one.inService.slice(0, 4)) * 12 +
      Number(one.inService.slice(5, 7)) -
      1 +
      k -
      1;
    return `${String(Math.floor(at / 12))}-${String((at % 12) + 1).padStart(2, '0')}`;
  };
  /** Posts the months first..last, each at what the preview of it says. */
  const post = async (
    c: WearCompany,
    one: Asset,
    first: number,
    last = first,
  ) => {
    const posted: bigint[] = [];
    for (let k = first; k <= last; k += 1) {
      const month = monthOf(one, k);
      const { assets } = await call<{
        assets: { assetId: string; amount: string; status: string }[];
      }>("platform.fixed_asset_preview($1,$2,'depreciate')", [c.id, month]);
      const row = assets.find(({ assetId }) => assetId === one.id)!;
      if (row.status !== 'due') throw new Error(`${month} is ${row.status}`);
      await call('platform.fixed_asset_depreciate($1,$2,$3,$4)', [
        c.id,
        one.id,
        month,
        row.amount,
      ]);
      posted.push(BigInt(row.amount));
    }
    return posted;
  };
  const takeBack = async (
    c: WearCompany,
    one: Asset,
    from: number,
    to: number,
  ) => {
    for (let k = from; k >= to; k -= 1)
      await call('platform.fixed_asset_reverse_depreciation($1,$2,$3)', [
        c.id,
        one.id,
        monthOf(one, k),
      ]);
  };
  const plan = async (c: WearCompany, said: WearChoice) =>
    (
      await inside<{ r: WearPlan }>(
        'SELECT north_star_internal.wear_plan($1,$2) AS r',
        [c.id, JSON.stringify(said)],
      )
    )[0]!.r;
  const agree = (c: WearCompany, said: WearChoice, digest: string) =>
    inside('SELECT north_star_internal.wear_apply($1,$2,gen_random_uuid())', [
      c.id,
      JSON.stringify({ ...said, wearSeen: digest }),
    ]);
  /** What each account of a company stands at, in the smallest unit. */
  const books = async (c: WearCompany) => {
    const { rows } = await admin.query<{ account: string; net: string }>(
      `SELECT account_id AS account, sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS net
         FROM platform.ledger_lines WHERE company_id=$1 GROUP BY 1`,
      [c.id],
    );
    return Object.fromEntries(
      ACCOUNTS.map(([name]) => [
        name,
        Number(rows.find(({ account }) => account === c[name])?.net ?? 0),
      ]),
    ) as Record<Account, number>;
  };
  return {
    admin,
    pool,
    migrate: () => runMigrations(admin, all),
    /** The month in which the financial year of every company begins. */
    yearStarts: async (month: number) => {
      await admin.query("SET session_replication_role='replica'");
      await admin.query(
        'UPDATE platform.business_calendar_versions SET fiscal_year_start_month=$1',
        [month],
      );
      await admin.query('RESET session_replication_role');
    },
    release,
    scope,
    person,
    company,
    call,
    inside,
    as,
    asset,
    months,
    monthOf,
    post,
    takeBack,
    plan,
    agree,
    /** Read, and the yes to exactly that. */
    choose: async (c: WearCompany, said: WearChoice) => {
      const seen = await plan(c, said);
      await agree(c, said, seen.digest);
      return seen;
    },
    books,
    close: async () => {
      admin.release();
      await runtime.end();
    },
  };
}
