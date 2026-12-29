/**
 * ROUTES-3: the one check of a place plan, for Customize and the compiler
 * alike, and what the running application reads of it: every name, list and
 * linked type worked out once. It knows a stop, a trip and what a load stands
 * on, and nothing of what a company calls them.
 */
import type { EngineRests } from './engine-sources.js';
import type {
  PlacePlan,
  PlanCarrier,
  PlanLimit,
  PlanNumber,
} from './place-plan-schema.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';
import { companyListOf, titlesOf } from './step-deadline.js';

export * from './place-plan-schema.js';

/** A number, with the record type at the end of its links. */
export interface BoundNumber extends PlanNumber {
  readonly entityIds: readonly string[];
  /** "Trailer: Empty weight". */
  readonly label: string;
}
export interface BoundLimit extends Omit<
  PlanLimit,
  'amount' | 'counts' | 'most'
> {
  readonly amount: readonly BoundNumber[];
  readonly counts: readonly BoundNumber[];
  readonly most: readonly BoundNumber[];
}
export interface BoundCarrier extends PlanCarrier {
  readonly entityId: string;
  readonly label: string;
}
export interface BoundPlacePlan extends Omit<PlacePlan, 'carriers' | 'limits'> {
  readonly label: string;
  readonly tripEntityId: string;
  readonly tripLabel: string;
  readonly titleFieldIds: readonly string[];
  readonly tripTitleFieldIds: readonly string[];
  readonly listQueryId: string;
  readonly tripListQueryId: string;
  readonly stateFieldId?: string;
  readonly carriers: readonly BoundCarrier[];
  readonly limits: readonly BoundLimit[];
  /** What the fields are called, for the words of a row. */
  readonly names: Readonly<Record<string, string>>;
  /** The lists of the types that carriers and amounts are read from. */
  readonly loadQueryIds: readonly string[];
}

/** A plain sentence, and what it is about. */
export class PlacePlanRefusal extends Error {
  constructor(
    message: string,
    readonly subject: string,
  ) {
    super(message);
  }
}

export const placePlansOf = (def: unknown) =>
  rows(def, 'placePlans') as unknown as readonly PlacePlan[];
export const declaresPlacePlans = (def: unknown): boolean =>
  placePlansOf(def).length > 0;

export const PLAN_NUMBER_KINDS: readonly string[] = [
  'integerFieldType',
  'exactDecimalFieldType',
];
const kindOf = (field: Json | undefined) =>
  String((field?.fieldType as Json | undefined)?.kind);
