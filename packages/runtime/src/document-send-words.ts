/**
 * MARK-SENT-1: how a recorded send is told, on a page, in a list and before a
 * yes, and what a record itself says about being sent.
 */
import {
  DOCUMENT_SEND_WAYS,
  type DocumentSend,
  type DocumentSendAction,
  type DocumentSendOperationBinding,
  type DocumentSending,
  type ShownDocumentSend,
} from '../../canonical-model/src/document-send.js';
import { documentSendOf } from './document-send-operations.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { parsePinnedOperationCatalog } from './semantic-operation-gateway.js';
import type { SemanticRecordDto } from './semantic-query-gateway.js';

/** What stands where a name may not be read. Never an ID, and never a dash: a
 * dash says there is none. */
export const NAME_NOT_SHOWN = 'not shown to you';

/** Nothing recorded, and issued here. */
export const NO_SENDING: DocumentSending = Object.freeze({
  sends: Object.freeze([]),
  carriedIn: false,
});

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

export const standingSend = (sends: readonly DocumentSend[]) =>
  sends.find((send) => send.withdrawn === null) ?? null;
export const howSent = (send: Pick<DocumentSend, 'way'>) =>
  send.way === 'byHand'
    ? 'by hand'
    : send.way === 'other'
      ? 'another way'
      : `by ${DOCUMENT_SEND_WAYS[send.way].toLowerCase()}`;
export const recordedBy = (name: string | null) =>
  name || 'a person without a staff name';
/** To whom, or that this person may not see it. */
export const sentTo = (send: DocumentSend) =>
  send.sentTo === null ? `(${NAME_NOT_SHOWN})` : send.sentTo;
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
