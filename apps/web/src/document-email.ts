/**
 * SEND-MAIL-1: "Send by email" on the page of a document. One press makes the
 * PDF as the document stands and shows the email; the next page shows it
 * exactly as it will go, and only the yes there puts it in the outbox.
 */
import {
  DOCUMENT_EMAIL_LABEL,
  DocumentEmailArguments,
  EMAIL_ADDRESS_MAXIMUM,
  EMAIL_OUTCOMES,
  EMAIL_REASONS,
  EMAIL_SUBJECT_MAXIMUM,
  EMAIL_WORDS_MAXIMUM,
  type DocumentEmailBinding,
  type DocumentEmailRecord,
} from '../../../packages/canonical-model/src/document-email.js';
import type { DocumentSend } from '../../../packages/canonical-model/src/document-send.js';
import type { MailSender } from '../../../packages/runtime/src/mail-sender.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { howSent, recordedBy, sentTo } from './document-send.js';
import { escapeHtml } from './html.js';
import { NAME_NOT_SHOWN } from './withheld-names.js';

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

const hidden = (values: Readonly<Record<string, string | number>>) =>
  Object.entries(values)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}">`,
    )
    .join('');
const reminderValues = (reminder: EmailDraft['reminder']) =>
  reminder ? { remind: reminder.days, owed: reminder.owed } : {};
const draftValues = (draft: EmailDraft) => ({
  expectedRevision: draft.expectedRevision,
  linkId: draft.linkId,
  versionId: draft.versionId,
  digest: draft.digest,
  earlier: draft.earlier,
  standingSend: draft.standingSend,
  ...reminderValues(draft.reminder),
});

/** One email of the history: who, when, to whom, what, and what became of it. */
function emailLine(email: DocumentEmailRecord): string {
  const outcome =
    email.outcome === 'sent' || email.outcome === 'waiting' || !email.reason
      ? EMAIL_OUTCOMES[email.outcome]
      : email.outcome === 'notSent'
        ? (EMAIL_REASONS[email.reason] ?? EMAIL_OUTCOMES.notSent)
        : `${EMAIL_OUTCOMES[email.outcome]}. ${EMAIL_REASONS[email.reason] ?? ''}`;
  const who = `${email.reminder === null ? '' : `Reminder, ${String(email.reminder)} days after it was due. `}Approved by ${recordedBy(email.approvedBy)} on ${email.approvedOn}, to ${email.said ? email.said.to : `(${NAME_NOT_SHOWN})`}, with ${email.fileName}.`;
  return `<li data-email-outcome="${escapeHtml(email.outcome)}"><strong>${escapeHtml(outcome)}</strong> ${escapeHtml(who)}${email.said ? `<details><summary>${escapeHtml(email.said.subject)}</summary><p style="white-space:pre-wrap">${escapeHtml(email.said.words)}</p></details>` : ''}</li>`;
}

/** "Email" on the document's page. */
export function renderEmailPanel(input: {
  /** Null: they could not be read. */
  readonly emails: readonly DocumentEmailRecord[] | null;
  /** A statement's edition: which one, on a page that shows several. */
  readonly statement?: { readonly id: string; readonly label: string };
  /** It is in a stage it may be sent in. */
  readonly sendable: boolean;
  readonly may: boolean;
  readonly path: string;
  readonly revision: number;
  readonly sender: Pick<MailSender, 'nothingLeaves'>;
}): string {
  const { emails } = input;
  if (!input.sendable && !emails?.length) return '';
  const unsigned = emails?.some(({ outcome }) => outcome === 'signature');
  const waiting = emails?.some(
    ({ outcome }) => outcome === 'waiting' || outcome === 'handing',
  );
  const offer = !input.sendable
    ? ''
    : emails === null
      ? '<p>Whether this document was sent by email cannot be shown now. Try again.</p>'
      : !input.may
        ? '<p>Only somebody who may issue this document can send it.</p>'
        : waiting
          ? '<p>The last email is still on its way. You can send another when it is known what became of it.</p>'
          : `<form method="post" action="${escapeHtml(input.path)}">${hidden({ emailAction: 'prepare', expectedRevision: input.revision, ...(input.statement && { statement: input.statement.id }) })}<button type="submit">${DOCUMENT_EMAIL_LABEL}</button></form><p>You read the address, the words and the PDF first. ${escapeHtml(input.sender.nothingLeaves ?? 'It goes only after your yes.')}</p>`;
  const sign = unsigned
    ? '<p data-email-signature><strong>Your yes is recorded, and nothing has gone yet.</strong> Open Decisions, choose “Send a document by email” and sign it with your passkey within the hour.</p>'
    : '';
  return `<section class="panel" aria-label="Email" data-document-email><h2>Email${input.statement ? ` · ${escapeHtml(input.statement.label)}` : ''}</h2>${sign}${offer}${emails?.length ? `<ul>${emails.map(emailLine).join('')}</ul>` : ''}</section>`;
}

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
const noticeHtml = (notices: readonly string[]) =>
  notices
    .map(
      (notice) => `<p role="note"><strong>${escapeHtml(notice)}</strong></p>`,
    )
    .join('');

/** Where the address comes from, as the person reads it. */
export const addressSource = (
  field: string | null,
  customer: string,
): string =>
  field
    ? `From “${field}” of ${customer}.`
    : `Typed by you, not the address of ${customer}.`;