const labelOf = (def: unknown, entityId: string) =>
  String(
    rows(def, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const fieldOf = (def: unknown, fieldId: string, entityId: string) =>
  rows(def, 'fields').find(
    (one) =>
      one.fieldId === fieldId && active(one) && target(one.entity) === entityId,
  );
/** A single link of a type to one record of another. */
export const linkOf = (def: unknown, relationId: string, entityId: string) =>
  rows(def, 'relations').find(
    (one) =>
      one.relationId === relationId &&
      active(one) &&
      one.cardinality === 'manyToOne' &&
      target(one.sourceEntity) === entityId,
  );
/** What the company calls a link: its column in the type's own list. */
export const linkLabel = (def: unknown, relationId: string): string => {
  for (const surface of rows(def, 'surfaces')) {
    if (!active(surface)) continue;
    const column = rows(surface.list, 'columns').find(
      (one) => one.field === relationId,
    );
    if (column?.label) return String(column.label);
  }
  const link = rows(def, 'relations').find(
    (one) => one.relationId === relationId,
  );
  return String(link?.label ?? labelOf(def, target(link?.targetEntity)));
};
export const isPlaceField = (def: unknown, fieldId: string): boolean =>
  rows(def, 'connectorBindings').some((one) => one.fieldId === fieldId);
export const isMomentField = (def: unknown, fieldId: string): boolean =>
  rows(def, 'dateTimeFields').some((one) => one.fieldId === fieldId);

/** One ID for one number, wherever it is named. */
export const numberKey = ({ path, fieldId }: PlanNumber): string =>
  [...path, fieldId].join(' ');
export const START_OF_ROUTE = ':start';

function bindOne(def: unknown, plan: PlacePlan): BoundPlacePlan {
  const no = (sentence: string, subject = plan.entityId): never => {
    throw new PlacePlanRefusal(sentence, subject);
  };
  const names: Record<string, string> = {};
  const { entityId: stop } = plan;
  const label = labelOf(def, stop);
  const typed = (entityId: string) => {
    const listQueryId = companyListOf(def, entityId);
    const titles = listQueryId ? titlesOf(def, entityId, listQueryId) : [];
    return listQueryId && titles.length
      ? { listQueryId, titles }
      : no(
          `“${labelOf(def, entityId)}” has to belong to a company, have a name and a list of its own, and be no line of another record.`,
          entityId,
        );
  };
  const own = typed(stop);
  const tripLink = linkOf(def, plan.tripRelationId, stop);
  if (!tripLink || target(tripLink.targetEntity) === stop)
    return no(
      `Choose the link from ${label} to what goes out and comes back.`,
      plan.tripRelationId,
    );
  const trip = target(tripLink.targetEntity);
  const tripLabel = labelOf(def, trip);
  const tripOwn = typed(trip);
  const chosen = (
    fieldId: string,
    entityId: string,
    fits: (field: Json) => boolean,
    what: string,
  ) => {
    const field = fieldOf(def, fieldId, entityId);
    if (!field || !fits(field))
      return no(`Choose ${what} of ${labelOf(def, entityId)}.`, fieldId);
    names[fieldId] = String(field.label);
    return fieldId;
  };
  const place = (field: Json) => isPlaceField(def, String(field.fieldId));
  const moment = (field: Json) => isMomentField(def, String(field.fieldId));
  const isNumber = (field: Json) => PLAN_NUMBER_KINDS.includes(kindOf(field));
  chosen(
    plan.orderFieldId,
    stop,
    (field) => kindOf(field) === 'integerFieldType',
    'the whole number that gives the order',
  );
  chosen(plan.placeFieldId, stop, place, 'the address it is at');
  for (const [fieldId, what] of [
    [plan.fromFieldId, 'the date with a time from which it can be'],
    [plan.untilFieldId, 'the date with a time until which it can be'],
  ] as const)
    if (fieldId !== undefined) chosen(fieldId, stop, moment, what);
  if (plan.fromFieldId !== undefined && plan.fromFieldId === plan.untilFieldId)
    no('“From” and “until” are two dates of their own.', plan.fromFieldId);
  if (plan.minutesFieldId !== undefined)
    chosen(plan.minutesFieldId, stop, isNumber, 'the number of minutes there');
  if (plan.minutesFieldId === plan.orderFieldId)
    no('The order and the minutes there are two numbers.', plan.orderFieldId);
  chosen(plan.leavesFieldId, trip, moment, 'the date with a time it may leave');
  if (plan.backFieldId !== undefined)
    chosen(plan.backFieldId, trip, moment, 'the date with a time it is back');
  if (plan.backFieldId === plan.leavesFieldId)
    no(
      'When it may leave and when it is back are two dates.',
      plan.leavesFieldId,
    );
  chosen(plan.startFieldId, trip, place, 'the address it starts from');
  const machine = rows(def, 'stateMachines').find(
    (one) => active(one) && target(one.entity) === stop,
  );
  const states = rows(machine, 'states').map((one) => String(one.stateId));
  const lost = plan.leftOut.find((one) => !states.includes(one));
  if (lost !== undefined) no(`Choose stages of ${label}.`, lost);

  const optionsOf = (fieldId: string, entityId: string) => {
    const field = fieldOf(def, fieldId, entityId);
    return field && kindOf(field) === 'enumFieldType'
      ? rows(field.fieldType, 'options').map((one) => String(one.optionId))
      : null;
  };
  const { does } = plan;
  if (does) {
    chosen(
      does.fieldId,
      stop,
      (field) => kindOf(field) === 'enumFieldType',
      'the choice that says what is done there',
    );
    const options = optionsOf(does.fieldId, stop) ?? [];
    const all = [...does.brings, ...does.collects, ...does.reloads];
    if (
      new Set(all).size !== all.length ||
      all.some((one) => !options.includes(one)) ||
      does.brings.length + does.collects.length === 0
    )
      no(
        `Give each choice of “${names[does.fieldId]!}” one meaning at most, and say which one brings or collects.`,
        does.fieldId,
      );
  }
  const says = ({
    fieldId,
    optionId,
  }: {
    fieldId: string;
    optionId?: string | undefined;
  }) => {
    const field = fieldOf(def, fieldId, stop);
    const fits =
      optionId === undefined
        ? kindOf(field) === 'booleanFieldType'
        : optionsOf(fieldId, stop)?.includes(optionId);
    if (!field || !fits)
      no(`Choose a yes/no or a choice of ${label}.`, fieldId);
    names[fieldId] = String(field!.label);
  };
  const loadTypes = new Set<string>();
  const carriers = plan.carriers.map((one): BoundCarrier => {
    const link = linkOf(def, one.relationId, trip);
    if (!link)
      return no(
        `Choose a link of ${tripLabel} to what the load stands on.`,
        one.relationId,
      );
    const entityId = target(link.targetEntity);
    typed(entityId);
    loadTypes.add(entityId);
    if (one.when) says(one.when);
    return { ...one, entityId, label: linkLabel(def, one.relationId) };
  });
  const links = plan.carriers.map((one) => one.relationId);
  if (new Set(links).size !== links.length)
    no(`Name each link of ${tripLabel} once.`, links[0]);
  const whens = plan.carriers.map((one) => JSON.stringify(one.when ?? null));
  if (new Set(whens).size !== whens.length)
    no(
      `Say for each thing a load can stand on by which choice of ${label} it stands there, and leave it out for one of them at most.`,
      links.at(-1),
    );
  if (plan.carriers.length > 0 && !does)
    no(
      `Say first which choice of ${label} brings and which one collects.`,
      stop,
    );
  const number = (one: PlanNumber, from: string): BoundNumber => {
    let at = from;
    const entityIds: string[] = [];
    for (const relationId of one.path) {
      const link = linkOf(def, relationId, at);
      if (!link) return no(`Choose a link of ${labelOf(def, at)}.`, relationId);
      at = target(link.targetEntity);
      typed(at);
      loadTypes.add(at);
      entityIds.push(at);
    }
    const field = fieldOf(def, one.fieldId, at);
    if (!field || !isNumber(field))
      return no(`Choose a number of ${labelOf(def, at)}.`, one.fieldId);
    const word = String(field.label);
    return {
      ...one,
      entityIds,
      label: one.path.length
        ? `${linkLabel(def, one.path.at(-1)!)}: ${word}`
        : word,
    };
  };
  const limits = plan.limits.map((one): BoundLimit => {
    if (
      new Set(one.over).size !== one.over.length ||
      one.over.some((relationId) => !links.includes(relationId))
    )
      return no(
        `“${one.label}” is over things a load can stand on: say those first.`,
        one.over[0],
      );
    const about = (list: readonly PlanNumber[]) => {
      if (new Set(list.map(numberKey)).size !== list.length)
        no(`Name each number of “${one.label}” once.`, list[0]!.fieldId);
      return list;
    };
    return {
      ...one,
      amount: about(one.amount).map((n) => number(n, stop)),
      counts: about(one.counts).map((n) => number(n, trip)),
      most: about(one.most).map((n) => number(n, trip)),
    };
  });
  const words = plan.limits.map((one) => one.label.toLocaleLowerCase('en'));
  if (new Set(words).size !== words.length)
    no('Two limits have the same name.', stop);
  return {
    ...plan,
    label,
    tripEntityId: trip,
    tripLabel,
    titleFieldIds: own.titles,
    tripTitleFieldIds: tripOwn.titles,
    listQueryId: own.listQueryId,
    tripListQueryId: tripOwn.listQueryId,
    ...(machine && { stateFieldId: stateFieldIdOf(machine) }),
    carriers,
    limits,
    names,
    loadQueryIds: [...loadTypes].sort().map((one) => typed(one).listQueryId),
  };
}

export const bindPlacePlans = (def: unknown): readonly BoundPlacePlan[] =>
  placePlansOf(def).map((plan) => bindOne(def, plan));

/** The first refusal of a definition, or null. */
export function placePlanProblem(def: unknown): PlacePlanRefusal | null {
  try {
    bindPlacePlans(def);
    return null;
  } catch (error) {
    if (error instanceof PlacePlanRefusal) return error;
    throw error;
  }
}
/** The bound plans of a pinned surface payload; empty when undeclared. */
export const boundPlacePlans = (payload: unknown): readonly BoundPlacePlan[] =>
  rows(payload, 'placePlans') as unknown as readonly BoundPlacePlan[];

/** What the order, the places and the times rest on. */
export function planRests(plan: BoundPlacePlan): EngineRests {
  const whole = [plan.listQueryId];
  const own: EngineRests = {
    queryIds: [plan.listQueryId, plan.tripListQueryId],
    // One stop that is not seen moves every one after it.
    wholeQueryIds: whole,
    fieldIds: [
      plan.orderFieldId,
      plan.placeFieldId,
      plan.leavesFieldId,
      plan.startFieldId,
      ...[
        plan.fromFieldId,
        plan.untilFieldId,
        plan.minutesFieldId,
        plan.backFieldId,
        plan.leftOut.length ? plan.stateFieldId : undefined,
      ].flatMap((one) => one ?? []),
    ],
    links: [{ queryId: plan.listQueryId, relationId: plan.tripRelationId }],
    nameFieldIds: [...plan.titleFieldIds, ...plan.tripTitleFieldIds],
  };
  // Minutes to move something aside tell what stands there.
  return plan.carriers.some((one) => one.asideMinutes !== undefined)
    ? { ...own, ...both(own, loadRests(plan)) }
    : own;
}
const both = (left: EngineRests, right: EngineRests) => {
  const join = (key: 'queryIds' | 'wholeQueryIds' | 'fieldIds') => [
    ...new Set([...(left[key] ?? []), ...(right[key] ?? [])]),
  ];
  return {
    queryIds: join('queryIds'),
    wholeQueryIds: join('wholeQueryIds'),
    fieldIds: join('fieldIds'),
    links: [...(left.links ?? []), ...(right.links ?? [])],
  };
};
/** What stands on it rests on every type and number it is worked out from. */
export function loadRests(plan: BoundPlacePlan): EngineRests {
  const numbers = plan.limits.flatMap((one) => [
    ...one.amount,
    ...one.counts,
    ...one.most,
  ]);
  const first = (queryId: string, all: readonly string[]) =>
    [...new Set(all)].map((relationId) => ({ queryId, relationId }));
  return {
    queryIds: [plan.listQueryId, ...plan.loadQueryIds],
    wholeQueryIds: [plan.listQueryId, ...plan.loadQueryIds],
    fieldIds: [
      ...new Set([
        ...(plan.does ? [plan.does.fieldId] : []),
        ...plan.carriers.flatMap((one) => one.when?.fieldId ?? []),
        ...numbers.map((one) => one.fieldId),
      ]),
    ],
    links: [
      ...first(plan.tripListQueryId, [
        ...plan.carriers.map((one) => one.relationId),
      ]),
      ...first(
        plan.listQueryId,
        plan.limits.flatMap((one) =>
          one.amount.flatMap((n) => n.path.slice(0, 1)),
        ),
      ),
    ],
  };
}
export const planHasLoads = (plan: {
  readonly limits: readonly unknown[];
  readonly carriers: readonly unknown[];
}): boolean => plan.limits.length > 0 && plan.carriers.length > 0;
