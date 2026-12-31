/**
 * MAIL-2: the process that reads the mailboxes a company connected for it, on a
 * login and with a key file of its own. It is the only one that handles bytes a
 * stranger wrote: it opens no key that sends, sees no outbox, and cannot read
 * back what it wrote down.
 *
 * - One look for each company at a time, eight companies at once, who waited
 *   longest first. A look ends after three minutes and goes on in its next turn,
 *   so a slow server holds up only its own company.
 * - A message is fetched, taken apart (`mail-parts.ts`, a process that can die
 *   alone) and its files are checked as uploads are, with no transaction open.
 *   Then it is written down once, together with how far the look came (0461).
 * - Nothing at the server is changed, so whatever is left out here is there.
 *
 * No app starts it yet, and without a `dialler` nothing is dialled. The tests
 * hand in one that leads to a server of theirs.
 */
import { createHash } from 'node:crypto';

import type { Pool } from 'pg';

import {
  MAIL_PART_LIMITS,
  type MailFilePart,
  type MailParts,
} from '@north-star/runtime/mail-parts';

import type { FileIntake } from '../../runtime/src/file-read.js';
import {
  ConnectorSecretError,
  SecretResolver,
  type SecretKeyringStatus,
} from './connector-secrets.js';
import type { GuardedDialler } from './guarded-connection.js';
import {
  mailErrorKind,
  mailKeyStore,
  MAIL_READER_LOGIN,
  MAILBOX_PASSWORD_SLOT,
  withMailTransaction,
} from './mail-outbox-work.js';
import { takeMailApart } from './mail-parts.js';
import {
  MailReadError,
  openMailReading,
  type ListedMail,
  type MailReading,
} from './mail-server-reading.js';
import type { ScheduledWorker } from './worker-scheduler.js';

export const MAIL_LOOK_MS = 3 * 60_000;
const COMPANIES_AT_ONCE = 8;
/** A message is listed with its size before it is fetched, so many at once. */
const LISTED_AT_ONCE = 50;
const HEAD_BYTES = 1024 * 1024;
/** The third time a message is begun its number alone is written down. */
const TRIES = 3;

interface Scope {
  readonly tenant_id: string;
  readonly environment_id: string;
  readonly company_id: string;
  readonly connection_id: string;
}
interface Look {
  readonly ticket: string;
  readonly mailbox: number;
  readonly host: string;
  readonly user: string;
  readonly since: string;
  readonly validity: number | null;
  readonly place: number | null;
  /** What is left of today. */
  readonly messages: number;
  readonly bytes: number;
}
/** How a look came to its end. */
interface Ended {
  readonly why?: string;
  readonly more?: true;
  readonly pause?: 'signInRefused' | 'hostRefused';
}
/** The part that checks files was away: the message waits, whole. */
class ScannerAway extends Error {
  override name = 'ScannerAway';
}
/** It went away on a file of this message, having answered just before: that
 * counts as one of the message's tries, or such a file would come for ever. */
class ScannerLost extends Error {
  override name = 'ScannerLost';
}
/** A picture of one point. Whoever checks files says something of it. */
const HARMLESS = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** What the check itself said of a file; null: it did not come to say it. */
const refusalOf = (error: unknown): 'kind' | 'check' | null => {
  const { status } = (error ?? {}) as { status?: unknown };
  return status === 415 || status === 413
    ? 'kind'
    : status === 422
      ? 'check'
      : null;
};

export interface MailReadingOptions {
  readonly keyring: SecretKeyringStatus;
  /** The check every upload passes (`file-intake.ts`). */
  readonly intake: FileIntake;
  /** Only the tests have one (guarded-connection.ts). */
  readonly dialler?: GuardedDialler;
  readonly lookMs?: number;
  /** How long whoever checks files has for the harmless one; over it, it is away. */
  readonly answerMs?: number;
  readonly report?: (line: string) => void;
}

const sha256 = (...parts: readonly (string | Buffer)[]) => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return hash.digest('hex');
};
/** The same email, whichever way and however often it came: its own words, not
 * what the servers on its way wrote on it. Every file counts, also one that is
 * only named; the subject counts where no Message-ID tells emails apart. */
const startDigest = (parts: MailParts) =>
  sha256(
    JSON.stringify([
      parts.from?.toLowerCase() ?? null,
      parts.messageId ?? ['no ID', parts.subject],
      parts.writtenAt,
      parts.textDigest,
      parts.files.map(({ name, size, digest }) => [name, size, digest]),
      parts.moreFiles,
    ]),
  );

