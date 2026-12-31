import {
  STOCK_ISSUE_BINDING_VERSION,
  STOCK_RETURN_BINDING_VERSION,
  STOCK_VALUED_BINDING_VERSION,
  STOCK_RECEIVE_BINDING_VERSION,
  STOCK_PRICED_RECEIVE_BINDING_VERSION,
  STOCK_TRANSFER_BINDING_VERSION,
  STOCK_PART_RETURN_BINDING_VERSION,
  STOCK_SEND_BACK_BINDING_VERSION,
  STOCK_FINISH_BINDING_VERSION,
} from './document-posting-schema.js';
import type {
  DocumentPostingEngine,
  LegacyPostingOperation,
} from './document-posting.js';
import roster from './inventory-legacy-routes.json' with { type: 'json' };

export const STOCK_MOVEMENT_FAMILY = roster.documentMembers.movementEntity;

/**
 * The record families the inventory posting kernel writes and then reads back
 * column for column (it refuses a persisted column no read-back compares). The
 * kernel's write roots and the compiler's search-key exclusion both read this
 * one declaration, so a derived column can never reach a row the kernel
 * verifies.
 */
/** Document families the kernel writes, found in the target by family. */
export const POSTING_KERNEL_DOCUMENT_FAMILIES: readonly string[] =
  Object.freeze([
    'goods_receipt',
    'purchase_order_received',
    'shipment',
    'reservation',
    'reservation_balance',
    'sales_order_shipped',
  ]);
/** Ledger families the kernel writes, which it resolves by their pinned roles. */
export const POSTING_KERNEL_LEDGER_FAMILIES: readonly string[] = Object.freeze([
  'inventory_movement',
  'stock_count',
  'stock_count_line',
  'inventory_transaction',
  'inventory_transaction_line',
]);
export const POSTING_KERNEL_WRITTEN_FAMILIES: readonly string[] = Object.freeze(
  [...POSTING_KERNEL_DOCUMENT_FAMILIES, ...POSTING_KERNEL_LEDGER_FAMILIES],
);

/** Pinned engine members, shared by storage lowering and every reader. */
export function stockDocumentMembers(namespace: string) {
  return {
    movementEntity:
      namespace + ':entity.' + roster.documentMembers.movementEntity,
    movement: members(roster.documentMembers.movement),
    transaction: members(roster.documentMembers.transaction),
  };
  function members(pin: typeof roster.documentMembers.movement) {
    return {
      field: namespace + ':field.' + pin.field,
      transfer: namespace + ':option.' + pin.transfer,
      issue: namespace + ':option.' + pin.issue,
      return: namespace + ':option.' + pin.return,
    };
  }
}
// Keep the members projected by earlier bindings byte-for-byte unchanged.
export function stockReceiveMembers(namespace: string) {
  const prior = stockDocumentMembers(namespace);
  const option = namespace + ':option.';
  return {
    ...prior,
    movement: {
      ...prior.movement,
      receive: option + roster.documentMembers.movement.receive,
    },
    transaction: {
      ...prior.transaction,
      receive: option + roster.documentMembers.transaction.receive,
    },
  };
}
/** SUPPLIER-CREDIT-1: goods an owner-built return sends back leave under a role
 * and a type of their own, projected only for a release that declares one. */
export function stockSendBackMembers(namespace: string) {
  const prior = stockReceiveMembers(namespace);
  const option = namespace + ':option.';
  return {
    ...prior,
    movement: {
      ...prior.movement,
      sendBack: option + roster.documentMembers.movement.sendBack,
      takeBack: option + roster.documentMembers.movement.takeBack,
    },
    transaction: {
      ...prior.transaction,
      sendBack: option + roster.documentMembers.transaction.sendBack,
      takeBack: option + roster.documentMembers.transaction.takeBack,
    },
  };
}
export const STOCK_ISSUE_OPERATION_READER = 26;

export const STOCK_RETURN_OPERATION_READER = 27;

export const STOCK_VALUED_OPERATION_READER = 28;

export const STOCK_RECEIVE_OPERATION_READER = 123;
export const STOCK_PRICED_RECEIVE_OPERATION_READER = 125;

/** UNIT-STOCK-1: a runtime below this rung would hand a unit over without
 * moving its stock. */
export const STOCK_TRANSFER_OPERATION_READER = 143;

/** RETURN-PART-1: a runtime below this rung would put a whole issue back
 * where its return names a part. */
export const STOCK_PART_RETURN_OPERATION_READER = 145;

/** LOT-SERIAL-2: a runtime below this rung would move a line's stock without
 * the lot or serial number the line names. */
export const STOCK_NUMBER_OPERATION_READER = 155;

