/**
 * TICK-ACT-1: what a design orders its items into (BUY-FROM-LIST-1) and what it
 * makes of them (MADE-PLAN-1), with the operations that make those drafts. One
 * walk; null where the design orders nothing from a list.
 */
import { buyingOrdersOf } from './buying-orders.js';
import { madePlanOf } from './made-plan.js';
import { active, rows, target } from './record-fact.js';
const createOf = (def, entityId) => rows(def, 'operations').find((operation) => active(operation) &&
    operation.effect?.kind === 'createRecordEffect' &&
    target(operation.effect.entity) === entityId &&
    operation.operationId ===
        `${entityId.replace(':entity.', ':operation.')}_create`)?.operationId;
export function needTypes(def) {
    const orders = buyingOrdersOf(def);
    if (!orders)
        return null;
    const relation = (relationId) => rows(def, 'relations').find((one) => one.relationId === relationId);
    const parent = relation(orders.flow.parentRelationId);
    const itemEntityId = target(relation(orders.flow.itemRelationId)?.targetEntity);
    const orderEntityId = target(parent?.targetEntity);
    const orderLineEntityId = target(parent?.sourceEntity);
    const orderCreates = [orderEntityId, orderLineEntityId].flatMap((id) => createOf(def, id) ?? []);
    if (!parent || !itemEntityId || orderCreates.length < 2)
        return null;
    const plan = madePlanOf(def);
    const work = plan && relation(plan.flow.parentRelationId);
    const workEntityId = work ? target(work.targetEntity) : null;
    const workCreates = work
        ? [target(work.targetEntity), target(work.sourceEntity)].flatMap((id) => createOf(def, id) ?? [])
        : [];
    return {
        itemEntityId,
        orders,
        orderEntityId,
        orderLineEntityId,
        supplierEntityId: target(relation(orders.supplier)?.targetEntity),
        orderCreates,
        plan: workCreates.length === 2 ? plan : null,
        workEntityId: workCreates.length === 2 ? workEntityId : null,
        workLineEntityId: work && workCreates.length === 2 ? target(work.sourceEntity) : null,
        workCreates: workCreates.length === 2 ? workCreates : [],
    };
}
