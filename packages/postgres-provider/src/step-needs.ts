/**
 * OUTSIDE-1-A2: what an action asks of one record, and how it stands, for the
 * page of the record. It answers no question of its own: a condition is asked
 * of the entry of its kind in `RECORD_FACT_ANSWERS`, a guard rule of the very
 * check the action makes, and whether a thing is asked at all of `rulesAsked`.
 * The action judges again under its lock; here nothing is held and nothing is
 * written.
 *
 * What a thing rests on is asked before the thing is: a person who may not read
 * all of it is told that somebody of the company looks at it, met or not, and
 * the question is then not even put to the database.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledAskedWhen } from '../../canonical-model/src/asked-when.js';
import type {
  BoundFormulaValidation,
  BoundValidationAggregate,
  BoundValidationPath,
} from '../../canonical-model/src/formula-validation-bindings.js';
import { namesField } from '../../canonical-model/src/item-costs.js';
import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import {
  clocksRead,
  partsReads,
  recordFactReads,
  type FactCatalogs,
} from '../../canonical-model/src/record-fact.js';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import {
  guardNeedKind,
  type AskedOfThis,
  type NeedKind,
  type StepNeed,
} from '../../canonical-model/src/step-needs.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryExecutionRequest,
} from '../../runtime/src/semantic-query-gateway.js';
import type { RegisteredTransitionOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';
import { creditLimitAnswer } from './credit-limit-fact.js';
import {
  factCatalogs,
  RECORD_FACT_ANSWERS,
  type Asked,
  type ConditionNames,
  type FactAnswer,
  type FactSubject,
} from './record-facts.js';

type View = SemanticQueryExecutionRequest['view'];
type Row = Record<string, unknown>;

/** One thing an action asks, from either of the two places that hold it. */
export type AskedThing = {
  readonly key: string;
  readonly kind: NeedKind;
  readonly askedWhen?: CompiledAskedWhen | undefined;
} & (
  | { readonly guard: BoundFormulaValidation }
  | { readonly condition: CompiledMoveCondition }
);

/** What an action asks and refuses without. What it only warns of is no need. */
export function thingsAsked(
  { effect }: RegisteredTransitionOperationDefinition,
  guards: readonly BoundFormulaValidation[],
): readonly AskedThing[] {
  const some = new Map(
    (effect.guardsAsked ?? []).map((one) => [one.ruleId, one.askedWhen]),
  );
  return [
    ...guards.map((guard) => ({
      key: guard.rule.ruleId,
      kind: guardNeedKind(guard),
      askedWhen: some.get(guard.rule.ruleId),
      guard,
    })),
    ...(effect.conditions ?? []).flatMap((condition, at) =>
      condition.otherwise === 'refuse'
        ? [
            {
              key: String(at),
              kind: condition.kind,
              askedWhen: condition.askedWhen,
              condition,
            },
          ]
        : [],
    ),
  ];
}

/** What a person has to be allowed before any of it is told. */
interface Rests {
  /** Reads of which every record counts. */
  readonly whole: readonly string[];
  /** Reads of this record and of its own lines. */
  readonly own: readonly string[];
  /** Whatever names the fields and links it is worked out from. */
  readonly names: readonly unknown[];
  /** Somebody can be allowed it: false where the release has no such read. */
  readonly known: boolean;
  /** The place on the record that holds a file or a signature. What a signed
   * paper was made from may be any record, so a signature is told only to
   * somebody from whom no role keeps anything. */
  readonly place?: { readonly fieldId: string; readonly signed: boolean };
}
export interface NeedsAt {
  readonly view: View;
  readonly storage: StorageTargetPayloadV1;
  readonly entityId: string;
  /** The text a record of a type is called by, as its sentences use it. */
  readonly titleField: (
    entityId: string,
    queryId?: string,
  ) => string | undefined;
}

const queryOf = (view: View, queryId: string) =>
  registeredSemanticQueryFromPinnedView(view, queryId);
const operationsOf = (catalogs: FactCatalogs) =>
  catalogs.operations as readonly Row[];
/** The read that shows one record of a type; none: nobody can be told. */
const getOf = (catalogs: FactCatalogs, entityId: string) =>
  (
    recordReadQuery(
      {
        operations: catalogs.operations as readonly object[],
        queries: catalogs.queries as readonly object[],
      },
      entityId,
    ) as { readonly queryId?: string } | undefined
  )?.queryId;
