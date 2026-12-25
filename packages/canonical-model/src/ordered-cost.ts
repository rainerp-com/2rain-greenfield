import { z } from 'zod';

import { sourceTitleFieldId } from './due-again-title.js';

/**
 * SMALL-GAPS-271: what is ordered for a record counts beside its posted cost
 * from the order on, until the bill comes. An owner says which line of an
 * order names the record, which amount is its cost and at which stages of the
 * order it counts; nothing of it is guessed from a stage's place or name.
 *
 * An issued bill whose line names the ordered line and has the record as its
 * cost takes the ordered line's place, whatever it comes to; when the bill is
 * void, the ordered line counts again. Both facts are read when somebody
 * looks. Nothing is posted, stored or added to a posted figure.
 */

/** An older reader would refuse the unknown block. */
export const ORDERED_COST_SURFACE_READER = 231;

export const orderedCostSchemas = (id: z.ZodType<string>) => ({
  orderedCosts: z
    .array(
      z.strictObject({
        /** The record type whose cost is told. */
        entityId: id,
        /** From an order's line to that record, or to a line of it. */
        relationId: id,
        /** What the ordered line comes to, on that line. */
        amountFieldId: id,
        /** The order's stages at which it counts. */
        stateIds: z.array(id).min(1).max(12),
      }),
    )
    .min(1)
    .max(16)
    .optional(),
});
export type OrderedCost = NonNullable<
  z.infer<ReturnType<typeof orderedCostSchemas>['orderedCosts']>
>[number];

/** One bill type that can take the place of what was ordered. */
export interface OrderedCostBill {
  readonly entityId: string;
  readonly lineEntityId: string;
  /** From the bill's line to the bill, the ordered line and the record. */
  readonly parentRelationId: string;
  readonly orderRelationIds: readonly string[];
  readonly costRelationId: string;
  readonly amountFieldId: string;
  readonly currencyFieldId: string;
  readonly stateFieldId: string;
  /** Not issued yet, and taken back: a bill in either replaces nothing. */
  readonly notStanding: readonly string[];
}
export interface BoundOrderedCost extends OrderedCost {
  /** Set when the order's line names a line of the record. */
  readonly recordLine?: {
    readonly entityId: string;
    readonly parentRelationId: string;
  };
  readonly lineEntityId: string;
  readonly lineNameFieldId?: string;
  readonly orderEntityId: string;
  readonly orderNameFieldId?: string;
  readonly parentRelationId: string;
  readonly stateFieldId: string;
  readonly currencyFieldId: string;
  /** Goods kept in stock cost the record when they are taken, not here. */
  readonly item?: {
    readonly relationId: string;
    readonly entityId: string;
    readonly policyFieldId: string;
    readonly stockedOptionId: string;
  };
  readonly bills: readonly OrderedCostBill[];
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown) =>
  String((value as { targetId?: unknown } | null | undefined)?.targetId ?? '');
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export const orderedCostsOf = (def: unknown) =>
  rows(def, 'orderedCosts') as unknown as readonly OrderedCost[];

export class OrderedCostRefusal extends Error {
  constructor(
    message: string,
    readonly subject: string,
  ) {
    super(message);
  }
}

/** The derived state field of a machine, stated or by its derived name. */
function stateFieldIdOf(machine: Row): string {
  const stated = (machine.stateField as Row | undefined)?.fieldId;
  if (typeof stated === 'string') return stated;
  const [namespace, local] = String(machine.machineId).split(':');
  return `${namespace!}:derived_state_field.${local!}`;
}

