/**
 * CLOSE-LIST-1: "ready before". A press waits until chosen lists are empty.
 *
 * The design says it once for each press: which saved lists of the company, by
 * which tab, up to which day, and whether a person may go past one with a
 * reason. A list is any saved one: records of a type a company made this
 * morning, or the rows of an engine. An item a person has to do is a record of
 * such a type, and the list is "Not done yet"; there is no item here.
 *
 * What is asked is one fact, `listEmpty` (`record-fact.ts`); where it is asked is
 * one place (`ready-before.ts` of the provider). This file names no press, no
 * list and no engine.
 */
import { z } from 'zod';

import type { BoundCondition, Condition } from './condition.js';
import { linkedListQueryId } from './linked-view-filter.js';
import { engineReadsOf } from './list-conditions.js';
import { active, rows, target, type Json } from './record-fact.js';
import type { ProvidedSource } from './engine-sources.js';
import type { SurfaceList } from './schemas.js';
import { VALIDATION_NODE_VERSION } from './formula-validation.js';

/** A lower runtime does not know the key and would let the press through. */
export const READY_BEFORE_OPERATION_READER = 318;
export const MAX_READY_PRESSES = 64;
export const MAX_READY_CHECKS = 12;
/** What a person can be shown, and so say yes to: more is never gone past. */
export const MOST_GONE_PAST = 100;
export const MAX_PAST_REASON = 500;

export interface ReadyCheck {
  /** A saved list, and one of its tabs; without one, the whole list. */
  readonly surfaceId: string;
  readonly viewId?: string;
  /** Only rows up to the day of the press; a row without a day counts too. */
  readonly untilColumnId?: string;
  /** Only rows that name the record of the press, by this link of the list;
   * without it, all rows of the company. */
  readonly linkId?: string;
  /** Told beside each open row. */
  readonly whoColumnId?: string;
  readonly dueColumnId?: string;
  readonly mayPass?: true;
}
export interface ReadyBefore {
  readonly operationId: string;
  readonly checks: readonly ReadyCheck[];
}
/** One check of a press is one list by one tab. */
export const readyKey = (check: Pick<ReadyCheck, 'surfaceId' | 'viewId'>) =>
  check.viewId ?? check.surfaceId;

export const readyCheckSchema = (id: z.ZodType<string>) =>
  z.strictObject({
    surfaceId: id,
    viewId: id.optional(),
    untilColumnId: id.optional(),
    linkId: id.optional(),
    whoColumnId: id.optional(),
    dueColumnId: id.optional(),
    mayPass: z.literal(true).optional(),
  });
export const readyBeforeSchemas = (id: z.ZodType<string>) => ({
  readyBefore: z
    .array(
      z.strictObject({
        operationId: id,
        checks: z
          .array(readyCheckSchema(id))
          .min(1)
          .max(MAX_READY_CHECKS)
          .refine(
            (all) =>
              new Set(all.map((one) => readyKey(one as ReadyCheck))).size ===
              all.length,
            'readyBefore: a list stands once before a press',
          ),
      }),
    )
    .min(1)
    .max(MAX_READY_PRESSES)
    .refine(
      (all) => new Set(all.map((one) => one.operationId)).size === all.length,
      'readyBefore: one entry per press',
    )
    .optional(),
});

export const readyBeforeOf = (def: unknown): readonly ReadyBefore[] =>
  rows(def, 'readyBefore') as unknown as readonly ReadyBefore[];
export const declaresReadyBefore = (def: unknown): boolean =>
  readyBeforeOf(def).length > 0;

/**
 * Which presses ask, and so can wait. A press by an engine of its own is offered
 * on the day its door asks (`READY_DOORS` of the tests lists every door there is):
 * a check on any other would stand in the design and hold nothing back. A move of a
 * record is asked by the state writer and needs no entry. `day`: the argument that
 * is the day the press is about, for a list cut "up to the day of the press";
 * without it that is the company's today. `undoes`: the press is the way back from
 * another one, which the approver is told.
 *
 * Never here: a change of the design, roles and rights, signing in. A check there
 * that nobody may go past could never be taken off again.
 */
