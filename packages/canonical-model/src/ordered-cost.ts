import { z } from 'zod';

import { sourceTitleFieldId } from './due-again-title.js';

/**
 * SMALL-GAPS-271: what is ordered for a record counts beside its posted cost
 * from the order on, until the bill comes. An owner says which line of an
 * order names the record, which amount is its cost and at which stages of the
 * order it counts; nothing of it is guessed from a stage's place or name.
 *
 * An issued bill whose line names the ordered line and has the record as its
 * cost takes the place of what it bills (`stillOrdered`); a supplier's credit
 * that names the bill line gives that back, and a void bill bills nothing. All
 * of it is read when somebody looks. Nothing is posted, stored or added to a
 * posted figure.
 */

/** An older reader would refuse the unknown block. */
export const ORDERED_COST_SURFACE_READER = 231;
/** ORDERED-PARTS-1: quantities and credits; an older reader leaves them out. */
export const ORDERED_PARTS_SURFACE_READER = 246;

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
        /**
         * ORDERED-PARTS-1: the quantity of an ordered line and its unit, and
         * the same of the lines that bill or credit it, one pair for each line
         * type. Absent, what is still to come goes by the amounts.
         */
        quantity: z
          .strictObject({
            fieldId: id,
            unitFieldId: id,
            billed: z
              .array(z.strictObject({ fieldId: id, unitFieldId: id }))
              .min(1)
              .max(16),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(16)
    .optional(),
});
export type OrderedCost = NonNullable<
  z.infer<ReturnType<typeof orderedCostSchemas>['orderedCosts']>
>[number];

