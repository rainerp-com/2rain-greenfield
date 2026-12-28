/**
 * SEND-MAIL-1: "Send by email" on the page of a document. One press makes the
 * PDF as the document stands and shows the email; the next page shows it
 * exactly as it will go, and only the yes there puts it in the outbox.
 */
import {
  DocumentEmailArguments,
  DocumentPaperEmailArguments,
  type DocumentEmailBinding,
  type DocumentEmailRecord,
} from '../../../packages/canonical-model/src/document-email.js';
import type { MailSender } from '../../../packages/runtime/src/mail-sender.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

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
  readonly owed: DocumentEmailArguments['owed'];
  /** ROLE-SEND-1: the customer's record, where its address is not shown. */
  readonly customerRevision: number | null;
}
export type EmailForm =
  | {
      readonly action: 'prepare';
      readonly expectedRevision: number;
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
      ['emailAction', 'expectedRevision', 'statement', ...names].includes(key),
    );
  if (action === 'prepare')
    return only() ? { action, expectedRevision: revision } : null;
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
      reminder: null,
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
      owed,
      customerRevision,
    },
  };
}

export const draftValues = (draft: EmailDraft) => ({
  expectedRevision: draft.expectedRevision,
  linkId: draft.linkId,
  versionId: draft.versionId,
  digest: draft.digest,
  earlier: draft.earlier,
  earlierGone: draft.earlierGone,
  standingSend: draft.standingSend,
  ...(draft.owed !== null && { owed: draft.owed }),
  ...(draft.customerRevision !== null && {
    customerRevision: draft.customerRevision,
  }),
});