export const PRESSES_THAT_ASK: Readonly<
  Record<string, { readonly day?: string; readonly undoes?: true }>
> = Object.freeze({
  'northstar.ledger:capability.ledger_books_close': { day: 'date' },
  'northstar.ledger:capability.ledger_books_reopen': {
    day: 'date',
    undoes: true,
  },
  'northstar.ledger:capability.ledger_recognition_run': { day: 'date' },
  'northstar.ledger:capability.ledger_recognition_reverse': {},
  'northstar.ledger:capability.general_ledger': {},
  'northstar.booking:capability.commitments': {},
  'northstar.time:capability.entries': {},
  'northstar.worklog:capability.entries': {},
});
/** A press that moves the stock of its own paper says so in its definition, and
 * the engine that moves it asks (`settlePress`), whichever engine that is. */
const movesItsStock = (operation: Json): boolean =>
  /^documentStock\//u.test(
    String((operation.documentPosting as Json | undefined)?.bindingVersion),
  );
/** Time that is over is never held back: a clock that cannot be stopped would
 * write down hours nobody worked. */
const stopsAClock = (operation: Json): boolean =>
  (operation.timeClock as Json | undefined)?.operation === 'clockOut';
const capabilityOf = (operation: unknown): string => {
  const effect = (operation as Json | undefined)?.effect as Json | undefined;
  return target(effect?.capability);
};
export const dayArgumentOf = (operation: unknown): string | undefined =>
  PRESSES_THAT_ASK[capabilityOf(operation)]?.day;

/** Is this press the way back from another one, as opening closed books is? */
export const undoesAPress = (operation: unknown): boolean =>
  PRESSES_THAT_ASK[capabilityOf(operation)]?.undoes === true;

/** The record a press stands on, by its type. */
export const pressedTypeOf = (
  def: unknown,
  operation: Json,
): string | undefined => {
  const effect = operation.effect as Json | undefined;
  if (effect?.entity) return target(effect.entity);
  return target(
    rows(def, 'queries').find((q) => q.queryId === target(operation.readBack))
      ?.sourceEntity,
  );
};
const isCompany = (entityId: string) =>
  entityId.endsWith(':entity.legal_entity');

/** Whether each record of this type is of one company. A type we ship says so
 * by its own get, which asks for the company, and not by `companyOwnership`: a
 * journal is one. */
const ofOneCompany = (def: unknown, entity: Json): boolean =>
  entity.companyOwnership === 'entityOwned' ||
  rows(def, 'queries').some(
    (q) =>
      active(q) &&
      q.queryType === 'get' &&
      target(q.sourceEntity) === entity.entityId &&
      q.queryId ===
        `${String(entity.entityId).replace(':entity.', ':query.')}_get` &&
      (q.legalEntityScope as Json | undefined)?.cardinality === 'exactlyOne',
  );

/** Why a press cannot wait for a list, as the end of a sentence; or null. */
export function readyPressRefusal(
  def: unknown,
  operationId: string,
  /** The compiler's census of machines only a person's generic move moves. */
  guardable: ReadonlySet<string>,
): string | null {
  const operation = rows(def, 'operations').find(
    (one) => one.operationId === operationId,
  );
  if (!active(operation)) return 'it is not in use';
  const effect = operation.effect as Json | undefined;
  if (
    effect?.kind !== 'transitionStateEffect' &&
    effect?.kind !== 'registeredCapabilityEffect'
  )
    return 'it only writes down what a person typed';
  // An engine's press that needs no yes waits as well; nobody goes past there.
  if (
    effect.kind === 'transitionStateEffect' &&
    operation.confirmation !== 'humanRequired'
  )
    return 'nobody reads and confirms it';
  if (stopsAClock(operation)) return 'a running clock can always be stopped';
  if (
    effect.kind === 'registeredCapabilityEffect' &&
    !PRESSES_THAT_ASK[capabilityOf(operation)] &&
    !movesItsStock(operation)
  )
    return 'its engine does not ask for lists yet';
  if (effect.kind === 'transitionStateEffect') {
    const machine = rows(def, 'stateMachines').find((one) =>
      rows(one, 'transitions').some(
        (move) => move.transitionId === target(effect.transition),
      ),
    );
    if (!active(machine) || !guardable.has(String(machine.machineId)))
      return 'the system makes this move by itself';
  }
  // A customer's answer by a link moves the record without the state writer.
  if (
    rows(def, 'customerLinks').some((link) => {
      const purpose = link.purpose as Json | undefined;
      return (
        purpose?.kind === 'decide' &&
        [purpose.approveOperationId, purpose.declineOperationId].includes(
          operationId,
        )
      );
    })
  )
    return 'a customer makes this move by a link';
  const type = pressedTypeOf(def, operation);
  const entity = rows(def, 'entities').find((one) => one.entityId === type);
  if (!type || !active(entity)) return 'it stands on no record';
  if (!isCompany(type) && !ofOneCompany(def, entity))
    return 'its record belongs to every company, and a list is of one';
  return null;
}