export function renderEmailForm(input: {
  readonly statement: string | null;
  readonly draft: EmailDraft;
  readonly path: string;
  readonly fileHref: string;
  readonly fileName: string;
  readonly customer: string;
  /** What is known, or missing, about the customer's own address. */
  readonly address: string;
  readonly notices: readonly string[];
}): string {
  const { draft } = input;
  return `<h1>${DOCUMENT_EMAIL_LABEL}</h1>${noticeHtml(input.notices)}<p>To ${escapeHtml(input.customer)}. ${escapeHtml(input.address)}</p><form method="post" action="${escapeHtml(input.path)}">${hidden({ emailAction: 'review', ...draftValues(draft), ...(input.statement && { statement: input.statement }) })}<div class="form-fields"><label><span>Email address</span><input name="to" type="text" inputmode="email" maxlength="${String(EMAIL_ADDRESS_MAXIMUM)}" value="${escapeHtml(draft.to)}" autocomplete="off" required></label><label><span>Subject</span><input name="subject" maxlength="${String(EMAIL_SUBJECT_MAXIMUM)}" value="${escapeHtml(draft.subject)}" autocomplete="off" required></label><label><span>Words</span><textarea name="words" rows="10" maxlength="${String(EMAIL_WORDS_MAXIMUM)}" required>\n${escapeHtml(draft.words)}</textarea></label></div><p>Attached: <a href="${escapeHtml(input.fileHref)}" target="_blank" rel="noopener">${escapeHtml(input.fileName)}</a></p><button class="primary-action" type="submit">Review the email</button><a class="secondary-action" href="${escapeHtml(input.path)}">Back to record</a></form>`;
}

/** The email exactly as it will go, and the yes. */
export function renderEmailReview(input: {
  readonly statement: string | null;
  readonly draft: EmailDraft;
  readonly said: DocumentEmailArguments;
  readonly path: string;
  readonly fileHref: string;
  readonly fileName: string;
  readonly source: string;
  readonly notices: readonly string[];
  readonly grant: string;
}): string {
  const { draft, said } = input;
  const { toFieldId, reminder, ...rest } = said;
  const which = input.statement ? { statement: input.statement } : {};
  return `<h1>Send this email?</h1>${noticeHtml(input.notices)}<dl data-email-review><dt>To</dt><dd data-email-to>${escapeHtml(said.to)}</dd><dd>${escapeHtml(input.source)}</dd><dt>Subject</dt><dd data-email-subject>${escapeHtml(said.subject)}</dd><dt>Words</dt><dd data-email-words style="white-space:pre-wrap">${escapeHtml(said.words)}</dd><dt>Attached</dt><dd><a href="${escapeHtml(input.fileHref)}" target="_blank" rel="noopener">${escapeHtml(input.fileName)}</a></dd></dl><form method="post" action="${escapeHtml(input.path)}">${hidden({ emailAction: 'confirm', expectedRevision: draft.expectedRevision, ...rest, ...reminderValues(reminder), toFieldId: toFieldId ?? '', confirmationGrant: input.grant, ...which })}<button class="primary-action" type="submit">Yes, send it</button></form><form method="post" action="${escapeHtml(input.path)}">${hidden({ emailAction: 'edit', ...draftValues(draft), to: said.to, subject: said.subject, words: said.words, ...which })}<button type="submit">Change it</button></form><a class="secondary-action" href="${escapeHtml(input.path)}">Back to record</a>`;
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
}

export const remindersHref = (
  surface: string,
  scope: string,
  company: string,
) =>
  `/?${new URLSearchParams({ surface, [scope]: company, emailReminders: 'due' }).toString()}`;

/** The unpaid documents due for a reminder today; each is approved by itself. */
export function renderReminders(input: {
  readonly label: string;
  readonly rows: readonly ReminderRow[];
  readonly total: number;
  readonly back: string;
  readonly may: boolean;
  readonly sender: Pick<MailSender, 'nothingLeaves'>;
}): string {
  const h = escapeHtml;
  const days = (count: number) =>
    `${String(count)} ${count === 1 ? 'day' : 'days'}`;
  const rows = input.rows
    .map(
      (row) =>
        `<tr><td><a href="${h(row.path)}">${h(row.name)}</a></td><td>${h(row.customer ?? NAME_NOT_SHOWN)}</td><td>${h(row.owed)}</td><td>${h(row.due)}, ${h(days(row.late))} late</td><td>${h(days(row.days))} after it was due${row.noAddress ? `<br><strong data-no-address>${h(row.noAddress)}</strong>` : ''}</td><td>${input.may ? `<form method="post" action="${h(row.path)}">${hidden({ emailAction: 'prepare', expectedRevision: row.revision, remind: row.days })}<button type="submit">Read and approve</button></form>` : ''}</td></tr>`,
    )
    .join('');
  return `<h1>Reminders to send</h1><p>${h(input.label)} that are not fully paid. Nothing goes by itself: read each one and say yes to it.</p>${noticeHtml(input.sender.nothingLeaves ? [input.sender.nothingLeaves] : [])}${input.may ? '' : '<p>Only somebody who may issue this document can send a reminder.</p>'}${
    rows
      ? `<div style="overflow-x:auto"><table data-email-reminders><thead><tr><th>Document</th><th>Customer</th><th>Still to pay</th><th>Due</th><th>Reminder</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${input.total > input.rows.length ? `<p>The ${String(input.rows.length)} that are latest of ${String(input.total)}. The others follow when these are done.</p>` : ''}`
      : '<p data-no-reminders>No reminder is due today.</p>'
  }<a class="secondary-action" href="${h(input.back)}">Back to the list</a>`;
}
