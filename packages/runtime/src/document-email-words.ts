/**
 * SEND-MAIL-1 and MARK-SENT-1: what a person reads about a document that was
 * sent, or is about to be, the same on its page and in every review of an email.
 */
import {
  EMAIL_OUTCOMES,
  EMAIL_REASONS,
  type DocumentEmailRecord,
} from '../../canonical-model/src/document-email.js';
import {
  DOCUMENT_SEND_WAYS,
  type DocumentSend,
} from '../../canonical-model/src/document-send.js';
import type { MailSender } from './mail-sender.js';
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
  readonly sender: Pick<MailSender, 'nothingLeaves'>;
}): readonly string[] {
  const { emails, standing } = input;
  const sent = emails.find(({ outcome }) => outcome === 'sent');
  return [
    ...(input.sender.nothingLeaves ? [input.sender.nothingLeaves] : []),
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

/** What became of an email, in one or two sentences. */
export const emailOutcome = ({
  outcome,
  reason,
}: Pick<DocumentEmailRecord, 'outcome' | 'reason'>): string =>
  outcome === 'sent' || outcome === 'waiting' || !reason
    ? EMAIL_OUTCOMES[outcome]
    : outcome === 'notSent'
      ? (EMAIL_REASONS[reason] ?? EMAIL_OUTCOMES.notSent)
      : `${EMAIL_OUTCOMES[outcome]}. ${EMAIL_REASONS[reason] ?? ''}`;

/** The last reminder of a document, where it surely sent nothing. */
export function lastReminder(
  emails: readonly DocumentEmailRecord[],
): string | null {
  const last = emails.find(({ reminder }) => reminder !== null);
  return last && ['stopped', 'notSent', 'lapsed'].includes(last.outcome)
    ? `The one approved on ${last.approvedOn} did not go. ${emailOutcome(last)}`
    : null;
}
