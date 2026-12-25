/**
 * MONEY-ASKS-1: "Bill it again" of every customer invoice that can be voided,
 * derived from its own released Void as MARK-SENT-1 derives from an Issue: the
 * same permission, role restrictions, read-back and company.
 */
import {
  BILL_AGAIN_CAPABILITY,
  BILL_AGAIN_LABEL,
  BILL_AGAIN_SUFFIX,
  isCustomerInvoice,
} from '../../canonical-model/src/open-item-void.js';
import type {
  RegisteredCapabilityOperationDefinition,
  RegisteredOperationDefinition,
} from './semantic-operation-gateway.js';

export function billAgainOperations(
  operations: readonly RegisteredOperationDefinition[],
): readonly RegisteredCapabilityOperationDefinition[] {
  return operations.flatMap((voiding) => {
    const binding = 'openItem' in voiding ? voiding.openItem : undefined;
    if (
      voiding.lifecycle !== 'active' ||
      binding?.bindingVersion !== 'openItem.void/v1' ||
      !isCustomerInvoice(binding.item) ||
      voiding.effect.kind !== 'registeredCapabilityEffect' ||
      !voiding.inputContract
    )
      return [];
    const { schemaVersion } = voiding.effect;
    return [
      Object.freeze({
        billAgain: Object.freeze({
          voidOperationId: voiding.operationId,
          entityId: binding.item.entityId,
        }),
        confirmation: 'humanRequired',
        effect: Object.freeze({
          capability: Object.freeze({
            kind: 'capabilityReference',
            schemaVersion,
            targetId: BILL_AGAIN_CAPABILITY,
          }),
          kind: 'registeredCapabilityEffect',
          schemaVersion,
        }),
        ...(voiding.excludedRoleKeys
          ? { excludedRoleKeys: voiding.excludedRoleKeys }
          : {}),
        inputContract: Object.freeze({
          ...voiding.inputContract,
          closedArgumentKeys: Object.freeze([
            'arguments',
            'expectedRevision',
            'recordId',
          ]),
        }),
        label: BILL_AGAIN_LABEL,
        lifecycle: 'active',
        operationId: voiding.operationId + BILL_AGAIN_SUFFIX,
        permissionId: voiding.permissionId,
        precondition: Object.freeze({
          kind: 'booleanPredicate',
          schemaVersion,
          value: true,
        }),
        readBackQueryId: voiding.readBackQueryId,
        tier: 'o1',
      } satisfies RegisteredCapabilityOperationDefinition),
    ];
  });
}

/** The Void of a record type and its "Bill it again"; null without one. */
export function voidOf(
  operations: readonly RegisteredOperationDefinition[],
  entityId: string,
) {
  const voiding = operations.filter(
    (one) =>
      one.lifecycle === 'active' &&
      'openItem' in one &&
      one.openItem?.bindingVersion === 'openItem.void/v1' &&
      one.openItem.item.entityId === entityId,
  )[0] as RegisteredCapabilityOperationDefinition | undefined;
  const binding = voiding?.openItem;
  if (!voiding || binding?.bindingVersion !== 'openItem.void/v1') return null;
  return {
    operation: voiding,
    item: binding.item,
    again: (operations.find(
      (one) =>
        'billAgain' in one &&
        one.billAgain?.voidOperationId === voiding.operationId,
    ) ?? null) as RegisteredCapabilityOperationDefinition | null,
  };
}
