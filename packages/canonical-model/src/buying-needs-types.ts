/**
 * TICK-ACT-1: what a design orders its items into (BUY-FROM-LIST-1) and what it
 * makes of them (MADE-PLAN-1), with the operations that make those drafts. One
 * walk; null where the design orders nothing from a list.
 */
import { buyingOrdersOf, type BuyingOrders } from './buying-orders.js';
import { madePlanOf, type MadePlan } from './made-plan.js';
import { active, rows, target, type Json } from './record-fact.js';

/** The record types an act works on, and the operations that make them. */
export interface NeedTypes {
  readonly itemEntityId: string;
  readonly orders: BuyingOrders;
  readonly orderEntityId: string;
  readonly orderLineEntityId: string;
  readonly supplierEntityId: string;
  readonly orderCreates: readonly string[];
  readonly plan: MadePlan | null;
  readonly workEntityId: string | null;
  readonly workLineEntityId: string | null;
  readonly workCreates: readonly string[];
}
const createOf = (def: unknown, entityId: string) =>
  rows(def, 'operations').find(
    (operation) =>
      active(operation) &&
      (operation.effect as Json | undefined)?.kind === 'createRecordEffect' &&
      target((operation.effect as Json).entity) === entityId &&
      operation.operationId ===
        `${entityId.replace(':entity.', ':operation.')}_create`,
  )?.operationId as string | undefined;
export function needTypes(def: unknown): NeedTypes | null {
  const orders = buyingOrdersOf(def);
  if (!orders) return null;
  const relation = (relationId: string) =>
    rows(def, 'relations').find((one) => one.relationId === relationId);
  const parent = relation(orders.flow.parentRelationId);
  const itemEntityId = target(
    relation(orders.flow.itemRelationId)?.targetEntity,
  );
  const orderEntityId = target(parent?.targetEntity);
  const orderLineEntityId = target(parent?.sourceEntity);
  const orderCreates = [orderEntityId, orderLineEntityId].flatMap(
    (id) => createOf(def, id) ?? [],
  );
  if (!parent || !itemEntityId || orderCreates.length < 2) return null;
  const plan = madePlanOf(def);
  const work = plan && relation(plan.flow.parentRelationId);
  const workEntityId = work ? target(work.targetEntity) : null;
  const workCreates = work
    ? [target(work.targetEntity), target(work.sourceEntity)].flatMap(
        (id) => createOf(def, id) ?? [],
      )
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
    workLineEntityId:
      work && workCreates.length === 2 ? target(work.sourceEntity) : null,
    workCreates: workCreates.length === 2 ? workCreates : [],
  };
}
