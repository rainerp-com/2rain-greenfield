/**
 * MARK-SENT-1: the two operations every issuable document has, derived from
 * its own released Issue: "Mark as sent" and "Not sent after all". They carry
 * the Issue's permission and role restrictions, its read-back and its company,
 * so whoever may issue the document may say it was sent and nobody else. The
 * release that is read stays byte for byte what was approved.
 */
import {
  DOCUMENT_SEND_BINDING_VERSION,
  DOCUMENT_SEND_CAPABILITY,
  DOCUMENT_SEND_LABEL,
  DOCUMENT_SEND_SUFFIX,
  type DocumentSendAction,
  type DocumentSendOperationBinding,
} from '../../canonical-model/src/document-send.js';
import {
  isHeldMoney,
  isOpenItemIssue,
  isOpenItemTargetIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import { sharedNameFieldIds } from '../../canonical-model/src/shared-names.js';
import type { DocumentEmailBinding } from '../../canonical-model/src/document-email.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import type {
  RegisteredCapabilityOperationDefinition,
  RegisteredOperationDefinition,
} from './semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from './semantic-query-gateway.js';

/** The type an operation is the own Issue of; a combined extra one is not. */
function issuedItem(
  operation: RegisteredOperationDefinition,
): OpenItemTypeBinding | null {
  const binding = 'openItem' in operation ? operation.openItem : undefined;
  if (operation.lifecycle !== 'active' || !binding) return null;
  if (isOpenItemIssue(binding)) return binding.item;
  if (isOpenItemTargetIssue(binding)) return binding.issue.item;
  return null;
}

/**
 * Documents we give to a customer. A supplier's bill is the supplier's own
 * paper and money held for a record is an internal one: nobody sends either,
 * and "Not sent yet" on it would be false. A design may say otherwise, either
 * way (`sending`).
 */
const isSentByUs = (item: OpenItemTypeBinding) =>
  item.sending
    ? item.sending === 'marked'
    : item.direction === 'receivable' && !isHeldMoney(item);

/** The record type a link of the document leads to, as its create names it. */
function linkedType(
  operations: readonly RegisteredOperationDefinition[],
  relationId: string,
): string | null {
  for (const { inputContract } of operations)
    for (const relation of inputContract?.relationInputs ?? [])
      if (relation.relationId === relationId && relation.targetEntityId)
        return relation.targetEntityId;
  return null;
}

/**
 * BATCH-257 ruling: "to whom" is a customer's name in free words, so it is
 * shown only to somebody for whom the document's customer has a name (whole,
 * or by SHARED-NAMES-1's mark). Nothing decides again after this, so what
 * cannot be answered is a no.
 */
export async function mayReadAddressee(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  send: Pick<DocumentSendOperationBinding, 'counterpartyEntityId'>,
  companies: readonly string[],
): Promise<boolean> {
  const party = send.counterpartyEntityId;
  if (!party) return false;
  const queryId = `${party.replace(':entity.', ':query.')}_get`;
  const definition = registeredQueryFromPinnedView(view, queryId);
  if (!definition) return false;
  const names = sharedNameFieldIds(party);
  const shown = definition.selections
    .map(({ fieldId }) => fieldId)
    .filter((fieldId) => names.has(fieldId));
  // A record every company shares is asked about without a company: naming one
  // would let a one-company role read as if it held every company.
  for (const company of definition.legalEntityScope ? companies : [null])
    if (
      (await queries
        .previewEligibility(
          view,
          queryId,
          company,
          'query',
          ...(shown.length ? [shown] : []),
        )
        .catch(() => 'ineligible' as const)) !== 'eligible'
    )
      return false;
  return true;
}

/**
 * ROLE-SEND-1: whether this person may see the address an email of a document
 * goes to. Who sees a customer's name does not always see that: the company
 * may have hidden it, or added the field to a list its roles see in part.
 */
