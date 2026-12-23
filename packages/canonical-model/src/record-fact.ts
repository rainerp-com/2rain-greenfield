import type {
  CompiledMoveCondition,
  MoveConditionDefinition,
} from './move-condition.js';

import { TIME_ENTRIES_READ_CAPABILITY } from './time-clock.js';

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
 * Only a move of a record asks these facts today. A list filter, a printed
 * document and a formula cannot: each would need its own answer to who may
 * read the result later.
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
/** Whether a record of this type can be booked, by itself or as a member. */
export const isBookedType = (revision: unknown, entityId: string): boolean =>
  rows(revision, 'operations').some((op) => {
    const b = op.booking as Json | undefined;
    return (
      active(op) &&
      (b?.resourceEntity === entityId || b?.memberEntity === entityId)
    );
  });

const stateFieldIdOf = (machine: Json) =>
  String(
    (machine.stateField as Json | undefined)?.fieldId ??
      String(machine.machineId).replace(':', ':derived_state_field.'),
  );

const getOf = (revision: unknown, entityId: string) =>
  rows(revision, 'queries').find(
    (q) =>
      active(q) &&
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel &&
      target(q.sourceEntity) === entityId,
  );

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

type Kind = MoveConditionDefinition['kind'];
type Declared<K extends Kind> = Extract<MoveConditionDefinition, { kind: K }>;
type Compiled<K extends Kind> = Extract<CompiledMoveCondition, { kind: K }>;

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
  { queries }: FactCatalogs,
  entityId: string,
): FactRead[] => {
  const get = (queries as readonly Json[]).find(
    (q) =>
      active(q) &&
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel &&
      q.sourceEntityId === entityId,
  );
  return get ? [{ of: entityId, queryId: String(get.queryId) }] : [];
};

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
  const headerOf = (operationId: string) =>
    String(
      (
        (find(operationId)?.documentPosting as Json | undefined)?.header as
          Json | undefined
      )?.entity,
    );
  const slip = headerOf(binding.slip.issueOperation);
  const figure = [
    binding.host.lineEntity,
    slip,
    `${slip}_lines`,
    headerOf(binding.return.returnOperation),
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
    problem: (revision, entityId) =>
      isBookedType(revision, entityId)
        ? null
        : 'only a record type that is booked can be booked',
    compile: (_revision, _entityId, c) => ({ ...c }),
    // Each booking's own record type decides whether its record is named.
    reads: (_c, entityId, { operations }) =>
      (operations as readonly Json[]).flatMap((operation) => {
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
  /** Nobody is clocked in on this record. */
  clocksStopped: {
    problem: (revision, entityId) =>
      isClockedType(revision, entityId)
        ? null
        : 'only a record type people clock in on can wait for the clocks',
    compile: (_revision, _entityId, c) => ({ ...c }),
    reads: (_c, entityId, catalogs) => clocksRead(entityId, catalogs),
  },
};

/** The reads the sentence of one compiled condition rests on. */
export const recordFactReads = (
  condition: CompiledMoveCondition,
  entityId: string,
  catalogs: FactCatalogs,
): readonly FactRead[] =>
  RECORD_FACTS[condition.kind].reads(condition as never, entityId, catalogs);
