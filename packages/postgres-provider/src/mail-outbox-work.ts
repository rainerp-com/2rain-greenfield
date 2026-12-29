/**
 * MAIL-1: the process that hands approved emails to the company's own mailbox,
 * on a login of its own (`north_star_mail_worker`, 0403). It opens the keys of
 * mailboxes and no other, takes a message only where its mailbox can send, and
 * writes down what the service said, once for each attempt.
 *
 * - It commits the handing over first and only then speaks to the service. If it
 *   dies in between, the message is "unknown" and never goes by itself again.
 * - "Later" is said only of what was surely not taken; the database begins the
 *   next attempt, after everything was compared anew.
 * - Several mailboxes at once, each one message after another: a slow service
 *   holds up only its own company.
 *
 * No app starts it yet, and without a `dialler` nothing is dialled: the message
 * ends as "not open". The tests hand in one that leads to a server of theirs.
 */
import { createHash } from 'node:crypto';

import type { Pool, PoolClient } from 'pg';

import { writeMailMessage } from '../../runtime/src/mail-message.js';
import {
  ConnectorSecretError,
  SecretResolver,
  type SealedSecret,
  type SecretKeyringStatus,
  type SecretSlotRef,
  type SecretSlotStore,
} from './connector-secrets.js';
import type { GuardedDialler } from './guarded-connection.js';
import {
  deliverToMailServer,
  MAIL_ANSWER_SECONDS,
  MAIL_CLOCKS,
  MailUnknownError,
  type MailClocks,
  type MailServerAnswer,
  type MailServerPort,
} from './mail-server-transport.js';
import type { ScheduledWorker } from './worker-scheduler.js';

export const MAIL_WORKER_LOGIN = 'north_star_mail_worker';
/** The file with the key that seals mailboxes' passwords, and nothing else. */
export const MAIL_KEK_FILE_VARIABLE = 'NORTH_STAR_MAIL_KEK_FILE';
export const MAILBOX_PASSWORD_SLOT = 'password';

const MAILBOXES_AT_ONCE = 8;
const EMAILS_PER_PASS = 20;

interface Scope {
  readonly tenant_id: string;
  readonly environment_id: string;
  readonly company_id: string;
  readonly connection_id: string;
}

/** One transaction of the mail login in one customer's environment. */
export async function withMailTransaction<T>(
  pool: Pool,
  scope: Pick<Scope, 'tenant_id' | 'environment_id'> | null,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const { rows } = await client.query<{ own: boolean }>(
      `SELECT session_user = $1 AND current_user = session_user AND NOT (rolsuper OR rolbypassrls) AS own
         FROM pg_roles WHERE rolname = current_user`,
      [MAIL_WORKER_LOGIN],
    );
    if (!rows[0]?.own) throw new Error('mail worker login refused');
    if (scope)
      await client.query(
        `SELECT set_config('north_star.tenant_id', $1, true), set_config('north_star.environment_id', $2, true)`,
        [scope.tenant_id, scope.environment_id],
      );
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch((failure: unknown) => {
      broken = failure instanceof Error ? failure : new Error('rollback');
    });
    throw error;
  } finally {
    client.release(broken);
  }
}

/** The keys as this login may read them; writing them is not its business. */
export const mailKeyStore = (pool: Pool): SecretSlotStore => ({
  read: (ref: SecretSlotRef) =>
    withMailTransaction(
      pool,
      { tenant_id: ref.tenantId, environment_id: ref.environmentId },
      async (client) => {
        const { rows } = await client.query<{
          version: number;
          kek_id: string;
          nonce: Buffer;
          ciphertext: Buffer;
          aad: string;
        }>('SELECT * FROM platform.connection_secret_read($1,$2,$3)', [
          ref.companyId,
          ref.connectionId,
          ref.slot,
        ]);
        const [row] = rows;
        return row
          ? ({
              version: row.version,
              kekId: row.kek_id,
              nonce: row.nonce,
              ciphertext: row.ciphertext,
              aad: Buffer.from(row.aad, 'utf8'),
            } satisfies SealedSecret)
          : null;
      },
    ),
  latestVersion: () =>
    Promise.reject(new ConnectorSecretError('connector.secretsNotConfigured')),
  write: () =>
    Promise.reject(new ConnectorSecretError('connector.secretsNotConfigured')),
});

type Next =
  | {
      readonly messageId: string;
      readonly state: 'stopped' | 'notSent' | 'unknown' | 'failed' | 'waits';
      readonly reason: string;
    }
  | {
      readonly messageId: string;
      readonly state: 'handing';
      readonly ticket: string;
      /** The mailbox as it stood: a pause counts only for that. */
      readonly mailbox: number;
      readonly sender: string;
      readonly host: string;
      readonly port: number;
      readonly user: string;
      readonly from: string;
      readonly name: string | null;
      readonly answersTo: string | null;
      readonly lineId: string;
      readonly to: string;
      readonly subject: string;
      readonly words: string;
      readonly fileName: string | null;
      readonly contentType: string | null;
      readonly digest: string | null;
      readonly bytes: string | null;
    };
type Handing = Extract<Next, { state: 'handing' }>;

/** What one attempt came to; a throw is "nobody knows". */
interface Answer {
  readonly outcome: 'sent' | 'notSent' | 'later';
  readonly reason?: string;
  readonly reference?: string;
  readonly stop?: true;
  readonly pause?: 'signInRefused' | 'hostRefused';
}
const answerOf = (said: MailServerAnswer): Answer => ({
  outcome: said.outcome,
  ...(said.outcome === 'sent'
    ? said.reference && { reference: said.reference }
    : { reason: said.reason }),
  ...(said.outcome === 'notSent' && said.stopAddress && { stop: true }),
  ...(said.outcome === 'later' &&
    said.pause && {
      pause: said.reason === 'signInRefused' ? 'signInRefused' : 'hostRefused',
    }),
});

