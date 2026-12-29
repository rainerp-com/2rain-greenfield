/**
 * MAIL-1 on PostgreSQL: the world of document-email-world.ts, whose manager also
 * holds the owner's seat, with a mail server of the tests' own. A mailbox is
 * filled in, sealed and signed as the product does it; the worker is the
 * product's, on its own login.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  keyringFromText,
  sealSecret,
  type SecretKeyringStatus,
} from '../../packages/postgres-provider/src/connector-secrets.js';
import {
  MAIL_WORKER_LOGIN,
  registerMailOutboxWork,
  type MailOutboxOptions,
} from '../../packages/postgres-provider/src/mail-outbox-work.js';
import { COMPANY } from '../agent/agent-world.js';
import { openSigner } from './document-email-signer.js';
import type { EmailWorld } from './document-email-world.js';
import { MAIL_HOST, openStandInMailServer } from './stand-in-mail-server.js';

export const OFFICE = 'office@harbour.example';
export const PASSWORD = 'a made-up word';
export const keyringOf = (id = 'mail-1'): SecretKeyringStatus => ({
  status: 'ready',
  keyring: keyringFromText(`${id}=${randomBytes(32).toString('base64')}`)!,
});

export interface OwnerSeat {
  readonly principal: string;
  readonly roleId: string;
}
/** A person with the owner's seat: a staff account and the staff-owner role. */
export async function giveOwnerSeat(
  pool: Pool,
  [tenantId, environmentId]: readonly string[],
  principal: string,
  name: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, principal, randomBytes(32), name],
  );
  await pool.query(
    `WITH seat AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       VALUES ($1,$2,gen_random_uuid(),'staff-owner') ON CONFLICT DO NOTHING RETURNING role_id),
     role AS (SELECT role_id FROM seat UNION ALL SELECT role_id FROM platform.current_policy_roles
       WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL LIMIT 1)
     INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
       SELECT $1,$2,gen_random_uuid(),$3,role_id FROM role`,
    [tenantId, environmentId, principal],
  );
}

export async function openMailboxWorld(w: EmailWorld, connection: object) {
  const databaseUrl = `postgresql://${String((connection as { user?: unknown }).user)}@${String((connection as { host?: unknown }).host)}:${String((connection as { port?: unknown }).port)}/${String((connection as { database?: unknown }).database)}`;
  const [tenantId, environmentId, manager] = w.scope as [
    string,
    string,
    string,
  ];
  const { pool } = w;
  await giveOwnerSeat(pool, w.scope, manager, 'Olive Owner');
  await pool.query("SELECT platform.claim_staff_store_mode('demo')");
  const mailPool = rolePool(databaseUrl, MAIL_WORKER_LOGIN, 4);
  const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 4);
  const server = await openStandInMailServer({ user: OFFICE });
  const keyring = keyringOf();
  if (keyring.status !== 'ready') throw new Error('no key');
  const signer = await openSigner(
    connection,
    pool,
    w.scope,
    'connectionActivate',
  );

  /** One statement as the serving login, for this person. */
  const as = async <T extends object>(
    principal: string,
    text: string,
    values: readonly unknown[] = [],
  ): Promise<readonly T[]> => {
    const client = await runtimePool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [tenantId, environmentId, principal],
      );
      const { rows } = await client.query<T & Record<string, unknown>>(text, [
        ...values,
      ]);
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const sealed = (
    connectionId: string,
    company: string,
    version: number,
    password = PASSWORD,
  ) => {
    const { kekId, nonce, ciphertext } = sealSecret(
      keyring.keyring,
      {
        tenantId,
        environmentId,
        companyId: company,
        connectionId,
        slot: 'password',
      },
      version,
      password,
    );
    return [kekId, nonce, ciphertext];
  };
  const fillIn = async (
    over: Readonly<Record<string, unknown>> = {},
    company: string = COMPANY,
    principal = manager,
    password = PASSWORD,
  ) => {
    const connectionId = randomUUID();
    await as(principal, 'SELECT platform.mail_box_put($1,$2,$3,$4,$5,$6)', [
      company,
      connectionId,
      {
        address: OFFICE,
        host: MAIL_HOST,
        port: '465',
        user: OFFICE,
        ...over,
      },
      ...sealed(connectionId, company, 1, password),
    ]);
    return connectionId;
  };
  /** Filled in and signed with the passkey of the owner. */
  const connect = async (
    over?: Readonly<Record<string, unknown>>,
    company: string = COMPANY,
  ) => {
    const id = await fillIn(over, company);
    await signer.sign(company, id);
    return id;
  };
  const mailbox = async (id: string) =>
    (
      await pool.query<{
        revision: string;
        paused: string | null;
        ended: boolean;
        status: string;
        connected_by: string;
        events: string[];
      }>(
        `SELECT b.revision::text, b.paused, b.ended_at IS NOT NULL AS ended, c.status, b.connected_by::text,
                ARRAY(SELECT v.what || coalesce(':' || v.reason,'') || CASE WHEN v.principal_id IS NULL THEN ' (worker)' ELSE '' END
                        FROM platform.mailbox_events v WHERE v.connection_id = b.connection_id ORDER BY v.revision) AS events
           FROM platform.mailboxes b JOIN platform.connections c USING (connection_id) WHERE b.connection_id = $1`,
        [id],
      )
    ).rows[0]!;
  const logs: string[] = [];
  const worker = (options: Partial<MailOutboxOptions> = {}) =>
    registerMailOutboxWork({
      keyring,
      dialler: server.dialler,
      report: (line) => logs.push(line),
      verdictMs: 600,
      ...options,
    })(mailPool);
  /** Everything of this message, or of every one, as if so much time went by. */
  const later = (interval: string, messageId: string | null = null) =>
    pool.query(
      `DO $$ BEGIN
         SET LOCAL session_replication_role = replica;
         UPDATE platform.document_email_queue SET due_at = due_at - interval '${interval}' WHERE due_at < 'infinity' ${messageId ? `AND message_id = '${messageId}'` : ''};
         UPDATE platform.document_email_events SET at = at - interval '${interval}', answer_by = answer_by - interval '${interval}' ${messageId ? `WHERE message_id = '${messageId}'` : ''};
         UPDATE platform.document_emails SET approved_at = approved_at - interval '${interval}' ${messageId ? `WHERE message_id = '${messageId}'` : ''};
       END $$`,
    );
  return {
    server,
    keyring,
    mailPool,
    runtimePool,
    manager,
    signer,
    as,
    sealed,
    fillIn,
    connect,
    mailbox,
    logs,
    worker,
    later,
    /** One pass of the worker. */
    pass: (options?: Partial<MailOutboxOptions>) => worker(options).poll(),
    /** The words the document page tells. */
    async told(at: string) {
      const { html } = await w.page(at);
      return /<section class="panel" aria-label="Email"[\s\S]*?<\/section>/u
        .exec(html)?.[0]
        .replaceAll(/<[^>]+>/gu, ' ')
        .replaceAll(/\s+/gu, ' ');
    },
    async sendIssued(name: string, account: string, company?: string) {
      const recordId = await w.issuedNote(account, name, company);
      const at = w.path('fee_note', recordId, company);
      const sent = await w.send(at);
      assert.equal(sent.sent, true, sent.html);
      const [message] = await w.outbox(recordId);
      return { recordId, at, messageId: message!.id };
    },
    async close() {
      await signer.close();
      await Promise.all([mailPool.end(), runtimePool.end()]);
      await server.close();
    },
  };
}
export type MailboxWorld = Awaited<ReturnType<typeof openMailboxWorld>>;
