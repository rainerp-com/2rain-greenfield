/**
 * DEMAND-1: what a company said of its expected numbers, on the list of the
 * record type that holds them, and its one reader. No type, field or trade is
 * named here: every ID comes from the company's own choice. Where the thing is
 * what its orders are made of, the numbers feed the one plan (`made-plan.ts`).
 */
import { mustBeGiven } from './older-may-lack.js';
import { buyingOrdersOf } from './buying-orders.js';
import { enoughDeclared, neededOnOf } from './enough.js';
import { itemFlowsOf, type ItemFlowRead } from './item-flow.js';
import { laterLinks } from './link-later.js';
import { madePlanDeclared } from './made-plan.js';
import { TIMES_A_YEAR, type ExpectedEvery } from './expected-need.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

export const EXPECTED_SURFACE_READER = 306;
/** What tries numbers in a plan apart from the real ones: an older reader would
 * count them in earnest. */
export const EXPECTED_PLAN_SURFACE_READER = 307;

/** Where the past is read: a list with a thing, a number and a day. */
export interface ExpectedPast {
  /** Its link to the thing; the record type it starts at is the past. */
  readonly thing: string;
  readonly amount: string;
  /** On the row, or on the record its lines belong to. */
  readonly day: string;
  /** Its link to that record, for lines. */
  readonly parent?: string | undefined;
  /** The stages in which it does not count, and the field that holds them. */
  readonly stage?:
    { readonly field: string; readonly not: readonly string[] } | undefined;
}
export interface ExpectedDeclaration {
  readonly every: ExpectedEvery;
  readonly ahead: number;
  readonly thing: string;
  readonly day: string;
  readonly likely: string;
  readonly low?: string | undefined;
  readonly high?: string | undefined;
  readonly reason?: string | undefined;
  readonly until?: string | undefined;
  /** The text the button fills with its method; empty on a person's number. */
  readonly madeBy: string;
  readonly name?: string | undefined;
  /** For the estimate only: what really came is told by `eats`. */
  readonly past: ExpectedPast;
  /** The orders these numbers stand for. Their whole lines, open or finished,
   * eat up what was expected; `not`: the stages that do not count. */
  readonly eats: readonly {
    readonly entity: string;
    readonly not?: readonly string[] | undefined;
  }[];
  /** They stand for everything that goes out, also into made parts. */
  readonly everything?: true | undefined;
  /** Its link to a plan: a number with one counts in that plan alone, and only
   * to be looked at beside the real one. */
  readonly plan?: string | undefined;
}
export interface ExpectedNumbers extends ExpectedDeclaration {
  readonly entityId: string;
  readonly thingEntityId: string;
  readonly pastEntityId: string;
  readonly pastParentId: string | null;
  readonly planEntityId: string | null;
}

const relationOf = (def: unknown, id: string | undefined) =>
  rows(def, 'relations').find((one) => active(one) && one.relationId === id);
/** A record of the type can be archived while this link still names it. */
export const keepsAfterArchive = (
  def: unknown,
  entityId: string,
  relationId: string,
): boolean =>
  rows(def, 'operations').some((operation) => {
    const effect = operation.effect as Json | undefined;
    const { afterArchive = [] } = (effect?.keeps ?? {}) as {
      afterArchive?: readonly string[];
    };
    return (
      active(operation) &&
      effect?.kind === 'archiveRecordEffect' &&
      target(effect.entity) === entityId &&
      afterArchive.includes(relationId)
    );
  });
/** The company lets this link change on a saved record. */
export const changesLater = (def: unknown, relationId: string): boolean =>
  laterLinks(def).some((one) => one.relationId === relationId);