/** The kind of an error by fixed words, never its text: that could quote the
 * address, a word of the email or the password. */
const errorKind = (error: unknown): string => {
  const said = (value: unknown) =>
    typeof value === 'string' && /^[\w.]{1,64}$/u.test(value)
      ? value
      : 'unknown';
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  return `name=${said(name)} code=${said(code)}`;
};

export interface MailOutboxOptions {
  readonly keyring: SecretKeyringStatus;
  /** Only the tests have one (guarded-connection.ts). */
  readonly dialler?: GuardedDialler;
  readonly clocks?: MailClocks;
  readonly verdictMs?: number;
  readonly answerSeconds?: number;
  readonly report?: (line: string) => void;
}

export function registerMailOutboxWork(options: MailOutboxOptions) {
  const {
    keyring,
    dialler,
    verdictMs,
    clocks = MAIL_CLOCKS,
    answerSeconds = MAIL_ANSWER_SECONDS,
    report = (line) => process.stderr.write(line),
  } = options;
  return (pool: Pool): ScheduledWorker => {
    const keys = new SecretResolver(keyring, mailKeyStore(pool));

    const attempt = async (
      scope: Scope,
      next: Handing,
      began: { readonly monotonic: number; readonly wall: number },
    ): Promise<Answer> => {
      // Closed: no key is opened for a call that will not be made.
      if (!dialler) return { outcome: 'notSent', reason: 'mailClosed' };
      const file =
        next.bytes === null ? null : Buffer.from(next.bytes, 'base64');
      let message: Buffer;
      try {
        if (
          file &&
          createHash('sha256').update(file).digest('hex') !== next.digest
        )
          throw new Error('the file is not the one approved');
        message = writeMailMessage({
          messageId: `${next.lineId}@${next.from.split('@')[1]!}`,
          from: { address: next.from, name: next.name },
          to: next.to,
          answersTo: next.answersTo,
          subject: next.subject,
          words: next.words,
          file: file && {
            name: next.fileName!,
            contentType: next.contentType!,
            bytes: file,
          },
          at: new Date(clocks.wall()),
        });
      } catch {
        return { outcome: 'notSent', reason: 'cannotBeWritten' };
      }
      try {
        return answerOf(
          await keys.use(
            {
              tenantId: scope.tenant_id,
              environmentId: scope.environment_id,
              companyId: scope.company_id,
              connectionId: scope.connection_id,
              slot: MAILBOX_PASSWORD_SLOT,
            },
            'provider-request',
            (password) =>
              deliverToMailServer({
                host: next.host,
                port: next.port as MailServerPort,
                user: next.user,
                password: password.reveal(),
                from: next.from,
                to: next.to,
                message,
                began,
                clocks,
                ...(verdictMs !== undefined && { verdictMs }),
                dialler,
              }),
          ),
        );
      } catch (error) {
        // The key could not be opened, so nobody was spoken to.
        if (error instanceof ConnectorSecretError)
          return { outcome: 'later', reason: 'keyNotReadable' };
        throw error;
      }
    };

    /** One message of a mailbox; false: nothing more is to be done there now. */
    const step = async (scope: Scope): Promise<boolean> => {
      // Before the database is asked: the time only ever counts too much.
      const began = { monotonic: clocks.monotonic(), wall: clocks.wall() };
      const next = await withMailTransaction(
        pool,
        scope,
        async (client) =>
          (
            await client.query<{ next: Next | null }>(
              'SELECT platform.mail_next($1,$2) AS next',
              [scope.connection_id, answerSeconds],
            )
          ).rows[0]!.next,
      );
      if (!next || next.state === 'waits') return false;
      // IDs and fixed codes: never an address, a subject or a word.
      if (next.state !== 'handing') {
        report(
          `MAIL_${next.state.toUpperCase()} email=${next.messageId} reason=${next.reason}\n`,
        );
        return true;
      }
      let answer: Answer;
      try {
        answer = await attempt(scope, next, began);
      } catch (error) {
        // It may have gone: said as unknown when its time is over.
        report(
          `MAIL_NO_ANSWER email=${next.messageId} ${error instanceof MailUnknownError ? 'code=unknown' : errorKind(error)}\n`,
        );
        return true;
      }
      await withMailTransaction(pool, scope, (client) =>
        client.query('SELECT platform.mail_answer($1,$2,$3,$4,$5,$6)', [
          next.messageId,
          next.ticket,
          answer.outcome,
          answer.reason ?? null,
          answer.reference ?? null,
          JSON.stringify({
            mailbox: next.mailbox,
            ...(answer.stop && { stop: true }),
            ...(answer.pause && { pause: answer.pause }),
          }),
        ]),
      );
      return !answer.pause;
    };

    return {
      async poll() {
        const due = await withMailTransaction(
          pool,
          null,
          async (client) =>
            (await client.query<Scope>('SELECT * FROM platform.mail_due()'))
              .rows,
        );
        const failures: unknown[] = [];
        const lane = async () => {
          for (let scope = due.shift(); scope; scope = due.shift())
            try {
              for (let count = 0; count < EMAILS_PER_PASS; count++)
                if (!(await step(scope))) break;
            } catch (error) {
              // An answer that cannot be written leaves that one unknown.
              failures.push(error);
            }
        };
        await Promise.all(Array.from({ length: MAILBOXES_AT_ONCE }, lane));
        if (failures.length)
          throw new AggregateError(failures, 'Mail outbox poll failed');
      },
    };
  };
}
