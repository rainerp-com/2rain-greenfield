/**
 * MARK-SENT-1: the "Sent" column and "Issued, not sent" filter of that type's list.
 * The application sends nothing itself: a person says what they did.
 */
import type {
  DocumentSendOperationBinding,
  DocumentSending,
} from '../../../packages/canonical-model/src/document-send.js';
import type { SurfaceList } from '../../../packages/canonical-model/src/index.js';
import {
  howSent,
  NO_SENDING,
  sendingState,
  standingSend,
} from '../../../packages/runtime/src/document-send-words.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { DeclaredListState } from './list-declaration.js';
import { escapeHtml } from './html.js';

/** What was recorded for documents the page has already read. */
export type DocumentSendGateway = (
  view: RequestRuntimeView,
  entityId: string,
  companies: readonly string[],
  recordIds: readonly string[],
) => Promise<ReadonlyMap<string, DocumentSending>>;

/** Said of a document taken over at cut-over that nobody marked here. */
export const CARRIED_IN_SENDING =
  'Taken over from your old system; sending is not recorded here';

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
