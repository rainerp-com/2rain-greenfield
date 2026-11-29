import { STOCK_ISSUE_BINDING_VERSION } from './document-posting-schema.js';
import type {
  DocumentPostingEngine,
  LegacyPostingOperation,
} from './document-posting.js';
import roster from './inventory-legacy-routes.json' with { type: 'json' };

export const STOCK_COMPANION_FAMILY = roster.routes.document.entity;
export const STOCK_ISSUE_OPERATION_READER = 18;

export function declaresStockIssue(operation: object): boolean {
  if (!('documentPosting' in operation)) return false;
  const block = operation.documentPosting;
  return (
    !!block &&
    typeof block === 'object' &&
    'bindingVersion' in block &&
    block.bindingVersion === STOCK_ISSUE_BINDING_VERSION
  );
}

export type LegacyInventoryRoute =
  | keyof typeof roster.routes.document.operations
  | keyof typeof roster.routes.count.operations;

/** The six existing commands and their get, permission and approval contracts. */
export function legacyInventoryRoute(
  operation: LegacyPostingOperation,
  sourceEntityId: string,
  hasField: (id: string, entityId: string) => boolean,
): LegacyInventoryRoute | undefined {
  const namespace = sourceEntityId.split(':')[0];
  for (const entry of Object.values(roster.routes)) {
    if (
      sourceEntityId !== `${namespace}:entity.${entry.entity}` ||
      operation.readBackQueryId !== `${namespace}:query.${entry.entity}_get`
    )
      continue;
    for (const [command, local] of Object.entries(entry.operations)) {
      if (
        operation.operationId === `${namespace}:operation.${local}` &&
        operation.permissionId === `${namespace}:permission.${local}` &&
        operation.tier === 'o1' &&
        operation.confirmation ===
          (['document', 'post', 'cancel'].includes(command)
            ? 'humanRequired'
            : 'none') &&
        entry.requiredFields.every(({ field, entity }) =>
          hasField(
            `${namespace}:field.${field}`,
            `${namespace}:entity.${entity}`,
          ),
        )
      )
        return command as LegacyInventoryRoute;
    }
  }
  return undefined;
}

export const INVENTORY_DOCUMENT_POSTING_ENGINE: DocumentPostingEngine = {
  bindingVersion: STOCK_ISSUE_BINDING_VERSION,
  capabilityId: roster.capabilityId,
  legacyRoute: legacyInventoryRoute,
  recordsTransitions: true,
  roles: {
    effectiveAt: { scope: 'header', valueClass: 'instant', required: true },
    quantity: {
      scope: 'line',
      valueClass: 'exactNumber',
      maximumDecimal: { integerDigits: 20, scale: 18 },
      required: true,
    },
    unit: { scope: 'line', valueClass: 'text', required: true },
    item: {
      scope: 'line',
      valueClass: 'link',
      targetFamily: 'item',
      required: true,
    },
    location: {
      scope: 'line',
      valueClass: 'link',
      targetFamily: 'location',
      required: true,
    },
    costObject: {
      scope: 'headerOrLine',
      valueClass: 'link',
      companyOwnedTarget: true,
      required: true,
    },
  },
};
