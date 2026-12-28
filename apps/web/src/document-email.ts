/**
 * SEND-MAIL-1: "Send by email" on the page of a document. One press makes the
 * PDF as the document stands and shows the email; the next page shows it
 * exactly as it will go, and only the yes there puts it in the outbox.
 */
import {
  DocumentEmailArguments,
  DocumentPaperEmailArguments,
  EMAIL_OUTCOMES,
  EMAIL_REASONS,
  type DocumentEmailBinding,
  type DocumentEmailRecord,
} from '../../../packages/canonical-model/src/document-email.js';
import type { DocumentSend } from '../../../packages/canonical-model/src/document-send.js';
import type { MailSender } from '../../../packages/runtime/src/mail-sender.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  howSent,
  sentTo,
} from '../../../packages/runtime/src/document-send-words.js';

/** ROLE-SEND-1: in place of an address that is not shown to this person. */
export const ADDRESS_NOT_SHOWN =
  'the email address on the customer’s record, which is not shown to you';

export interface DocumentEmailGateway {
  /** The emails of documents the page has already read, newest first. */
  readonly read: (
    view: RequestRuntimeView,
    email: Pick<
      DocumentEmailBinding,
      'entityId' | 'counterpartyEntityId' | 'addressFieldId'
    >,
    companies: readonly string[],
    recordIds: readonly string[],
  ) => Promise<ReadonlyMap<string, readonly DocumentEmailRecord[]>>;
  /** The unpaid documents of a company that are due for a reminder. */
  readonly reminders?: (
    view: RequestRuntimeView,
    email: Pick<DocumentEmailBinding, 'operationId'>,
    company: string,
    most: number,
  ) => Promise<
    readonly {
      readonly recordId: string;
      readonly days: number;
      readonly late: number;
    }[]
  >;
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
  readonly earlierGone: number;
  readonly standingSend: number;
  readonly reminder: DocumentEmailArguments['reminder'];
  readonly owed: DocumentEmailArguments['owed'];
  /** ROLE-SEND-1: the customer's record, where its address is not shown. */
  readonly customerRevision: number | null;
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
      readonly arguments: DocumentEmailArguments | DocumentPaperEmailArguments;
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
  const reminder = remind === null ? null : { days: remind };
  const owed = submission.owed || null;
  const fields = [
    'to',
    'subject',
    'words',
    'versionId',
    'digest',
    'earlier',
    'earlierGone',
    'standingSend',
    'owed',
    'customerRevision',
  ];
  const { to, subject, versionId, digest } = submission;
  const { earlier, earlierGone, standingSend } = submission;
  const customerRevision = submission.customerRevision
    ? Number(submission.customerRevision)
    : null;
  if (
    submission.customerRevision &&
    !/^[1-9]\d{0,14}$/u.test(submission.customerRevision)
  )
    return null;
  // A browser sends the line breaks of a text box as CRLF.
  const words = submission.words?.replaceAll('\r\n', '\n');
  if (
    to === undefined ||
    subject === undefined ||
    words === undefined ||
    !WHOLE.test(earlier ?? '') ||
    !WHOLE.test(earlierGone ?? '') ||
    !WHOLE.test(standingSend ?? '')
  )
    return null;
  if (action === 'confirm') {
    if (!only(...fields, 'toFieldId', 'sender', 'confirmationGrant'))
      return null;
    // ROLE-SEND-1: only the action of a role names the customer's record.
    const said = (
      submission.customerRevision === undefined
        ? DocumentEmailArguments
        : DocumentPaperEmailArguments
    ).safeParse({
      to: to || null,
      toFieldId: submission.toFieldId || null,
      subject,
      words,
      versionId,
      digest,
      earlier: Number(earlier),
      earlierGone: Number(earlierGone),
      standingSend: Number(standingSend),
      reminder,
      owed,
      sender: submission.sender,
      ...(submission.customerRevision !== undefined && { customerRevision }),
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
      earlierGone: Number(earlierGone),
      standingSend: Number(standingSend),
      reminder,
      owed,
      customerRevision,
    },
  };
}

export const reminderValues = ({
  reminder,
  owed,
}: Pick<EmailDraft, 'reminder' | 'owed'>) => ({
  ...(reminder && { remind: reminder.days }),
  ...(owed !== null && { owed }),
});
export const draftValues = (draft: EmailDraft) => ({
  expectedRevision: draft.expectedRevision,
  linkId: draft.linkId,
  versionId: draft.versionId,
  digest: draft.digest,
  earlier: draft.earlier,
  earlierGone: draft.earlierGone,
  standingSend: draft.standingSend,
  ...reminderValues(draft),
  ...(draft.customerRevision !== null && {
    customerRevision: draft.customerRevision,
  }),
});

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
): string =>
  field
    ? `From “${field}” of ${customer}.`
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
  /** What became of the last reminder, when it surely sent nothing. */
  readonly last: string | null;
}

export const remindersHref = (
  surface: string,
  scope: string,
  company: string,
) =>
  `/?${new URLSearchParams({ surface, [scope]: company, emailReminders: 'due' }).toString()}`;
