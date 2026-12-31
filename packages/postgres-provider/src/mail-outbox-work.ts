/**
 * MAIL-1: the process that hands approved emails to the company's own mailbox,
 * on a login of its own (`north_star_mail_worker`, 0459). It opens the keys of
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
  MemorySecretSlotStore,
  SecretResolver,
  sealSecret,
  type SealedSecret,
  type SecretKeyringStatus,
  type SecretSlotRef,
  type SecretSlotStore,
} from './connector-secrets.js';
import type { ConnectorTransport } from './connector-transport.js';
import type { GuardedDialler } from './guarded-connection.js';
import {
  deliverThroughOutlook,
  exchangeOutlookCode,
  outlookPerson,
  outlookSigningKeys,
  renewOutlookKey,
} from './mail-outlook.js';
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
/** MAIL-2: the login of the process that reads mailboxes, and sends nothing. */
export const MAIL_READER_LOGIN = 'north_star_mail_reader';
type MailLogin = typeof MAIL_WORKER_LOGIN | typeof MAIL_READER_LOGIN;
/** The file with the key that seals mailboxes' passwords, and nothing else. */
export const MAIL_KEK_FILE_VARIABLE = 'NORTH_STAR_MAIL_KEK_FILE';
export const MAILBOX_PASSWORD_SLOT = 'password';
/** Slice 2: the lasting key of a mailbox at Microsoft. */
export const MAILBOX_REFRESH_SLOT = 'refresh';
/** Kept by this process alone, sealed as the others are, and never stored. */
const OWN_SLOTS = ['access', 'app_secret', 'code', 'verifier'] as const;
/** A lasting key is good for 90 days and the old one stays good when a new one
 * comes, so a new one is stored once a day and not for every email. */
const STORE_KEY_MS = 24 * 60 * 60_000;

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
  login: MailLogin = MAIL_WORKER_LOGIN,
): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const { rows } = await client.query<{ own: boolean }>(
      `SELECT session_user = $1 AND current_user = session_user AND NOT (rolsuper OR rolbypassrls) AS own
         FROM pg_roles WHERE rolname = current_user`,
      [login],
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
export const mailKeyStore = (
  pool: Pool,
  login: MailLogin = MAIL_WORKER_LOGIN,
): SecretSlotStore => ({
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
      login,
    ),
  latestVersion: () =>
    Promise.reject(new ConnectorSecretError('connector.secretsNotConfigured')),
  write: () =>
    Promise.reject(new ConnectorSecretError('connector.secretsNotConfigured')),
});

/** A sign-in that came back and was taken by this process. */
interface SignedIn extends Scope {
  readonly sign_in_id: string;
  readonly again: boolean;
  readonly nonce: string;
  readonly verifier: SealedHere;
  readonly code: SealedHere;
  readonly key_version: number;
}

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
      /** Of an ordinary mail server alone. */
      readonly host: string | null;
      readonly port: number | null;
      readonly user: string | null;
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
  /** Not before so many seconds. */
  readonly wait?: number;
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
export const mailErrorKind = (error: unknown): string => {
  const said = (value: unknown) =>
    typeof value === 'string' && /^[\w.]{1,64}$/u.test(value)
      ? value
      : 'unknown';
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  return `name=${said(name)} code=${said(code)}`;
};

/** Slice 2: the one app that is registered at Microsoft. No product code makes
 * one: the tests' transport answers from recorded answers. */
export interface OutlookApp {
  readonly clientId: string;
  /** Read for every call: a renewed one counts at once, without a restart. */
  readonly clientSecret: string;
  readonly redirect: string;
  readonly transport: (keys: SecretResolver) => ConnectorTransport;
}
/** What a page sealed for a sign-in, as it stands in the database. */
export interface SealedHere {
  readonly kekId: string;
  readonly nonce: string;
  readonly ciphertext: string;
}