/** The record's own lists of lines. */
export const linesOf = (
  { relations }: StorageTargetPayloadV1,
  entityId: string,
): ReadonlySet<string> =>
  new Set(
    relations.flatMap((one) =>
      one.ownership === 'parentScopedChild' && one.targetEntityId === entityId
        ? [one.sourceEntityId]
        : [],
    ),
  );

/** Kinds that look at other records of the record's own type as well. */
const LOOKS_AT_OTHERS: ReadonlySet<NeedKind> = new Set([
  'noOther',
  'creditLimit',
]);

/** What the engine behind a kind works with, where the condition names only the
 * engine's action and not its fields. */
function engineNames(
  condition: CompiledMoveCondition,
  { view, entityId }: NeedsAt,
  catalogs: FactCatalogs,
  queryIds: readonly string[],
): readonly unknown[] {
  const operations = operationsOf(catalogs);
  switch (condition.kind) {
    case 'partsTaken':
    case 'partsBack':
    case 'partsBilled':
      return [
        operations.find((one) => one.operationId === condition.takeOperationId)
          ?.lineStock,
      ];
    case 'notBooked':
      return operations.flatMap(({ booking }) => {
        const b = booking as Row | undefined;
        return b?.resourceEntity === entityId || b?.memberEntity === entityId
          ? [b]
          : [];
      });
    case 'billsPaid': {
      const types = new Set(
        queryIds.map((queryId) => queryOf(view, queryId)?.sourceEntityId),
      );
      return operations.flatMap(({ openItem }) =>
        openItem &&
        [...types].some((type) => type && namesField(openItem, new Set([type])))
          ? [openItem]
          : [],
      );
    }
    // A count names its reads and none of the quantities it adds up.
    case 'countedInFull':
      return (catalogs.queries as readonly Row[]).filter(({ queryId }) =>
        queryIds.includes(String(queryId)),
      );
    default:
      return [];
  }
}

function restsOfThing(at: NeedsAt, thing: AskedThing): Rests {
  const { view, entityId, storage } = at;
  const lines = linesOf(storage, entityId);
  const catalogs = factCatalogs(view);
  if ('guard' in thing) {
    const { guard } = thing;
    const paths: readonly BoundValidationPath[] = guard.paths ?? [];
    const totals: readonly BoundValidationAggregate[] = guard.aggregates ?? [];
    const [evidence] = guard.evidence ?? [];
    return {
      whole: [
        ...paths.map(({ readQueryId }) => readQueryId),
        ...totals
          .filter(({ childEntityId }) => !lines.has(childEntityId))
          .map(({ readQueryId }) => readQueryId),
      ],
      own: totals
        .filter(({ childEntityId }) => lines.has(childEntityId))
        .map(({ readQueryId }) => readQueryId),
      names: [
        guard.rule,
        paths,
        totals,
        ...paths.map((path) =>
          at.titleField(path.targetEntityId, path.readQueryId),
        ),
      ],
      known: (guard.evidence?.length ?? 0) < 2,
      ...(evidence && {
        place: { fieldId: evidence.fieldId, signed: 'kind' in evidence },
      }),
    };
  }
  const { condition } = thing;
  const reads = recordFactReads(condition, entityId, catalogs).map(
    ({ queryId }) => queryId,
  );
  let known = condition.kind === 'textGiven' || reads.length > 0;
  if ('takeOperationId' in condition)
    known = partsReads(condition.takeOperationId, catalogs).figure !== null;
  // The time of a line is a right of its own.
  if (condition.kind === 'clocksStopped')
    for (const line of lines)
      if (
        operationsOf(catalogs).some(
          ({ timeClock }) =>
            (timeClock as Row | undefined)?.entityId === line &&
            (timeClock as Row).operation === 'clockIn',
        )
      ) {
        const [read] = clocksRead(line, catalogs);
        if (read) reads.push(read.queryId);
        else known = false;
      }
  // A record that links here from another company is told to nobody here.
  if (
    condition.kind === 'linkedHereIn' &&
    !oneCompany(
      storage,
      condition.relationId,
      condition.throughLines?.parentRelationId,
    )
  )
    known = false;
  const typeOf = (queryId: string) => queryOf(view, queryId)?.sourceEntityId;
  const isOwn = (queryId: string) => {
    const type = typeOf(queryId);
    return (
      type !== undefined &&
      (lines.has(type) ||
        (type === entityId && !LOOKS_AT_OTHERS.has(condition.kind)))
    );
  };
  return {
    whole: reads.filter((one) => !isOwn(one)),
    own: reads.filter(isOwn),
    names: [
      condition,
      ...engineNames(condition, at, catalogs, reads),
      ...reads.map((queryId) => {
        const type = typeOf(queryId);
        return type && at.titleField(type, queryId);
      }),
    ],
    known,
  };
}