/** A quantity on a line, and the unit it is counted in. */
export interface CountedIn {
  readonly fieldId: string;
  readonly unitFieldId: string;
}
/** What a bill and a credit have in common here. */
interface OrderedCostPaper {
  readonly entityId: string;
  readonly lineEntityId: string;
  /** From its line to the paper itself, and to the record. */
  readonly parentRelationId: string;
  readonly costRelationId: string;
  readonly amountFieldId: string;
  readonly currencyFieldId: string;
  readonly stateFieldId: string;
  /** Not issued yet, and taken back: a paper in either changes nothing. */
  readonly notStanding: readonly string[];
  readonly quantity?: CountedIn;
}
/** One bill type that can take the place of what was ordered. */
export interface OrderedCostBill extends OrderedCostPaper {
  /** From the bill's line to the ordered line. */
  readonly orderRelationIds: readonly string[];
}
/** One supplier's credit type whose lines take a cost of the record away. */
export interface OrderedCostCredit extends OrderedCostPaper {
  /** From its line to a line of a bill; none: it gives nothing back. */
  readonly billRelations: readonly {
    readonly relationId: string;
    readonly lineEntityId: string;
  }[];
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
  readonly credits?: readonly OrderedCostCredit[];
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

/** The supplier's papers with lines that cost a record, or credit its cost. */
function costPapers(
  def: unknown,
  entityId: string,
  side: 'debit' | 'credit',
): {
  readonly paper: OrderedCostPaper;
  /** The line's own links to one record of another type. */
  readonly names: (target: string) => readonly string[];
}[] {
  const relations = rows(def, 'relations').filter(active);
  return rows(def, 'openItems').flatMap((item) => {
    const lines = item.lines as Row | undefined;
    // The version in force posts what is issued from now on.
    const [posting] = rows(def, 'openItemPostings')
      .filter((rule) => active(rule) && rule.openItemEntityId === item.entityId)
      .sort((a, b) => Number(b.version) - Number(a.version));
    const cost = (posting?.counterRole as Row | undefined)?.costObjectLink;
    // A customer's invoice brings no cost.
    if (item.direction !== 'payable' || item.side !== side || !lines || !cost)
      return [];
    const parentRelationId = String(lines.relationId);
    const billLine = ref(
      relations.find((r) => r.relationId === parentRelationId)?.sourceEntity,
    );
    const names = (target: string) =>
      relations
        .filter(
          (r) =>
            ref(r.sourceEntity) === billLine &&
            r.cardinality === 'manyToOne' &&
            ref(r.targetEntity) === target,
        )
        .map((r) => String(r.relationId))
        .sort();
    const machine = rows(def, 'stateMachines').find(
      (m) => active(m) && ref(m.entity) === item.entityId,
    );
    const states = item.states as Row;
    return names(entityId).includes(String(cost)) && machine
      ? [
          {
            names,
            paper: {
              entityId: String(item.entityId),
              lineEntityId: billLine,
              parentRelationId,
              costRelationId: String(cost),
              amountFieldId: String(lines.amountFieldId),
              currencyFieldId: String(item.currencyFieldId),
              stateFieldId: stateFieldIdOf(machine),
              notStanding: [String(states.draft), String(states.void)],
            },
          },
        ]
      : [];
  });
}

/** The bill types whose lines can name an ordered line and cost a record. */
export const billsOfOrdered = (
  def: unknown,
  entityId: string,
  lineEntityId: string,
): OrderedCostBill[] =>
  costPapers(def, entityId, 'debit').flatMap(({ paper, names }) => {
    const orderRelationIds = names(lineEntityId);
    return orderRelationIds.length ? [{ ...paper, orderRelationIds }] : [];
  });

/** ORDERED-PARTS-1: the credit types that take a cost of the record away, and
 * the links by which their lines name a line of a bill that brought one. */
export function creditsOfOrdered(
  def: unknown,
  entityId: string,
): OrderedCostCredit[] {
  const lines = [
    ...new Set(
      costPapers(def, entityId, 'debit').map(({ paper }) => paper.lineEntityId),
    ),
  ];
  return costPapers(def, entityId, 'credit').map(({ paper, names }) => ({
    ...paper,
    billRelations: lines.flatMap((lineEntityId) =>
      names(lineEntityId).map((relationId) => ({ relationId, lineEntityId })),
    ),
  }));
}

/** The numbers and units of a line type that may be named as its quantity:
 * no money, and no price with more places than a quantity carries. */
export function quantityFieldsOf(
  def: unknown,
  lineEntityId: string,
): { readonly quantities: readonly Row[]; readonly units: readonly Row[] } {
  const own = rows(def, 'fields').filter(
    (field) => active(field) && ref(field.entity) === lineEntityId,
  );
  const money = new Set(
    rows(def, 'logicalFields')
      .filter(({ logicalType }) => logicalType === 'money')
      .map(({ fieldId }) => fieldId),
  );
  return {
    quantities: own.filter(({ fieldId, fieldType }) => {
      const type = fieldType as Row;
      return (
        type.kind === 'exactDecimalFieldType' &&
        Number(type.scale) <= 9 &&
        !money.has(fieldId)
      );
    }),
    units: own.filter(
      ({ fieldType }) => (fieldType as Row).kind === 'textFieldType',
    ),
  };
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
    const credits = creditsOfOrdered(def, entityId);
    const { quantity } = declared;
    if (quantity) {
      const counts = (line: string, { fieldId, unitFieldId }: CountedIn) => {
        const { quantities, units } = quantityFieldsOf(def, line);
        return (
          quantities.some((field) => field.fieldId === fieldId) &&
          units.some((field) => field.fieldId === unitFieldId)
        );
      };
      if (quantity.fieldId === amountFieldId || !counts(lineEntityId, quantity))
        return no(
          `Choose the quantity of a line of ${orders} and its unit: a number that is no amount of money, and a text.`,
        );
      const papers = [...bills, ...credits];
      const own = (pair: CountedIn) =>
        papers.filter(
          (paper) =>
            pair.fieldId !== paper.amountFieldId &&
            counts(paper.lineEntityId, pair),
        );
      if (
        quantity.billed.some((pair) => own(pair).length !== 1) ||
        new Set(quantity.billed.map((pair) => own(pair)[0]!.entityId)).size !==
          quantity.billed.length
      )
        return no(
          `Choose one quantity with its unit for each bill or credit: a number that is no amount of money, and a text, both on its lines.`,
        );
      if (
        !bills.some((b) => quantity.billed.some((pair) => own(pair)[0] === b))
      )
        return no(
          'Choose the quantity of a bill’s line too, or leave all quantities out.',
        );
    }
    const counted = <T extends OrderedCostPaper>(paper: T): T => {
      const pair = quantity?.billed.find(({ fieldId }) =>
        quantityFieldsOf(def, paper.lineEntityId).quantities.some(
          (field) => field.fieldId === fieldId,
        ),
      );
      return pair ? { ...paper, quantity: pair } : paper;
    };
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
      bills: bills.map(counted),
      ...(credits.length && { credits: credits.map(counted) }),
    };
  });
}

