/**
 * SEND-MAIL-1: a document put in the outbox after a person's yes, what became
 * of it, and the worker that hands it over.
 *
 * - The writer: the same confirmed press as "Mark as sent" (document-send.ts),
 *   under the permission of the document's own Issue. `document_email_apply`
 *   (0284) locks the document and compares everything the person read. The
 *   confirmation keeps a digest of address, subject and words, never the text.
 * - The reader: what was approved for documents the page already read.
 * - The worker: claims one message in a commit of its own, only then calls the
 *   sender, then writes the answer. It never hands the same message over
 *   twice; an answer that never came is "unknown".
 */
import type { Pool } from 'pg';

import {
  DocumentEmailArguments,
  DocumentPaperEmailArguments,
  EMAIL_OUTCOMES,
  emailSaidDigest,
  type DocumentEmailBinding,
  type DocumentEmailRecord,
  type EmailOutcome,
} from '../../canonical-model/src/document-email.js';
import { DOCUMENT_EMAIL_CAPABILITY } from '../../canonical-model/src/document-send.js';
import {
  mayReadAddress,
  mayReadAddressee,
} from '../../runtime/src/document-send-operations.js';
import {
  MAIL_IS_CLOSED,
  NO_MAIL_SERVICE,
  type CompanySender,
  type MailAnswer,
  type MailSender,
  type OutgoingEmail,
} from '../../runtime/src/mail-sender.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { documentPressFactory } from './document-send.js';
import { withTrustedRequestRead } from './request-context.js';
import type { ScheduledWorker } from './worker-scheduler.js';
import { workerScopes, withWorkflowTransaction } from './workflow-consumer.js';

interface EmailInput {
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly arguments: DocumentPaperEmailArguments;
}

const refuse = (reason: string): never => {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
};

export const DOCUMENT_EMAIL_FACTORY = documentPressFactory({
  capabilityId: DOCUMENT_EMAIL_CAPABILITY,
  entityOf: (definition) => definition.documentEmail?.entityId,
  locate: {
    applies: (definition) => !!definition.documentEmail?.statementSurfaceId,
    async read(client, recordId) {
      const { rows } = await client.query<{
        company: string;
        customer: string;
      }>(
        'SELECT company::text, customer::text FROM platform.document_email_statement($1)',
        [recordId],
      );
      return (
        rows[0] && { company: rows[0].company, readBackId: rows[0].customer }
      );
    },
  },
  accepts: (definition, said) =>
    (definition.emailByRole
      ? DocumentPaperEmailArguments
      : DocumentEmailArguments
    ).safeParse(said).success,
  confirmed: (input) => {
    const { to, subject, words, ...rest } = (input as EmailInput).arguments;
    return {
      ...(input as EmailInput),
      arguments: {
        ...rest,
        saidDigest: emailSaidDigest({ to, subject, words }),
      },
    };
  },
  async admit(context, view, definition, company) {
    if (
      !(await mayReadAddressee(
        view,
        context.queryGateway,
        definition.documentEmail!,
        [company],
      ))
    )
      refuse('openItem.emailCustomerNotShown');
  },
  async write(client, grant, recordId, input) {
    const { to, subject, words } = (input as EmailInput).arguments;
    const { rows } = await client.query<{
      result: {
        messageId: string;
        emailNo: number;
        revision: number;
        versionId: string;
      };
    }>('SELECT platform.document_email_apply($1,$2,$3) AS result', [
      grant,
      recordId,
      { to, subject, words },
    ]);
    const { messageId, emailNo, revision, versionId } = rows[0]!.result;
    return {
      revision,
      metadata: { emailNo: String(emailNo) },
      // Which email and which file; to whom and the words are in the outbox.
      facts: { emailId: messageId, fileVersion: versionId },
    };
  },
});

export type DocumentEmailReader = (
  view: RequestRuntimeView,
  email: Pick<
    DocumentEmailBinding,
    'entityId' | 'counterpartyEntityId' | 'addressFieldId'
  >,
  companies: readonly string[],
  recordIds: readonly string[],
) => Promise<ReadonlyMap<string, readonly DocumentEmailRecord[]>>;

const isOutcome = (value: string): value is EmailOutcome =>
  Object.hasOwn(EMAIL_OUTCOMES, value);

/** The emails of these documents, newest first; the caller read each one. */
export function documentEmailReader(
  pool: Pool,
  queries: Pick<
    SemanticQueryGateway,
    'previewEligibility' | 'previewNamesOnly' | 'previewWithheldFields'
  >,
): DocumentEmailReader {
  return async (view, email, companies, recordIds) => {
    const found = new Map<string, DocumentEmailRecord[]>();
    if (!recordIds.length) return found;
    const shown = await mayReadAddressee(view, queries, email, companies);
    const address =
      shown && (await mayReadAddress(view, queries, email, companies));
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { rows } = await client.query<{
          record_id: string;
          message_id: string;
          outcome: string;
          reason: string | null;
          approved_on: string;
          approved_by: string | null;
          reminder: number | null;
          file_name: string;
          to_address: string;
          subject: string;
          words: string;
          from_address: string | null;
          tried: string | null;
          said: string | null;
          said_by: string | null;
        }>(
          'SELECT * FROM platform.document_emails_of($1,$2::uuid[],$3::uuid[])',
          [email.entityId, companies, recordIds],
        );
        for (const row of rows) {
          if (!isOutcome(row.outcome))
            throw new Error('an email has an unknown outcome');
          const emails = found.get(row.record_id) ?? [];
          found.set(row.record_id, emails);
          emails.push({
            messageId: row.message_id,
            outcome: row.outcome,
            reason: row.reason,
            approvedOn: row.approved_on,
            approvedBy: row.approved_by,
            reminder: row.reminder,
            fileName: row.file_name,
            from: row.from_address,
            tried: row.tried,
            settled: row.said
              ? { went: row.said === 'saidSent', by: row.said_by }
              : null,
            said: shown
              ? {
                  to: address ? row.to_address : null,
                  subject: row.subject,
                  words: row.words,
                }
              : null,
          });
        }
        return found;
      },
    );
  };
}

