/**
 * MARK-SENT-1: "Mark as sent" on the page of any document that can be issued,
 * and the "Sent" column and "Issued, not sent" filter of that type's list.
 * The application sends nothing itself: a person says what they did.
 */
import {
  DOCUMENT_SEND_LABEL,
  DOCUMENT_SEND_REASON_MAXIMUM,
  DOCUMENT_SEND_TO_MAXIMUM,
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

const standing = (sends: readonly DocumentSend[]) =>
  sends.find((send) => send.withdrawn === null) ?? null;
const how = (send: DocumentSend) =>
  send.way === 'byHand'
    ? 'by hand'
    : send.way === 'other'
      ? 'another way'
      : `by ${DOCUMENT_SEND_WAYS[send.way].toLowerCase()}`;
const by = (name: string | null) => name ?? 'somebody no longer listed';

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

export function documentSendPanel(input: {
  readonly state: SendingState;
  /** Null: what was recorded could not be read. */
  readonly sends: readonly DocumentSend[] | null;
  readonly may: Readonly<Record<DocumentSendAction, boolean>>;
  readonly path: string;
  readonly revision: number;
  /** The company's own day, offered as the day it was sent. */
  readonly today: string;
  readonly print: { readonly href: string; readonly label: string } | null;
}): string {
  const { sends, state } = input;
  const section = (body: string) =>
    `<section class="panel" aria-label="Sent" data-document-sent="${escapeHtml(state)}"><h2>Sent</h2>${body}</section>`;
  if (state === 'draft' || state === 'unknown') return '';
  if (sends === null)
    return section(
      '<p>Whether this document was sent cannot be shown now. Try again.</p>',
    );
  const now = standing(sends);
  if (state === 'void' && !sends.length) return '';
  const hidden = (action: DocumentSendAction) =>
    `<input type="hidden" name="sendAction" value="review"><input type="hidden" name="sendKind" value="${action}"><input type="hidden" name="expectedRevision" value="${String(input.revision)}">`;
  const fact = now
    ? `<p data-sent-fact>Sent on ${escapeHtml(now.sentOn)}, ${escapeHtml(how(now))}, to ${escapeHtml(now.sentTo)}. Recorded by ${escapeHtml(by(now.recordedBy))} on ${escapeHtml(now.recordedOn)}.</p>`
    : state === 'issued'
      ? '<p data-not-sent><strong>Not sent yet.</strong> The app does not send it for you. Send it, then record it here.</p>'
      : '<p>Not sent.</p>';
  const voided =
    state === 'void' && now
      ? '<p data-void-after-send><strong>This document was voided after it was sent.</strong> Tell whoever received it.</p>'
      : '';
  const print =
    input.print && state === 'issued'
      ? `<p><a class="secondary-action" href="${escapeHtml(input.print.href)}">${escapeHtml(input.print.label)}</a></p>`
      : '';
  const mark =
    state === 'issued' && !now
      ? input.may.sent
        ? `<form method="post" action="${escapeHtml(input.path)}">${hidden('sent')}<label>Sent on<input type="date" name="sentOn" value="${escapeHtml(input.today)}" max="${escapeHtml(input.today)}" required></label><label>How it was sent<select name="way" required><option value="">Choose</option>${Object.entries(
            DOCUMENT_SEND_WAYS,
          )
            .map(
              ([way, label]) =>
                `<option value="${way}">${escapeHtml(label)}</option>`,
            )
            .join(
              '',
            )}</select></label><label>Sent to<input name="sentTo" maxlength="${String(DOCUMENT_SEND_TO_MAXIMUM)}" autocomplete="off" required></label><button type="submit">${DOCUMENT_SEND_LABEL.sent}</button></form>`
        : '<p>Only somebody who may issue this document can record that it was sent.</p>'
      : '';
  const undo =
    now && input.may.notSent
      ? `<details><summary>${DOCUMENT_SEND_LABEL.notSent}</summary><form method="post" action="${escapeHtml(input.path)}">${hidden('notSent')}<label>Why it was not sent<input name="reason" maxlength="${String(DOCUMENT_SEND_REASON_MAXIMUM)}" autocomplete="off" required></label><button type="submit">Review ${DOCUMENT_SEND_LABEL.notSent.toLowerCase()}</button></form></details>`
      : '';
  const earlier = sends.filter((send) => send.withdrawn !== null);
  const history = earlier.length
    ? `<details><summary>Recorded earlier and taken back</summary><ul>${earlier
        .map(
          (send) =>
            `<li>${escapeHtml(`Sent on ${send.sentOn}, ${how(send)}, to ${send.sentTo}, recorded by ${by(send.recordedBy)} on ${send.recordedOn}. Taken back by ${by(send.withdrawn!.recordedBy)} on ${send.withdrawn!.recordedOn}: ${send.withdrawn!.reason}`)}</li>`,
        )
        .join('')}</ul></details>`
    : '';
  return section(voided + fact + print + mark + undo + history);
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
}

export function sentTexts(
  binding: DocumentSendOperationBinding,
  records: readonly SemanticRecordDto[],
  sends: ReadonlyMap<string, readonly DocumentSend[]>,
): Record<string, string | null> {
  return Object.fromEntries(
    records.map((record) => {
      const state = sendingState(binding, record);
      const now = standing(sends.get(record.recordId) ?? []);
      return [
        record.recordId,
        now
          ? `${now.sentOn}, ${how(now)}${state === 'void' ? '; voided after' : ''}`
          : state === 'issued'
            ? 'Not sent yet'
            : null,
      ];
    }),
  );
}

/** The list with its "Sent" column last, under every saved layout. */
export function withSentColumn(
  list: SurfaceList,
  records: readonly SemanticRecordDto[],
  sending: ListSending | undefined,
): {
  readonly list: SurfaceList;
  readonly records: readonly SemanticRecordDto[];
} {
  if (!sending) return { list, records };
  const last = Math.max(...list.columns.map((column) => column.orderKey));
  return {
    list: {
      ...list,
      columns: [
        ...list.columns,
        {
          columnId: SENT_COLUMN,
          field: SENT_COLUMN,
          label: 'Sent',
          orderKey: last + 1,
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
                columns: [...view.layout.columns, SENT_COLUMN],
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
