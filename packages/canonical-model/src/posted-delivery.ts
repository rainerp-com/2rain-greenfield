import { STOCK_PRICED_RECEIVE_BINDING_VERSION } from './document-posting-schema.js';
import { itemFlowsOf, stockSettlementRead } from './item-flow.js';
import { bindProgress } from './progress.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * Resolve the delivery-to-order allocation used by match_posted_source.
 * A charge's progress link points at the delivery line. Its ID is not
 * the ID of the earlier allocation which put that delivery into stock.
 *
 * Read the verified definition of one release. This describes a source,
 * not permission to read it, an accounting designation or a live balance.
 */
export function postedDeliveryPath(
  revision: VersionedNormalizedApplicationPackage,
  deliveryLineEntityId: string,
) {
  if (revision.languageVersion !== 'v6') return null;
  const links = (revision.progressLinks ?? []).filter(
    (link) => link.targetLineType === deliveryLineEntityId,
  );
  const [link] = links;
  if (links.length !== 1 || !link?.referenceMatch) return null;
  // The progress binder checks the required parent and reference joins,
  // the two item links, lifecycle, confirmation and exact quantity roles.
  if (bindProgress(revision).status !== 'bound') return null;
  const operation = revision.operations.find(
    (op) =>
      op.lifecycle === 'active' &&
      op.documentPosting?.header.entity === link.targetHeaderType,
  );
  const block = operation?.documentPosting;
  if (
    !operation ||
    block?.bindingVersion !== STOCK_PRICED_RECEIVE_BINDING_VERSION
  )
    return null;
  const path = stockSettlementRead(revision, operation.operationId);
  if (!path || path.direction !== 'supply') return null;
  const flows = itemFlowsOf(revision).filter(
    (flow) => flow.settledStockOperationId === operation.operationId,
  );
  const [flow] = flows;
  if (
    flows.length !== 1 ||
    !flow ||
    flow.direction !== 'supply' ||
    flow.parentRelationId !== path.hostParentRelationId ||
    flow.itemRelationId !== path.hostItemRelationId ||
    flow.quantityFieldId !== path.hostQuantityFieldId
  )
    return null;
  const parent = revision.relations.find(
    (relation) => relation.relationId === path.hostParentRelationId,
  );
  if (parent?.targetEntity.targetId !== path.hostEntityId) return null;
  const measure = revision.progressMeasures?.find(
    (m) => m.id === link.measureId,
  );
  if (!measure) return null;
  return Object.freeze({
    operationId: operation.operationId,
    deliveryEntityId: path.slipEntityId,
    deliveryLineEntityId: path.lineEntityId,
    deliveryParentRelationId: path.lineParentRelationId,
    deliveryItemRelationId: path.lineItemRelationId,
    deliveryQuantityFieldId: path.lineQuantityFieldId,
    deliveryUnitFieldId: link.unitField,
    deliveryUnitCostFieldId: block.roles.unitCost!,
    deliveryCurrencyFieldId: block.roles.currency!,
    measureId: measure.id,
    linkId: link.id,
    orderEntityId: parent.targetEntity.targetId,
    orderLineEntityId: path.hostLineEntityId,
    orderParentRelationId: path.hostParentRelationId,
    orderItemRelationId: path.hostItemRelationId,
    orderQuantityFieldId: path.hostQuantityFieldId,
    orderUnitFieldId: measure.unitField,
    originRelationId: path.lineOriginRelationId,
  });
}

/**
 * BILL-FIRST-1: an arrival received at its own price that counts on no order:
 * its lines, where their price stands and in which currency. Null for every
 * other one, so also where a line does name the line of an order: such a bill
 * is compared with that order (`postedDeliveryPath`), and never without it.
 */
export function loneDeliveryPath(
  revision: VersionedNormalizedApplicationPackage,
  deliveryLineEntityId: string,
) {
  if (
    revision.languageVersion !== 'v6' ||
    revision.progressLinks?.some(
      (link) => link.targetLineType === deliveryLineEntityId,
    )
  )
    return null;
  const found = revision.operations.flatMap((op) => {
    const block = op.documentPosting;
    const priced =
      block?.bindingVersion === STOCK_PRICED_RECEIVE_BINDING_VERSION && block;
    if (op.lifecycle !== 'active' || !priced) return [];
    const parent = revision.relations.find(
      (r) => r.relationId === priced.lines.relation && r.lifecycle === 'active',
    );
    return parent?.sourceEntity.targetId === deliveryLineEntityId &&
      parent.targetEntity.targetId === priced.header.entity
      ? [{ operationId: op.operationId, block: priced, parent }]
      : [];
  });
  const [one] = found;
  if (!one || found.length !== 1) return null;
  const { operationId, block, parent } = one;
  const { unitCost, currency } = block.roles;
  return Object.freeze({
    operationId,
    deliveryEntityId: block.header.entity,
    deliveryLineEntityId,
    deliveryParentRelationId: parent.relationId,
    deliveryItemRelationId: block.roles.item!,
    deliveryQuantityFieldId: block.roles.quantity!,
    deliveryUnitFieldId: block.roles.unit!,
    deliveryUnitCostFieldId: unitCost!,
    deliveryCurrencyFieldId: currency!,
    receivedStateId: block.state.to,
  });
}

