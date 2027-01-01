import type {
  CompiledMoveCondition,
  MoveConditionDefinition,
} from './move-condition.js';

import {
  agreeingLinksOf,
  oneLinksOf,
  type OneLink,
} from './linked-record-facts.js';
import {
  builtInCreditReads,
  compileCreditLimit,
  creditLimitProblem,
} from './credit-limit.js';
import { bankedLinksOf, neverBooks } from './bank-matched.js';
import { billsPaidProblem, compileBillsPaid } from './bills-paid.js';
import {
  compiledLinkedHas,
  linkedHasReads,
  linkedHasWrong,
} from './linked-has.js';
import { amountTold } from './paid-amount.js';
import { relationLinkLabel } from './link-label.js';
import { recordReadQuery } from './record-read-query.js';
import { PROGRESS_REMAINING_CAPABILITY } from './progress-reader.js';
import { isStartingValue } from './starting-value-schema.js';
import { changeablePlace } from './field-changed.js';
import { boundPlanOf, planRests } from './place-plan.js';
import { TIME_ENTRIES_READ_CAPABILITY } from './time-clock.js';
import {
  compileListEmpty,
  readyCheckProblem,
  type CompiledListEmpty,
  type ReadyCheck,
} from './ready-before.js';
import { engineCatalogue } from './engine-sources.js';

/**
 * FACTS-1: what one block knows about a record, as every rule may ask it. One
 * entry for each fact: on which record types it can be asked, how it is
 * compiled, and which reads its sentence rests on. The answer itself, from the
 * database, is the entry of the same name in `record-facts.ts`; a new fact is
 * one entry here and one there.
 *
 * Who may read: the server decides with its own reads, so a move is refused
 * whether or not the person may see why. The sentence says a figure, a count,
 * an item or a name only to a person who holds the reads listed here.
 *
 * A move of a record asks these facts, and any press asks `listEmpty`. A list
 * filter, a printed document and a formula cannot: each would need its own answer
 * to who may read the result later.
 */

export type Json = Record<string, unknown>;
export const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
export const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';
export const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');
/** OUTSIDE-1-A1: what is asked, without of which records it is asked. */
export function whatItAsks<C extends { readonly askedWhen?: unknown }>(
  one: C,
): Omit<C, 'askedWhen'> {
  const { askedWhen, ...asks } = one;
  void askedWhen;
  return asks;
}
/** Whether a record of this type can be booked, by itself or as a member. */
export const isBookedType = (revision: unknown, entityId: string): boolean =>
  rows(revision, 'operations').some((op) => {
    const b = op.booking as Json | undefined;
    return (
      active(op) &&
      (b?.resourceEntity === entityId || b?.memberEntity === entityId)
    );
  });

/** SELL-HOME-1: where a record of a type that is also stock names its item and
 * its place (`documentStock/v6`), or null for a type that is no stock. */
export const stockOfType = (
  operations: readonly unknown[],
  entityId: string,
): { readonly item: string; readonly location: string } | null => {
  for (const operation of operations as readonly Json[]) {
    const block = operation.documentPosting as
      | {
          readonly effect?: string;
          readonly header?: { readonly entity?: string };
          readonly roles?: { readonly item: string; readonly location: string };
        }
      | undefined;
    if (
      active(operation) &&
      block?.effect === 'transfer' &&
      block.header?.entity === entityId &&
      block.roles
    )
      return block.roles;
  }
  return null;
};

export const stateFieldIdOf = (machine: Json) =>
  String(
    (machine.stateField as Json | undefined)?.fieldId ??
      String(machine.machineId).replace(':', ':derived_state_field.'),
  );

// READ-RIGHT-1: the read of the record itself, whatever else reads the type.
const getOf = (revision: unknown, entityId: string) =>
  recordReadQuery(
    {
      operations: rows(revision, 'operations'),
      queries: rows(revision, 'queries'),
    },
    entityId,
  ) as Json | undefined;

export const recordGetOf = getOf;

/** A yes/no field or a choice of a line table, with the choice's answers. */
export interface LineAnswers {
  readonly relationId: string;
  readonly lineEntityId: string;
  readonly label: string;
  readonly readQueryId: string;
  readonly numberFieldId?: string;
  readonly titleFieldId?: string;
  readonly flags: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  readonly choices: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly options: readonly {
      readonly id: string;
      readonly label: string;
    }[];
  }[];
}
/** The line tables of a type whose lines carry an answer a move can look at. */
export function lineAnswersOf(
  revision: unknown,
  entityId: string,
): LineAnswers[] {
  return rows(revision, 'relations').flatMap((r) => {
    if (
      !active(r) ||
      r.ownership !== 'parentScopedChild' ||
      target(r.targetEntity) !== entityId
    )
      return [];
    const lineEntityId = target(r.sourceEntity);
    const get = getOf(revision, lineEntityId);
    const fields = rows(revision, 'fields').filter(
      (f) => active(f) && target(f.entity) === lineEntityId,
    );
    const kindOf = (f: Json) => (f.fieldType as Json | undefined)?.kind;
    // Normalized, the stage is also a field of the lines; it is added once.
    const stages = new Set(rows(revision, 'stateMachines').map(stateFieldIdOf));
    const choices = fields
      .filter(
        (f) => kindOf(f) === 'enumFieldType' && !stages.has(String(f.fieldId)),
      )
      .map((f) => ({
        fieldId: String(f.fieldId),
        label: String(f.label),
        options: rows(f.fieldType, 'options').map((o) => ({
          id: String(o.optionId),
          label: String(o.label),
        })),
      }));
    // A line's own stages are an answer too, given by its moves.
    const machine = rows(revision, 'stateMachines').find(
      (m) => active(m) && target(m.entity) === lineEntityId,
    );
    if (machine)
      choices.push({
        fieldId: stateFieldIdOf(machine),
        label: 'Stage',
        options: rows(machine, 'states').map((s) => ({
          id: String(s.stateId),
          label: String(s.label),
        })),
      });
    const texts = fields.filter((f) => kindOf(f) === 'textFieldType');
    const title = texts.find((f) => f.presence === 'required') ?? texts[0];
    const number = fields.find((f) =>
      String(f.fieldId).endsWith('_line_number'),
    );
    return get && choices.length
      ? [
          {
            relationId: String(r.relationId),
            lineEntityId,
            ...(number ? { numberFieldId: String(number.fieldId) } : {}),
            ...(title ? { titleFieldId: String(title.fieldId) } : {}),
            label: String(
              rows(revision, 'entities').find(
                (e) => e.entityId === lineEntityId,
              )?.label ?? lineEntityId,
            ),
            readQueryId: String(get.queryId),
            flags: fields
              .filter((f) => kindOf(f) === 'booleanFieldType')
              .map((f) => ({
                fieldId: String(f.fieldId),
                label: String(f.label),
              })),
            choices,
          },
        ]
      : [];
  });
}