/** MAIL-1: how one company sends, for a person who works there. */
export type CompanySenderReader = (
  view: RequestRuntimeView,
  company: string,
) => Promise<CompanySender>;
/** Its own mailbox, once one is connected; else the stand-in, and nothing leaves
 * either way: real sending is closed (`guarded-connection.ts`). */
export const companySenderReader =
  (pool: Pool): CompanySenderReader =>
  (view, company) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const answer = await client.query<{
          connection_id: string;
          revision: string;
          sender: string;
          address: string;
          sender_name: string | null;
          signature: string | null;
          answers_to: string | null;
          paused: string | null;
          day_limit: number;
          left_today: number;
        }>('SELECT * FROM platform.mail_box_of($1)', [company]);
        const [box] = answer.rows;
        const { id, nothingLeaves } = NO_MAIL_SERVICE;
        return box
          ? {
              id: box.sender,
              nothingLeaves: MAIL_IS_CLOSED,
              mailbox: {
                connectionId: box.connection_id,
                revision: Number(box.revision),
                address: box.address,
                name: box.sender_name,
                signature: box.signature,
                answersTo: box.answers_to,
                paused: box.paused,
                dayLimit: box.day_limit,
                leftToday: box.left_today,
              },
            }
          : { id, nothingLeaves, mailbox: null };
      },
    ).catch((error: unknown) => {
      // Who does not work in the company sends nothing there, and is told so by
      // the act itself; a page they may read still opens.
      if ((error as Error).message !== 'connection.denied') throw error;
      const { id, nothingLeaves } = NO_MAIL_SERVICE;
      return { id, nothingLeaves, mailbox: null };
    });

type Next =
  | {
      readonly messageId: string;
      /** Failed: an error, by its code; it is looked at again later. */
      readonly state: 'stopped' | 'unknown' | 'failed';
      readonly reason: string;
    }
  | {
      readonly messageId: string;
      readonly state: 'handing';
      readonly ticket: string;
      readonly to: string;
      readonly subject: string;
      readonly words: string;
      readonly fileName: string;
      readonly contentType: string;
      readonly digest: string;
      readonly bytes: string;
    };

/**
 * What kind of error it was, never its text: a mail service's message quotes
 * the address or the words it refused.
 */
const errorKind = (error: unknown): string => {
  const said = (value: unknown) =>
    typeof value === 'string' && /^\w{1,64}$/u.test(value) ? value : 'unknown';
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  return `name=${said(name)} code=${said(code)}`;
};

/** How long a sender may take; its message is unknown after twice that. */
const SENDER_LIMIT_SECONDS = 60;
/** At most this many messages per environment in one pass. */
const EMAILS_PER_PASS = 20;

export function registerDocumentEmailWork(
  sender: MailSender,
  report: (line: string) => void = (line) => process.stderr.write(line),
  answerSeconds = 2 * SENDER_LIMIT_SECONDS,
) {
  return (pool: Pool): ScheduledWorker => ({
    async poll() {
      const failures: unknown[] = [];
      for (const scope of await workerScopes(pool)) {
        try {
          for (let count = 0; count < EMAILS_PER_PASS; count++) {
            const next = await withWorkflowTransaction(
              pool,
              scope,
              async (client) =>
                (
                  await client.query<{ next: Next | null }>(
                    'SELECT platform.document_email_next($1,$2) AS next',
                    [sender.id, answerSeconds],
                  )
                ).rows[0]!.next,
            );
            if (!next) break;
            // The ID and a fixed code: never an address, a subject or a word.
            if (next.state !== 'handing') {
              report(
                `DOCUMENT_EMAIL_${next.state.toUpperCase()} email=${next.messageId} reason=${next.reason}\n`,
              );
              continue;
            }
            const email: OutgoingEmail = {
              messageId: next.messageId,
              to: next.to,
              subject: next.subject,
              words: next.words,
              file: {
                name: next.fileName,
                contentType: next.contentType,
                digest: next.digest,
                bytes: Buffer.from(next.bytes, 'base64'),
              },
            };
            let answer: MailAnswer;
            try {
              answer = await sender.send(
                email,
                AbortSignal.timeout(SENDER_LIMIT_SECONDS * 1000),
              );
            } catch (error) {
              // It may have gone: said as unknown when its time is over.
              report(
                `DOCUMENT_EMAIL_NO_ANSWER email=${next.messageId} ${errorKind(error)}\n`,
              );
              continue;
            }
            // An answer that cannot be written leaves this one unknown; the
            // others go on.
            await withWorkflowTransaction(pool, scope, (client) =>
              client.query(
                'SELECT platform.document_email_answer($1,$2,$3,$4,$5)',
                [
                  next.messageId,
                  next.ticket,
                  answer.outcome,
                  answer.outcome === 'sent' ? null : answer.reason,
                  answer.reference ?? null,
                ],
              ),
            ).catch((error: unknown) => failures.push(error));
          }
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length)
        throw new AggregateError(failures, 'Document email poll failed');
    },
  });
}