/** Every such arrival of a design. */
export const loneDeliveries = (
  revision: VersionedNormalizedApplicationPackage,
) =>
  revision.languageVersion !== 'v6'
    ? []
    : [
        ...new Set(
          revision.operations.flatMap(({ documentPosting: block }) =>
            block?.bindingVersion === STOCK_PRICED_RECEIVE_BINDING_VERSION
              ? revision.relations
                  .filter((r) => r.relationId === block.lines.relation)
                  .map((r) => r.sourceEntity.targetId)
              : [],
          ),
        ),
      ].flatMap((line) => loneDeliveryPath(revision, line) ?? []);

/** The links of such an arrival that can say who supplied it. One added later
 * is optional; an arrival that leaves it empty has no bill (0402). */
export const deliveryAccounts = (
  model: VersionedNormalizedApplicationPackage,
  deliveryEntityId: string,
) =>
  model.relations.filter(
    (r) =>
      r.sourceEntity.targetId === deliveryEntityId &&
      r.targetEntity.targetId !==
        model.package.namespace + ':entity.location' &&
      r.lifecycle === 'active' &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne',
  );

// A priced delivery can have currency even when the original request
// carries only a numeric rate. Never use the delivery currency for both.
export function receiptOrderCurrency(
  model: VersionedNormalizedApplicationPackage,
  entityId: string,
) {
  if (model.languageVersion !== 'v6') return null;
  const id = entityId.replace(':entity.', ':field.') + '_currency';
  return model.fields.some(
    (f) =>
      f.fieldId === id &&
      f.entity.targetId === entityId &&
      f.lifecycle === 'active' &&
      f.presence === 'required' &&
      f.fieldType.kind === 'textFieldType',
  ) &&
    model.logicalFields?.some(
      (f) => f.fieldId === id && f.logicalType === 'currencyCode',
    ) &&
    !model.derivedDecimals?.some((d) => d.fieldId === id) &&
    !model.derivedTotals?.some((d) => d.fieldId === id) &&
    !model.rollups?.some((d) => d.fieldId === id)
    ? id
    : null;
}

// Eligible order inputs for a priced receipt. A raw rate is stored at unit
// price precision, not a money amount, a computed column or a quantity.
export function receiptOrderFields(
  model: VersionedNormalizedApplicationPackage,
  path: NonNullable<ReturnType<typeof postedDeliveryPath>>,
) {
  if (
    model.languageVersion !== 'v6' ||
    !receiptOrderCurrency(model, path.orderEntityId)
  )
    return { accounts: [], rates: [] };
  const accounts = model.relations.filter(
    (r) =>
      r.sourceEntity.targetId === path.orderEntityId &&
      r.targetEntity.targetId !==
        model.package.namespace + ':entity.location' &&
      r.lifecycle === 'active' &&
      r.required &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne',
  );
  const rates = model.fields.filter(
    (f) =>
      f.entity.targetId === path.orderLineEntityId &&
      f.lifecycle === 'active' &&
      f.presence === 'required' &&
      f.fieldType.kind === 'exactDecimalFieldType' &&
      f.fieldType.precision === 38 &&
      f.fieldType.scale === 18 &&
      f.fieldId !== path.orderQuantityFieldId &&
      !model.derivedDecimals?.some((d) => d.fieldId === f.fieldId) &&
      !model.derivedTotals?.some((d) => d.fieldId === f.fieldId) &&
      !model.rollups?.some((d) => d.fieldId === f.fieldId) &&
      !model.logicalFields?.some(
        (d) => d.fieldId === f.fieldId && d.logicalType !== 'decimal',
      ) &&
      !model.entities.some((e) =>
        e.reportSource?.amounts?.some((a) => a.fieldId === f.fieldId),
      ),
  );
  return { accounts, rates };
}
