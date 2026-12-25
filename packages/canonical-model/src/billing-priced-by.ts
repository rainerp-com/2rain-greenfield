import type { AuthoredBillingPlan, BillingPricedBy } from './billing.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * PRICE-KIND-1: whether a plan's `bindings.pricedBy` names what it says, all by
 * declaration: the item is what a tracked role of the billed type hands over,
 * or a to-one link of the billed type; the group is a to-one link of that item,
 * or of the billed type itself; and each names its own record type, exact get
 * and text field, by which a page says its name. Never read by spelling.
 */
export function pricedByResolves(
  def: VersionedNormalizedApplicationPackage,
  plan: AuthoredBillingPlan,
  subject: string,
): boolean {
  const by = plan.bindings?.pricedBy;
  if (!by || def.languageVersion !== 'v6') return false;
  const customer = plan.bindings?.agreedInterval?.customerFieldId;
  const links = (relationId: string, from: string, to: string) =>
    relationId !== customer &&
    def.relations.some(
      (r) =>
        r.relationId === relationId &&
        r.lifecycle === 'active' &&
        r.cardinality === 'manyToOne' &&
        r.ownership !== 'parentScopedChild' &&
        r.sourceEntity.targetId === from &&
        r.targetEntity.targetId === to,
    );
  const isNamed = ({
    entityId,
    queryId,
    nameFieldId,
  }: Pick<
    NonNullable<BillingPricedBy['group']>,
    'entityId' | 'queryId' | 'nameFieldId'
  >) =>
    def.queries.some(
      (q) =>
        q.queryId === queryId &&
        q.queryType === 'get' &&
        q.lifecycle === 'active' &&
        !('readModel' in q && q.readModel) &&
        q.sourceEntity.targetId === entityId &&
        (!q.legalEntityScope ||
          q.legalEntityScope.cardinality === 'exactlyOne') &&
        q.selections.some((s) => s.field.targetId === nameFieldId),
    ) &&
    def.fields.some(
      (f) =>
        f.fieldId === nameFieldId &&
        f.entity.targetId === entityId &&
        f.lifecycle === 'active' &&
        f.fieldType.kind === 'textFieldType',
    );
  const { item, group } = by;
  if (item) {
    const { source } = item;
    const found =
      source.kind === 'link'
        ? links(source.relationId, subject, item.entityId)
        : def.operations.some((op) => {
            const booking =
              op.lifecycle === 'active' && 'booking' in op
                ? op.booking
                : undefined;
            return (
              booking?.slotId === source.slotId &&
              booking.kind === 'unit' &&
              booking.fulfilmentMode === 'tracked' &&
              booking.ownerEntity === subject &&
              booking.resourceEntity === item.entityId
            );
          });
    if (!found || !isNamed(item)) return false;
  }
  return (
    !group ||
    (links(group.relationId, item?.entityId ?? subject, group.entityId) &&
      isNamed(group))
  );
}
