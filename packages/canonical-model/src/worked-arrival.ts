/**
 * GOODS-ODD-1: an arrival's line on which people say how many came and how many
 * of them are refused. The stock engine goes on reading one quantity and one unit
 * cost; here they are two ordinary formulas over what was typed. This is the one
 * place that says a formula may fill them, for whoever admits such a design.
 */
import { active, rows, target, type Json } from './record-fact.js';

/** The two an arrival at a price reads from its line, and no other role. */
const WORKED_ROLES: readonly string[] = ['quantity', 'unitCost'];

/** Whether a formula of the line itself fills this field, so that it is optional
 * there; the stock read refuses a line on which it is still empty. */
export const workedArrivalField = (
  definition: unknown,
  role: string,
  lineEntityId: string,
  fieldId: string,
): boolean =>
  WORKED_ROLES.includes(role) &&
  rows(definition, 'derivedDecimals').some(
    (one) =>
      one.entityId === lineEntityId &&
      one.fieldId === fieldId &&
      one.pricing === undefined,
  );

export interface PricedArrival {
  readonly entityId: string;
  readonly label: string;
  readonly lineEntityId: string;
  readonly quantity: string;
  readonly unitCost: string;
}

/** The record types whose lines bring goods in at a price. */
export const pricedArrivals = (definition: unknown): readonly PricedArrival[] =>
  rows(definition, 'operations').flatMap((operation) => {
    const block = operation.documentPosting as Json | undefined;
    const roles = block?.roles as Json | undefined;
    if (
      !active(operation) ||
      block?.effect !== 'receive' ||
      block.costing !== 'actual' ||
      block.gathers !== undefined ||
      !roles
    )
      return [];
    const entityId = String((block.header as Json).entity);
    const type = rows(definition, 'entities').find(
      (one) => active(one) && one.entityId === entityId,
    );
    const lines = rows(definition, 'relations').find(
      (one) => active(one) && one.relationId === (block.lines as Json).relation,
    );
    return type && lines
      ? [
          {
            entityId,
            label: String(type.label),
            lineEntityId: String(target(lines.sourceEntity)),
            quantity: String(roles.quantity),
            unitCost: String(roles.unitCost),
          },
        ]
      : [];
  });

/** Those whose quantity a formula works out already. */
export const saysRefused = (definition: unknown, one: PricedArrival): boolean =>
  workedArrivalField(definition, 'quantity', one.lineEntityId, one.quantity);

/** Whether these lines are bought in one unit and kept in another: the
 * conversion of that unit already writes what the stock engine reads. */
export const quantityEntriesOf = (
  definition: unknown,
  lineEntityId: string,
): boolean =>
  rows(definition, 'quantityEntries').some(
    (one) => one.entityId === lineEntityId,
  );