/** Every kind of expected numbers of a design. */
export function expectedNumbersOf(def: unknown): readonly ExpectedNumbers[] {
  return rows(def, 'surfaces').flatMap((surface) => {
    const { expected } = (surface.list ?? {}) as {
      expected?: ExpectedDeclaration;
    };
    if (!expected || !active(surface)) return [];
    const thing = relationOf(def, expected.thing);
    const past = relationOf(def, expected.past.thing);
    const parent = relationOf(def, expected.past.parent);
    return thing && past
      ? [
          {
            ...expected,
            entityId: target(thing.sourceEntity),
            thingEntityId: target(thing.targetEntity),
            pastEntityId: target(past.sourceEntity),
            pastParentId: parent ? target(parent.targetEntity) : null,
            planEntityId: expected.plan
              ? target(relationOf(def, expected.plan)?.targetEntity)
              : null,
          },
        ]
      : [];
  });
}
/** Those that count in the plan of what is bought and made, or null. */
export function plannedNumbersOf(def: unknown): ExpectedNumbers | null {
  const orders = buyingOrdersOf(def);
  const item =
    orders && relationOf(def, orders.flow.itemRelationId)?.targetEntity;
  return item
    ? (expectedNumbersOf(def).find(
        (one) => one.thingEntityId === target(item),
      ) ?? null)
    : null;
}
/** Record types whose lines are promised of a kind of thing, but for the one
 * that makes things: its lines are needs of made parts. */
export const orderTypesOf = (def: unknown, thingEntityId: string) => {
  const making = madePlanDeclared(def)?.figure;
  return itemFlowsOf(def).flatMap((flow) => {
    const parent = relationOf(def, flow.parentRelationId);
    return flow.direction === 'demand' &&
      flow.figureId !== making &&
      parent &&
      target(relationOf(def, flow.itemRelationId)?.targetEntity) ===
        thingEntityId
      ? [
          {
            flow,
            entityId: target(parent.targetEntity),
            lineEntityId: target(parent.sourceEntity),
          },
        ]
      : [];
  });
};
/** What is counted of the orders that use the numbers up: how many, what of it
 * went out, and the day. Whoever may not see one of these is told no sum. */
export const countedFieldsOf = (
  def: unknown,
  { everything }: Pick<ExpectedDeclaration, 'everything'>,
  flows: readonly Pick<ItemFlowRead, 'quantityFieldId' | 'settledFieldId'>[],
): readonly string[] => {
  const plan = madePlanDeclared(def);
  const day = neededOnOf(def);
  return [
    ...new Set([
      ...flows.flatMap((flow) => [
        flow.quantityFieldId,
        ...(flow.settledFieldId ? [flow.settledFieldId] : []),
      ]),
      ...(flows.length && day ? [day] : []),
      ...(everything && plan?.due ? [plan.due] : []),
    ]),
  ];
};
/** The same for a design as it is written. What a release serves holds no links:
 * there the engine names the flows it counts (`expected-read.ts`). */
export const eatenFieldsOf = (
  def: unknown,
  { eats, everything }: Pick<ExpectedDeclaration, 'eats' | 'everything'>,
): readonly string[] => {
  const plan = madePlanDeclared(def);
  const flows = itemFlowsOf(def).filter((flow) => {
    const parent = relationOf(def, flow.parentRelationId);
    return (
      flow.direction === 'demand' &&
      (flow.figureId === plan?.figure
        ? everything === true
        : eats.some(({ entity }) => entity === target(parent?.targetEntity)))
    );
  });
  return countedFieldsOf(def, { everything }, flows);
};
/** Where the spare amount of what the numbers are about stands, and the edit
 * that writes it; null where the design keeps none for them. */
export function spareOfNumbers(def: unknown) {
  const planned = plannedNumbersOf(def);
  const spare = planned && enoughDeclared(def)?.spare;
  if (!planned || !spare) return null;
  const entityId = target(
    rows(def, 'fields').find((one) => one.fieldId === spare.field)?.entity,
  );
  const update = rows(def, 'operations').find(
    (operation) =>
      active(operation) &&
      (operation.effect as Json | undefined)?.kind === 'updateRecordEffect' &&
      target((operation.effect as Json).entity) === entityId &&
      operation.operationId ===
        `${entityId.replace(':entity.', ':operation.')}_update`,
  )?.operationId as string | undefined;
  return update ? { planned, spare, entityId, update } : null;
}
export const expectedCreateOf = (def: unknown, entityId: string) =>
  rows(def, 'operations').find(
    (operation) =>
      active(operation) &&
      (operation.effect as Json | undefined)?.kind === 'createRecordEffect' &&
      target((operation.effect as Json).entity) === entityId &&
      operation.operationId ===
        `${entityId.replace(':entity.', ':operation.')}_create`,
  )?.operationId as string | undefined;

