/**
 * SEND-MAIL-1 and MARK-SENT-1: what a person reads about a document that was
 * sent, or is about to be, the same on its page and in every review of an email.
 */
import {
  DOCUMENT_EMAIL_REFUSALS,
  EMAIL_OUTCOMES,
  EMAIL_REASONS,
  type DocumentEmailRecord,
} from '../../canonical-model/src/document-email.js';
import {
  DOCUMENT_SEND_WAYS,
  type DocumentSend,
} from '../../canonical-model/src/document-send.js';
import type { CompanySender } from './mail-sender.js';
import { DATE_NOT_SHOWN as NOT_SHOWN } from './step-actions.js';

export const standingSend = (sends: readonly DocumentSend[]) =>
  sends.find((send) => send.withdrawn === null) ?? null;
export const howSent = (send: DocumentSend) =>
  send.way === 'byHand'
    ? 'by hand'
    : send.way === 'other'
      ? 'another way'
      : `by ${DOCUMENT_SEND_WAYS[send.way].toLowerCase()}`;
/** To whom, or that this person may not see it. */
export const sentTo = (send: DocumentSend) =>
  send.sentTo === null ? `(${NOT_SHOWN})` : send.sentTo;

/** ROLE-SEND-1: in place of an address that is not shown to this person. */
export const ADDRESS_NOT_SHOWN =
  'the email address on the customer’s record, which is not shown to you';

/** What the person has to know before the yes, on both pages. */
export function emailNotices(input: {
  readonly emails: readonly DocumentEmailRecord[];
  readonly standing: DocumentSend | null;
  readonly sender: Pick<CompanySender, 'nothingLeaves' | 'mailbox'>;
}): readonly string[] {
  const { emails, standing } = input;
  const { mailbox } = input.sender;
  const sent = emails.find(({ outcome }) => outcome === 'sent');
  return [
    ...(input.sender.nothingLeaves ? [input.sender.nothingLeaves] : []),
    ...(mailbox?.paused
      ? [
          DOCUMENT_EMAIL_REFUSALS[
            mailbox.paused === 'needsTest'
              ? 'openItem.emailSenderNotSeen'
              : 'openItem.emailMailboxPaused'
          ]!,
        ]
      : mailbox && mailbox.leftToday <= 0
        ? [DOCUMENT_EMAIL_REFUSALS['openItem.emailDayLimit']!]
        : []),
    ...(emails.some(({ outcome }) => outcome === 'unknown')
      ? [
          'An earlier email of this document may have gone. Check that first, or the customer may get it twice.',
        ]
      : []),
    ...(emails.some(({ outcome }) => outcome === 'signature')
      ? [
          'An earlier email of this document waits for a passkey. Your yes replaces it: then only yours can be signed.',
        ]
      : []),
    ...(sent && !standing
      ? [
          `This document already went by email, approved on ${sent.approvedOn}${sent.said?.to ? `, to ${sent.said.to}` : ''}.`,
        ]
      : []),
    ...(standing
      ? [
          `This document is already recorded as sent on ${standing.sentOn}, ${howSent(standing)}, to ${sentTo(standing)}.`,
        ]
      : []),
  ];
}
/** Where the address comes from, as the person reads it. */
export const addressSource = (
  field: string | null,
  customer: string,
  /** It was filled in on the button that was pressed. */
  byButton = false,
  /** A program stated it, and the person left it as it was. */
  stated = false,
): string =>
  field
    ? `From “${field}” of ${customer}.`
    : stated
      ? `Stated by the program, not the address of ${customer}.`
      : byButton
        ? `Filled in on this button, not the address of ${customer}.`
        : `Typed by you, not the address of ${customer}.`;

/** MAIL-1: from where it goes, as facts under the words of the person. */
export function mailboxFacts(
  mailbox: CompanySender['mailbox'],
): readonly { readonly label: string; readonly value: string }[] {
  if (!mailbox) return [];
  const { address, name, signature, answersTo, dayLimit, leftToday } = mailbox;
  return [
    { label: 'From', value: name ? `${name} <${address}>` : address },
    ...(signature ? [{ label: 'Under the words', value: signature }] : []),
    ...(answersTo ? [{ label: 'Answers go to', value: answersTo }] : []),
    {
      label: 'Left today',
      value: `${String(leftToday)} of ${String(dayLimit)} emails, this one with them`,
    },
  ];
}
/** The mailbox as the yes names it. */
export const mailboxRead = (mailbox: CompanySender['mailbox']) =>
  mailbox && {
    mailbox: {
      connectionId: mailbox.connectionId,
      revision: mailbox.revision,
    },
  };

/** What became of an email, in one or two sentences. */
export function emailOutcome({
  outcome,
  reason,
  tried,
  settled,
}: Pick<
  DocumentEmailRecord,
  'outcome' | 'reason' | 'tried' | 'settled'
>): string {
  // MAIL-1: a person's word stays beside what the service said after it.
  if (settled) {
    const said = `${settled.by ?? 'Somebody'} looked and said that it ${settled.went ? 'went' : 'did not go'}.`;
    return reason === 'aPersonSaid'
      ? `${EMAIL_OUTCOMES[outcome]}. ${said}`
      : `${emailOutcome({ outcome, reason })}${reason && outcome === 'notSent' ? '' : '.'} The mail service said so after ${said}`;
  }
  const why = reason ? (EMAIL_REASONS[reason] ?? '') : '';
  if (reason === 'triedForADay' && tried)
    return `${why} The last time: ${EMAIL_REASONS[tried] ?? tried}`;
  return outcome === 'sent' || outcome === 'waiting' || !reason
    ? EMAIL_OUTCOMES[outcome]
    : outcome === 'notSent'
      ? why || EMAIL_OUTCOMES.notSent
      : `${EMAIL_OUTCOMES[outcome]}. ${why}`;
}

/** The last reminder of a document, where it surely sent nothing. */
export function lastReminder(
  emails: readonly DocumentEmailRecord[],
): string | null {
  const last = emails.find(({ reminder }) => reminder !== null);
  return last && ['stopped', 'notSent', 'lapsed'].includes(last.outcome)
    ? `The one approved on ${last.approvedOn} did not go. ${emailOutcome(last)}`
    : null;
}
