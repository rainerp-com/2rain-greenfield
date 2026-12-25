/**
 * SEND-MAIL-1: what hands an approved email over. There is one, a stand-in:
 * no mail service is set up, so nothing leaves the building. It opens no
 * connection and needs no key.
 *
 * What another one needs is written in docs/execution/packets/SEND-MAIL-1.md.
 * It has its own `id`: a message approved while this one was in place is never
 * handed to it.
 */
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