/** The record the rows of a type are lines of. */
export const parentOf = (def: unknown, entityId: string) =>
  rows(def, 'relations').find(
    (one) =>
      active(one) &&
      one.ownership === 'parentScopedChild' &&
      target(one.sourceEntity) === entityId,
  );
/** The stages of a type, and the field that holds them. */
export function stagesOfRecord(def: unknown, entityId: string) {
  const machine = rows(def, 'stateMachines').find(
    (one) => active(one) && target(one.entity) === entityId,
  );
  return machine
    ? {
        field: stateFieldIdOf(machine),
        states: rows(machine, 'states').map((state) => ({
          stateId: String(state.stateId),
          label: String(state.label),
        })),
      }
    : null;
}
export const PAST_DAY_DIFFERS =
  'where the past of expected numbers is a kind of order they stand for, it goes by the day the plan itself says an order needs its goods, or one order would count in two weeks';
/** Why these numbers cannot hold, or null. */
export function expectedProblem(
  def: unknown,
  surfaceId: string,
  declared: ExpectedDeclaration,
): string | null {
  const entities = new Map(
    rows(def, 'entities')
      .filter(active)
      .map((one) => [String(one.entityId), one]),
  );
  const link = (id: string | undefined) => {
    const found = relationOf(def, id);
    return found?.cardinality === 'manyToOne' && found.ownership === 'reference'
      ? found
      : undefined;
  };
  const kindOf = (id: string, ...on: readonly string[]) => {
    const field = rows(def, 'fields').find(
      (one) =>
        active(one) && one.fieldId === id && on.includes(target(one.entity)),
    );
    return field ? String((field.fieldType as Json).kind) : null;
  };
  const isNumber = (kind: string | null) =>
    kind === 'exactDecimalFieldType' || kind === 'integerFieldType';
  // Two a year are 0.17 a month: a whole number would make them none, or one.
  const holdsParts = (id: string) =>
    rows(def, 'fields').some(
      (one) =>
        one.fieldId === id &&
        Number((one.fieldType as { scale?: number }).scale ?? 0) > 0,
    );
  const own = link(declared.thing);
  const entityId = target(own?.sourceEntity);
  if (!own || surfaceId !== `${entityId.replace(':entity.', ':surface.')}_list`)
    return 'expected numbers stand on the list of the record type that holds them, which links to one thing';
  /** Its records belong to one company each. */
  const ofCompany = (id: string) =>
    entities.has(id) &&
    rows(def, 'queries').some(
      (one) =>
        active(one) &&
        one.queryId === `${id.replace(':entity.', ':query.')}_list` &&
        Boolean(one.legalEntityScope),
    );
  const { past } = declared;
  const from = link(past.thing);
  const pastId = target(from?.sourceEntity);
  const parent = past.parent ? relationOf(def, past.parent) : undefined;
  const parentId = target(parent?.targetEntity);
  if (
    !from ||
    target(from.targetEntity) !== target(own.targetEntity) ||
    pastId === entityId ||
    !ofCompany(pastId) ||
    !ofCompany(entityId)
  )
    return 'the past of expected numbers is a list whose records belong to a company, that links to the same kind of thing, and is not the expected numbers themselves';
  if (
    past.parent !== undefined &&
    (parent?.ownership !== 'parentScopedChild' ||
      target(parent.sourceEntity) !== pastId)
  )
    return 'the past of expected numbers names the record its lines belong to';
  const on = parent ? [pastId, parentId] : [pastId];
  if (
    !isNumber(kindOf(past.amount, pastId)) ||
    kindOf(past.day, ...on) !== 'dateFieldType'
  )
    return 'the past of expected numbers has a number on each row and a day on it or on its record';
  if (past.stage) {
    const stages = on.map((id) => stagesOfRecord(def, id));
    if (
      !stages.some(
        (one) =>
          one?.field === past.stage!.field &&
          past.stage!.not.every((id) =>
            one.states.some(({ stateId }) => stateId === id),
          ),
      )
    )
      return 'the stages that do not count are those of the past itself';
  }
  const kept = [
    declared.day,
    declared.likely,
    declared.low,
    declared.high,
    declared.reason,
    declared.until,
    declared.madeBy,
    declared.name,
  ].filter((id) => id !== undefined);
  if (new Set(kept).size !== kept.length)
    return 'each part of an expected number stands in a field of its own';
  const kind = (id: string | undefined) =>
    id === undefined ? undefined : kindOf(id, entityId);
  if (
    ![declared.day, declared.until].every((id) =>
      ['dateFieldType', undefined].includes(kind(id) as string | undefined),
    ) ||
    ![declared.likely, declared.low, declared.high].every(
      (id) =>
        id === undefined ||
        (kind(id) === 'exactDecimalFieldType' && holdsParts(id)),
    ) ||
    ![declared.reason, declared.madeBy, declared.name].every((id) =>
      ['textFieldType', undefined].includes(kind(id) as string | undefined),
    )
  )
    return 'an expected number has a day, numbers and texts of its own record type';
  const orders = orderTypesOf(def, target(own.targetEntity));
  for (const eats of declared.eats) {
    const order = orders.find((one) => one.entityId === eats.entity);
    const stages = stagesOfRecord(def, eats.entity)?.states ?? [];
    if (
      !order ||
      eats.not?.some((id) => !stages.some(({ stateId }) => stateId === id))
    )
      return 'expected numbers stand for orders whose lines are promised of the same kind of thing, each with stages of its own that do not count';
    if (
      order.flow.itemRelationId === past.thing &&
      past.day !== neededOnOf(def)
    )
      return PAST_DAY_DIFFERS;
  }
  if (declared.plan !== undefined) {
    const plan = link(declared.plan);
    if (
      !plan ||
      target(plan.sourceEntity) !== entityId ||
      declared.plan === declared.thing ||
      target(plan.targetEntity) === target(own.targetEntity) ||
      !ofCompany(target(plan.targetEntity))
    )
      return 'a plan is a record of the same company that an expected number links to itself';
    if (mustBeGiven(plan))
      return 'the link to a plan stays optional: a number without one counts in earnest';
    if (!keepsAfterArchive(def, target(plan.targetEntity), declared.plan))
      return 'a plan can be archived while its numbers still name it: that is how it is thrown away';
    if (changesLater(def, declared.plan))
      return 'the link to a plan is set when a number is made and never changed afterwards';
  }
  if (declared.ahead > TIMES_A_YEAR[declared.every])
    return 'expected numbers go at most a year ahead';
  return expectedNumbersOf(def).filter(
    (one) => one.thingEntityId === target(own.targetEntity),
  ).length > 1
    ? 'one kind of thing has one kind of expected numbers'
    : null;
}

/** The link that keeps numbers of plans apart on the list of a record type, also
 * after the numbers were taken off there. */
export function planLinkOn(def: unknown, entityId: string): string | null {
  const list = rows(def, 'surfaces').find(
    (one) =>
      one.surfaceId === `${entityId.replace(':entity.', ':surface.')}_list`,
  )?.list as
    { expected?: ExpectedDeclaration; expectedPlan?: string } | undefined;
  return list?.expected?.plan ?? list?.expectedPlan ?? null;
}
export const keepsPlansApart = (def: unknown): boolean =>
  rows(def, 'surfaces').some((one) => {
    const list = (one.list ?? {}) as {
      expected?: ExpectedDeclaration;
      expectedPlan?: string;
    };
    return Boolean(list.expected?.plan ?? list.expectedPlan);
  });