/** The "take from stock" operation of a type's lines, or null. */
export function takeOperationOf(
  revision: unknown,
  entityId: string,
): string | null {
  const operation = rows(revision, 'operations').find(
    (op) =>
      active(op) &&
      ((op.lineStock as Json | undefined)?.host as Json | undefined)?.entity ===
        entityId,
  );
  return operation ? String(operation.operationId) : null;
}

/** JOB-RIGHT-1: the buttons that bill what those slips took, and on what. */
export function takenBillingOf(revision: unknown, entityId: string) {
  const take = takeOperationOf(revision, entityId);
  return rows(revision, 'documentGenerations').flatMap((button) => {
    const bill = button.target as Json | undefined;
    const lines = bill?.lines as Json | undefined;
    const get = getOf(revision, String(bill?.documentEntityId));
    return take !== null &&
      button.sourceEntityId === entityId &&
      bill?.kind === 'bill' &&
      lines?.kind === 'taken' &&
      lines.takeOperationId === take &&
      get &&
      rows(revision, 'operations').some(
        (op) => active(op) && op.operationId === button.operationId,
      )
      ? [
          {
            label: String(button.label),
            price: {
              priceFieldId: String(lines.priceFieldId),
              currency: bill.currency as { code: string } | { fieldId: string },
            },
            readQueryId: String(get.queryId),
          },
        ]
      : [];
  });
}

/** Whether people clock in on records of this type. */
export const isClockedType = (revision: unknown, entityId: string): boolean =>
  rows(revision, 'operations').some((op) => {
    const clock = op.timeClock as Json | undefined;
    return (
      active(op) &&
      clock?.operation === 'clockIn' &&
      clock.entityId === entityId
    );
  });

/** The linked type's machine and the get that shows one record of it. */
export function linkedStateSource(
  revision: unknown,
  entityId: string,
  relationId: string,
): {
  readonly targetEntityId: string;
  readonly stateFieldId: string;
  readonly stateIds: readonly string[];
  readonly readQueryId: string;
} | null {
  const relation = rows(revision, 'relations').find(
    (r) =>
      r.relationId === relationId &&
      active(r) &&
      r.cardinality === 'manyToOne' &&
      target(r.sourceEntity) === entityId,
  );
  const targetEntityId = target(relation?.targetEntity);
  const machine = rows(revision, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === targetEntityId,
  );
  const owned = (of: string) =>
    rows(revision, 'entities').find((e) => e.entityId === of)
      ?.companyOwnership === 'entityOwned';
  const get = getOf(revision, targetEntityId);
  // Both sides belong to one company, so the read has the record's company.
  if (!machine || !get || !owned(entityId) || !owned(targetEntityId))
    return null;
  return {
    targetEntityId,
    stateFieldId: stateFieldIdOf(machine),
    stateIds: rows(machine, 'states').map((s) => String(s.stateId)),
    readQueryId: String(get.queryId),
  };
}

/** More live records than this are not held still for one action. */
export const MAX_LINKED_HERE = 500;

/** Another record type that links to this one and has stages. */
export interface LinkedHere {
  readonly relationId: string;
  readonly sourceEntityId: string;
  readonly label: string;
  readonly stateFieldId: string;
  readonly states: readonly { readonly id: string; readonly label: string }[];
  readonly readQueryId: string;
  /** PARTS-BY-SECTION-1: it is a line of that type that links here; the stage
   * is the one of the record the line stands on. */
  readonly throughLines?: LinkedThroughLines;
}
export interface LinkedThroughLines {
  readonly lineEntityId: string;
  /** From the line to its record. */
  readonly parentRelationId: string;
}
/**
 * Lines of the record itself are not among them: `linesIn` looks at those.
 *
 * What links here is asked for its own stage; a line without stages of its own
 * for the stage of the record it stands on, and the condition says so
 * (`throughLines`). `through` reads a condition by what it says and never by
 * what the design has now, so one that was approved keeps its meaning and its
 * bytes when the lines get stages later.
 */
export function linkedHereOf(
  revision: unknown,
  entityId: string,
  through?: boolean,
  /** OUTSIDE-1-A3: `shared`: whoever asks looks at the company of what links
   * here itself, so this one may belong to every company. */
  { shared = false }: { readonly shared?: boolean } = {},
): LinkedHere[] {
  const owned = (of: string) => {
    const entity = rows(revision, 'entities').find((e) => e.entityId === of);
    return active(entity) && entity.companyOwnership === 'entityOwned';
  };
  const machineOf = (of: string) =>
    rows(revision, 'stateMachines').find(
      (m) => active(m) && target(m.entity) === of,
    );
  if (!shared && !owned(entityId)) return [];
  return rows(revision, 'relations').flatMap((r) => {
    if (
      !active(r) ||
      r.cardinality !== 'manyToOne' ||
      r.ownership === 'parentScopedChild' ||
      target(r.targetEntity) !== entityId
    )
      return [];
    const from = target(r.sourceEntity);
    const parent =
      (through ?? !machineOf(from))
        ? rows(revision, 'relations').find(
            (p) =>
              active(p) &&
              p.ownership === 'parentScopedChild' &&
              target(p.sourceEntity) === from,
          )
        : undefined;
    if (through && !parent) return [];
    const sourceEntityId = parent ? target(parent.targetEntity) : from;
    if (parent && sourceEntityId === entityId) return [];
    const machine = machineOf(sourceEntityId);
    const get = getOf(revision, sourceEntityId);
    return machine && get && owned(sourceEntityId)
      ? [
          {
            relationId: String(r.relationId),
            sourceEntityId,
            label: parent
              ? `${labelOf(revision, sourceEntityId)} with a line of ${labelOf(revision, from)}`
              : labelOf(revision, sourceEntityId),
            ...(parent && {
              throughLines: {
                lineEntityId: from,
                parentRelationId: String(parent.relationId),
              },
            }),
            stateFieldId: stateFieldIdOf(machine),
            states: rows(machine, 'states').map((s) => ({
              id: String(s.stateId),
              label: String(s.label),
            })),
            readQueryId: String(get.queryId),
          },
        ]
      : [];
  });
}
/** What a condition of the design looks at. */
export const linkedHereBy = (
  revision: unknown,
  entityId: string,
  condition: {
    readonly relationId: string;
    readonly throughLines?: true | undefined;
  },
): LinkedHere | undefined =>
  linkedHereOf(revision, entityId, condition.throughLines === true).find(
    (one) => one.relationId === condition.relationId,
  );
