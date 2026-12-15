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
