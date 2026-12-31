/**
 * PAY-ONLINE-1: a harbour with invoices of its own type and a way they are paid, and a
 * made-up service beside it. No line of the program knows the type or the service. The
 * services stand in this process; nothing here reaches the internet.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';

import {
  keyringFromText,
  sealSecret,
} from '../../packages/postgres-provider/src/connector-secrets.js';
import { paymentListener } from '../../packages/postgres-provider/src/payment-listener.js';
import {
  CALLING_SLOT,
  payOnce,
  paymentServices,
  SIGNING_SLOT,
} from '../../packages/postgres-provider/src/payment-worker.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from './books-gaps-world.js';
import { giveOwnerSeat } from './mailbox-world.js';
import {
  type Json,
  type MonthlyBooksWorld,
  NS,
  withMonthlyBooks,
} from './monthly-books-world.js';
import {
  NORTH_PAY,
  SOUTH_MONEY,
  type StandInMessage,
  StandInService,
} from './payment-stand-ins.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
} from './write-off-designs.js';

export const PAPER = `${NS}:entity.${MOORING}`;
export const DECLARED = paymentServices([NORTH_PAY, SOUTH_MONEY]);
const ring = () =>
  keyringFromText(`test-1=${randomBytes(32).toString('base64')}`)!;
const quiet = (pool: pg.Pool) => {
  pool.on('error', () => undefined);
  return pool;
};
export const refusal = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export type OnlinePaymentWorld = Awaited<ReturnType<typeof worldOf>>;

/** One connection as the owner of the company signed it. */
export interface Connected {
  readonly id: string;
  readonly company: string;
  readonly there: StandInService;
}