/** SUPPLIER-CREDIT-1: a runtime below this rung cannot send an arrival back. */
export const STOCK_SEND_BACK_OPERATION_READER = 158;

/** MAKE-STOCK-1: a runtime below this rung cannot put finished goods into
 * stock at what their order cost. Provisional, renumbered at merge. */
export const STOCK_FINISH_OPERATION_READER = 201;

export function declaresDocumentStock(operation: object): boolean {
  if (!('documentPosting' in operation)) return false;
  const block = operation.documentPosting;
  return (
    !!block &&
    typeof block === 'object' &&
    'bindingVersion' in block &&
    (block.bindingVersion === STOCK_ISSUE_BINDING_VERSION ||
      block.bindingVersion === STOCK_RETURN_BINDING_VERSION ||
      block.bindingVersion === STOCK_VALUED_BINDING_VERSION ||
      block.bindingVersion === STOCK_RECEIVE_BINDING_VERSION ||
      block.bindingVersion === STOCK_PRICED_RECEIVE_BINDING_VERSION ||
      block.bindingVersion === STOCK_TRANSFER_BINDING_VERSION ||
      block.bindingVersion === STOCK_PART_RETURN_BINDING_VERSION ||
      block.bindingVersion === STOCK_SEND_BACK_BINDING_VERSION ||
      block.bindingVersion === STOCK_FINISH_BINDING_VERSION)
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

/**
 * The field that one of those commands is dated by, as a company's own document
 * says it with its role `effectiveAt`. `undefined`: it books nothing by a date.
 */
export function legacyInventoryPostsBy(
  operation: LegacyPostingOperation,
  sourceEntityId: string,
): string | undefined {
  const route = legacyInventoryRoute(operation, sourceEntityId, () => true);
  const field = Object.values(roster.routes)
    .flatMap(({ postsBy }) => Object.entries(postsBy))
    .find(([command]) => command === route)?.[1];
  return field && `${sourceEntityId.split(':')[0]!}:field.${field}`;
}

export const INVENTORY_DOCUMENT_POSTING_ENGINE: DocumentPostingEngine = {
  bindingVersion: STOCK_ISSUE_BINDING_VERSION,
  capabilityId: roster.capabilityId,
  legacyRoute: legacyInventoryRoute,
  legacyPostsBy: legacyInventoryPostsBy,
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
    // LOT-SERIAL-2: the lot or serial number this line moves. A document
    // without the field refuses an item followed by number, in words.
    trackingNumber: {
      scope: 'line',
      valueClass: 'text',
      required: false,
      omittable: true,
    },
  },
};

export const INVENTORY_DOCUMENT_V2_ENGINE: DocumentPostingEngine = {
  ...INVENTORY_DOCUMENT_POSTING_ENGINE,
  bindingVersion: STOCK_RETURN_BINDING_VERSION,
  returnRoles: {
    effectiveAt: { scope: 'header', valueClass: 'instant', required: true },
    originalIssue: {
      scope: 'header',
      valueClass: 'link',
      companyOwnedTarget: true,
      required: true,
    },
  },
};

/** SUPPLIER-CREDIT-1: the return names the arrival it sends back out of. */
export const INVENTORY_SEND_BACK_ENGINE: DocumentPostingEngine = {
  ...INVENTORY_DOCUMENT_POSTING_ENGINE,
  bindingVersion: STOCK_SEND_BACK_BINDING_VERSION,
  returnRoles: {
    effectiveAt: { scope: 'header', valueClass: 'instant', required: true },
    originalReceipt: {
      scope: 'header',
      valueClass: 'link',
      companyOwnedTarget: true,
      required: true,
    },
  },
};

/**
 * UNIT-STOCK-1: the unit's three links; nothing is on a line. UNIT-LINK-LATER-1:
 * each must be bound, and may be one a record can leave empty (a type already in
 * use). The hand-over then refuses the empty one before anything is booked
 * (`currentUnit`); no other stock engine accepts such a link.
 */
export const INVENTORY_STOCK_TRANSFER_ENGINE: DocumentPostingEngine = {
  bindingVersion: STOCK_TRANSFER_BINDING_VERSION,
  capabilityId: roster.capabilityId,
  legacyRoute: legacyInventoryRoute,
  roles: {
    item: {
      scope: 'header',
      valueClass: 'link',
      targetFamily: 'item',
      required: false,
    },
    location: {
      scope: 'header',
      valueClass: 'link',
      targetFamily: 'location',
      required: false,
    },
    outLocation: {
      scope: 'header',
      valueClass: 'link',
      targetFamily: 'location',
      required: false,
    },
    // LOT-SERIAL-2: the unit's own number, so nobody types it twice.
    trackingNumber: {
      scope: 'header',
      valueClass: 'text',
      required: false,
      omittable: true,
    },
  },
};
