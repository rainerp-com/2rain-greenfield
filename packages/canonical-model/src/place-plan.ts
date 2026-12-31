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
import { companyListOf, titlesOf } from './company-lists.js';

export * from './place-plan-schema.js';

/** A number, with the record type at the end of its links. */
export interface BoundNumber extends PlanNumber {
  readonly entityIds: readonly string[];
  /** "Trailer: Empty weight". */
  readonly label: string;
  /** It is the total of lines, added up anew: without a line, or with one that
   * says nothing, it is not known, where the total itself says 0. */
  readonly total?: {
    readonly relationId: string;
    readonly lineEntityId: string;
    /** The list the total itself is shown under: who may not read it is told
     * no sum of its lines. */
    readonly lineQueryId: string;
    /** Absent: how many lines there are. */
    readonly fieldId?: string;
  };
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
/** ROUTES-3B: a role of the trip, and the link that names what it books. */
export interface BoundBooked {
  readonly relationId: string;
  readonly slotId: string;
  /** What the company calls the link. */
  readonly label: string;
}
export interface BoundPlacePlan extends Omit<
  PlacePlan,
  'carriers' | 'limits' | 'books'
> {
  readonly books?: readonly BoundBooked[];
  /** The one read of the trip's bookings; with `books` alone. */
  readonly bookingsQueryId?: string;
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
export const declaresPlannedDays = (def: unknown): boolean =>
  placePlansOf(def).some((one) => one.day !== undefined);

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

/** The list a total is shown under, as `aggregateReadQuery` finds it: the
 * lines' own, whole, and with the field that is added up. (Not that function:
 * this file is read by the schemas, before it.) */
function linesList(def: unknown, entityId: string, fieldId?: string) {
  const found = rows(def, 'queries').find((one) => {
    const filter = one.filter as Json | undefined;
    return (
      active(one) &&
      one.queryType === 'list' &&
      one.tier === 'q0' &&
      !one.readModel &&
      target(one.sourceEntity) === entityId &&
      (!filter || (filter.kind === 'booleanPredicate' && filter.value)) &&
      (fieldId === undefined ||
        rows(one, 'selections').some(({ field }) => target(field) === fieldId))
    );
  });
  return found && String(found.queryId);
}
/** ROUTES-3B: the roles in which one named thing is booked by a type. */
export const rolesThatBook = (def: unknown, ownerEntityId: string) =>
  rows(def, 'operations').flatMap((op) => {
    const b = op.booking as Json | undefined;
    return active(op) &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold' &&
      b.kind === 'unit' &&
      b.ownerEntity === ownerEntityId
      ? [
          {
            slotId: String(b.slotId),
            resourceEntityId: String(b.resourceEntity),
            label: String(op.label ?? b.slotId).replace(/^Hold /u, ''),
          },
        ]
      : [];
  });
const BOOKINGS_READ = 'northstar.booking:protocol.owner_usage_v1';
/** The company's one read of what a record of the type has booked. */
const bookingsReadOf = (def: unknown, ownerEntityId: string) => {
  const found = rows(def, 'queries').filter(
    (one) =>
      active(one) &&
      one.queryType === 'get' &&
      target(one.sourceEntity) === ownerEntityId &&
      (one.readModel as Json | undefined)?.binding === BOOKINGS_READ,
  );
  return found.length === 1 ? String(found[0]!.queryId) : undefined;
};

/** A total that can be added up here, null for one that cannot, and undefined
 * for a number that a record keeps itself. */
export function planTotalOf(
  def: unknown,
  fieldId: string,
): NonNullable<BoundNumber['total']> | null | undefined {
  const worked = (key: string) =>
    rows(def, key).some((one) => one.fieldId === fieldId);
  const total = rows(def, 'rollups').find((one) => one.fieldId === fieldId);
  if (!total)
    return worked('derivedTotals') || worked('calculatedDisplayFields')
      ? null
      : undefined;
  const link = rows(def, 'relations').find(
    (one) => one.relationId === total.relationId && active(one),
  );
  const of =
    total.aggregandFieldId === undefined
      ? undefined
      : String(total.aggregandFieldId);
  if (
    !link ||
    total.source !== undefined ||
    total.filter !== undefined ||
    total.window !== undefined ||
    !(total.operator === 'count' || (total.operator === 'sum' && of)) ||
    (of !== undefined && planTotalOf(def, of) !== undefined)
  )
    return null;
  const lineEntityId = target(link.sourceEntity);
  const lineQueryId = linesList(def, lineEntityId, of);
  if (lineQueryId === undefined) return null;
  return {
    relationId: String(link.relationId),
    lineEntityId,
    lineQueryId,
    ...(total.operator === 'sum' && of !== undefined && { fieldId: of }),
  };
}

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
  const { urgentFieldId, keepFieldId } = plan.day ?? {};
  if (urgentFieldId !== undefined)
    chosen(
      urgentFieldId,
      stop,
      (field) => kindOf(field) === 'integerFieldType',
      'the whole number that says how urgent it is',
    );
  if (
    urgentFieldId !== undefined &&
    [plan.orderFieldId, plan.minutesFieldId].includes(urgentFieldId)
  )
    no(
      'How urgent it is, the order and the minutes there are numbers of their own.',
      urgentFieldId,
    );
  if (keepFieldId !== undefined)
    chosen(
      keepFieldId,
      stop,
      (field) => kindOf(field) === 'booleanFieldType',
      'the yes/no that says it stays where it is',
    );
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
    const kept = rows(def, 'rollups').find(
      (total) => total.fieldId === one.fieldId && total.entityId === at,
    );
    if (!kept && (!field || !isNumber(field)))
      return no(`Choose a number of ${labelOf(def, at)}.`, one.fieldId);
    const word = String((field ?? kept)!.label);
    const total = planTotalOf(def, one.fieldId);
    if (total === null)
      return no(
        `“${word}” is worked out each time it is shown. Choose a number that is typed or kept, or a plain total of lines.`,
        one.fieldId,
      );
    return {
      ...one,
      entityIds,
      ...(total && { total }),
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
  const roles = plan.books ? rolesThatBook(def, trip) : [];
  const books = (plan.books ?? []).map(({ relationId, slotId }) => {
    const link = linkOf(def, relationId, trip);
    const role = roles.find((one) => one.slotId === slotId);
    if (!link || !role || role.resourceEntityId !== target(link.targetEntity))
      return no(
        `Choose a role of ${tripLabel} and a link of ${tripLabel} to what that role books.`,
        relationId,
      );
    loadTypes.add(role.resourceEntityId);
    typed(role.resourceEntityId);
    return { relationId, slotId, label: linkLabel(def, relationId) };
  });
  if (new Set(books.map((one) => one.slotId)).size !== books.length)
    no(`Name each role of ${tripLabel} once.`, trip);
  const bookingsQueryId = books.length ? bookingsReadOf(def, trip) : undefined;
  if (books.length && bookingsQueryId === undefined)
    no(
      `${tripLabel} has no list of its bookings yet: give its roles their buttons first.`,
      trip,
    );
  const words = plan.limits.map((one) => one.label.toLocaleLowerCase('en'));
  if (new Set(words).size !== words.length)
    no('Two limits have the same name.', stop);
  const { books: _said, ...rest } = plan;
  void _said;
  return {
    ...rest,
    ...(books.length && { books, bookingsQueryId: bookingsQueryId! }),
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

/** The plan of one record type, or null where it has none that can stand. */
export function boundPlanOf(
  def: unknown,
  entityId: string,
): BoundPlacePlan | null {
  const plan = placePlansOf(def).find((one) => one.entityId === entityId);
  try {
    return plan ? bindOne(def, plan) : null;
  } catch (error) {
    if (error instanceof PlacePlanRefusal) return null;
    throw error;
  }
}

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

/**
 * All that any answer is worked out from. A time at a stop holds the minutes in
 * which something was moved aside, and "holds" says that a vehicle is full; so
 * whoever may not read one part of it is told nothing of the plan, and never
 * which part that is.
 */
export function planRests(plan: BoundPlacePlan): EngineRests {
  const numbers = plan.limits.flatMap((one) => [
    ...one.amount,
    ...one.counts,
    ...one.most,
  ]);
  const links = (queryId: string, all: readonly string[]) =>
    [...new Set(all)].map((relationId) => ({ queryId, relationId }));
  const first = (all: readonly BoundNumber[]) =>
    all.flatMap(({ path }) => path.slice(0, 1));
  const lists = [
    ...new Set([
      plan.listQueryId,
      plan.tripListQueryId,
      ...plan.loadQueryIds,
      ...numbers.flatMap((one) => one.total?.lineQueryId ?? []),
    ]),
  ];
  return {
    queryIds: lists,
    // One record that is not seen changes what is said of all the others.
    wholeQueryIds: lists,
    // ROUTES-3B: until when it is booked is told to who may read its bookings.
    ...(plan.bookingsQueryId && { readQueryIds: [plan.bookingsQueryId] }),
    fieldIds: [
      ...new Set(
        [
          plan.orderFieldId,
          plan.placeFieldId,
          plan.fromFieldId,
          plan.untilFieldId,
          plan.minutesFieldId,
          plan.leavesFieldId,
          plan.backFieldId,
          plan.startFieldId,
          plan.leftOut.length ? plan.stateFieldId : undefined,
          plan.does?.fieldId,
          ...plan.carriers.map((one) => one.when?.fieldId),
          ...numbers.flatMap((one) => [one.fieldId, one.total?.fieldId]),
        ].filter((one) => one !== undefined),
      ),
    ],
    links: [
      ...links(plan.listQueryId, [
        plan.tripRelationId,
        ...first(plan.limits.flatMap((one) => one.amount)),
      ]),
      ...links(plan.tripListQueryId, [
        ...plan.carriers.map((one) => one.relationId),
        ...(plan.books ?? []).map((one) => one.relationId),
        ...first(plan.limits.flatMap((one) => [...one.counts, ...one.most])),
      ]),
    ],
    nameFieldIds: [
      ...new Set([...plan.titleFieldIds, ...plan.tripTitleFieldIds]),
    ],
  };
}
/** ROUTES-3C: a plan of the day rests on the two fields of its own as well. */
export function planDayRests(plan: BoundPlacePlan): EngineRests {
  const rests = planRests(plan);
  return {
    ...rests,
    fieldIds: [
      ...new Set([
        ...rests.fieldIds,
        ...[plan.day?.urgentFieldId, plan.day?.keepFieldId].filter(
          (one) => one !== undefined,
        ),
      ]),
    ],
  };
}
/** What a person holds who may see every field a plan is worked out from, asked
 * beside its lists wherever a refusal may say why (`CREDIT_AMOUNTS`). */
export const planTold = (stopEntityId: string) => `placePlan:${stopEntityId}`;
export const planHasLoads = (plan: {
  readonly limits: readonly unknown[];
  readonly carriers: readonly unknown[];
}): boolean => plan.limits.length > 0 && plan.carriers.length > 0;