export async function mayReadAddress(
  view: RequestRuntimeView,
  queries: Pick<
    SemanticQueryGateway,
    'previewEligibility' | 'previewNamesOnly' | 'previewWithheldFields'
  >,
  email: Pick<DocumentEmailBinding, 'counterpartyEntityId' | 'addressFieldId'>,
  companies: readonly string[],
): Promise<boolean> {
  if (!(await mayReadAddressee(view, queries, email, companies))) return false;
  const { addressFieldId, counterpartyEntityId } = email;
  if (!addressFieldId) return true;
  const queryId = `${counterpartyEntityId.replace(':entity.', ':query.')}_get`;
  const names = await queries.previewNamesOnly(view, queryId);
  return (
    (names === null || names.has(addressFieldId)) &&
    !(await queries.previewWithheldFields(view, queryId, companies)).has(
      addressFieldId,
    )
  );
}

export function documentSendOperations(
  operations: readonly RegisteredOperationDefinition[],
): readonly RegisteredCapabilityOperationDefinition[] {
  return operations.flatMap((issue) => {
    const item = issuedItem(issue);
    if (
      !item ||
      !isSentByUs(item) ||
      issue.effect.kind !== 'registeredCapabilityEffect' ||
      !issue.inputContract
    )
      return [];
    const { schemaVersion } = issue.effect;
    const counterpartyEntityId = linkedType(
      operations,
      item.counterpartyRelationId,
    );
    const derived = (action: DocumentSendAction) => {
      const documentSend: DocumentSendOperationBinding = Object.freeze({
        bindingVersion: DOCUMENT_SEND_BINDING_VERSION,
        action,
        issueOperationId: issue.operationId,
        entityId: item.entityId,
        counterpartyEntityId,
        stateFieldId: item.stateFieldId,
        documentDateFieldId: item.posting?.documentDateFieldId ?? null,
        states: Object.freeze({
          draft: item.states.draft,
          void: item.states.void,
          issued: Object.freeze([
            item.states.open,
            item.states.partiallySettled,
            item.states.settled,
          ]),
        }),
      });
      return Object.freeze({
        confirmation: 'humanRequired',
        documentSend,
        effect: Object.freeze({
          capability: Object.freeze({
            kind: 'capabilityReference',
            schemaVersion,
            targetId: DOCUMENT_SEND_CAPABILITY,
          }),
          kind: 'registeredCapabilityEffect',
          schemaVersion,
        }),
        ...(issue.excludedRoleKeys
          ? { excludedRoleKeys: issue.excludedRoleKeys }
          : {}),
        inputContract: Object.freeze({
          ...issue.inputContract!,
          closedArgumentKeys: Object.freeze([
            'arguments',
            'expectedRevision',
            'recordId',
          ]),
        }),
        label: DOCUMENT_SEND_LABEL[action],
        lifecycle: 'active',
        operationId: issue.operationId + DOCUMENT_SEND_SUFFIX[action],
        permissionId: issue.permissionId,
        precondition: Object.freeze({
          kind: 'booleanPredicate',
          schemaVersion,
          value: true,
        }),
        readBackQueryId: issue.readBackQueryId,
        tier: 'o1',
      } satisfies RegisteredCapabilityOperationDefinition);
    };
    return [derived('sent'), derived('notSent')];
  });
}

/** "Mark as sent" of a record type, or null: this type is not one we send. */
export function documentSendOf(
  operations: readonly RegisteredOperationDefinition[],
  entityId: string,
  action: DocumentSendAction = 'sent',
):
  | (RegisteredCapabilityOperationDefinition & {
      readonly documentSend: DocumentSendOperationBinding;
    })
  | null {
  for (const operation of operations)
    if (
      'documentSend' in operation &&
      operation.documentSend?.entityId === entityId &&
      operation.documentSend.action === action
    )
      return operation as ReturnType<typeof documentSendOf>;
  return null;
}
