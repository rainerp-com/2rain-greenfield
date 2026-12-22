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