/** The bill types whose lines can name an ordered line and cost a record. */
export function billsOfOrdered(
  def: unknown,
  entityId: string,
  lineEntityId: string,
): OrderedCostBill[] {
  const relations = rows(def, 'relations').filter(active);
  return rows(def, 'openItems').flatMap((item) => {
    const lines = item.lines as Row | undefined;
    // The version in force posts what is issued from now on.
    const [posting] = rows(def, 'openItemPostings')
      .filter((rule) => active(rule) && rule.openItemEntityId === item.entityId)
      .sort((a, b) => Number(b.version) - Number(a.version));
    const cost = (posting?.counterRole as Row | undefined)?.costObjectLink;
    // A customer's invoice brings no cost, and a supplier's credit takes
    // some away; neither stands for work that was ordered.
    if (
      item.direction !== 'payable' ||
      item.side !== 'debit' ||
      !lines ||
      !cost
    )
      return [];
    const parentRelationId = String(lines.relationId);
    const billLine = ref(
      relations.find((r) => r.relationId === parentRelationId)?.sourceEntity,
    );
    const names = (from: Row) =>
      ref(from.sourceEntity) === billLine && from.cardinality === 'manyToOne';
    const orderRelationIds = relations
      .filter((r) => names(r) && ref(r.targetEntity) === lineEntityId)
      .map((r) => String(r.relationId));
    const costs = relations.some(
      (r) =>
        r.relationId === cost && names(r) && ref(r.targetEntity) === entityId,
    );
    const machine = rows(def, 'stateMachines').find(
      (m) => active(m) && ref(m.entity) === item.entityId,
    );
    const states = item.states as Row;
    return costs && orderRelationIds.length && machine
      ? [
          {
            entityId: String(item.entityId),
            lineEntityId: billLine,
            parentRelationId,
            orderRelationIds,
            costRelationId: String(cost),
            amountFieldId: String(lines.amountFieldId),
            currencyFieldId: String(item.currencyFieldId),
            stateFieldId: stateFieldIdOf(machine),
            notStanding: [String(states.draft), String(states.void)],
          },
        ]
      : [];
  });
}

/**
 * The one check and resolution of the block: Customize apply and the compiler
 * call it, so a design is refused in the same words wherever it is written.
 */
export function bindOrderedCosts(def: unknown): readonly BoundOrderedCost[] {
  const relations = rows(def, 'relations').filter(active);
  const entities = rows(def, 'entities').filter(active);
  const fields = rows(def, 'fields').filter(active);
  const label = (id: string) =>
    String(entities.find((e) => e.entityId === id)?.label ?? id);
  const parentOf = (id: string) => {
    const parent = relations.find(
      (r) => r.ownership === 'parentScopedChild' && ref(r.sourceEntity) === id,
    );
    return parent && { relation: parent, entityId: ref(parent.targetEntity) };
  };
  const seen = new Set<string>();
  return orderedCostsOf(def).map((declared): BoundOrderedCost => {
    const { entityId, relationId, amountFieldId, stateIds } = declared;
    const no = (message: string): never => {
      throw new OrderedCostRefusal(message, relationId);
    };
    const record = label(entityId);
    if (!rows(def, 'costObjects').some((type) => type.entityId === entityId))
      return no(
        `${record} does not collect costs yet. Declare that first: “Costs on a record type”.`,
      );
    if (seen.has(relationId))
      return no('This link says already what is ordered.');
    seen.add(relationId);
    const link = relations.find(
      (r) =>
        r.relationId === relationId &&
        r.cardinality === 'manyToOne' &&
        r.ownership === 'reference',
    );
    const lineEntityId = ref(link?.sourceEntity);
    const order = parentOf(lineEntityId);
    const named = ref(link?.targetEntity);
    const recordLine = named === entityId ? undefined : parentOf(named);
    if (
      !link ||
      !order ||
      (named !== entityId && recordLine?.entityId !== entityId)
    )
      return no(
        `Choose a link from the lines of an order to ${record}, or to a line of it.`,
      );
    const orders = label(order.entityId);
    const amount = fields.find(
      (f) => f.fieldId === amountFieldId && ref(f.entity) === lineEntityId,
    );
    const type = amount?.fieldType as Row | undefined;
    if (type?.kind !== 'exactDecimalFieldType' || Number(type.scale) !== 2)
      return no(
        `Choose the amount of a line of ${orders}: a number with two decimal places.`,
      );
    const currencyFieldId = `${order.entityId.replace(':entity.', ':field.')}_currency`;
    if (!fields.some((f) => f.fieldId === currencyFieldId))
      return no(
        `${orders} has no currency, so its amounts cannot stand beside a cost.`,
      );
    const machine = rows(def, 'stateMachines').find(
      (m) => active(m) && ref(m.entity) === order.entityId,
    );
    const states = (machine?.states ?? []) as readonly Row[];
    if (
      !machine ||
      new Set(stateIds).size !== stateIds.length ||
      stateIds.some((id) => !states.some((state) => state.stateId === id))
    )
      return no(`Choose the stages of ${orders} at which it counts.`);
    const bills = billsOfOrdered(def, entityId, lineEntityId);
    if (!bills.length)
      return no(
        `No bill can take the place of what is ordered: the lines of a supplier’s bill need a link to a line of ${orders}, and ${record} as their cost. Without that, the work would count twice once it is billed.`,
      );
    const namespace = entityId.split(':')[0]!;
    const itemEntityId = `${namespace}:entity.item`;
    const items = relations.filter(
      (r) =>
        ref(r.sourceEntity) === lineEntityId &&
        ref(r.targetEntity) === itemEntityId &&
        r.cardinality === 'manyToOne',
    );
    if (items.length > 1)
      return no(
        `A line of ${orders} names two items, so it is not known whether what is ordered is kept in stock.`,
      );
    const lineNameFieldId = sourceTitleFieldId(fields, lineEntityId);
    const orderNameFieldId = sourceTitleFieldId(fields, order.entityId);
    return {
      ...declared,
      ...(recordLine && {
        recordLine: {
          entityId: named,
          parentRelationId: String(recordLine.relation.relationId),
        },
      }),
      lineEntityId,
      ...(lineNameFieldId && { lineNameFieldId }),
      orderEntityId: order.entityId,
      ...(orderNameFieldId && { orderNameFieldId }),
      parentRelationId: String(order.relation.relationId),
      stateFieldId: stateFieldIdOf(machine),
      currencyFieldId,
      ...(items[0] && {
        item: {
          relationId: String(items[0].relationId),
          entityId: itemEntityId,
          policyFieldId: `${namespace}:field.item_inventory_policy`,
          stockedOptionId: `${namespace}:option.item_inventory_policy_stocked`,
        },
      }),
      bills,
    };
  });
}

