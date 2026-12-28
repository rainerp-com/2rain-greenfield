/**
 * MARK-SENT-1: "Mark as sent" on the page of any document that can be issued.
 * The application sends nothing itself: a person says what they did.
 */
import {
  DOCUMENT_SEND_WAYS,
  DocumentNotSentArguments,
  DocumentSentArguments,
  documentSendNamed,
  isDocumentSendWay,
  type ShownDocumentSend,
  type DocumentSendAction,
  type DocumentSendOperationBinding,
  type DocumentSending,
} from '../../../packages/canonical-model/src/document-send.js';
import { documentSendOf } from '../../../packages/runtime/src/document-send-operations.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  howSent,
  sentTo,
  standingSend,
} from '../../../packages/runtime/src/document-email-words.js';

export { howSent, sentTo, standingSend };

/** What was recorded for documents the page has already read. */
export type DocumentSendGateway = (
  view: RequestRuntimeView,
  entityId: string,
  companies: readonly string[],
  recordIds: readonly string[],
) => Promise<ReadonlyMap<string, DocumentSending>>;

/** Nothing recorded, and issued here. */
export const NO_SENDING: DocumentSending = Object.freeze({
  sends: Object.freeze([]),
  carriedIn: false,
});
/** Said of a document taken over at cut-over that nobody marked here. */
export const CARRIED_IN_SENDING =
  'Taken over from your old system; sending is not recorded here';

/** One of the two operations of this record type, or null. */
export const sendOperation = (
  view: RequestRuntimeView,
  entityId: string,
  action: DocumentSendAction = 'sent',
) =>
  documentSendOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    entityId,
    action,
  );

export const recordedBy = (name: string | null) =>
  name || 'a person without a staff name';
/** The send a person takes back, as they read it before confirming. */
export const takenBackWords = (send: ShownDocumentSend) =>
  `Sent ${howSent(send)} on ${send.sentOn} to ${send.sentTo}, recorded by ${recordedBy(send.recordedBy)}`;

export type SendingState = 'draft' | 'issued' | 'void' | 'unknown';
export function sendingState(
  binding: DocumentSendOperationBinding,
  record: Pick<SemanticRecordDto, 'values'>,
): SendingState {
  const state = record.values[binding.stateFieldId];
  if (typeof state !== 'string') return 'unknown';
  if (state === binding.states.draft) return 'draft';
  if (state === binding.states.void) return 'void';
  return binding.states.issued.includes(state) ? 'issued' : 'unknown';
}

/** The record's own date, where its page shows one. */
export function documentDay(
  binding: DocumentSendOperationBinding,
  record: Pick<SemanticRecordDto, 'values'>,
): string | null {
  const value =
    binding.documentDateFieldId && record.values[binding.documentDateFieldId];
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/u.test(value)
    ? value.slice(0, 10)
    : null;
}

/** A posted form: which operation and its exact input. */
export interface SendForm {
  readonly action: DocumentSendAction;
  readonly confirm: boolean;
  readonly expectedRevision: number;
  /** An undo's first form names the send only by its number (`takeBack`). */
  readonly arguments: Readonly<Record<string, string | number>>;
}
/** The undo of exactly this send, for review; null: it no longer stands. */
export function takeBack(
  form: SendForm,
  standing: ShownDocumentSend,
): SendForm | null {
  return form.arguments.sendNo === standing.sendNo
    ? {
        ...form,
        arguments: { ...form.arguments, ...documentSendNamed(standing) },
      }
    : null;
}
export function readSendForm(
  submission: Readonly<Record<string, string>>,
): SendForm | null {
  const action = submission.sendKind;
  const confirm = submission.sendAction === 'confirm';
  const revision = submission.expectedRevision ?? '';
  if (
    (action !== 'sent' && action !== 'notSent') ||
    (!confirm && submission.sendAction !== 'review') ||
    !/^[1-9]\d{0,14}$/u.test(revision)
  )
    return null;
  const said = ['sentOn', 'way', 'sentTo'];
  const names =
    action === 'sent'
      ? said
      : ['reason', 'sendNo', ...(confirm ? [...said, 'recordedBy'] : [])];
  const allowed = [
    'sendAction',
    'sendKind',
    'expectedRevision',
    ...names,
    ...(confirm ? ['confirmationGrant'] : []),
  ];
  if (Object.keys(submission).some((key) => !allowed.includes(key)))
    return null;
  if (action === 'notSent' && !/^[1-9]\d{0,6}$/u.test(submission.sendNo ?? ''))
    return null;
  const parsed = (
    action === 'sent'
      ? DocumentSentArguments
      : confirm
        ? DocumentNotSentArguments
        : DocumentNotSentArguments.pick({ reason: true, sendNo: true })
  ).safeParse(
    Object.fromEntries(
      names.map((name) => [
        name,
        name === 'sendNo' ? Number(submission[name]) : submission[name],
      ]),
    ),
  );
  if (!parsed.success) return null;
  return {
    action,
    confirm,
    expectedRevision: Number(revision),
    arguments: parsed.data,
  };
}

/** What the person reads before confirming. */
export function sendReview(
  form: SendForm,
  standing: ShownDocumentSend | null,
): { readonly columns: readonly string[]; readonly row: readonly string[] } {
  const { sentOn, way, sentTo, reason } = form.arguments;
  return form.action === 'sent'
    ? {
        columns: ['Sent on', 'How', 'To'],
        row: [
          String(sentOn),
          isDocumentSendWay(way) ? DOCUMENT_SEND_WAYS[way] : '',
          String(sentTo),
        ],
      }
    : {
        columns: ['Take back', 'Why it was not sent'],
        row: [standing ? takenBackWords(standing) : '', String(reason)],
      };
}
