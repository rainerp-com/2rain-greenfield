import { STOCK_ISSUE_BINDING_VERSION } from './document-posting-schema.js';
import type {
  DocumentPostingEngine,
  LegacyPostingOperation,
} from './document-posting.js';
import roster from './inventory-legacy-routes.json' with { type: 'json' };

export const STOCK_ISSUE_OPERATION_READER = 18;
export const INVENTORY_DOCUMENT_CAPABILITY =
  'northstar.inventory:capability.posting';

export type LegacyInventoryRoute =
  | keyof typeof roster.document.operations
  | keyof typeof roster.count.operations;

/** The six existing commands and their get, permission and approval contracts. */
export function legacyInventoryRoute(
  operation: LegacyPostingOperation,
  sourceEntityId: string,
  hasField: (id: string, entityId: string) => boolean,
): LegacyInventoryRoute | undefined {
  const namespace = sourceEntityId.split(':')[0];
  for (const entry of Object.values(roster)) {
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
  capabilityId: INVENTORY_DOCUMENT_CAPABILITY,
  legacyRoute: legacyInventoryRoute,
  roles: {
    effectiveAt: { scope: 'header', valueClass: 'instant', required: true },
    quantity: { scope: 'line', valueClass: 'exactNumber', required: true },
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
