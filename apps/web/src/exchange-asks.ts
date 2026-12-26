/**
 * EXCHANGE-ASKS-1: what a company wants to know of an exchange, said on the
 * page before the yes: that the other one is of another kind, and which record
 * the exchange is written down as or calls off. Afterwards the reason stands
 * beside it. The database asks the same again where every door passes.
 * And before a hand-over: which signature places of the record are empty.
 */
import type { BookingExchangeReason } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { exchangeAsksOf } from '../../../packages/canonical-model/src/exchange-asks.js';
import {
  DocumentRequestError,
  type DocumentGateway,
} from '../../../packages/runtime/src/document-gateway.js';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { resourceGet, resourceTitle, slotBinding } from './booking-task.js';

type Invoke = SemanticQueryGateway['invoke'];
type Row = Record<string, unknown>;
const operationOf = (view: RequestRuntimeView, operationId: string) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (op) => op.operationId === operationId,
  );

/** Why the other one cannot take the first one's place: it is of another kind,
 * or one of the two has none. Null: it may, or this person cannot see it. */
export async function otherKindRefusal(
  view: RequestRuntimeView,
  operationId: string,
  slotId: string,
  first: { readonly recordId: string | null; readonly title: string },
  other: { readonly recordId: string; readonly title: string },
  scope: string | null,
  invoke: Invoke,
): Promise<string | null> {
  const link = exchangeAsksOf(operationOf(view, operationId))?.sameRelationId;
  const binding = slotBinding(view, slotId);
  const get = binding && resourceGet(view, binding);
  if (!link || !get || !first.recordId) return null;
  const kindOf = async (recordId: string) => {
    const { records } = await invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: get.queryId,
      arguments: {
        recordId,
        includeArchived: false,
        ...(get.legalEntityScope && {
          [get.legalEntityScope.operand.parameterId]:
            get.legalEntityScope.cardinality === 'exactlyOne' ? scope : [scope],
        }),
      },
    });
    return records[0]?.relationLabels?.[link];
  };
  const [was, now] = [
    await kindOf(first.recordId),
    await kindOf(other.recordId),
  ];
  // Not read here: the step itself asks.
  if (was === undefined && now === undefined) return null;
  if (was?.recordId && was.recordId === now?.recordId) return null;
  const said = (one: typeof was) =>
    one?.label ? `“${one.label}”` : 'of no kind that you can see';
  return `${other.title} is ${said(now)} and ${first.title} is ${said(was)}. Only one of the same kind can take its place. Choose another one.`;
}

/** What the exchange does to the records it is written down as, in words. */
export async function exchangeRecordLine(
  view: RequestRuntimeView,
  gateway: Pick<SemanticOperationGateway, 'previewExchangeRecord'>,
  operationId: string,
  recordId: string,
  booking: { readonly id: string; readonly revision: number },
  company: string,
  other: string,
  words: {
    readonly typeLabel: (entityId: string) => string;
    readonly nameOf: (
      entityId: string,
      recordId: string,
    ) => Promise<string | null>;
  },
): Promise<string | null> {
  const found = await gateway.previewExchangeRecord(
    view as never,
    operationId,
    recordId,
    booking,
    company,
    other,
  );
  if (!found || found.act === 'nothing') return null;
  const type = words.typeLabel(found.entityId);
  if (found.act === 'make')
    return `This exchange is written down as one ${type} record. If it cannot be added, nothing is recorded.`;
  const action =
    operationOf(view, found.undoOperationId!)?.label ?? 'its action';
  const name = await words
    .nameOf(found.entityId, found.recordId!)
    .catch(() => null);
  return `This puts back what the last exchange changed, so its ${type}${name ? ` “${name}”` : ''} is called off (${action}) and no new one is written. If that exchange was carried out, finish the ${type} on its own page first: then this one gets a record of its own.`;
}

export interface ExchangeReasonNote {
  readonly role: string;
  readonly when: string;
  readonly from: string;
  readonly to: string;
  readonly reason: string;
}
/** For the page of the record that booked: each exchange with its reason. */
export async function exchangeReasonNotes(
  view: RequestRuntimeView,
  reasons: readonly BookingExchangeReason[],
  zone: string | null,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<readonly ExchangeReasonNote[]> {
  const notes: ExchangeReasonNote[] = [];
  for (const one of reasons) {
    const binding = slotBinding(view, one.slotId);
    if (!binding) continue;
    const title = async (recordId: string | null) =>
      (recordId
        ? await resourceTitle(
            view,
            binding,
            recordId,
            scope,
            invoke,
            isText,
          ).catch(() => null)
        : null) ?? 'one you cannot open';
    notes.push({
      role: binding.roleLabel,
      when: zoned(one.at, zone),
      from: await title(one.from),
      to: await title(one.to),
      reason: one.reason,
    });
  }
  return notes;
}

/** The signature places of a record that nobody signed, or whose signature was
 * voided, in one sentence. Null: none is empty, its type has none, or this
 * person may not see its signatures. */
export async function unsignedSentence(
  view: RequestRuntimeView,
  documents: Pick<DocumentGateway, 'signatures'> | null | undefined,
  rootKids: readonly string[],
  record: {
    readonly entityId: string;
    readonly recordId: string;
    readonly companyId: string | null;
  },
): Promise<string | null> {
  const list = (payload: unknown, key: string): Row[] => {
    const value = (payload as Row | null | undefined)?.[key];
    return Array.isArray(value) ? (value as Row[]) : [];
  };
  const places = list(view.projections.documents?.payload, 'fields').filter(
    (field) =>
      field.type === 'signature' &&
      field.entityId === record.entityId &&
      field.lifecycle !== 'retired',
  );
  const page = list(view.projections.surface.payload, 'surfaces').find(
    (one) =>
      one.surfaceRole === 'record' &&
      one.surfaceId ===
        `${record.entityId.replace(':entity.', ':surface.')}_detail`,
  );
  if (!places.length || !page || !record.companyId || !documents?.signatures)
    return null;
  const found = await documents
    .signatures(
      view,
      {
        surfaceId: String(page.surfaceId),
        recordId: record.recordId,
        companyId: record.companyId,
      },
      rootKids,
    )
    .catch((error: unknown) => {
      if (
        error instanceof DocumentRequestError &&
        (error.status === 403 || error.status === 404)
      )
        return null;
      throw error;
    });
  if (!found) return null;
  const empty = places.filter(
    (place) =>
      !found.lines.some(
        (line) =>
          line.fieldId === place.fieldId &&
          line.outcomes.some(
            (one) =>
              one.kind === 'signed' &&
              !line.outcomes.some(
                (later) =>
                  later.kind === 'voided' && later.voids === one.outcomeId,
              ),
          ),
      ),
  );
  if (!empty.length) return null;
  const names = empty.map(({ label }) => `“${String(label)}”`);
  return `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)!} are` : `${names[0]!} is`} not signed. You can still confirm.`;
}