type View = SurfaceList['views'][number];
const surfaceOf = (def: unknown, surfaceId: string) =>
  rows(def, 'surfaces').find(
    (one) => one.surfaceId === surfaceId && active(one) && one.list,
  );
const viewerBound = (view: View | undefined) =>
  !!view?.filters.some(({ value }) => typeof value !== 'string');

/** Why all rows of a source cannot be known inside a press; or null. */
export const sourceRefusal = (
  source: ProvidedSource | undefined,
): string | null =>
  !source
    ? 'nothing gives its rows any more'
    : source.speaksOf !== 'now' || source.ofOneRecord
      ? 'its rows are not those of now'
      : source.rows === 'mine'
        ? 'it lists only what is the own of whoever looks'
        : source.answersText
          ? 'it has rows only while somebody searches'
          : source.ownStep
            ? 'its rows are worked out in a step of their own, not while the press waits'
            : source.reaches
              ? 'it goes back only so far, so an older row would not be seen'
              : source.untold || source.elsewhere
                ? 'some of what waits is no row of it'
                : source.judged && !source.tellsAll
                  ? 'it leaves out in silence what the person may not see'
                  : null;

/** A cut by the day of the press, joined to the tab's own condition. */
export function untilCondition(
  condition: BoundCondition | undefined,
  operand: Extract<Condition, { kind: 'required' }>['operand'],
  day: string,
): BoundCondition {
  const schemaVersion = VALIDATION_NODE_VERSION;
  const cut: Condition = {
    kind: 'any',
    schemaVersion,
    terms: [
      {
        kind: 'not',
        schemaVersion,
        term: { kind: 'required', schemaVersion, operand },
      },
      {
        kind: 'comparison',
        schemaVersion,
        operator: 'lessThanOrEqual',
        left: operand,
        right: {
          kind: 'literal',
          schemaVersion,
          scalar: { kind: 'date', value: day },
        } as never,
      },
    ],
  };
  const where = condition?.where;
  return {
    ...condition,
    where: !where
      ? cut
      : {
          kind: 'all',
          schemaVersion,
          terms: where.kind === 'all' ? [...where.terms, cut] : [where, cut],
        },
  };
}
const depthOf = (one: Condition): number =>
  one.kind === 'not'
    ? 1 + depthOf(one.term)
    : one.kind === 'all' || one.kind === 'any'
      ? 1 + Math.max(...one.terms.map(depthOf))
      : 1;
/** Whether the cut above still is a condition a request may carry. */
const roomForUntil = (condition: BoundCondition | undefined): boolean => {
  const where = condition?.where;
  if (!where) return true;
  return where.kind === 'all'
    ? where.terms.length < 8 && depthOf(where) <= 3
    : depthOf(where) <= 2;
};

type Column = SurfaceList['columns'][number];
export interface ReadyColumnOffer {
  readonly columnId: string;
  readonly label: string;
}
/** A link of a list's rows to a record: what "rows that name this record" goes
 * by. Of an engine's rows only a column it can be narrowed by. */