export interface MailOutboxOptions {
  readonly keyring: SecretKeyringStatus;
  readonly outlook?: OutlookApp;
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
    outlook,
    dialler,
    verdictMs,
    clocks = MAIL_CLOCKS,
    answerSeconds = MAIL_ANSWER_SECONDS,
    report = (line) => process.stderr.write(line),
  } = options;
  return (pool: Pool): ScheduledWorker => {
    const stored = mailKeyStore(pool);
    const own = new MemorySecretSlotStore();
    const ownSlots: ReadonlySet<string> = new Set(OWN_SLOTS);
    const keys = new SecretResolver(keyring, {
      ...stored,
      read: (ref) =>
        ownSlots.has(ref.slot) ? own.read(ref) : stored.read(ref),
    });
    const microsoft = outlook?.transport(keys);
    /** Seals something of this process's own under its slot. */
    const hold = (ref: SecretSlotRef, value: string) => {
      if (keyring.status !== 'ready')
        throw new ConnectorSecretError('connector.secretsNotConfigured');
      own.put(ref, sealSecret(keyring.keyring, ref, 1, value));
    };
    const slotOf = (
      scope: Omit<Scope, 'connection_id'> & { readonly connection_id: string },
      slot: string,
    ): SecretSlotRef => ({
      tenantId: scope.tenant_id,
      environmentId: scope.environment_id,
      companyId: scope.company_id,
      connectionId: scope.connection_id,
      slot,
    });
    /** Until when the short key of a mailbox is good, and when its lasting one
     * was stored last; by what this process saw. */
    const good = new Map<string, number>();
    const storedAt = new Map<string, number>();

    /** For who runs this app: nobody else can renew its key at Microsoft. */
    const appRefused = (code: number) =>
      report(
        `MAIL_APP_KEY_REFUSED provider=microsoft code=${String(code)} renew the key of this app at Microsoft\n`,
      );

    const outlookKey = async (
      scope: Scope,
      fresh: boolean,
    ): Promise<'ready' | 'notReached' | 'signInAgain' | 'appRefused'> => {
      const id = scope.connection_id;
      if (!fresh && (good.get(id) ?? 0) > clocks.wall()) return 'ready';
      good.delete(id);
      hold(slotOf(scope, 'app_secret'), outlook!.clientSecret);
      try {
        const answer = await renewOutlookKey(
          microsoft!,
          id,
          outlook!.clientId,
          {
            appSecret: slotOf(scope, 'app_secret'),
            refresh: slotOf(scope, MAILBOX_REFRESH_SLOT),
          },
          async ({ access, refresh }) => {
            hold(slotOf(scope, 'access'), access.reveal());
            const last = storedAt.get(id);
            if (
              !refresh ||
              (last !== undefined && clocks.wall() - last < STORE_KEY_MS)
            )
              return;
            const ref = slotOf(scope, MAILBOX_REFRESH_SLOT);
            const version = ((await stored.read(ref))?.version ?? 0) + 1;
            if (keyring.status !== 'ready') return;
            const sealed = sealSecret(
              keyring.keyring,
              ref,
              version,
              refresh.reveal(),
            );
            // Another worker may have stored one first: both keys are good.
            await withMailTransaction(pool, scope, (client) =>
              client.query(
                'SELECT platform.connection_secret_put($1,$2,$3,$4,$5,$6,$7)',
                [
                  scope.company_id,
                  id,
                  ref.slot,
                  version,
                  sealed.kekId,
                  sealed.nonce,
                  sealed.ciphertext,
                ],
              ),
            ).catch((error: unknown) => {
              if ((error as Error).message !== 'secret.versionTaken')
                throw error;
            });
            storedAt.set(id, clocks.wall());
          },
        );
        if (answer.kind === 'refused') {
          if (answer.appRefused !== undefined) {
            appRefused(answer.appRefused);
            return 'appRefused';
          }
          return answer.signInAgain ? 'signInAgain' : 'notReached';
        }
        // A minute early, so that none ends on its way.
        good.set(id, clocks.wall() + Math.max(0, answer.seconds - 60) * 1000);
        return 'ready';
      } catch (error) {
        report(`MAIL_KEY_NOT_RENEWED ${mailErrorKind(error)}\n`);
        // Nothing of the email was handed over: it waits.
        return 'notReached';
      }
    };

    /** A sign-in that came back: its code becomes a key, once. */
    const signIn = async (one: SignedIn): Promise<void> => {
      const at = { ...one, connection_id: one.sign_in_id };
      const put = (slot: 'code' | 'verifier', sealed: SealedHere) =>
        own.put(slotOf(at, slot), {
          version: 1,
          kekId: sealed.kekId,
          nonce: Buffer.from(sealed.nonce, 'base64'),
          ciphertext: Buffer.from(sealed.ciphertext, 'base64'),
          aad: Buffer.from(
            [
              one.tenant_id,
              one.environment_id,
              one.company_id,
              one.sign_in_id,
              slot,
              '1',
            ].join('|'),
          ),
        });
      type Became =
        'connected' | 'refused' | 'noAddress' | 'notReached' | 'appRefused';
      let became: Became = 'notReached';
      let person: { account: string; address: string } | null = null;
      let sealed: SealedSecret | null = null;
      try {
        put('code', one.code);
        put('verifier', one.verifier);
        hold(slotOf(at, 'app_secret'), outlook!.clientSecret);
        const signingKeys = await outlookSigningKeys(
          microsoft!,
          one.sign_in_id,
        );
        const answer = await exchangeOutlookCode(
          microsoft!,
          one.sign_in_id,
          outlook!,
          {
            appSecret: slotOf(at, 'app_secret'),
            code: slotOf(at, 'code'),
            verifier: slotOf(at, 'verifier'),
          },
          ({ refresh, idToken }) => {
            const found =
              idToken &&
              outlookPerson(idToken.reveal(), signingKeys, {
                clientId: outlook!.clientId,
                nonce: one.nonce,
                now: clocks.wall(),
              });
            became = !found || !refresh ? 'refused' : 'noAddress';
            if (!found || !refresh || !found.address) return;
            became = 'connected';
            person = { account: found.account, address: found.address };
            if (keyring.status === 'ready')
              sealed = sealSecret(
                keyring.keyring,
                slotOf(one, MAILBOX_REFRESH_SLOT),
                one.key_version,
                refresh.reveal(),
              );
          },
        );
        if (answer.kind === 'refused') {
          became = answer.appRefused === undefined ? 'refused' : 'appRefused';
          if (answer.appRefused !== undefined) appRefused(answer.appRefused);
        }
      } catch (error) {
        report(
          `MAIL_SIGN_IN_FAILED sign_in=${one.sign_in_id} ${mailErrorKind(error)}\n`,
        );
        became = 'notReached';
      }
      const kept = sealed as SealedSecret | null;
      const who = person as { account: string; address: string } | null;
      await withMailTransaction(pool, one, (client) =>
        client.query(
          'SELECT platform.mail_sign_in_done($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [
            one.company_id,
            one.sign_in_id,
            became,
            became === 'connected' ? who!.account : null,
            became === 'connected' ? who!.address : null,
            one.key_version,
            kept?.kekId ?? null,
            kept?.nonce ?? null,
            kept?.ciphertext ?? null,
          ],
        ),
      );
      // The key of before, if there was one, is not used again.
      good.delete(one.connection_id);
      storedAt.delete(one.connection_id);
    };

    const attempt = async (
      scope: Scope,
      next: Handing,
      began: { readonly monotonic: number; readonly wall: number },
    ): Promise<Answer> => {
      // Closed: no key is opened for a call that will not be made.
      const through = next.sender === 'outlook' ? microsoft : dialler;
      if (!through) return { outcome: 'notSent', reason: 'mailClosed' };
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
      if (next.sender === 'outlook')
        return deliverThroughOutlook({
          transport: microsoft!,
          correlationId: next.messageId,
          message,
          access: slotOf(scope, 'access'),
          ready: (fresh) => outlookKey(scope, fresh),
          began,
          clocks,
        });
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
                host: next.host!,
                port: next.port as MailServerPort,
                user: next.user!,
                password: password.reveal(),
                from: next.from,
                to: next.to,
                message,
                began,
                clocks,
                ...(verdictMs !== undefined && { verdictMs }),
                dialler: dialler!,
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
          `MAIL_NO_ANSWER email=${next.messageId} ${error instanceof MailUnknownError ? 'code=unknown' : mailErrorKind(error)}\n`,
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
            ...(answer.wait && { wait: answer.wait }),
          }),
        ]),
      );
      return !answer.pause;
    };

    return {
      async poll() {
        const failures: unknown[] = [];
        if (microsoft) {
          const back = await withMailTransaction(
            pool,
            null,
            async (client) =>
              (
                await client.query<SignedIn>(
                  'SELECT * FROM platform.mail_sign_in_take()',
                )
              ).rows,
          );
          for (const one of back)
            await signIn(one).catch((error: unknown) => failures.push(error));
        }
        const due = await withMailTransaction(
          pool,
          null,
          async (client) =>
            (await client.query<Scope>('SELECT * FROM platform.mail_due()'))
              .rows,
        );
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