export function registerMailReadingWork(options: MailReadingOptions) {
  const {
    keyring,
    intake,
    dialler,
    lookMs = MAIL_LOOK_MS,
    answerMs = 20_000,
    report = (line) => process.stderr.write(line),
  } = options;
  return (pool: Pool): ScheduledWorker => {
    const keys = new SecretResolver(
      keyring,
      mailKeyStore(pool, MAIL_READER_LOGIN),
    );
    const ask = async <T>(
      scope: Scope | null,
      text: string,
      values: readonly unknown[],
    ): Promise<readonly T[]> =>
      withMailTransaction(
        pool,
        scope,
        async (client) => (await client.query(text, [...values])).rows as T[],
        MAIL_READER_LOGIN,
      );

    /** Whether the part that checks files answers at all. */
    const answers = async (signal: AbortSignal): Promise<boolean> => {
      try {
        await intake(
          { fileName: 'point.png', declaredType: 'image/png', bytes: HARMLESS },
          AbortSignal.any([signal, AbortSignal.timeout(answerMs)]),
        );
        return true;
      } catch (error) {
        signal.throwIfAborted();
        return refusalOf(error) !== null;
      }
    };
    /** A file as an upload is checked; one that does not pass is only named, and
     * so is one the check breaks on twice while it answers for another. */
    const checked = async (
      file: MailFilePart,
      signal: AbortSignal,
      again = false,
    ): Promise<object> => {
      const { name, type, size, why } = file;
      if (file.bytes === null) return { name, type, size, why };
      try {
        const read = await intake(
          {
            fileName: name || 'file',
            declaredType: type,
            bytes: Buffer.from(file.bytes, 'base64'),
          },
          signal,
        );
        return { name, type: read.contentType, size, bytes: file.bytes };
      } catch (error) {
        const refused = refusalOf(error);
        if (refused) return { name, type, size, why: refused };
        signal.throwIfAborted();
        if (!(await answers(signal)))
          throw new ScannerLost(mailErrorKind(error));
        if (!again) return checked(file, signal, true);
        return { name, type, size, why: 'check' };
      }
    };

    /** What is written down of one message; null: it is not there any more. */
    const read = async (
      box: MailReading,
      { uid, size, at }: ListedMail,
      signal: AbortSignal,
    ) => {
      const headOnly = size > MAIL_PART_LIMITS.messageBytes;
      const bytes = headOnly
        ? await box.head(uid, HEAD_BYTES)
        : await box.whole(uid, MAIL_PART_LIMITS.messageBytes);
      if (!bytes) return null;
      const digest = headOnly
        ? sha256(`head:${String(size)}:`, bytes)
        : sha256(bytes);
      const parts =
        (await takeMailApart(bytes, { headOnly, signal })) ??
        // Once more: the machine may have been busy.
        (await takeMailApart(bytes, { headOnly, signal }));
      if (!parts) return { said: { ...unread(size, at), digest }, files: [] };
      const files: object[] = [];
      // Asked before a stranger's file is: who is away now was so already.
      if (parts.files.some((file) => file.bytes !== null)) {
        if (!(await answers(signal))) throw new ScannerAway();
      }
      for (const file of parts.files) files.push(await checked(file, signal));
      return {
        said: {
          digest,
          // Of its head alone nobody can say that it is the same.
          startDigest: headOnly ? null : startDigest(parts),
          cameAt: at.toISOString(),
          writtenAt: parts.writtenAt,
          size,
          from: parts.from,
          fromName: parts.fromName,
          subject: parts.subject,
          words: parts.text,
          notes: parts.notes,
          check: parts.check,
          checkBy: parts.checkBy,
          automatic: parts.automatic,
          answers: parts.answers,
          moreFiles: parts.moreFiles,
        },
        files,
      };
    };
    const unread = (size: number, at: Date) => ({
      cameAt: at.toISOString(),
      size,
      notes: ['unreadable'],
    });

    /** Goes through what is new. It throws where the server breaks off. */
    const through = async (
      scope: Scope,
      look: Look,
      box: MailReading,
      place: { next: number },
      signal: AbortSignal,
    ): Promise<Ended> => {
      const id = scope.connection_id;
      // The server says seconds, and the passkey was signed inside one.
      const since = new Date(
        Math.floor(Date.parse(look.since) / 1_000) * 1_000,
      );
      const uids = await box.numbers(place.next, since);
      let { messages, bytes } = look;
      for (let from = 0; from < uids.length; from += LISTED_AT_ONCE) {
        const some = uids.slice(from, from + LISTED_AT_ONCE);
        for (const one of await box.listed(some)) {
          place.next = one.uid;
          if (one.at < since) continue;
          // Of one that is too large only the head is fetched.
          const costs = one.size > MAIL_PART_LIMITS.messageBytes ? 0 : one.size;
          if (messages <= 0 || bytes < costs) return { why: 'dayFull' };
          if (signal.aborted) return { more: true };
          const [tried] = await ask<{ tries: number }>(
            scope,
            'SELECT platform.mail_in_try($1,$2,$3,$4) AS tries',
            [id, look.ticket, box.validity, one.uid],
          );
          if (!tried?.tries) return {};
          if (tried.tries < 0) return { why: 'roomOver' };
          const taken =
            tried.tries >= TRIES
              ? { said: unread(one.size, one.at), files: [] }
              : await read(box, one, signal);
          if (!taken) continue;
          const [wrote] = await ask<{ became: string }>(
            scope,
            'SELECT platform.mail_in_take($1,$2,$3,$4,$5,$6) AS became',
            [
              id,
              look.ticket,
              box.validity,
              one.uid,
              JSON.stringify(taken.said),
              JSON.stringify(taken.files),
            ],
          );
          // The mailbox ended, or this look did: nothing was written.
          if (wrote?.became === 'over') return {};
          place.next = one.uid + 1;
          // What stood already takes nothing of the day's room.
          if (wrote?.became === 'there') continue;
          messages -= 1;
          bytes -= costs;
        }
        // Those that were not listed are not there any more.
        place.next = some.at(-1)! + 1;
      }
      place.next = Math.max(place.next, box.next);
      return {};
    };

    const lookAt = async (scope: Scope): Promise<void> => {
      const [begun] = await ask<{ look: Look | null }>(
        scope,
        'SELECT platform.mail_in_begin($1) AS look',
        [scope.connection_id],
      );
      const look = begun?.look;
      if (!look) return;
      const signal = AbortSignal.timeout(lookMs);
      let numbering: number | null = null;
      const place = { next: 0 };
      let ended: Ended;
      let failure: unknown = null;
      try {
        const box = await keys.use(
          {
            tenantId: scope.tenant_id,
            environmentId: scope.environment_id,
            companyId: scope.company_id,
            connectionId: scope.connection_id,
            slot: MAILBOX_PASSWORD_SLOT,
          },
          'provider-request',
          (password) =>
            openMailReading({
              host: look.host,
              user: look.user,
              password: password.reveal(),
              signal,
              ...(dialler && { dialler }),
            }),
        );
        try {
          numbering = box.validity;
          place.next = look.validity === box.validity ? (look.place ?? 1) : 1;
          ended = await through(scope, look, box, place, signal);
        } finally {
          box.close();
        }
      } catch (error) {
        if (signal.aborted && numbering !== null) ended = { more: true };
        else if (error instanceof ScannerAway) ended = { why: 'scannerAway' };
        else if (error instanceof MailReadError)
          ended = {
            why: error.reason,
            ...((error.reason === 'signInRefused' ||
              error.reason === 'hostRefused') && { pause: error.reason }),
          };
        else if (error instanceof ConnectorSecretError)
          ended = { why: 'keyNotOpened' };
        else {
          ended = { why: 'readFailed' };
          failure = error;
        }
      }
      if (ended.why)
        report(
          `MAIL_READ_${ended.why.toUpperCase()} mailbox=${scope.connection_id}${failure === null ? '' : ` ${mailErrorKind(failure)}`}\n`,
        );
      await ask(scope, 'SELECT platform.mail_in_end($1,$2,$3,$4,$5,$6,$7,$8)', [
        scope.connection_id,
        look.ticket,
        look.mailbox,
        numbering,
        numbering === null ? null : place.next,
        ended.why ?? null,
        ended.more ?? false,
        ended.pause ?? null,
      ]);
    };

    return {
      async poll() {
        const due = [
          ...(await ask<Scope>(
            null,
            'SELECT * FROM platform.mail_in_due()',
            [],
          )),
        ];
        const failures: unknown[] = [];
        const lane = async () => {
          for (let scope = due.shift(); scope; scope = due.shift())
            await lookAt(scope).catch((error: unknown) => failures.push(error));
        };
        await Promise.all(Array.from({ length: COMPANIES_AT_ONCE }, lane));
        if (failures.length)
          throw new AggregateError(failures, 'Mail reading poll failed');
      },
    };
  };
}