/** Whether these links hold both of their records to one company. */
const oneCompany = (
  { relations, entities }: StorageTargetPayloadV1,
  ...relationIds: readonly (string | undefined)[]
): boolean =>
  relationIds.every((id) => {
    if (id === undefined) return true;
    const link = relations.find(({ relationId }) => relationId === id);
    const column = (entityId?: string) =>
      entities.find((one) => one.entityId === entityId)?.legalEntity?.column;
    const from = column(link?.sourceEntityId);
    const to = column(link?.targetEntityId);
    return (
      from !== undefined &&
      to !== undefined &&
      link!.foreignKey.sourceColumns.includes(from) &&
      link!.foreignKey.targetColumns.includes(to)
    );
  });

/** Every value of a compiled condition that names a read. */
function readsNamed(value: unknown, found: string[] = []): readonly string[] {
  if (Array.isArray(value)) for (const one of value) readsNamed(one, found);
  else if (value && typeof value === 'object')
    for (const [key, one] of Object.entries(value))
      if (key === 'queryId' && typeof one === 'string') found.push(one);
      else readsNamed(one, found);
  return found;
}
/** The same of which records it is asked: a value that is kept from a person
 * is not told by a thing that stands there or does not. */
function restsOfWhen(at: NeedsAt, when: CompiledAskedWhen): Rests {
  const { view, entityId, storage } = at;
  const catalogs = factCatalogs(view);
  const lines = linesOf(storage, entityId);
  const types = [entityId, ...(when.lines ?? []).map((one) => one.entityId)];
  const gets = types.map((type) => getOf(catalogs, type));
  const reads = [
    ...readsNamed([when.known, when.lines]),
    ...gets.flatMap((one) => one ?? []),
  ];
  const isOwn = (queryId: string) => {
    const type = queryOf(view, queryId)?.sourceEntityId;
    return type === entityId || (type !== undefined && lines.has(type));
  };
  return {
    whole: reads.filter((one) => !isOwn(one)),
    own: reads.filter(isOwn),
    names: [when],
    known: gets.every((one) => one !== undefined),
  };
}

export interface RestedThing {
  readonly thing: AskedThing;
  readonly of: Rests;
  readonly when: Rests | null;
}
export const restsOf = (at: NeedsAt, thing: AskedThing): RestedThing => ({
  thing,
  of: restsOfThing(at, thing),
  when: thing.askedWhen ? restsOfWhen(at, thing.askedWhen) : null,
});
/** The reads all of these are decided by. */
export const readsOf = (all: readonly RestedThing[]): readonly string[] => [
  ...new Set(
    all.flatMap(({ of, when }) =>
      [of, ...(when ? [when] : [])].flatMap(({ whole, own }) => [
        ...whole,
        ...own,
      ]),
    ),
  ),
];
/** What this person may read, as it was decided for `readsOf`. */
export interface Allowed {
  readonly granted: ReadonlySet<string>;
  /** Of these, the ones that show them every record. */
  readonly whole: ReadonlySet<string>;
  /** Fields and links that are kept from them. */
  readonly hidden: ReadonlySet<string>;
  /** Whether the figures of a credit limit are theirs to read. */
  readonly creditAmounts: boolean;
  /** Whether files and signatures of records are theirs to see. */
  readonly documents: boolean;
  /** No role of theirs keeps a field, or the records of others, from them. */
  readonly unrestricted: boolean;
  /** Places whose paper or signature is not theirs to see. */
  readonly placesKept: ReadonlySet<string>;
}
const allows = (rests: Rests, allowed: Allowed) =>
  rests.known &&
  rests.own.every((one) => allowed.granted.has(one)) &&
  rests.whole.every((one) => allowed.whole.has(one)) &&
  !namesField(rests.names, allowed.hidden) &&
  (!rests.place ||
    (allowed.documents &&
      !allowed.placesKept.has(rests.place.fieldId) &&
      (!rests.place.signed || allowed.unrestricted)));