export interface ReadyLinkOffer {
  readonly linkId: string;
  readonly label: string;
  readonly typeIds: readonly string[];
  readonly parent?: true;
}
export function readyLinksOf(
  def: unknown,
  surface: Json,
  source: ProvidedSource | undefined,
): readonly ReadyLinkOffer[] {
  if ((surface.list as Json | undefined)?.source)
    return (source?.columns ?? []).flatMap(({ columnId, label, value }) =>
      value.kind === 'record' && source!.narrowedBy?.includes(columnId)
        ? [{ linkId: columnId, label, typeIds: value.typeIds }]
        : [],
    );
  const listed = target(
    rows(def, 'queries').find((q) => q.queryId === target(surface.dataSource))
      ?.sourceEntity,
  );
  return rows(def, 'relations').flatMap((one): ReadyLinkOffer[] => {
    const type = target(one.targetEntity);
    const parent = one.ownership === 'parentScopedChild';
    return active(one) &&
      target(one.sourceEntity) === listed &&
      (one.cardinality === 'manyToOne' || parent)
      ? [
          {
            linkId: String(one.relationId),
            label: String(
              rows(def, 'entities').find(({ entityId }) => entityId === type)
                ?.label ?? type,
            ),
            typeIds: [type],
            ...(parent && { parent: true as const }),
          },
        ]
      : [];
  });
}
/** A saved list a press can wait for, with what may be said of it. */
export interface ReadyListOffer {
  readonly surfaceId: string;
  readonly label: string;
  readonly views: readonly {
    readonly viewId: string;
    readonly label: string;
  }[];
  readonly days: readonly ReadyColumnOffer[];
  readonly links: readonly ReadyLinkOffer[];
  readonly columns: readonly ReadyColumnOffer[];
}

/** Whether a column of a list is a day, as the design knows it. */
function isDay(
  def: unknown,
  column: Column,
  source: ProvidedSource | undefined,
): boolean {
  if (source)
    return ['date', 'instant'].includes(
      source.columns.find(({ columnId }) => columnId === column.field)?.value
        .kind ?? '',
    );
  if (column.relation || column.figure) return false;
  const kind = (
    rows(def, 'fields').find((one) => one.fieldId === column.field)
      ?.fieldType as Json | undefined
  )?.kind;
  return kind === 'dateFieldType';
}

/** Why a check cannot be asked, in whole words; null when it can. */
export function readyCheckProblem(
  def: unknown,
  check: ReadyCheck,
  sources: ReadonlyMap<string, ProvidedSource>,
  /** The type the press stands on; asked where the rows name its record. */
  pressedType?: string,
): string | null {
  const surface = surfaceOf(def, check.surfaceId);
  if (!surface)
    return `There is no list ${check.surfaceId}. Choose a list that is in use.`;
  const label = String(surface.label);
  const list = surface.list as unknown as SurfaceList;
  const view = list.views.find(({ viewId }) => viewId === check.viewId);
  if (check.viewId && !view) return `“${label}” has no such tab any more.`;
  const named = view ? `“${label}”, tab “${view.label}”,` : `“${label}”`;
  const source = list.source && sources.get(list.source.sourceId);
  const query = rows(def, 'queries').find(
    (one) => one.queryId === target(surface.dataSource),
  );
  const why = list.source
    ? sourceRefusal(source)
    : !active(query) || query.queryType !== 'list'
      ? 'nothing gives its rows any more'
      : query.readModel
        ? 'its figures are worked out by an engine, and only for a page'
        : null;
  if (why) return `No press can wait for ${named} because ${why}.`;
  if (viewerBound(view))
    return `No press can wait for ${named} because it shows each person something else.`;
  if (view?.open || view?.before || view?.band || view?.supply)
    return `No press can wait for ${named} because its tab goes by figures of a page. Make a tab with a condition.`;
  if (
    view?.linked?.some(
      ({ relation }) => linkedListQueryId(list.columns, relation) === null,
    )
  )
    return `${named} goes by a link the list does not show.`;
  const column = (id: string | undefined) =>
    id === undefined
      ? undefined
      : (list.columns.find(({ columnId }) => columnId === id) ?? null);
  const until = column(check.untilColumnId);
  if (
    until === null ||
    column(check.whoColumnId) === null ||
    column(check.dueColumnId) === null
  )
    return `${named} does not show that column. Choose a column of the list.`;
  if (until && !isDay(def, until, source))
    return `“${until.label}” of ${named} is not a day, so its rows cannot be cut by the day of the press.`;
  if (
    check.linkId !== undefined &&
    !readyLinksOf(def, surface, source).some(
      ({ linkId, typeIds }) =>
        linkId === check.linkId &&
        (pressedType === undefined || typeIds.includes(pressedType)),
    )
  )
    return `The rows of ${named} do not name the record of this press by that link.`;
  if (until && !roomForUntil(view?.conditions))
    return `The condition of ${named} is too long to be cut by a day as well. Make it shorter.`;
  return null;
}

