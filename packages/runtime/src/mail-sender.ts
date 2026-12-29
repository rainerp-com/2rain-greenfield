/**
 * SEND-MAIL-1: what hands an approved email over. There is one, a stand-in for
 * a company without a mailbox: nothing leaves the building. It opens no
 * connection and needs no key. A company's own mailbox (MAIL-1) is handed its
 * emails by a process of its own, `mail-outbox-work.ts`.
 *
 * What another one needs is written in docs/execution/packets/SEND-MAIL-1.md.
 * It has its own `id`: a message approved while this one was in place is never
 * handed to it.
 */
import { MAIL_NOT_RUNNING } from '../../canonical-model/src/document-email.js';
import { createHash } from 'node:crypto';

/** One approved email, each part on its own; nothing here is a header. */
export interface OutgoingEmail {
  /** One per yes: what a mail service is given to refuse a repetition. */
  readonly messageId: string;
  readonly to: string;
  readonly subject: string;
  readonly words: string;
  readonly file: {
    readonly name: string;
    readonly contentType: string;
    /** SHA-256 of the bytes the person read. */
    readonly digest: string;
    readonly bytes: Uint8Array;
  };
}
export type MailAnswer =
  /** The service took it: it is gone. */
  | { readonly outcome: 'sent'; readonly reference?: string }
  /** It surely did not go. `reason` is a key of EMAIL_REASONS. */
  | {
      readonly outcome: 'notSent';
      readonly reason: 'noMailService' | 'refusedByService';
      readonly reference?: string;
    };
/** MAIL-1: the company's own mailbox, as a person reads it before the yes. */
export interface SendingMailbox {
  readonly connectionId: string;
  readonly revision: number;
  readonly address: string;
  readonly name: string | null;
  /** Under the words of every email. */
  readonly signature: string | null;
  readonly answersTo: string | null;
  /** Why it takes nothing just now. */
  readonly paused: string | null;
  readonly dayLimit: number;
  readonly leftToday: number;
}
/** How a company sends: from its mailbox, or not at all. */
export interface CompanySender {
  readonly id: string;
  readonly nothingLeaves: string | null;
  readonly mailbox: SendingMailbox | null;
}
export interface MailSender {
  readonly id: string;
  /** Said before the yes; null: it really sends. */
  readonly nothingLeaves: string | null;
  /** Called once per message. If it throws, whether it went is unknown. */
  send(email: OutgoingEmail, signal: AbortSignal): Promise<MailAnswer>;
}

/** Keeps what would have gone (the outbox has it) and says it did not go. */
export const NO_MAIL_SERVICE: MailSender = Object.freeze({
  id: 'noMailService',
  nothingLeaves:
    'Nothing will leave: no mail service is set up. The email is kept here as it would have gone.',
  send(email: OutgoingEmail): Promise<MailAnswer> {
    if (
      createHash('sha256').update(email.file.bytes).digest('hex') !==
      email.file.digest
    )
      return Promise.reject(new Error('the file is not the one approved'));
    return Promise.resolve({
      outcome: 'notSent',
      reason: 'noMailService',
      reference: createHash('sha256')
        .update(
          JSON.stringify([
            email.to,
            email.subject,
            email.words,
            email.file.name,
            email.file.digest,
          ]),
        )
        .digest('hex'),
    });
  },
});

/** MAIL-1: a mailbox is connected, and real sending is still closed. */
export const MAIL_IS_CLOSED = `Nothing will leave: sending real email is not open yet. ${MAIL_NOT_RUNNING} The email is kept here as it would have gone.`;
