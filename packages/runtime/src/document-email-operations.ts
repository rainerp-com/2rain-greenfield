/**
 * SEND-MAIL-1: "Send by email" of each record type whose release says it can
 * be sent (`documentEmails` in the operation catalog). The operation is worked
 * out when the catalog is read: it carries the permission and the role
 * restrictions of the type's own Issue, or of the action that makes the
 * document final, so whoever may do that may send it and nobody else.
 */
import {
  DOCUMENT_EMAIL_LABEL,
  DOCUMENT_EMAIL_SUFFIX,
  DocumentEmailBindingSchema,
  type DocumentEmailBinding,
} from '../../canonical-model/src/document-email.js';
import { DOCUMENT_EMAIL_CAPABILITY } from '../../canonical-model/src/document-send.js';
import { statementIssuePermission } from '../../canonical-model/src/customer-statement.js';
import type {
  RegisteredCapabilityOperationDefinition,
  RegisteredOperationDefinition,
} from './semantic-operation-gateway.js';

export type DocumentEmailOperation = RegisteredCapabilityOperationDefinition & {
  readonly documentEmail: DocumentEmailBinding;
};

const STATEMENT_INPUT: RegisteredCapabilityOperationDefinition['inputContract'] =
  Object.freeze({
    schemaVersion: 'northstar.module-input-contract/v1',
    closedArgumentKeys: [],
    fields: [],
    relationInputs: [],
    writableFieldIds: [],
  });

export function documentEmailOperations(
  declared: unknown,
  operations: readonly RegisteredOperationDefinition[],
): readonly DocumentEmailOperation[] {
  return DocumentEmailBindingSchema.array()
    .parse(declared)
    .map((documentEmail) => {
      const gate = operations.find(
        (operation) => operation.operationId === documentEmail.operationId,
      );
      const { statementSurfaceId, counterpartyEntityId } = documentEmail;
      const { permissionId, readBackQueryId, inputContract, excludedRoleKeys } =
        statementSurfaceId
          ? {
              // Issuing a statement is no operation of the catalog: its own
              // permission (0124) is asked, on the account page's customer.
              permissionId: statementIssuePermission(statementSurfaceId),
              readBackQueryId: `${counterpartyEntityId.replace(':entity.', ':query.')}_get`,
              inputContract: STATEMENT_INPUT,
              excludedRoleKeys: undefined,
            }
          : (gate ?? {});
      if (
        (!statementSurfaceId && gate?.lifecycle !== 'active') ||
        !inputContract ||
        !permissionId ||
        !readBackQueryId
      )
        throw new Error('the action a document email relies on is missing');
      const schemaVersion = gate?.effect.schemaVersion ?? 'v6';
      return Object.freeze({
        confirmation: 'humanRequired',
        documentEmail: Object.freeze(documentEmail),
        effect: Object.freeze({
          capability: Object.freeze({
            kind: 'capabilityReference',
            schemaVersion,
            targetId: DOCUMENT_EMAIL_CAPABILITY,
          }),
          kind: 'registeredCapabilityEffect',
          schemaVersion,
        }),
        ...(excludedRoleKeys ? { excludedRoleKeys } : {}),
        inputContract: Object.freeze({
          ...inputContract,
          closedArgumentKeys: Object.freeze([
            'arguments',
            'expectedRevision',
            'recordId',
          ]),
        }),
        label: DOCUMENT_EMAIL_LABEL,
        lifecycle: 'active',
        operationId: documentEmail.operationId + DOCUMENT_EMAIL_SUFFIX,
        permissionId,
        precondition: Object.freeze({
          kind: 'booleanPredicate',
          schemaVersion,
          value: true,
        }),
        readBackQueryId,
        tier: 'o1',
      } satisfies DocumentEmailOperation);
    });
}

/** "Send by email" of a record type, or null: this app does not send it. */
export function documentEmailOf(
  operations: readonly RegisteredOperationDefinition[],
  entityId: string,
): DocumentEmailOperation | null {
  for (const operation of operations)
    if (
      'documentEmail' in operation &&
      operation.documentEmail?.entityId === entityId
    )
      return operation as DocumentEmailOperation;
  return null;
}

/** "Send by email" of the statements issued from an account page, or null. */
export function statementEmailOf(
  operations: readonly RegisteredOperationDefinition[],
  surfaceId: string,
): DocumentEmailOperation | null {
  for (const operation of operations)
    if (
      'documentEmail' in operation &&
      operation.documentEmail?.statementSurfaceId === surfaceId
    )
      return operation as DocumentEmailOperation;
  return null;
}