/** Whether somebody confirms this press: only there is a place for a reason. */
export const hasAYes = (press: unknown): boolean =>
  (press as Json | undefined)?.confirmation === 'humanRequired';
export const noPlaceForAReason = (label: string): string =>
  `Nobody confirms “${label}”, so there is no place for a reason. Its lists cannot be gone past.`;

/** What does not hold together in a design, in words, or null. It is asked of a
 * design without the pages no company placed (`withoutUnplacedPages`): a press
 * would wait for such a list for ever. */
export function readyBeforeProblem(
  def: unknown,
  sources: () => ReadonlyMap<string, ProvidedSource>,
  guardable: () => ReadonlySet<string>,
): { readonly operationId: string; readonly message: string } | null {
  for (const { operationId, checks } of readyBeforeOf(def)) {
    const press = rows(def, 'operations').find(
      (one) => one.operationId === operationId,
    );
    const label = String(press?.label ?? operationId);
    const why = readyPressRefusal(def, operationId, guardable());
    if (why)
      return {
        operationId,
        message: `“${label}” cannot wait for a list, because ${why}.`,
      };
    if (checks.some(({ mayPass }) => mayPass) && !hasAYes(press))
      return { operationId, message: noPlaceForAReason(label) };
    for (const check of checks) {
      const problem = readyCheckProblem(
        def,
        check,
        sources(),
        press && pressedTypeOf(def, press),
      );
      if (problem)
        return {
          operationId,
          message: `“${label}” waits for a list. ${problem}`,
        };
    }
  }
  return null;
}

/** The lists of a design that a press can wait for. */
export function readyListOffers(
  def: unknown,
  sources: ReadonlyMap<string, ProvidedSource>,
): readonly ReadyListOffer[] {
  return rows(def, 'surfaces').flatMap((surface): ReadyListOffer[] => {
    if (!active(surface) || !surface.list) return [];
    const surfaceId = String(surface.surfaceId);
    const list = surface.list as unknown as SurfaceList;
    const views = [...list.views]
      .sort((a, b) => a.orderKey - b.orderKey)
      .filter(
        ({ viewId }) =>
          readyCheckProblem(def, { surfaceId, viewId }, sources) === null,
      )
      .map(({ viewId, label }) => ({ viewId, label }));
    const whole = readyCheckProblem(def, { surfaceId }, sources) === null;
    if (!views.length && !whole) return [];
    const source = list.source && sources.get(list.source.sourceId);
    const named = ({ columnId, label }: Column) => ({ columnId, label });
    return [
      {
        surfaceId,
        label: String(surface.label),
        views,
        days: list.columns
          .filter((column) => isDay(def, column, source))
          .map(named),
        links: readyLinksOf(def, surface, source),
        columns: list.columns.filter(({ role }) => role !== 'title').map(named),
      },
    ];
  });
}

