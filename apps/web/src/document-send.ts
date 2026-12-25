/**
 * MARK-SENT-1: "Mark as sent" on the page of any document that can be issued,
 * and the "Sent" column and "Issued, not sent" filter of that type's list.
 * The application sends nothing itself: a person says what they did.
 */
import {
  DOCUMENT_SEND_WAYS,
  DocumentNotSentArguments,
  DocumentSentArguments,
  documentSendNamed,
  isDocumentSendWay,
  type DocumentSend,
  type ShownDocumentSend,
  type DocumentSendAction,
  type DocumentSendOperationBinding,
  type DocumentSending,
} from '../../../packages/canonical-model/src/document-send.js';
import type { SurfaceList } from '../../../packages/canonical-model/src/index.js';
import { documentSendOf } from '../../../packages/runtime/src/document-send-operations.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { DeclaredListState } from './list-declaration.js';
import { escapeHtml } from './html.js';
import { NAME_NOT_SHOWN } from './withheld-names.js';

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

export const standingSend = (sends: readonly DocumentSend[]) =>
  sends.find((send) => send.withdrawn === null) ?? null;
export const howSent = (send: DocumentSend) =>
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

/** Shadows no declared column: those carry a namespaced identity. */
const SENT_COLUMN = 'sent' as SurfaceList['columns'][number]['columnId'];

/** What the list knows about sending; null: this type is not one we send. */
export interface ListSending {
  /** Per record; null: it could not be read, and every row says so. */
  readonly texts: Readonly<Record<string, string | null>> | null;
  /** Issued documents of the company not marked as sent; null: not counted. */
  readonly notSent: number | null;
  readonly active: boolean;
  /** SEND-MAIL-1: where the reminders are, on a type that has them. */
  readonly reminders?: {
    readonly href: string;
    /** Of those this person may read; null: it could not be read. */
    readonly due: boolean | null;
  };
  /** The document's state field: the column follows it, where it is shown. */
  readonly after: string;
}

export function sentTexts(
  binding: DocumentSendOperationBinding,
  records: readonly SemanticRecordDto[],
  sendings: ReadonlyMap<string, DocumentSending>,
): Record<string, string | null> {
  return Object.fromEntries(
    records.map((record) => {
      const state = sendingState(binding, record);
      const sending = sendings.get(record.recordId) ?? NO_SENDING;
      const now = standingSend(sending.sends);
      return [
        record.recordId,
        now
          ? `${now.sentOn}, ${howSent(now)}${state === 'void' ? '; voided after' : ''}`
          : state === 'issued'
            ? sending.carriedIn
              ? CARRIED_IN_SENDING
              : 'Not sent yet'
            : null,
      ];
    }),
  );
}

/** The list with its "Sent" column beside the status, in every saved layout. */
export function withSentColumn(
  list: SurfaceList,
  records: readonly SemanticRecordDto[],
  sending: ListSending | undefined,
): {
  readonly list: SurfaceList;
  readonly records: readonly SemanticRecordDto[];
} {
  if (!sending) return { list, records };
  const status = list.columns.find((column) => column.field === sending.after);
  const order =
    status?.orderKey ??
    Math.max(...list.columns.map((column) => column.orderKey));
  const beside = (ids: readonly (typeof SENT_COLUMN)[]) => {
    const at = status ? ids.indexOf(status.columnId) + 1 : 0;
    return at
      ? [...ids.slice(0, at), SENT_COLUMN, ...ids.slice(at)]
      : [...ids, SENT_COLUMN];
  };
  return {
    list: {
      ...list,
      columns: [
        ...list.columns,
        {
          columnId: SENT_COLUMN,
          field: SENT_COLUMN,
          label: 'Sent',
          orderKey: order + 0.5,
          priority: list.columns.length + 1,
          sortable: false,
        } as SurfaceList['columns'][number],
      ],
      views: list.views.map((view) =>
        view.layout
          ? {
              ...view,
              layout: {
                ...view.layout,
                columns: beside(view.layout.columns),
              },
            }
          : view,
      ),
    },
    records: records.map((record) => {
      const text = sending.texts
        ? sending.texts[record.recordId]
        : 'Cannot be shown now';
      return text
        ? {
            ...record,
            // Not a field of the record: a cell of this page only.
            displayValues: { ...record.displayValues, [SENT_COLUMN]: text },
            values: { ...record.values, [SENT_COLUMN]: text },
          }
        : record;
    }),
  };
}

/** The state of the filter: every issued document not sent, nothing else. */
export const NOT_SENT_STATE: Partial<DeclaredListState> = Object.freeze({
  filterValues: Object.freeze({}),
  includeArchived: false,
  page: 1,
  referenceScope: undefined,
  search: '',
  sending: 'notSent',
  viewId: 'all',
});

export function renderSendingFilter(
  sending: ListSending | undefined,
  href: (change: Partial<DeclaredListState>) => string,
): string {
  if (!sending) return '';
  const reminders = sending.reminders
    ? `<p><a class="secondary-action" data-reminders href="${escapeHtml(sending.reminders.href)}">Reminders to send${sending.reminders.due === null ? '' : sending.reminders.due ? ': some are due' : ': none today'}</a></p>`
    : '';
  if (sending.active)
    return `<p data-list-sending="notSent"><strong>Issued, not sent${sending.notSent === null ? '' : ` (${String(sending.notSent)})`}</strong> <a href="${escapeHtml(href({ page: 1, sending: undefined }))}">Show all</a></p>`;
  return `<p data-list-sending="all"><a class="secondary-action" href="${escapeHtml(href(NOT_SENT_STATE))}">Issued, not sent${sending.notSent === null ? '' : ` (${String(sending.notSent)})`}</a></p>${reminders}`;
}