/** Whether any of these stands on a place for files or a signature. */
export const placesOf = (all: readonly RestedThing[]) =>
  all.flatMap(({ of }) => of.place ?? []);

/** Whether the action, or a step it runs, may write what a condition reads:
 * then only the press itself can tell. */
function changedByPress(
  { effect }: RegisteredTransitionOperationDefinition,
  when: CompiledAskedWhen,
): boolean {
  return namesField(
    when,
    new Set([
      ...(effect.argumentFieldIds ?? []),
      ...(effect.linkedSteps ?? []).map((step) => step.targetEntityId),
    ]),
  );
}

/** The words of a thing: what it is about, never how it stands. */
export interface NeedWords {
  readonly about?: string;
  readonly what: string;
}

export interface JudgeAt {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly given: FactSubject;
  readonly names: ConditionNames;
  readonly definition: RegisteredTransitionOperationDefinition;
  readonly allowed: Allowed;
  /** The name of the record itself is kept from this person. */
  readonly unnamed: boolean;
  /** Of these things, the ones that are plainly not asked of this record. */
  readonly notAsked: (
    things: readonly AskedThing[],
  ) => Promise<ReadonlySet<AskedThing>>;
  /** What the action's own check of a guard rule refuses for, or null. */
  readonly refusal: (guard: BoundFormulaValidation) => Promise<string | null>;
  /** The refusal of something that cannot be decided at this moment. */
  readonly undecided: (error: unknown) => boolean;
  readonly words: (thing: AskedThing) => NeedWords;
}

/** One condition, by the one function of its kind; `looked`: it was found that
 * this person may not be told, whichever way it stands. */
async function conditionStands(
  at: JudgeAt,
  condition: CompiledMoveCondition,
): Promise<FactAnswer | null | 'looked'> {
  const asked = {
    client: at.client,
    storage: at.storage,
    given: at.given,
    names: at.names,
    condition,
    looks: true as const,
  };
  if (condition.kind === 'creditLimit') {
    if (!at.allowed.creditAmounts) return 'looked';
    const answer = await creditLimitAnswer(
      asked as Asked<typeof condition>,
      'whether',
    );
    if (answer?.unseen) return 'looked';
    return answer?.over ? answer.fact : null;
  }
  return RECORD_FACT_ANSWERS[condition.kind](asked as never);
}

/** What the action asks of this record, as this person may be told. */
export async function judgeNeeds(
  at: JudgeAt,
  all: readonly RestedThing[],
): Promise<readonly StepNeed[]> {
  const told = new Map(
    all.map(({ thing, of, when }) => [
      thing,
      {
        thing: allows(of, at.allowed),
        when: when === null || allows(when, at.allowed),
      },
    ]),
  );
  const pressed = new Set(
    all
      .map(({ thing }) => thing)
      .filter(
        (one) => one.askedWhen && changedByPress(at.definition, one.askedWhen),
      ),
  );
  const left = await at.notAsked(
    all
      .map(({ thing }) => thing)
      .filter(
        (one) => one.askedWhen && told.get(one)!.when && !pressed.has(one),
      ),
  );
  const needs: StepNeed[] = [];
  for (const { thing } of all) {
    if (left.has(thing)) continue;
    const may = told.get(thing)!;
    const asked: AskedOfThis = !may.when
      ? 'unknown'
      : pressed.has(thing)
        ? 'press'
        : 'yes';
    const { key, kind } = thing;
    if (!may.thing) {
      needs.push({ key, kind, asked, state: 'looked' });
      continue;
    }
    const words = at.words(thing);
    const base = { key, kind, asked, ...words };
    try {
      const found =
        'guard' in thing
          ? await at.refusal(thing.guard)
          : await conditionStands(at, thing.condition);
      if (found === 'looked') {
        needs.push({ key, kind, asked, state: 'looked' });
        continue;
      }
      const sentence =
        found === null || typeof found === 'string' ? found : found.sentence;
      needs.push(
        sentence === null
          ? { ...base, state: 'met' }
          : {
              ...base,
              // What the action itself asks for is typed in with it.
              state:
                words.about !== undefined &&
                at.definition.effect.argumentFieldIds?.includes(words.about)
                  ? 'press'
                  : 'missing',
              ...(!at.unnamed && { sentence }),
            },
      );
    } catch (error) {
      if (!at.undecided(error)) throw error;
      needs.push({ ...base, state: 'unread' });
    }
  }
  return needs;
}