/** A column as the reader of a list finds it in a row. */
export interface ReadyColumn {
  readonly fieldId: string;
  readonly label: string;
  /** A link: what its record is called, by which list. */
  readonly names?: {
    readonly queryId: string;
    readonly fieldId: string;
    readonly relation: boolean;
  };
}
/** The fact as a release holds it: all that asking it needs. */
export interface CompiledListEmpty {
  readonly kind: 'listEmpty';
  readonly otherwise: 'refuse';
  /** `readyKey`. */
  readonly key: string;
  readonly surfaceId: string;
  readonly viewId?: string;
  readonly label: string;
  readonly queryId: string;
  /** The parameter of the query that says which company, and whether as one or
   * as a list of one; none for a type every company shares. */
  readonly company?: { readonly parameterId: string; readonly many?: true };
  readonly sourceId?: string;
  readonly conditions?: BoundCondition;
  readonly filters: readonly {
    readonly fieldId: string;
    readonly value: string;
  }[];
  readonly linked: readonly {
    readonly fieldId: string;
    readonly queryId: string;
    readonly relationId: string;
    readonly values: readonly string[];
    readonly except?: true;
  }[];
  /** Figures of the catalogue the condition goes by. */
  readonly engine: readonly string[];
  readonly title?: ReadyColumn;
  readonly who?: ReadyColumn;
  readonly due?: ReadyColumn;
  /** The field or column that is cut by the day of the press. */
  readonly until?: string;
  /** Only rows that name the record of the press: the link, whether the rows are
   * its lines. */
  readonly link?: {
    readonly id: string;
    readonly parent?: true;
  };
  readonly mayPass?: true;
}

export function compileListEmpty(
  def: unknown,
  check: ReadyCheck,
): CompiledListEmpty | null {
  const surface = surfaceOf(def, check.surfaceId);
  if (!surface) return null;
  const list = surface.list as unknown as SurfaceList;
  const view = list.views.find(({ viewId }) => viewId === check.viewId);
  const queryId = target(surface.dataSource);
  const scope = rows(def, 'queries').find((one) => one.queryId === queryId)
    ?.legalEntityScope as Json | undefined;
  const parameter = (scope?.operand as Json | undefined)?.parameter;
  const parameterId =
    parameter !== undefined
      ? target(parameter)
      : String((scope?.operand as Json | undefined)?.parameterId ?? '');
  const read = (columnId: string | undefined): ReadyColumn | undefined => {
    const column = list.columns.find((one) => one.columnId === columnId);
    return column
      ? {
          fieldId: column.field,
          label: column.label,
          ...(column.reference && {
            names: {
              queryId: column.reference.query.targetId,
              fieldId: column.reference.labelField.targetId,
              relation: column.relation === true,
            },
          }),
        }
      : undefined;
  };
  const title = read(
    list.columns.find(({ role }) => role === 'title')?.columnId,
  );
  const who = read(check.whoColumnId);
  const due = read(check.dueColumnId);
  const until = read(check.untilColumnId);
  const conditions = view?.conditions as BoundCondition | undefined;
  const child = rows(def, 'relations').some(
    (one) =>
      one.relationId === check.linkId && one.ownership === 'parentScopedChild',
  );
  return {
    kind: 'listEmpty',
    otherwise: 'refuse',
    key: readyKey(check),
    surfaceId: check.surfaceId,
    ...(check.viewId && { viewId: check.viewId }),
    label:
      view && list.views.length > 1
        ? `${String(surface.label)}: ${view.label}`
        : String(surface.label),
    queryId,
    ...(scope && {
      company: {
        parameterId,
        ...(scope.cardinality !== 'exactlyOne' && { many: true as const }),
      },
    }),
    ...(list.source && { sourceId: list.source.sourceId }),
    ...(conditions && { conditions }),
    filters: (view?.filters ?? []).map(({ field, value }) => ({
      fieldId: field,
      value: String(value),
    })),
    linked: (view?.linked ?? []).map((one) => ({
      fieldId: one.field,
      queryId: linkedListQueryId(list.columns, one.relation)!,
      relationId: one.relation,
      values: [...one.values],
      ...(one.except && { except: one.except }),
    })),
    engine: list.source || !conditions ? [] : [...engineReadsOf(conditions)],
    ...(title && { title }),
    ...(who && { who }),
    ...(due && { due }),
    ...(until && { until: until.fieldId }),
    ...(check.linkId && {
      link: { id: check.linkId, ...(child && { parent: true as const }) },
    }),
    ...(check.mayPass && { mayPass: check.mayPass }),
  };
}

