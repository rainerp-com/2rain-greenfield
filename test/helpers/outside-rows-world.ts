/**
 * BANK-LINK-1 on PostgreSQL: the world of bank-lines-world.ts with an owner, outside
 * services of the tests' own, and the product's own process on its own login. A
 * connection is filled in, sealed and signed as the product does it.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import pg from 'pg';

import {
  keyringFromText,
  sealSecret,
  type SecretKeyringStatus,
} from '../../packages/postgres-provider/src/connector-secrets.js';
import {
  registerOutsideRowsWork,
  ROWS_KEY_SLOT,
  ROWS_WORKER_LOGIN,
  type OutsideRowsOptions,
} from '../../packages/postgres-provider/src/outside-rows-work.js';
import { RECONCILE, withBankLines } from './bank-lines-world.js';
import { openSigner } from './document-email-signer.js';
import { LINES_A, SERVICES, standInServices } from './stand-in-rows-service.js';

export const LINES = 'northstar.bank:source.lines';
export const ROWS = 'northstar.outside:source.rows';
export const KEY = 'a made up key that only reads';
type Bank = Parameters<Parameters<typeof withBankLines>[1]>[0];

export interface FeedRow {
  readonly stands: string;
  readonly why: string | null;
  readonly detail: string | null;
  readonly missing: string | null;
  readonly lacks: string | null;
  readonly waits: string;
  readonly waits_amount: string | null;
  readonly not_shown: string;
  readonly last_good: Date | null;
  readonly broken_since: Date | null;
  readonly key_left: string;
}
export interface OutsideRow {
  readonly words: string;
  readonly amount: string | null;
  readonly quantity: string | null;
  readonly unit: string | null;
  readonly state: string;
  readonly stand: string;
  readonly why: string | null;
  readonly here_amount: string | null;
}

/** The owner's seat: a staff account and the staff-owner role. */
export async function giveOwnerSeat(
  pool: pg.Pool,
  scope: readonly string[],
  name: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT (tenant_id,environment_id,principal_id) DO UPDATE SET display_name = EXCLUDED.display_name`,
    [...scope, randomBytes(32), name],
  );
  await pool.query(
    `WITH seat AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       VALUES ($1,$2,gen_random_uuid(),'staff-owner') ON CONFLICT DO NOTHING RETURNING role_id),
     role AS (SELECT role_id FROM seat UNION ALL SELECT role_id FROM platform.current_policy_roles
       WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL LIMIT 1)
     INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
       SELECT $1,$2,gen_random_uuid(),$3,role_id FROM role`,
    [...scope],
  );
}

export async function withOutsideRows(
  name: string,
  work: (world: Awaited<ReturnType<typeof open>>) => Promise<void>,
): Promise<void> {
  await withBankLines(name, async (w) => {
    const world = await open(w);
    try {
      await work(world);
    } finally {
      await world.close();
    }
  });
}

async function open(w: Bank) {
  const { pool, ids } = w;
  const [tenantId, environmentId] = ids as [string, string];
  const connection = pool.options;
  const login = (user: string) => {
    const made = new pg.Pool({ ...connection, user, max: 6 });
    made.on('error', () => undefined);
    return made;
  };
  const rowsPool = login(ROWS_WORKER_LOGIN);
  const connectorPool = login('north_star_connector_worker');
  const runtime = login('north_star_runtime');
  const reader = login('north_star_module_runtime');
  for (const service of SERVICES)
    await pool.query(
      "INSERT INTO platform.outside_services VALUES ($1,$2,$3,'In the settings of the stand-in, under Keys.')",
      [...service],
    );
  await pool.query("SELECT platform.claim_staff_store_mode('demo')");

  /** A person with the owner's seat, who may also match lines. */
  const ownerSeat = async (
    grants: Parameters<Bank['person']>[0] = [RECONCILE],
  ) => {
    const principal = await w.person(grants);
    await giveOwnerSeat(pool, [...ids, principal], 'Olive Owner');
    return principal;
  };
  const owner = await ownerSeat();
  const signer = await openSigner(
    connection,
    pool,
    [tenantId, environmentId, owner],
    'connectionActivate',
  );
  const services = standInServices(KEY);
  const keyring: SecretKeyringStatus = {
    status: 'ready',
    keyring: keyringFromText(`rows-1=${randomBytes(32).toString('base64')}`)!,
  };
  const sealed = (
    companyId: string,
    connectionId: string,
    version = 1,
    key = KEY,
  ) => {
    const { kekId, nonce, ciphertext } = sealSecret(
      keyring.keyring,
      { tenantId, environmentId, companyId, connectionId, slot: ROWS_KEY_SLOT },
      version,
      key,
    );
    return [kekId, nonce, ciphertext];
  };
  const press = (who: string, text: string, values: readonly unknown[]) =>
    w.as(who, async (client) => client.query(text, [...values]), runtime);

  const fillIn = async (
    company: string,
    said: Readonly<Record<string, unknown>>,
    who = owner,
    key = KEY,
  ) => {
    const id = randomUUID();
    await press(who, 'SELECT platform.outside_put($1,$2,$3,$4,$5,$6)', [
      company,
      id,
      JSON.stringify({
        service: LINES_A,
        source: LINES,
        currency: 'CAD',
        ...said,
      }),
      ...sealed(company, id, 1, key),
    ]);
    return id;
  };
  const logs: string[] = [];
  const worker = (options: Partial<OutsideRowsOptions> = {}) =>
    registerOutsideRowsWork({
      keyring,
      adapters: services.adapters,
      transport: services.transport,
      report: (line) => logs.push(line),
      ...options,
    })(rowsPool);
  const list = async <T extends pg.QueryResultRow>(
    who: string,
    company: string,
    source: 'outside_source_feeds' | 'outside_source_rows',
  ) =>
    w.as(
      who,
      async (client) =>
        (
          await client.query<T>(
            `SELECT x.* FROM north_star_internal.${source}($1,$2,$3,false) x`,
            [company, w.at.release, w.at.fence],
          )
        ).rows,
      reader,
    );
  return {
    ...w,
    owner,
    ownerSeat,
    signer,
    services,
    keyring,
    rowsPool,
    connectorPool,
    runtime,
    sealed,
    press,
    fillIn,
    logs,
    worker,
    list,
    /** Filled in and signed with the passkey. */
    async connect(
      company: string,
      said: Readonly<Record<string, unknown>>,
    ): Promise<string> {
      const id = await fillIn(company, said);
      await signer.sign(company, id);
      return id;
    },
    /** One pass of the product's own process, whatever its clock says is due. */
    async pass(connectionId?: string, options?: Partial<OutsideRowsOptions>) {
      if (connectionId)
        await pool.query(
          "UPDATE platform.outside_feeds SET next_at = clock_timestamp() - interval '1 second' WHERE connection_id = $1",
          [connectionId],
        );
      const made = worker(options);
      await made.poll();
      await made.settled();
    },
    async feed(company: string, connectionId: string, who = owner) {
      return (
        await list<FeedRow & { row_id: string }>(
          who,
          company,
          'outside_source_feeds',
        )
      ).find(({ row_id }) => row_id === connectionId)!;
    },
    outside: (company: string, who = owner) =>
      list<OutsideRow & { row_id: string }>(
        who,
        company,
        'outside_source_rows',
      ),
    /** Everything of this connection, as if so much time went by. */
    earlier: (connectionId: string, interval: string) =>
      pool.query(
        `DO $$ BEGIN
           SET LOCAL session_replication_role = replica;
           UPDATE platform.outside_feeds SET last_good_at = last_good_at - interval '${interval}', asked_at = asked_at - interval '${interval}',
             broken_since = broken_since - interval '${interval}' WHERE connection_id = '${connectionId}';
           UPDATE platform.outside_fetches SET begun_at = begun_at - interval '${interval}', ticket_until = ticket_until - interval '${interval}'
             WHERE connection_id = '${connectionId}';
           UPDATE platform.bank_lines SET gone_at = gone_at - interval '${interval}' WHERE gone_import_id IN
             (SELECT import_id FROM platform.bank_imports WHERE connection_id = '${connectionId}');
         END $$`,
      ),
    /** M1: settled rows from the first day on that neither stand on a live line, wait nor were left. */
    async lost() {
      return (
        await pool.query<{ number: string }>(
          `SELECT r.number FROM platform.outside_rows r JOIN platform.outside_feeds f USING (connection_id)
             LEFT JOIN platform.bank_lines l ON l.line_id = r.stands_on
             WHERE r.state = 'settled' AND r.day >= f.first_day AND r.amount <> 0
               AND NOT (r.stand = 'stands' AND l.live OR r.stand = 'waits' OR r.stand = 'left' AND r.left_by IS NOT NULL)`,
        )
      ).rows.map(({ number }) => number);
    },
    async close() {
      await signer.close();
      await Promise.all(
        [rowsPool, connectorPool, runtime, reader].map((made) => made.end()),
      );
    },
  };
}
export type OutsideWorld = Parameters<Parameters<typeof withOutsideRows>[1]>[0];