/** Whether an older reader would leave out a part of the figure. */
export const orderedPartsDeclared = (def: unknown): boolean =>
  orderedCostsOf(def).length > 0 &&
  bindOrderedCosts(def).some(({ quantity, credits }) => quantity ?? credits);

/** One line of a standing bill, less what a supplier credited of it. */
export interface BilledPart {
  readonly amount: bigint;
  /** In the ordered line's own unit, less what credits say came back; null:
   * the bill's line says none. */
  readonly quantity: bigint | null;
}
/** Exact decimals are integers of nine places; a cent is seven of them. */
const CENT = 10_000_000n;
const abs = (value: bigint) => (value < 0n ? -value : value);
/** From none of it to all of it, whichever way the amount points. */
const within = (value: bigint, whole: bigint) =>
  whole < 0n
    ? value > 0n
      ? 0n
      : value < whole
        ? whole
        : value
    : value < 0n
      ? 0n
      : value > whole
        ? whole
        : value;

/**
 * ORDERED-PARTS-1: what is still to come of one ordered line. Where it and
 * every part billed carry a quantity in one unit, it is the quantity not
 * billed yet at the ordered price, whatever was charged for the rest;
 * otherwise the ordered amount less what is billed. Never both for one line,
 * never less than nothing, never more than was ordered.
 */
export function stillOrdered(
  amount: bigint,
  quantity: bigint | null,
  parts: readonly BilledPart[],
): {
  readonly rest: bigint;
  readonly billed: bigint;
  readonly counted?: { readonly ordered: bigint; readonly billed: bigint };
} {
  const billed = parts.reduce((sum, part) => sum + part.amount, 0n);
  if (!parts.length) return { rest: amount, billed };
  if (
    quantity === null ||
    quantity <= 0n ||
    parts.some((part) => part.quantity === null)
  )
    return { rest: within(amount - billed, amount), billed };
  const taken = parts.reduce((sum, part) => sum + part.quantity!, 0n);
  // Half to even, on whole cents.
  const share = abs(amount) * within(quantity - taken, quantity);
  const unit = quantity * CENT;
  const twice = (share % unit) * 2n;
  const cents =
    share / unit +
    (twice > unit || (twice === unit && (share / unit) % 2n === 1n) ? 1n : 0n);
  return {
    rest: (amount < 0n ? -cents : cents) * CENT,
    billed,
    counted: { ordered: quantity, billed: taken },
  };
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
      /** Ordered and still to come, per currency. */
      readonly totals: readonly {
        readonly currency: string;
        readonly amount: string;
      }[];
      /** Each with what is still to come of it. */
      readonly lines: readonly OrderedCostLine[];
      /** Ordered lines a standing bill names, whole or in part. */
      readonly billed: readonly BilledLine[];
      /** Left out: goods kept in stock; lines without an amount. */
      readonly stocked: number;
      readonly withoutAmount: number;
      /** Still counted, though a standing bill names the line for no record
       * or for another one. */
      readonly billedElsewhere: number;
      /** Credit lines that give nothing back: they name no bill line, or not
       * in the same record and currency as that line. */
      readonly creditsAside: number;
      /** The stages at which these lines count, with their order's type. */
      readonly stages: readonly {
        readonly orderEntityId: string;
        readonly stateIds: readonly string[];
      }[];
    };
export interface BilledLine extends OrderedCostLine {
  /** What standing bills in the order's currency come to, less credits. */
  readonly billed: string;
  /** Still to come of it, and in no other figure. */
  readonly rest: string;
  /** What suppliers credited of these bills. */
  readonly credited?: string;
  /** Set when it goes by quantity. */
  readonly counted?: {
    readonly ordered: string;
    readonly billed: string;
    readonly unit: string;
    /** A credit said no quantity in this unit, so it gave none back. */
    readonly priceOnly?: true;
  };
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
