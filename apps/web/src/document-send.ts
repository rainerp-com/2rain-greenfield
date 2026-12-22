/**
 * MARK-SENT-1: "Mark as sent" on the page of any document that can be issued,
 * and the "Sent" column and "Issued, not sent" filter of that type's list.
 * The application sends nothing itself: a person says what they did.
 */
import {
  DOCUMENT_SEND_WAYS,
  DocumentNotSentArguments,
  DocumentSentArguments,
  isDocumentSendWay,
  type DocumentSend,
  type DocumentSendAction,
  type DocumentSendOperationBinding,
} from '../../../packages/canonical-model/src/document-send.js';
import type { SurfaceList } from '../../../packages/canonical-model/src/index.js';
import { documentSendOf } from '../../../packages/runtime/src/document-send-operations.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { DeclaredListState } from './list-declaration.js';
import { escapeHtml } from './html.js';

/** What was recorded for documents the page has already read. */
export type DocumentSendGateway = (
  view: RequestRuntimeView,
  entityId: string,
  companies: readonly string[],
  recordIds: readonly string[],
) => Promise<ReadonlyMap<string, readonly DocumentSend[]>>;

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
  name ?? 'somebody no longer listed';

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

/** A posted form: which operation, its exact input, and what review says. */
export function readSendForm(submission: Readonly<Record<string, string>>): {
  readonly action: DocumentSendAction;
  readonly confirm: boolean;
  readonly expectedRevision: number;
  readonly arguments: Readonly<Record<string, string>>;
  readonly columns: readonly string[];
  readonly row: readonly string[];
} | null {
  const action = submission.sendKind;
  const confirm = submission.sendAction === 'confirm';
  const revision = submission.expectedRevision ?? '';
  if (
    (action !== 'sent' && action !== 'notSent') ||
    (!confirm && submission.sendAction !== 'review') ||
    !/^[1-9]\d{0,14}$/u.test(revision)
  )
    return null;
  const names =
    action === 'sent' ? (['sentOn', 'way', 'sentTo'] as const) : ['reason'];
  const allowed = [
    'sendAction',
    'sendKind',
    'expectedRevision',
    ...names,
    ...(confirm ? ['confirmationGrant'] : []),
  ];
  if (Object.keys(submission).some((key) => !allowed.includes(key)))
    return null;
  const parsed = (
    action === 'sent' ? DocumentSentArguments : DocumentNotSentArguments
  ).safeParse(
    Object.fromEntries(names.map((name) => [name, submission[name]])),
  );
  if (!parsed.success) return null;
  const values = parsed.data as Readonly<Record<string, string>>;
  return {
    action,
    confirm,
    expectedRevision: Number(revision),
    arguments: values,
    ...(action === 'sent'
      ? {
          columns: ['Sent on', 'How', 'To'],
          row: [
            values.sentOn!,
            isDocumentSendWay(values.way) ? DOCUMENT_SEND_WAYS[values.way] : '',
            values.sentTo!,
          ],
        }
      : { columns: ['Why it was not sent'], row: [values.reason!] }),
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
  /** The document's state field: the column follows it, where it is shown. */
  readonly after: string;
}

export function sentTexts(
  binding: DocumentSendOperationBinding,
  records: readonly SemanticRecordDto[],
  sends: ReadonlyMap<string, readonly DocumentSend[]>,
): Record<string, string | null> {
  return Object.fromEntries(
    records.map((record) => {
      const state = sendingState(binding, record);
      const now = standingSend(sends.get(record.recordId) ?? []);
      return [
        record.recordId,
        now
          ? `${now.sentOn}, ${howSent(now)}${state === 'void' ? '; voided after' : ''}`
          : state === 'issued'
            ? 'Not sent yet'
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
  if (sending.active)
    return `<p data-list-sending="notSent"><strong>Issued, not sent${sending.notSent === null ? '' : ` (${String(sending.notSent)})`}</strong> <a href="${escapeHtml(href({ page: 1, sending: undefined }))}">Show all</a></p>`;
  return `<p data-list-sending="all"><a class="secondary-action" href="${escapeHtml(href(NOT_SENT_STATE))}">Issued, not sent${sending.notSent === null ? '' : ` (${String(sending.notSent)})`}</a></p>`;
}