/** The first refusal of a definition, or null. */
export function orderedCostProblem(def: unknown): OrderedCostRefusal | null {
  if (!orderedCostsOf(def).length) return null;
  try {
    bindOrderedCosts(def);
    return null;
  } catch (error) {
    if (error instanceof OrderedCostRefusal) return error;
    throw error;
  }
}

/** The resolved block of a pinned surface payload, for one record type. */
export const orderedCostsFor = (
  surfacePayload: unknown,
  entityId: string,
): readonly BoundOrderedCost[] =>
  (
    rows(surfacePayload, 'orderedCosts') as unknown as BoundOrderedCost[]
  ).filter((bound) => bound.entityId === entityId);

/** What one record is told. `withheld`: something of it may not be read. */
export type RecordOrdered =
  | { readonly status: 'withheld' }
  /** It, or what is ordered for it, has more lines than one page adds up. */
  | { readonly status: 'tooMany' }
  | {
      readonly status: 'ready';
      /** Ordered and not billed, per currency. */
      readonly totals: readonly {
        readonly currency: string;
        readonly amount: string;
      }[];
      readonly lines: readonly OrderedCostLine[];
      /** Ordered lines a standing bill has taken the place of. */
      readonly billed: readonly BilledLine[];
      /** Left out: goods kept in stock; lines without an amount. */
      readonly stocked: number;
      readonly withoutAmount: number;
      /** Still counted, though a standing bill names the line for no record
       * or for another one. */
      readonly billedElsewhere: number;
    };
export interface BilledLine extends OrderedCostLine {
  /** What standing bills in the order's currency come to. */
  readonly billed: string;
  /** A standing bill is in another currency; the two are not compared. */
  readonly otherCurrency?: true;
}
export interface OrderedCostLine {
  readonly orderEntityId: string;
  readonly orderId: string;
  readonly order: string;
  readonly line: string | null;
  readonly currency: string;
  readonly amount: string;
}
