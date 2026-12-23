/**
 * SEND-MAIL-1: "Send by email" on the page of a document. One press makes the
 * PDF as the document stands and shows the email; the next page shows it
 * exactly as it will go, and only the yes there puts it in the outbox.
 */
import {
  DocumentEmailArguments,
  type DocumentEmailBinding,
  type DocumentEmailRecord,
} from '../../../packages/canonical-model/src/document-email.js';
import type { DocumentSend } from '../../../packages/canonical-model/src/document-send.js';
import type { MailSender } from '../../../packages/runtime/src/mail-sender.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { howSent, sentTo } from './document-send.js';

export interface DocumentEmailGateway {
  /** The emails of documents the page has already read, newest first. */
  readonly read: (
    view: RequestRuntimeView,
    email: Pick<DocumentEmailBinding, 'entityId' | 'counterpartyEntityId'>,
    companies: readonly string[],
    recordIds: readonly string[],
  ) => Promise<ReadonlyMap<string, readonly DocumentEmailRecord[]>>;
  /** The unpaid documents of a company that are due for a reminder. */
  readonly reminders?: (
    view: RequestRuntimeView,
    email: Pick<DocumentEmailBinding, 'operationId'>,
    company: string,
    most: number,
  ) => Promise<{
    readonly due: readonly {
      readonly recordId: string;
      readonly days: number;
      readonly late: number;
    }[];
    readonly total: number;
  }>;
  readonly sender: Pick<MailSender, 'id' | 'nothingLeaves'>;
}

/** An email being written, with the file the person reads. */
export interface EmailDraft {
  readonly expectedRevision: number;
  readonly to: string;
  readonly subject: string;
  readonly words: string;
  readonly linkId: string;
  readonly versionId: string;
  readonly digest: string;
  readonly earlier: number;
  readonly standingSend: number;
  readonly reminder: DocumentEmailArguments['reminder'];
}
export type EmailForm =
  | {
      readonly action: 'prepare';
      readonly expectedRevision: number;
      /** Which reminder it is, in days after it was due. */
      readonly remind: number | null;
    }
  | { readonly action: 'edit' | 'review'; readonly draft: EmailDraft }
  | {
      readonly action: 'confirm';
      readonly expectedRevision: number;
      readonly arguments: DocumentEmailArguments;
      readonly grant: string;
    };

const WHOLE = /^\d{1,7}$/u;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
/** A posted form, or null: it is not one of ours. */
export function readEmailForm(
  submission: Readonly<Record<string, string>>,
): EmailForm | null {
  const { emailAction: action, expectedRevision = '' } = submission;
  if (!/^[1-9]\d{0,14}$/u.test(expectedRevision)) return null;
  const revision = Number(expectedRevision);
  const only = (...names: string[]) =>
    Object.keys(submission).every((key) =>
      [
        'emailAction',
        'expectedRevision',
        'statement',
        'remind',
        ...names,
      ].includes(key),
    );
  if (
    submission.remind !== undefined &&
    !/^[1-9]\d{0,2}$/u.test(submission.remind)
  )
    return null;
  const remind = submission.remind ? Number(submission.remind) : null;
  if (action === 'prepare')
    return only() ? { action, expectedRevision: revision, remind } : null;
  const reminder =
    remind === null ? null : { days: remind, owed: submission.owed ?? '' };
  const fields = [
    'to',
    'subject',
    'words',
    'versionId',
    'digest',
    'earlier',
    'standingSend',
    ...(reminder ? ['owed'] : []),
  ];
  const { to, subject, versionId, digest, earlier, standingSend } = submission;
  // A browser sends the line breaks of a text box as CRLF.
  const words = submission.words?.replaceAll('\r\n', '\n');
  if (
    to === undefined ||
    subject === undefined ||
    words === undefined ||
    !WHOLE.test(earlier ?? '') ||
    !WHOLE.test(standingSend ?? '')
  )
    return null;
  if (action === 'confirm') {
    if (!only(...fields, 'toFieldId', 'sender', 'confirmationGrant'))
      return null;
    const said = DocumentEmailArguments.safeParse({
      to,
      toFieldId: submission.toFieldId || null,
      subject,
      words,
      versionId,
      digest,
      earlier: Number(earlier),
      standingSend: Number(standingSend),
      reminder,
      sender: submission.sender,
    });
    return said.success
      ? {
          action,
          expectedRevision: revision,
          arguments: said.data,
          grant: submission.confirmationGrant ?? '',
        }
      : null;
  }
  const { linkId } = submission;
  if (
    (action !== 'review' && action !== 'edit') ||
    !only(...fields, 'linkId') ||
    !UUID.test(linkId ?? '') ||
    !UUID.test(versionId ?? '') ||
    !/^[0-9a-f]{64}$/u.test(digest ?? '')
  )
    return null;
  return {
    action,
    draft: {
      expectedRevision: revision,
      to: to.trim(),
      subject: subject.trim(),
      words,
      linkId: linkId!,
      versionId: versionId!,
      digest: digest!,
      earlier: Number(earlier),
      standingSend: Number(standingSend),
      reminder,
    },
  };
}

export const reminderValues = (reminder: EmailDraft['reminder']) =>
  reminder ? { remind: reminder.days, owed: reminder.owed } : {};
export const draftValues = (draft: EmailDraft) => ({
  expectedRevision: draft.expectedRevision,
  linkId: draft.linkId,
  versionId: draft.versionId,
  digest: draft.digest,
  earlier: draft.earlier,
  standingSend: draft.standingSend,
  ...reminderValues(draft.reminder),
});

/** What the person has to know before the yes, on both pages. */
export function emailNotices(input: {
  readonly emails: readonly DocumentEmailRecord[];
  readonly standing: DocumentSend | null;
  readonly sender: Pick<MailSender, 'nothingLeaves'>;
}): readonly string[] {
  const { emails, standing } = input;
  return [
    ...(input.sender.nothingLeaves ? [input.sender.nothingLeaves] : []),
    ...(emails.some(({ outcome }) => outcome === 'unknown')
      ? [
          'An earlier email of this document may have gone. Check that first, or the customer may get it twice.',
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
): string =>
  field
    ? `From “${field}” of ${customer}.`
    : `Typed by you, not the address of ${customer}.`;

/** One document on the list of reminders. */
export interface ReminderRow {
  readonly name: string;
  /** Null: not for this person. */
  readonly customer: string | null;
  readonly owed: string;
  readonly due: string;
  readonly late: number;
  readonly days: number;
  readonly path: string;
  readonly revision: number;
  /** Why nothing can be filled in as its address; null: there is one. */
  readonly noAddress: string | null;
}

export const remindersHref = (
  surface: string,
  scope: string,
  company: string,
) =>
  `/?${new URLSearchParams({ surface, [scope]: company, emailReminders: 'due' }).toString()}`;