/** PARTS-BY-SECTION-1: an action waits for records by the link of their lines;
 * an older runtime would look for that link on the record itself. */
export function waitsThroughLines(revision: unknown): boolean {
  return rows(revision, 'stateMachines').some((machine) =>
    rows(machine, 'transitions').some((t) =>
      rows(t, 'conditions').some(
        (c) => c.kind === 'linkedHereIn' && c.throughLines === true,
      ),
    ),
  );
}
const labelOf = (revision: unknown, entityId: string) =>
  String(
    rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** A count of the lines of a record type (a progress measure) that can say
 * what is left on each. */
export interface LineCount {
  readonly measureId: string;
  readonly relationId: string;
  readonly lineEntityId: string;
  readonly numberFieldId?: string;
  readonly remainingQueryId: string;
  readonly readQueryIds: readonly string[];
  readonly linesLabel: string;
  readonly countedBy: string;
}
export function lineCountsOf(revision: unknown, entityId: string): LineCount[] {
  const links = rows(revision, 'progressLinks');
  const by = (chosen: readonly Json[]) => [
    ...new Set(
      chosen.map((l) => labelOf(revision, String(l.targetHeaderType))),
    ),
  ];
  return rows(revision, 'progressMeasures').flatMap((measure) => {
    const relation = rows(revision, 'relations').find(
      (r) => active(r) && r.relationId === measure.sourceParentRelation,
    );
    if (target(relation?.targetEntity) !== entityId) return [];
    const remaining = rows(revision, 'queries').find((q) => {
      const model = q.readModel as Json | undefined;
      return (
        active(q) &&
        model?.binding === measure.id &&
        target(model?.capability) === PROGRESS_REMAINING_CAPABILITY
      );
    });
    const queries = (remaining?.readModel as Json | undefined)?.queries as
      Json | undefined;
    const lineEntityId = String(measure.sourceLineType);
    const number = rows(revision, 'fields').find(
      (f) =>
        active(f) &&
        target(f.entity) === lineEntityId &&
        String(f.fieldId).endsWith('_line_number'),
    );
    const counting = by(
      links.filter((l) => l.measureId === measure.id && l.kind !== 'reduce'),
    );
    const cap = measure.cap as Json | undefined;
    const of =
      cap?.kind === 'link'
        ? by(
            links.filter((l) =>
              (cap.linkIds as readonly unknown[]).includes(l.id),
            ),
          )
        : [];
    return remaining && queries && counting.length
      ? [
          {
            measureId: String(measure.id),
            relationId: String(relation!.relationId),
            lineEntityId,
            ...(number ? { numberFieldId: String(number.fieldId) } : {}),
            remainingQueryId: String(remaining.queryId),
            readQueryIds: [
              ...new Set(Object.values(queries).map(target)),
            ].sort(),
            linesLabel: labelOf(revision, lineEntityId),
            countedBy: `${counting.join(', ')}${of.length ? ` (of what ${of.join(', ')} counted)` : ''}`,
          },
        ]
      : [];
  });
}

/** FORM-GAPS-1: the texts the owner built on a record type, one of which an
 * action can ask for. One that is always filled in asks for nothing. */
export function givenTextsOf(
  revision: unknown,
  entityId: string,
): { readonly fieldId: string; readonly label: string }[] {
  return rows(revision, 'fields').flatMap((f) =>
    active(f) &&
    target(f.entity) === entityId &&
    (f.fieldType as Json | undefined)?.kind === 'textFieldType' &&
    f.presence !== 'required' &&
    String(f.fieldId).includes(':field.custom_') &&
    !f.numbering
      ? [{ fieldId: String(f.fieldId), label: String(f.label) }]
      : [],
  );
}

const workedOutFields = (revision: unknown): ReadonlySet<string> =>
  new Set([
    ...['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((section) =>
      rows(revision, section).map((one) => String(one.fieldId)),
    ),
    // LOOKUP-KEEP-1: what was looked up is written by the server alone.
    ...rows(revision, 'resolvedValues')
      .filter(isStartingValue)
      .map((one) => String((one as Json).referenceValueFieldId)),
  ]);

/** JOB-GAPS-276: the optional numbers and amounts the owner built on a record
 * type and a person fills in, one of which an action can ask for. */
export function givenNumbersOf(
  revision: unknown,
  entityId: string,
): { readonly fieldId: string; readonly label: string }[] {
  const workedOut = workedOutFields(revision);
  return rows(revision, 'fields').flatMap((f) =>
    active(f) &&
    target(f.entity) === entityId &&
    ['integerFieldType', 'exactDecimalFieldType'].includes(
      String((f.fieldType as Json | undefined)?.kind),
    ) &&
    f.presence !== 'required' &&
    String(f.fieldId).includes(':field.custom_') &&
    !f.numbering &&
    !workedOut.has(String(f.fieldId))
      ? [{ fieldId: String(f.fieldId), label: String(f.label) }]
      : [],
  );
}
/** CHANGE-ACT: whatever a person fills in on a record type the owner built, of
 * every kind of value; also what is asked of every record since a while, for an
 * older one may lack it. */
export function givenValuesOf(
  revision: unknown,
  entityId: string,
): {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: string;
}[] {
  const workedOut = workedOutFields(revision);
  return rows(revision, 'fields').flatMap((f) =>
    active(f) &&
    target(f.entity) === entityId &&
    String(f.fieldId).includes(':field.custom_') &&
    !f.numbering &&
    !workedOut.has(String(f.fieldId))
      ? [
          {
            fieldId: String(f.fieldId),
            label: String(f.label),
            kind: String((f.fieldType as Json | undefined)?.kind),
          },
        ]
      : [],
  );
}
/** CHANGE-ACT: the operation by which a link of a saved record is changed,
 * where the owner lets it ("May be changed later"). */
function linkSetterOf(
  revision: unknown,
  entityId: string,
  relationId: string,
): {
  readonly label: string;
  readonly operationId: string;
  readonly targetEntityId: string;
} | null {
  const link = rows(revision, 'relations').find(
    (one) =>
      active(one) &&
      one.relationId === relationId &&
      target(one.sourceEntity) === entityId,
  );
  const setter = rows(revision, 'operations').find((one) => {
    const effect = one.effect as Json | undefined;
    return (
      active(one) &&
      effect?.kind === 'setRelationEffect' &&
      effect.later === true &&
      effect.relationId === relationId
    );
  });
  return link && setter
    ? {
        label: relationLinkLabel(revision as never, relationId),
        operationId: String(setter.operationId),
        targetEntityId: target(link.targetEntity),
      }
    : null;
}

/** JOB-GAPS-276: the lists of a record type that people can read. */
export interface LineList {
  readonly relationId: string;
  readonly lineEntityId: string;
  readonly label: string;
  readonly readQueryId: string;
}
export function lineListsOf(revision: unknown, entityId: string): LineList[] {
  return rows(revision, 'relations').flatMap((r) => {
    const lineEntityId = target(r.sourceEntity);
    const get =
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      target(r.targetEntity) === entityId &&
      rows(revision, 'entities').some(
        (e) => active(e) && e.entityId === lineEntityId,
      ) &&
      getOf(revision, lineEntityId);
    return get
      ? [
          {
            relationId: String(r.relationId),
            lineEntityId,
            label: labelOf(revision, lineEntityId),
            readQueryId: String(get.queryId),
          },
        ]
      : [];
  });
}

/** BILL-FIRST-1: by what a record can be told to be the same as another: its
 * texts, dates and links, and the stages another one can be in. */
export interface SameableParts {
  readonly parts: readonly {
    readonly id: string;
    readonly label: string;
    readonly on: 'text' | 'date' | 'link';
  }[];
  readonly stateFieldId: string;
  readonly states: readonly { readonly id: string; readonly label: string }[];
  readonly readQueryId: string;
}
export function sameableOf(
  revision: unknown,
  entityId: string,
): SameableParts | null {
  const entity = rows(revision, 'entities').find(
    (e) => e.entityId === entityId,
  );
  const machine = rows(revision, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  const get = getOf(revision, entityId);
  if (
    !active(entity) ||
    entity.companyOwnership !== 'entityOwned' ||
    !machine ||
    !get
  )
    return null;
  const kinds: Readonly<Record<string, 'text' | 'date'>> = {
    textFieldType: 'text',
    dateFieldType: 'date',
  };
  return {
    parts: [
      ...rows(revision, 'fields').flatMap((field) => {
        const on = kinds[String((field.fieldType as Json | undefined)?.kind)];
        return active(field) && target(field.entity) === entityId && on
          ? [{ id: String(field.fieldId), label: String(field.label), on }]
          : [];
      }),
      ...oneLinksOf(revision, entityId).map((link) => ({
        id: link.relationId,
        label: link.words,
        on: 'link' as const,
      })),
    ],
    stateFieldId: stateFieldIdOf(machine),
    states: rows(machine, 'states').map((state) => ({
      id: String(state.stateId),
      label: String(state.label),
    })),
    readQueryId: String(get.queryId),
  };
}

/** What a fact is asked by: a move of the record, or (CLOSE-LIST-1) any press. */
type Asking = MoveConditionDefinition | ({ kind: 'listEmpty' } & ReadyCheck);
export type CompiledFact = CompiledMoveCondition | CompiledListEmpty;
type Kind = Asking['kind'];
type Declared<K extends Kind> = Extract<Asking, { kind: K }>;
type Compiled<K extends Kind> = Extract<CompiledFact, { kind: K }>;

/** One read a sentence rests on. */
export interface FactRead {
  /** The record type the query names records of, else the query itself: a list
   * that shows more than names never decides whether a record is named. */
  readonly of: string;
  readonly queryId: string;
}
/** The compiled catalogs a request sees. */
export interface FactCatalogs {
  readonly operations: readonly unknown[];
  readonly queries: readonly unknown[];
}
interface RecordFact<K extends Kind> {
  /** Why it cannot be asked of this record type, or null. */
  readonly problem: (
    revision: unknown,
    entityId: string,
    condition: Declared<K>,
  ) => string | null;
  readonly compile: (
    revision: unknown,
    entityId: string,
    condition: Declared<K>,
  ) => Compiled<K> | null;
  readonly reads: (
    condition: Compiled<K>,
    entityId: string,
    catalogs: FactCatalogs,
  ) => readonly FactRead[];
}

/** The compiled get of a record type, as `getOf` finds it in a design. */
const compiledGet = (
  { operations, queries }: FactCatalogs,
  entityId: string,
): FactRead[] => {
  const get = recordReadQuery(
    {
      operations: operations as readonly object[],
      queries: queries as readonly object[],
    },
    entityId,
  ) as Json | undefined;
  return get ? [{ of: entityId, queryId: String(get.queryId) }] : [];
};

/** SELL-HOME-1: the gets of the record types that may have one of these. */
const holderReads = (entityId: string, catalogs: FactCatalogs): FactRead[] =>
  (catalogs.operations as readonly Json[]).flatMap((operation) => {
    if (!active(operation)) return [];
    // The compiled action: its own steps and those of a company rule, joined.
    const effect = operation.effect as {
      readonly entity?: unknown;
      readonly linkedSteps?: readonly {
        readonly operationKind?: string;
        readonly targetEntityId: string;
      }[];
    };
    const opens = operation.opens as { readonly entityId: string } | undefined;
    return [
      ...(effect.linkedSteps?.some(
        (step) =>
          step.operationKind === 'move' && step.targetEntityId === entityId,
      )
        ? [
            {
              of: target(effect.entity),
              queryId: String(operation.readBackQueryId),
            },
          ]
        : []),
      ...(opens ? compiledGet(catalogs, opens.entityId) : []),
    ];
  });

/**
 * What "line 2 (SKU) has 3 not taken" is read from: the line that asks, the
 * slips and returns that settle it, and the item it names. A read the release
 * does not have is a read nobody holds, so nothing is said by it.
 */
export function partsReads(
  takeOperationId: string,
  catalogs: FactCatalogs,
): { readonly figure: readonly FactRead[] | null; readonly item: FactRead[] } {
  const find = (operationId: unknown) =>
    (catalogs.operations as readonly Json[]).find(
      (op) => op.operationId === operationId,
    );
  const binding = find(takeOperationId)?.lineStock as
    | {
        host: { entity: string; lineEntity: string };
        slip: { issueOperation: string };
        return: { returnOperation: string };
      }
    | undefined;
  if (!binding) return { figure: null, item: [] };
  const postingOf = (operationId: string) =>
    find(operationId)?.documentPosting as Json | undefined;
  const headerOf = (operationId: string) =>
    String((postingOf(operationId)?.header as Json | undefined)?.entity);
  const slip = headerOf(binding.slip.issueOperation);
  const back = headerOf(binding.return.returnOperation);
  const figure = [
    binding.host.lineEntity,
    slip,
    `${slip}_lines`,
    back,
    // A return of part of a slip has lines, and the figure rests on them.
    ...(postingOf(binding.return.returnOperation)?.lines
      ? [`${back}_lines`]
      : []),
  ].map((entityId) => compiledGet(catalogs, entityId));
  return {
    figure: figure.every((one) => one.length) ? figure.flat() : null,
    item: compiledGet(
      catalogs,
      `${binding.host.entity.split(':')[0]!}:entity.item`,
    ),
  };
}

/** The read that shows who is clocked in on a record of this type. */
export const clocksRead = (
  entityId: string,
  { queries }: FactCatalogs,
): FactRead[] =>
  (queries as readonly Json[])
    .filter(
      (q) =>
        active(q) &&
        q.sourceEntityId === entityId &&
        target((q.readModel as Json | undefined)?.capability) ===
          TIME_ENTRIES_READ_CAPABILITY,
    )
    .slice(0, 1)
    .map((q) => ({ of: String(q.queryId), queryId: String(q.queryId) }));

const linkedNameOf = (link: OneLink) => ({
  relationId: link.relationId,
  entityId: link.targetEntityId,
  words: link.words,
  ...(link.nameFieldId ? { nameFieldId: link.nameFieldId } : {}),
  readQueryId: link.readQueryId,
});
/** The link, and the line of its record with what each answer is called. */
function activeLink(
  revision: unknown,
  entityId: string,
  c: Declared<'linkedActive'>,
) {
  const link = oneLinksOf(revision, entityId).find(
    (l) => l.relationId === c.relationId,
  );
  if (!link || !c.line) return link ? { link } : null;
  const table = link.lines.find((t) => t.relationId === c.line!.relationId);
  const answers = c.line.answers.flatMap(({ fieldId, value }) => {
    const choice = table?.choices.find((one) => one.fieldId === fieldId);
    const option = choice?.options.find((one) => one.id === value);
    return option
      ? [{ fieldId, value, words: `${choice!.label} is ${option.label}` }]
      : [];
  });
  return table &&
    answers.length === c.line.answers.length &&
    new Set(answers.map((one) => one.fieldId)).size === answers.length
    ? {
        link,
        line: {
          relationId: table.relationId,
          entityId: table.lineEntityId,
          label: table.label,
          answers,
        },
      }
    : null;
}
const agreedLinks = (
  revision: unknown,
  entityId: string,
  c: Declared<'linksAgree'>,
) =>
  agreeingLinksOf(revision, entityId).find(
    (one) =>
      one.through.relationId === c.relationId &&
      one.theirs.relationId === c.theirRelationId &&
      one.own.relationId === c.ownRelationId,
  );

export const RECORD_FACTS: { readonly [K in Kind]: RecordFact<K> } = {
  /** The record this one links to is in one of these stages. */
  linkedIn: {
    problem: (revision, entityId, condition) => {
      const source = linkedStateSource(
        revision,
        entityId,
        condition.relationId,
      );
      return source &&
        condition.stateIds.every((state) => source.stateIds.includes(state))
        ? null
        : 'a linked condition names a link to one record of a type with states that the same company owns and people can read, and states of that type';
    },
    compile: (revision, entityId, c) => {
      const source = linkedStateSource(revision, entityId, c.relationId);
      return source
        ? {
            kind: 'linkedIn',
            relationId: c.relationId,
            targetEntityId: source.targetEntityId,
            targetStateFieldId: source.stateFieldId,
            stateIds: [...c.stateIds],
            readQueryId: source.readQueryId,
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => [{ of: c.targetEntityId, queryId: c.readQueryId }],
  },
  /** No booking of this record is held, confirmed or in use. */
  notBooked: {
    problem: (revision, entityId, condition) =>
      !isBookedType(revision, entityId)
        ? 'only a record type that is booked can be booked'
        : condition.stockLeaves && !condition.nobodyHas
          ? 'how the stock leaves is said only beside "nothing has it"'
          : null,
    compile: (_revision, _entityId, c) => whatItAsks(c),
    // Each booking's own record type decides whether its record is named.
    reads: (c, entityId, catalogs) => [
      ...(catalogs.operations as readonly Json[]).flatMap((operation) => {
        const b = operation.booking as
          | {
              ownerEntity?: string;
              resourceEntity?: string;
              memberEntity?: string;
            }
          | undefined;
        return active(operation) &&
          b?.ownerEntity &&
          (b.resourceEntity === entityId || b.memberEntity === entityId)
          ? [
              {
                of: b.ownerEntity,
                queryId: String(operation.readBackQueryId),
              },
            ]
          : [];
      }),
      // SELL-HOME-1: every type whose action moves it by a step, or that an
      // action opens with a link to it: each may have it.
      ...(c.nobodyHas ? holderReads(entityId, catalogs) : []),
      // The item and the place of its stock.
      ...(c.nobodyHas && stockOfType(catalogs.operations, entityId)
        ? ['item', 'location'].flatMap((type) =>
            compiledGet(catalogs, `${entityId.split(':')[0]!}:entity.${type}`),
          )
        : []),
    ],
  },
  /** Every line, or every marked line, has one of these answers. */
  linesIn: {
    problem: (revision, entityId, condition) => {
      const table = lineAnswersOf(revision, entityId).find(
        (one) => one.relationId === condition.relationId,
      );
      const choice = table?.choices.find(
        (one) => one.fieldId === condition.fieldId,
      );
      return !choice ||
        !condition.values.every((value) =>
          choice.options.some((option) => option.id === value),
        ) ||
        (condition.whenFieldId &&
          !table!.flags.some((f) => f.fieldId === condition.whenFieldId))
        ? 'a condition on lines names a line table of the record that people can read, a choice on its lines and answers of that choice'
        : null;
    },
    compile: (revision, entityId, c) => {
      const table = lineAnswersOf(revision, entityId).find(
        (one) => one.relationId === c.relationId,
      );
      const choice = table?.choices.find((one) => one.fieldId === c.fieldId);
      return table && choice
        ? {
            kind: c.kind,
            relationId: c.relationId,
            lineEntityId: table.lineEntityId,
            ...(table.numberFieldId
              ? { numberFieldId: table.numberFieldId }
              : {}),
            ...(table.titleFieldId ? { titleFieldId: table.titleFieldId } : {}),
            ...(c.whenFieldId ? { whenFieldId: c.whenFieldId } : {}),
            fieldId: c.fieldId,
            fieldLabel: choice.label,
            values: [...c.values],
            options: choice.options.map((option) => ({ ...option })),
            ...(c.whenNone ? { whenNone: c.whenNone } : {}),
            readQueryId: table.readQueryId,
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => [{ of: c.lineEntityId, queryId: c.readQueryId }],
  },
  /** What the lines ask for was taken from stock. */
  partsTaken: {
    problem: (revision, entityId) =>
      takeOperationOf(revision, entityId)
        ? null
        : 'only a record type whose lines are taken from stock can wait for them',
    compile: (revision, entityId, c) => {
      const takeOperationId = takeOperationOf(revision, entityId);
      return takeOperationId
        ? { kind: c.kind, takeOperationId, otherwise: c.otherwise }
        : null;
    },
    reads: (c, _entityId, catalogs) => {
      const { figure, item } = partsReads(c.takeOperationId, catalogs);
      return [...(figure ?? []), ...item];
    },
  },
  /** Nobody is clocked in on this record or on a line of it. */
  clocksStopped: {
    problem: (revision, entityId) =>
      isClockedType(revision, entityId)
        ? null
        : 'only a record type people clock in on can wait for the clocks',
    compile: (_revision, _entityId, c) => whatItAsks(c),
    reads: (_c, entityId, catalogs) => clocksRead(entityId, catalogs),
  },
  /** Nothing its slips took is still out. */
  partsBack: {
    problem: (revision, entityId) =>
      takeOperationOf(revision, entityId)
        ? null
        : 'only a record type whose lines are taken from stock can wait for them to be back',
    compile: (revision, entityId, c) => {
      const takeOperationId = takeOperationOf(revision, entityId);
      const [billing] = takenBillingOf(revision, entityId);
      return takeOperationId
        ? {
            kind: c.kind,
            takeOperationId,
            ...(billing ? { price: billing.price } : {}),
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c, _entityId, catalogs) => {
      const { figure, item } = partsReads(c.takeOperationId, catalogs);
      return [...(figure ?? []), ...item];
    },
  },
  /** Nothing its slips took is out and on no issued invoice. */
  partsBilled: {
    problem: (revision, entityId) =>
      takenBillingOf(revision, entityId).length
        ? null
        : 'only a record type with a button that bills what was taken can wait for the bill',
    compile: (revision, entityId, c) => {
      const takeOperationId = takeOperationOf(revision, entityId);
      const billing = takenBillingOf(revision, entityId);
      return takeOperationId && billing.length
        ? {
            kind: c.kind,
            takeOperationId,
            price: billing[0]!.price,
            billReadQueryIds: [
              ...new Set(billing.map((one) => one.readQueryId)),
            ].sort(),
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c, _entityId, catalogs) => {
      const { figure, item } = partsReads(c.takeOperationId, catalogs);
      return [
        ...(figure ?? []),
        ...item,
        ...c.billReadQueryIds.map((queryId) => ({ of: queryId, queryId })),
      ];
    },
  },
  /** Every record that links to this one is in one of these stages. */
  linkedHereIn: {
    problem: (revision, entityId, condition) => {
      const from = linkedHereBy(revision, entityId, condition);
      return from &&
        !(from.throughLines && condition.stays) &&
        condition.stateIds.every((id) => from.states.some((s) => s.id === id))
        ? null
        : 'a condition on what links here names the link of a record type with states that the same company owns and people can read, and states of that type';
    },
    compile: (revision, entityId, c) => {
      const from = linkedHereBy(revision, entityId, c);
      return from
        ? {
            kind: c.kind,
            relationId: c.relationId,
            sourceEntityId: from.sourceEntityId,
            ...(from.throughLines && { throughLines: from.throughLines }),
            sourceStateFieldId: from.stateFieldId,
            stateIds: [...c.stateIds],
            ...(c.whenNone ? { whenNone: c.whenNone } : {}),
            readQueryId: from.readQueryId,
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => [{ of: c.sourceEntityId, queryId: c.readQueryId }],
  },
  /** OUTSIDE-1-A3: at least one record of a type names it, in time. */
  linkedHas: {
    problem: (revision, entityId, c) => linkedHasWrong(revision, entityId, c),
    compile: (revision, entityId, { kind, otherwise, ...asked }) => {
      const made = compiledLinkedHas(revision, entityId, asked);
      return made && { kind, ...made, otherwise };
    },
    reads: (c) => linkedHasReads(c),
  },
  /** Nothing is left of what a count of the record's lines measures. */
  countedInFull: {
    problem: (revision, entityId, condition) =>
      lineCountsOf(revision, entityId).some(
        (one) => one.measureId === condition.measureId,
      )
        ? null
        : 'a condition on a count names a count of the lines of this record type that can say what is left',
    compile: (revision, entityId, c) => {
      const count = lineCountsOf(revision, entityId).find(
        (one) => one.measureId === c.measureId,
      );
      return count
        ? {
            kind: c.kind,
            relationId: count.relationId,
            lineEntityId: count.lineEntityId,
            ...(count.numberFieldId
              ? { numberFieldId: count.numberFieldId }
              : {}),
            remainingQueryId: count.remainingQueryId,
            readQueryIds: [...count.readQueryIds],
            countedBy: count.countedBy,
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => c.readQueryIds.map((queryId) => ({ of: queryId, queryId })),
  },
  /** Something of the record itself is filled in. */
  textGiven: {
    problem: (revision, entityId, condition) => {
      if (condition.asks)
        return linkSetterOf(revision, entityId, condition.fieldId)
          ? null
          : 'an action asks for a link of its own record that may be changed on a saved record';
      if (condition.otherwise !== 'refuse')
        return 'what an action needs filled in is needed: a warning cannot ask for it';
      return givenValuesOf(revision, entityId).some(
        ({ fieldId }) => fieldId === condition.fieldId,
      )
        ? null
        : 'an action asks for a field of its own record that a person fills in';
    },
    compile: (revision, entityId, c) => {
      if (c.asks) {
        const setter = linkSetterOf(revision, entityId, c.fieldId);
        if (!setter) return null;
        const { label, ...link } = setter;
        return {
          kind: c.kind,
          fieldId: c.fieldId,
          fieldLabel: label,
          asked: true,
          value: true,
          link,
          otherwise: c.otherwise,
        };
      }
      const field = givenValuesOf(revision, entityId).find(
        ({ fieldId }) => fieldId === c.fieldId,
      );
      return field
        ? {
            kind: c.kind,
            fieldId: c.fieldId,
            fieldLabel: field.label,
            // The two there always were keep their bytes.
            ...(![
              'textFieldType',
              'integerFieldType',
              'exactDecimalFieldType',
            ].includes(field.kind) && { value: true as const }),
            otherwise: c.otherwise,
          }
        : null;
    },
    // That it is empty is said to whoever may make the move, and no text.
    reads: () => [],
  },
  /** OUTSIDE-1-A4: a person agreed to these words for this record. */
  wordsAgreed: {
    problem: () => null,
    compile: (_revision, _entityId, c) => whatItAsks(c),
    // The words are the company's own, shown to whoever may make the move.
    reads: () => [],
  },
  /** SMALL-GAPS-275: the record this one links to is still active. */
  linkedActive: {
    problem: (revision, entityId, c) =>
      activeLink(revision, entityId, c)
        ? null
        : 'a condition on a linked record names a link of the record to one record of a type people can read, and choices of the lines of that type',
    compile: (revision, entityId, c) => {
      const found = activeLink(revision, entityId, c);
      return found
        ? {
            kind: c.kind,
            link: linkedNameOf(found.link),
            ...(found.line ? { line: found.line } : {}),
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => [{ of: c.link.entityId, queryId: c.link.readQueryId }],
  },
  /** SMALL-GAPS-275: two links lead to the same record. */
  linksAgree: {
    problem: (revision, entityId, c) =>
      c.saves && c.otherwise !== 'refuse'
        ? 'only an action that is refused can ask the same at every save'
        : agreedLinks(revision, entityId, c)
          ? null
          : 'a comparison of two links names a link of the record, a link of the record it leads to, and another link of the record itself to the same record type',
    compile: (revision, entityId, c) => {
      const links = agreedLinks(revision, entityId, c);
      return links
        ? {
            kind: c.kind,
            entityId,
            through: linkedNameOf(links.through),
            theirs: linkedNameOf(links.theirs),
            own: linkedNameOf(links.own),
            ...(c.saves ? { saves: c.saves } : {}),
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) =>
      [c.through, c.own].map((link) => ({
        of: link.entityId,
        queryId: link.readQueryId,
      })),
  },
  /** BILL-FIRST-1: no other record of the type says the same. */
  noOther: {
    problem: (revision, entityId, c) => {
      const same = sameableOf(revision, entityId);
      const wanted = [...c.fieldIds, ...c.relationIds];
      return same &&
        wanted.length > 0 &&
        new Set(wanted).size === wanted.length &&
        c.fieldIds.every((id) =>
          same.parts.some((one) => one.id === id && one.on !== 'link'),
        ) &&
        c.relationIds.every((id) =>
          same.parts.some((one) => one.id === id && one.on === 'link'),
        ) &&
        c.stateIds.every((id) => same.states.some((one) => one.id === id))
        ? null
        : 'a condition on another record that says the same names texts, dates or links of its own record type, and stages of it';
    },
    compile: (revision, entityId, c) => {
      const same = sameableOf(revision, entityId);
      return same
        ? {
            kind: c.kind,
            entityId,
            parts: [...c.fieldIds, ...c.relationIds].flatMap(
              (id) => same.parts.find((one) => one.id === id) ?? [],
            ),
            stateFieldId: same.stateFieldId,
            stateIds: [...c.stateIds],
            readQueryId: same.readQueryId,
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => [{ of: c.entityId, queryId: c.readQueryId }],
  },
  /** PAY-FILE-1: a field was not changed in the last so many days. */
  unchangedFor: {
    problem: (revision, entityId, c) =>
      changeablePlace(revision, entityId, c.relationId)?.fields.some(
        (one) => one.fieldId === c.fieldId,
      )
        ? null
        : 'a condition on a change names a field that a person fills in, on the record itself or on the one record a link of it leads to, of a type people can read',
    compile: (revision, entityId, c) => {
      const place = changeablePlace(revision, entityId, c.relationId);
      const field = place?.fields.find((one) => one.fieldId === c.fieldId);
      return place && field
        ? {
            kind: c.kind,
            entityId: place.entityId,
            ...(c.relationId ? { relationId: c.relationId } : {}),
            words: place.words,
            ...(place.nameFieldId ? { nameFieldId: place.nameFieldId } : {}),
            fieldId: c.fieldId,
            fieldLabel: field.label,
            days: c.days,
            readQueryId: place.readQueryId,
            permissionId: place.permissionId,
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => [{ of: c.entityId, queryId: c.readQueryId }],
  },
  /** A named list of the record has at least one line. */
  hasLine: {
    problem: (revision, entityId, condition) =>
      lineListsOf(revision, entityId).some(
        (one) => one.relationId === condition.relationId,
      )
        ? null
        : 'an action asks for a line in a list of its own record that people can read',
    compile: (revision, entityId, c) => {
      const list = lineListsOf(revision, entityId).find(
        (one) => one.relationId === c.relationId,
      );
      return list
        ? {
            kind: c.kind,
            relationId: c.relationId,
            lineEntityId: list.lineEntityId,
            linesLabel: list.label,
            readQueryId: list.readQueryId,
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => [{ of: c.lineEntityId, queryId: c.readQueryId }],
  },
  /** BANK-MATCH-1: all that the linked records booked on accounts with statements was shown by
   * the bank. */
  bankMatched: {
    problem: (revision, entityId, c) =>
      bankedLinksOf(revision, entityId).some(
        (one) => one.relationId === c.relationId,
      )
        ? null
        : 'an action waits for the bank through a link with a record type that books on an account with statements and that people can read',
    compile: (revision, entityId, c) => {
      const link = bankedLinksOf(revision, entityId).find(
        (one) => one.relationId === c.relationId,
      );
      if (!link) return null;
      const over = neverBooks(revision, link.entityId);
      return {
        kind: c.kind,
        ...link,
        ...(over && { over }),
        otherwise: c.otherwise,
      };
    },
    reads: (c) => [{ of: c.entityId, queryId: c.readQueryId }],
  },
  /** ROUTES-3: the order of its stops, their times and what is on board. */
  planHolds: {
    problem: (revision, entityId, condition) =>
      boundPlanOf(revision, condition.planEntityId)?.tripEntityId === entityId
        ? null
        : 'an action waits for the work plan at a place that goes by its own record type',
    compile: (revision, _entityId, c) => {
      const plan = boundPlanOf(revision, c.planEntityId);
      return plan
        ? {
            kind: c.kind,
            planEntityId: c.planEntityId,
            label: plan.label,
            readQueryIds: [
              ...planRests(plan).queryIds,
              ...(planRests(plan).readQueryIds ?? []),
            ],
            otherwise: c.otherwise,
          }
        : null;
    },
    reads: (c) => c.readQueryIds.map((queryId) => ({ of: queryId, queryId })),
  },
  /** GOING-OUT-1: what the bills of the record owe is paid. */
  billsPaid: {
    problem: billsPaidProblem,
    compile: compileBillsPaid,
    reads: (c) =>
      [
        ...c.billReadQueryIds,
        ...c.heldReadQueryIds,
        ...[amountTold(c.amount)?.readQueryId ?? []].flat(),
      ].map((queryId) => ({
        of: queryId,
        queryId,
      })),
  },
  /** The customer stays within the credit limit. */
  creditLimit: {
    problem: creditLimitProblem,
    compile: compileCreditLimit,
    // The customer's name comes from the get of the customer type itself.
    reads: (c, _entityId, { queries }) => [
      { of: c.customerEntityId, queryId: c.customerReadQueryId },
      ...c.works.flatMap(({ entityId, readQueryIds: [own, lines] }) => [
        { of: entityId, queryId: own! },
        ...(lines ? [{ of: lines, queryId: lines }] : []),
      ]),
      ...[
        ...c.charges.flatMap((one) => one.readQueryId ?? []),
        ...builtInCreditReads(c, queries),
      ].map((queryId) => ({ of: queryId, queryId })),
    ],
  },
  /** CLOSE-LIST-1: a saved list has no rows, for this company and up to a day.
   * Asked of a press, not of a move alone (`ready-before.ts`). */
  listEmpty: {
    problem: (revision, _entityId, condition) =>
      readyCheckProblem(revision, condition, engineCatalogue(revision).sources),
    compile: (revision, _entityId, condition) =>
      compileListEmpty(revision, condition),
    reads: (c) => [{ of: c.queryId, queryId: c.queryId }],
  },
};

/** The reads the sentence of one compiled condition rests on. */
export const recordFactReads = (
  condition: CompiledFact,
  entityId: string,
  catalogs: FactCatalogs,
): readonly FactRead[] =>
  RECORD_FACTS[condition.kind].reads(condition as never, entityId, catalogs);

/** FACTS-1: said beside a clock that still runs on a record that is over. It
 * warns; whether such a clock may be started is not decided here. */
export const RUNNING_CLOCK_MARKS = {
  finished: 'Still running on a finished record',
  cancelled: 'Still running on a cancelled record',
} as const;
/** Every move of a record type that an action of the release makes. */
export const movesOfType = (operations: readonly unknown[], entityId: string) =>
  (operations as readonly Json[]).flatMap((operation): Json[] => {
    const effect = operation.effect as Json | undefined;
    if (!active(operation) || !effect) return [];
    return effect.kind === 'transitionStateEffect' &&
      target(effect.entity) === entityId
      ? [effect]
      : rows(effect, 'moves').filter((move) => move.entityId === entityId);
  });
/**
 * Whether a record is over: a cancelling move led to its stage, or no action
 * leads out of it. A finished stage that can be opened again is not told apart
 * from one in the middle of the work, so nothing is said of it.
 */
export function endedAs(
  operations: readonly unknown[],
  entityId: string,
  values: Readonly<Record<string, unknown>>,
): keyof typeof RUNNING_CLOCK_MARKS | null {
  const moves = movesOfType(operations, entityId);
  const field = moves.find((move) => move.stateFieldId)?.stateFieldId;
  const stage = field === undefined ? undefined : values[String(field)];
  if (typeof stage !== 'string') return null;
  if (moves.some((move) => move.cancels === true && move.toStateId === stage))
    return 'cancelled';
  return moves.some((move) => move.fromStateId === stage) ? null : 'finished';
}