/** One press of a release and what it waits for. */
export interface BoundReadyBefore {
  readonly operationId: string;
  readonly entityId: string;
  readonly label: string;
  /** Which argument of the press is its day; none: the company's today. */
  readonly dayArgument?: string;
  readonly checks: readonly CompiledListEmpty[];
}
export const bindReadyBefore = (def: unknown): readonly BoundReadyBefore[] =>
  readyBeforeOf(def).map(({ operationId, checks }) => {
    const operation = rows(def, 'operations').find(
      (one) => one.operationId === operationId,
    )!;
    const day = dayArgumentOf(operation);
    return {
      operationId,
      entityId: pressedTypeOf(def, operation)!,
      label: String(operation.label ?? operationId),
      ...(day && { dayArgument: day }),
      checks: checks.flatMap((check) => compileListEmpty(def, check) ?? []),
    };
  });

/** What the presses of a pinned release wait for. */
export const pinnedReadyBefore = (
  surfacePayload: unknown,
): readonly BoundReadyBefore[] =>
  (
    surfacePayload as {
      readonly readyBefore?: readonly BoundReadyBefore[];
    } | null
  )?.readyBefore ?? [];

/** One list a person goes past: what they were shown, and why. */
export interface GonePast {
  readonly key: string;
  readonly seen: string;
  readonly reason: string;
}

/** One open row as a person may read it. */
export interface OpenRow {
  readonly name: string | null;
  readonly who: string | null;
  readonly due: string | null;
}
/** What asking a list gave. Only `empty` lets a press through by itself. */
export type ListStanding =
  | { readonly state: 'empty' }
  | {
      readonly state: 'open';
      readonly count: number;
      readonly rows: readonly OpenRow[];
      /** Names exactly these rows; none where they are too many to be shown. */
      readonly seen: string | null;
    }
  /** This person may not see all of it: whether it is empty is not told. */
  | { readonly state: 'notAll' }
  | { readonly state: 'tooMany' }
  /** Rows its tab cannot compare: amounts in another currency. */
  | { readonly state: 'notCompared' }
  | { readonly state: 'gone' };

const rowWords = ({ name, who, due }: OpenRow) =>
  [name ?? 'one without a name', who, due && `by ${due}`]
    .filter(Boolean)
    .join(', ');
export const READY_SENTENCES = Object.freeze({
  open: (label: string, count: number, rows: readonly OpenRow[]) =>
    `${label}: ${String(count)} open (${rows.slice(0, 3).map(rowWords).join('; ')}${count > Math.min(3, rows.length) ? '; and more' : ''}).`,
  notAll: (label: string) =>
    `“${label}” could not be looked at: you may not see all of it. Ask somebody who may.`,
  /** For whoever is not there to read it: an automation's log, a company's
   * program. No row, and no number: the right to the press is not the right to
   * the list. */
  held: (label: string) => `“${label}” holds it back.`,
  tooMany: (label: string) =>
    `“${label}” is too large to look at in one go. Give it a tab with fewer rows.`,
  notCompared: (label: string) =>
    `“${label}” holds amounts in a currency its tab does not compare, so nobody can say that it is empty. Give the tab a condition for each currency.`,
  gone: (label: string) =>
    `“${label}” is not there any more, or can no longer be read whole. Take it off this press in Customize, or put the list back.`,
  changed: (label: string) =>
    `“${label}” changed since you looked at it. Look again before you go past it.`,
  notPassable: (label: string) => `“${label}” cannot be gone past.`,
  waits: (press: string, said: readonly string[]) =>
    `${press} waits. ${said.join(' ')} Nothing was changed.`,
  /** The same before anybody pressed. */
  before: (press: string, said: readonly string[]) =>
    `${press} waits. ${said.join(' ')}`,
  passOnPage:
    'Somebody who may do it can go past it with a reason, on the page of the record.',
});
export const standingWords = (
  label: string,
  standing: Exclude<ListStanding, { state: 'empty' }>,
): string =>
  standing.state === 'open'
    ? READY_SENTENCES.open(label, standing.count, standing.rows)
    : READY_SENTENCES[standing.state](label);