async function worldOf(w: MonthlyBooksWorld, connection: pg.PoolConfig) {
  const g = booksGaps(w);
  const login = (user: string) =>
    quiet(new pg.Pool({ ...connection, user, max: 4 }));
  const runtime = login('north_star_runtime');
  const worker = login('north_star_connector_worker');
  const listener = login('north_star_pay_listener');
  /** Two sealing keys: whoever opens the one opens nothing of the other. */
  const callingRing = ring();
  const signingRing = ring();
  const scope = { tenantId: w.tenantId, environmentId: w.environmentId };

  const principals = new Map<string, string>();
  const principalOf = async (actor: string) => {
    const known = principals.get(actor);
    if (known) return known;
    const found = await w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) =>
        Promise.resolve(trustedContextForRequestRuntimeView(view).principalId),
    );
    principals.set(actor, found);
    return found;
  };
  /** One statement as this person, through the login of the pages. */
  const asPerson = async <T extends object>(
    sql: string,
    values: readonly unknown[] = [],
    actor = 'manager',
  ): Promise<T[]> => {
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [scope.tenantId, scope.environmentId, await principalOf(actor)],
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
  const may = async (
    permission: string,
    resource: string,
    actor = 'manager',
    company: string | null = null,
  ) => {
    const role = randomUUID();
    await w.pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [scope.tenantId, scope.environmentId, role, `pay-${role.slice(0, 8)}`],
    );
    await w.pool.query(
      'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
      [scope.tenantId, scope.environmentId, role, permission, resource],
    );
    await w.pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [
        scope.tenantId,
        scope.environmentId,
        await principalOf(actor),
        role,
        company,
      ],
    );
  };
  /** The people of this world sign in without an account; this one has a name. */
  const named = async (actor: string, name: string) => {
    const client = await w.pool.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      await client.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,recovery_contact,display_name,user_handle,status) VALUES ($1,$2,$3,$4,$5,$6,'active') ON CONFLICT (tenant_id,environment_id,principal_id) DO UPDATE SET display_name=excluded.display_name",
        [
          scope.tenantId,
          scope.environmentId,
          await principalOf(actor),
          `${actor}@example.test`,
          name,
          randomBytes(32),
        ],
      );
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
  };
  const mayAsk = (actor = 'manager', company: string | null = null) =>
    may(
      'northstar.runtime:permission.payment_ask',
      'northstar.runtime:connector.payments',
      actor,
      company,
    );
  /** BATCH-298: whatever a connection is for, only an owner makes one. */
  const mayConnect = async () => {
    await may(
      'northstar.runtime:permission.connector_configure',
      'northstar.runtime:connector.connections',
    );
    await giveOwnerSeat(
      w.pool,
      [scope.tenantId, scope.environmentId],
      await principalOf('manager'),
      'Olive Owner',
    );
  };

  const keyFor = async (
    connectionId: string,
    company: string,
    slot: string,
    value: string,
  ) => {
    const [last] = await w.asOwner<{ version: number }>(
      'SELECT coalesce(max(version),0)::int AS version FROM platform.connection_secret_slots WHERE connection_id=$1 AND slot=$2',
      [connectionId, slot],
    );
    const version = last!.version + 1;
    const sealed = sealSecret(
      slot === SIGNING_SLOT ? signingRing : callingRing,
      { ...scope, companyId: company, connectionId, slot },
      version,
      value,
    );
    await asPerson(
      'SELECT platform.connection_secret_put($1,$2,$3,$4,$5,$6,$7)',
      [
        company,
        connectionId,
        slot,
        version,
        sealed.kekId,
        sealed.nonce,
        sealed.ciphertext,
      ],
    );
  };
  /** A connection with its two keys; the owner's passkey is stood in for here. */
  const connect = async (
    there = new StandInService(NORTH_PAY),
    {
      company = COMPANY as string,
      currencies = ['CAD'],
      account,
      days = 0,
    }: {
      company?: string;
      currencies?: readonly string[];
      /** The account of an earlier connection, as somebody types it; else a new one. */
      account?: string;
      /** As if it was made so many days ago: a service is asked for nothing from before. */
      days?: number;
    } = {},
  ): Promise<Connected> => {
    if (account === undefined)
      there.account = `acct-${randomUUID().slice(0, 8)}`;
    const [made] = await asPerson<{ id: string }>(
      'SELECT platform.pay_connection_add($1,$2,1,$3,$4) AS id',
      [
        company,
        there.service.transport.connectorId,
        account ?? there.account,
        currencies,
      ],
    );
    const id = made!.id;
    await keyFor(id, company, CALLING_SLOT, randomBytes(24).toString('hex'));
    await keyFor(id, company, SIGNING_SLOT, there.signingKey);
    const client = await w.pool.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      const proof = randomUUID();
      await client.query(
        'INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at) VALUES ($1,$2,$3,gen_random_uuid(),now())',
        [scope.tenantId, scope.environmentId, proof],
      );
      await client.query(
        "UPDATE platform.connections SET status='active', enabled_by=$2, revision=revision+1, created_at=created_at-$3*interval '1 day' WHERE connection_id=$1",
        [id, proof, days],
      );
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
    return { id, company, there };
  };

  /** The owner ends it; `knowingly`: with money still out. */
  const end = async (of: Connected, knowingly = false) => {
    const [now] = await w.asOwner<{ revision: string }>(
      'SELECT revision::text FROM platform.connections WHERE connection_id=$1',
      [of.id],
    );
    return (
      await asPerson<{ said: string }>(
        'SELECT platform.pay_connection_end($1,$2,$3,$4) AS said',
        [of.company, of.id, now!.revision, knowingly],
      )
    )[0]!.said;
  };
  /** A robot of this company with every right to payments and the bank; it stands for no person. */
  const robot = async (company: string = COMPANY) => {
    const id = randomUUID();
    const client = await w.pool.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      await client.query(
        'INSERT INTO platform.standing_robots(tenant_id,environment_id,company_id,principal_id,schedule_id,created_by) VALUES ($1,$2,$3,$4,gen_random_uuid(),gen_random_uuid())',
        [scope.tenantId, scope.environmentId, company, id],
      );
      // Every role the manager has. No page gives a robot one of them: this is a robot gone wrong.
      await client.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) SELECT tenant_id,environment_id,gen_random_uuid(),$2,role_id,legal_entity_id FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL',
        [await principalOf('manager'), id],
      );
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
    const actor = `robot-${id}`;
    principals.set(actor, id);
    return actor;
  };

  /** One question or answer of the worker's own, without a service. */
  const asWorker = async <T>(
    sql: string,
    values: readonly unknown[] = [],
  ): Promise<T> => {
    const client = await worker.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [scope.tenantId, scope.environmentId],
      );
      const { rows } = await client.query<{ told: T }>(sql, [...values]);
      await client.query('COMMIT');
      return rows[0]!.told;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** One question of the worker, and what became of it; null where there is none. */
  const once = (there: StandInService): Promise<string | null> =>
    payOnce({
      pool: worker,
      scope,
      services: DECLARED,
      transport: there,
      companyName: () => Promise.resolve('Harbour Works'),
    });
  /** Everything the worker has to ask now, at this service. */
  const work = async (there: StandInService): Promise<string[]> => {
    const said: string[] = [];
    for (let round = 0; round < 40; round += 1) {
      const one = await once(there);
      if (one === null) return said;
      // The days' round of its payouts is nobody's answer.
      if (one !== 'payouts') said.push(one);
    }
    return assert.fail(`the worker finds no end: ${said.join(', ')}`);
  };
  /** As if this many days had passed since anything was asked, of this connection or all. */
  const wait = async (days: number, of: Connected | null = null) => {
    const client = await w.pool.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      for (const table of ['pay_links', 'pay_payments', 'pay_payouts'])
        await client.query(
          `UPDATE platform.${table} SET next_at = next_at - $1 * interval '1 day' WHERE next_at IS NOT NULL AND ($2::uuid IS NULL OR connection_id = $2)`,
          [days, of?.id ?? null],
        );
      await client.query(
        "UPDATE platform.pay_knocks SET payouts_next_at = payouts_next_at - $1 * interval '1 day' WHERE $2::uuid IS NULL OR connection_id = $2",
        [days, of?.id ?? null],
      );
      await client.query(
        "UPDATE platform.pay_links SET open_until = open_until - $1 * interval '1 day' WHERE $2::uuid IS NULL OR connection_id = $2",
        [days, of?.id ?? null],
      );
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
  };
  /** What is counted after an answer went out. */
  const counting: Promise<void>[] = [];
  const counted = () => Promise.all(counting.splice(0));
  const hear = (now?: () => number, pool: pg.Pool = listener) =>
    paymentListener({
      pool,
      services: DECLARED,
      keyring: signingRing,
      after: (one) => counting.push(one),
      ...(now && { now }),
    });
  const tell = (to: Connected, message: StandInMessage) =>
    hear()(to.id, message.headers, message.body);

  /** An issued invoice of the harbour, a type the test made. */
  const invoice = async (
    customer: string,
    amount: string,
    company: string = COMPANY,
    currency = 'CAD',
  ) => {
    const recordId = randomUUID();
    const own = (local: string) => `${NS}:field.${MOORING}_${local}`;
    await g.done(`${MOORING}_create`, {
      recordId,
      legalEntityId: company,
      values: {
        [own('name')]: 'Berth',
        [own('currency')]: currency,
        [own('document_date')]: new Date(Date.now() - 20 * 86_400_000)
          .toISOString()
          .slice(0, 10),
      },
      relations: { [`${NS}:relation.${MOORING}_customer`]: customer },
    });
    await g.done(`${MOORING}_lines_create`, {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [own('lines_line_number')]: '1',
        [own('lines_item')]: 'Berth',
        [own('lines_amount')]: amount,
      },
      relations: { [`${NS}:relation.${MOORING}_lines_parent`]: recordId },
    });
    await w.issue(MOORING, recordId, undefined, company);
    return recordId;
  };
  interface Stand {
    readonly refused: string | null;
    readonly revision: number;
    readonly left: number;
    readonly asked: number;
    readonly came: number;
    readonly free: number;
    readonly currency: string;
    readonly connections: readonly { readonly id: string }[];
  }
  const review = async (
    record: string,
    { actor = 'manager', company = COMPANY as string, entity = PAPER } = {},
  ) =>
    (
      await asPerson<{ told: Stand | null }>(
        'SELECT platform.pay_link_review($1,$2,$3) AS told',
        [company, entity, record],
        actor,
      )
    )[0]!.told;
  const pointer = async () =>
    (
      await w.pool.query<{ p: string; r: string; f: string }>(
        'SELECT pointer_id AS p, release_id AS r, fence::text AS f FROM platform.active_release_pointers WHERE tenant_id=$1',
        [scope.tenantId],
      )
    ).rows[0]!;
  const open = async (
    to: Connected,
    record: string,
    amount: number,
    {
      actor = 'manager',
      company = COMPANY as string,
      entity = PAPER,
      key = randomUUID() as string,
      days = 7,
      revision,
    }: {
      actor?: string;
      company?: string;
      entity?: string;
      key?: string;
      days?: number;
      revision?: number;
    } = {},
  ): Promise<string> => {
    const stands = revision ?? (await review(record, { actor }))?.revision ?? 0;
    const { p, r, f } = await pointer();
    return (
      await asPerson<{ id: string }>(
        "SELECT platform.pay_link_open($1,$2,$3,$4,$5,$6,clock_timestamp() + $7 * interval '1 day',$8,$9,$10,$11) AS id",
        [company, entity, record, stands, to.id, amount, days, key, p, r, f],
        actor,
      )
    )[0]!.id;
  };
  const link = async (id: string) =>
    (
      await w.asOwner<{
        state: string;
        reference: string | null;
        page: string | null;
        end_why: string | null;
        trouble: string | null;
      }>(
        'SELECT state, reference, page, end_why, trouble FROM platform.pay_links WHERE link_id=$1',
        [id],
      )
    )[0]!;
  const payments = () =>
    w.asOwner<{
      link_id: string | null;
      state: string;
      about: string;
      reference: string;
      amount: string | null;
      currency: string | null;
      trial: boolean | null;
      differs: string | null;
      trouble: string | null;
    }>(
      'SELECT link_id, state, about, reference, amount::text, currency, trial, differs, trouble FROM platform.pay_payments ORDER BY heard_at, payment_id',
    );

  /** What the service paid out, each part as `kind gross fee`. */
  const payouts = (of: Connected) =>
    w.asOwner<{
      reference: string;
      state: string;
      net: string | null;
      currency: string | null;
      trial: boolean | null;
      differs: string | null;
      parts: string[];
    }>(
      `SELECT o.reference, o.state, o.net::text, o.currency, o.trial, o.differs,
          ARRAY(SELECT concat_ws(' ', r.kind, r.gross, r.fee) FROM platform.pay_payout_parts r WHERE r.payout_id = o.payout_id ORDER BY r.part) AS parts
        FROM platform.pay_payouts o WHERE o.connection_id = $1 ORDER BY o.heard_at, o.payout_id`,
      [of.id],
    );

  return {
    ...w,
    g,
    payouts,
    asPerson,
    may,
    mayAsk,
    named,
    mayConnect,
    connect,
    end,
    robot,
    asWorker,
    counted,
    keyFor,
    once,
    work,
    wait,
    hear,
    tell,
    invoice,
    review,
    open,
    link,
    payments,
    logins: { runtime, worker, listener },
    rings: { callingRing, signingRing },
    close: async () => {
      await counted();
      await Promise.all([runtime.end(), worker.end(), listener.end()]);
    },
  };
}

/** Its own invoices, and payments that wait to be brought to the bank, as money at a
 * service does. */
export const harbour = (): Json[] => {
  const chain: Json[] = [mooringInvoice()];
  chain.push(mooringPayment(chain, null));
  return chain;
};

export async function withOnlinePayments(
  slug: string,
  run: (world: OnlinePaymentWorld) => Promise<void>,
  /** What a company adds on top, of the design as it is then. */
  more: (chain: readonly Json[]) => readonly Json[] = () => [],
): Promise<void> {
  const chain = harbour();
  const work = async (w: MonthlyBooksWorld) => {
    const url = new URL(w.databaseUrl);
    const world = await worldOf(w, {
      host: url.hostname,
      port: Number(url.port),
      database: url.pathname.slice(1),
      user: url.username,
    });
    try {
      await run(world);
    } finally {
      await world.close();
    }
  };
  await withMonthlyBooks(slug, [...chain, ...more(chain)], work, {
    paymentServices: DECLARED,
  });
}
