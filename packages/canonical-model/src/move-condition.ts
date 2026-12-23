import { z } from 'zod';

import { recordReadQuery } from './record-read-query.js';

/**
 * BOOKING-EDGES-1 (N8): what the owner wants looked at before a lifecycle
 * move, and whether the move is then refused or the person only warned:
 * - `linkedIn`: the record this one links to is in one of the named states
 *   (a record that links to none passes: there is nothing to wait for);
 * - `notBooked`: no booking of this record is held, confirmed or in use;
 * - `linesIn` (GREEN-TAG-1): every line of a line table, or every line marked
 *   by a yes/no field, has one of the named answers in a choice field;
 * - `partsTaken` (GREEN-TAG-1): what the lines ask for was taken from stock;
 * - `clocksStopped` (GREEN-TAG-1): nobody is clocked in on this record.
 *
 * It sits on the move, beside `cancels` and its linked step, and the single
 * state writer decides it under the record's lock for every route. The older
 * guard rule (`guardMove` without these choices) is unchanged.
 */

/** A lower runtime would let a refused move through. Operation family; next
 * above the base's top, renumbered at merge. */
export const MOVE_CONDITION_OPERATION_READER = 186;
/** GREEN-TAG-1: the three conditions on the record's own lines, parts and
 * clocks; a runtime that cannot read them refuses the catalog. */
export const OWN_WORK_CONDITION_OPERATION_READER = 189;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const otherwise = z.enum(['refuse', 'warn']);
export const MAX_MOVE_CONDITIONS = 4;

export const MoveConditionDefinition = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('linkedIn'),
    /** A single stored link of the move's record type. */
    relationId: id,
    /** States of the linked record type. */
    stateIds: z.array(id).min(1).max(12),
    otherwise,
  }),
  z.strictObject({ kind: z.literal('notBooked'), otherwise }),
  z.strictObject({
    kind: z.literal('linesIn'),
    /** The line table's link to this record. */
    relationId: id,
    /** Only the lines whose yes/no field is yes; absent, every line. */
    whenFieldId: id.optional(),
    /** A choice field of the lines, and the answers that will do. */
    fieldId: id,
    values: z.array(id).min(1).max(12),
    /** A record without any line passes; absent, it does not. */
    whenNone: z.literal('allow').optional(),
    otherwise,
  }),
  z.strictObject({ kind: z.literal('partsTaken'), otherwise }),
  z.strictObject({ kind: z.literal('clocksStopped'), otherwise }),
]);
export type MoveConditionDefinition = z.infer<typeof MoveConditionDefinition>;

/** The compiled condition a move's catalog effect carries. */
export const CompiledMoveCondition = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('linkedIn'),
    relationId: id,
    targetEntityId: id,
    targetStateFieldId: id,
    stateIds: z.array(id).min(1).max(12),
    /** The linked type's own get: who may read it may be told its name. */
    readQueryId: id,
    otherwise,
  }),
  z.strictObject({ kind: z.literal('notBooked'), otherwise }),
  z.strictObject({
    kind: z.literal('linesIn'),
    relationId: id,
    lineEntityId: id,
    /** What names a line in the refusal: its number and its text. */
    numberFieldId: id.optional(),
    titleFieldId: id.optional(),
    whenFieldId: id.optional(),
    fieldId: id,
    fieldLabel: z.string().min(1).max(120),
    values: z.array(id).min(1).max(12),
    /** Every answer of the field, for the sentence. */
    options: z
      .array(z.strictObject({ id, label: z.string().min(1).max(120) }))
      .min(1)
      .max(200),
    whenNone: z.literal('allow').optional(),
    /** The lines' own get: who may read it may be told a line's name. */
    readQueryId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('partsTaken'),
    /** The "take from stock" operation whose lines are asked about. */
    takeOperationId: id,
    otherwise,
  }),
  z.strictObject({ kind: z.literal('clocksStopped'), otherwise }),
]);
export type CompiledMoveCondition = z.infer<typeof CompiledMoveCondition>;
export const CompiledMoveConditions = z
  .array(CompiledMoveCondition)
  .min(1)
  .max(MAX_MOVE_CONDITIONS);

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');
const conditionsOf = (transition: Json) =>
  rows(transition, 'conditions') as unknown as MoveConditionDefinition[];

/** Presence is decided from the declaration, never from a floor. */
export const declaresMoveConditions = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) => conditionsOf(t).length > 0),
  );

/** Whether a record of this type can be booked, by itself or as a member. */
export const isBookedType = (revision: unknown, entityId: string): boolean =>
  rows(revision, 'operations').some((op) => {
    const b = op.booking as Json | undefined;
    return (
      active(op) &&
      (b?.resourceEntity === entityId || b?.memberEntity === entityId)
    );
  });

/** GREEN-TAG-1: does any move look at the record's own lines, parts or clocks? */
export const declaresOwnWorkConditions = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) =>
          ['linesIn', 'partsTaken', 'clocksStopped'].includes(c.kind),
        ),
      ),
  );

const stateFieldIdOf = (machine: Json) =>
  String(
    (machine.stateField as Json | undefined)?.fieldId ??
      String(machine.machineId).replace(':', ':derived_state_field.'),
  );

const getOf = (revision: unknown, entityId: string) =>
  // READ-RIGHT-1: the read of the record itself, whatever else reads the type.
  recordReadQuery(
    {
      operations: rows(revision, 'operations'),
      queries: rows(revision, 'queries'),
    },
    entityId,
  ) as Json | undefined;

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

/**
 * Why a declared condition cannot be decided, or null. `guardable` is the
 * compiler's census of machines only a person's generic move moves.
 */
export function moveConditionProblem(
  revision: unknown,
  guardable: ReadonlySet<string>,
): { readonly subject: string; readonly rule: string } | null {
  for (const machine of rows(revision, 'stateMachines').filter(active))
    for (const transition of rows(machine, 'transitions')) {
      const conditions = conditionsOf(transition);
      if (!conditions.length) continue;
      const subject = String(transition.transitionId);
      const entityId = target(machine.entity);
      const problem = (rule: string) => ({ subject, rule });
      if (
        conditions.length > MAX_MOVE_CONDITIONS ||
        new Set(
          conditions.map((c) =>
            c.kind === 'linkedIn'
              ? `${c.relationId}:${c.otherwise}`
              : c.kind === 'linesIn'
                ? `${c.relationId}:${c.fieldId}`
                : c.kind,
          ),
        ).size !== conditions.length
      )
        return problem('a move states each thing to look at once');
      if (!guardable.has(String(machine.machineId)))
        return problem(
          'a move the system makes cannot wait for another record or a booking',
        );
      const operations = rows(revision, 'operations').filter(
        (op) =>
          active(op) &&
          target((op.effect as Json | undefined)?.transition) === subject,
      );
      if (operations.some((op) => op.confirmation !== 'humanRequired'))
        return problem('a move with a condition is confirmed by a person');
      for (const condition of conditions) {
        if (condition.kind === 'notBooked') {
          if (!isBookedType(revision, entityId))
            return problem('only a record type that is booked can be booked');
          continue;
        }
        if (condition.kind === 'partsTaken') {
          if (!takeOperationOf(revision, entityId))
            return problem(
              'only a record type whose lines are taken from stock can wait for them',
            );
          continue;
        }
        if (condition.kind === 'clocksStopped') {
          if (!isClockedType(revision, entityId))
            return problem(
              'only a record type people clock in on can wait for the clocks',
            );
          continue;
        }
        if (condition.kind === 'linesIn') {
          const table = lineAnswersOf(revision, entityId).find(
            (one) => one.relationId === condition.relationId,
          );
          const choice = table?.choices.find(
            (one) => one.fieldId === condition.fieldId,
          );
          if (
            !choice ||
            !condition.values.every((value) =>
              choice.options.some((option) => option.id === value),
            ) ||
            (condition.whenFieldId &&
              !table!.flags.some((f) => f.fieldId === condition.whenFieldId))
          )
            return problem(
              'a condition on lines names a line table of the record that people can read, a choice on its lines and answers of that choice',
            );
          continue;
        }
        const source = linkedStateSource(
          revision,
          entityId,
          condition.relationId,
        );
        if (
          !source ||
          !condition.stateIds.every((state) => source.stateIds.includes(state))
        )
          return problem(
            'a linked condition names a link to one record of a type with states that the same company owns and people can read, and states of that type',
          );
      }
    }
  return null;
}

/**
 * Whether the move's own linked step brings the linked record into a wanted
 * state: it does what the condition asks for, so it cannot wait for it. Read
 * from the design as it stands, never when the rule is written: a step added
 * later is seen, and a step taken off brings the condition back.
 */
export function doneByOwnStep(
  revision: unknown,
  transition: unknown,
  condition: MoveConditionDefinition,
): boolean {
  if (condition.kind !== 'linkedIn') return false;
  return rows(transition, 'linkedSteps').some((step) => {
    if (
      step.operationKind !== 'move' ||
      step.relationId !== condition.relationId
    )
      return false;
    const operation = rows(revision, 'operations').find(
      (op) => op.operationId === step.operationId,
    );
    const moved = target((operation?.effect as Json | undefined)?.transition);
    const to = rows(revision, 'stateMachines')
      .filter(active)
      .flatMap((machine) => rows(machine, 'transitions'))
      .find((one) => one.transitionId === moved)?.toState;
    return condition.stateIds.includes(target(to));
  });
}

/**
 * The link and the states a predicate asks for when the whole of it is "the
 * record this one links to is in one of these states"; null for any other.
 */
export function linkedStatesOf(predicate: unknown): {
  readonly relationId: string;
  readonly fieldId: string;
  readonly stateIds: string[];
} | null {
  const whole = predicate as Json | null | undefined;
  if (!whole) return null;
  const terms = whole.kind === 'any' ? rows(whole, 'terms') : [whole];
  let path: { relationId: string; fieldId: string } | null = null;
  const stateIds: string[] = [];
  for (const term of terms) {
    const left = term.left as Json | undefined;
    const right = term.right as Json | undefined;
    const scalar = right?.scalar as Json | undefined;
    const relationIds = left?.relationIds as unknown[] | undefined;
    if (
      term.kind !== 'comparison' ||
      term.operator !== 'equal' ||
      left?.kind !== 'path' ||
      relationIds?.length !== 1 ||
      !String(left.fieldId).includes(':derived_state_field.') ||
      right?.kind !== 'literal' ||
      scalar?.kind !== 'text'
    )
      return null;
    const here = {
      relationId: String(relationIds[0]),
      fieldId: String(left.fieldId),
    };
    if (
      path &&
      (path.relationId !== here.relationId || path.fieldId !== here.fieldId)
    )
      return null;
    path = here;
    stateIds.push(String(scalar.value));
  }
  return path && stateIds.length ? { ...path, stateIds } : null;
}

/** The compiled conditions of one move; undefined when it has none left to
 * wait for (one its own linked step fulfils is left out). */
export function compiledMoveConditions(
  revision: unknown,
  machine: { readonly entity: { readonly targetId: string } },
  transition: { readonly conditions?: unknown },
): CompiledMoveCondition[] | undefined {
  const conditions = conditionsOf(transition as Json).filter(
    (condition) => !doneByOwnStep(revision, transition, condition),
  );
  if (!conditions.length) return undefined;
  return conditions.flatMap((c): CompiledMoveCondition[] => {
    if (c.kind === 'notBooked' || c.kind === 'clocksStopped') return [{ ...c }];
    if (c.kind === 'partsTaken') {
      const takeOperationId = takeOperationOf(
        revision,
        machine.entity.targetId,
      );
      return takeOperationId
        ? [{ kind: c.kind, takeOperationId, otherwise: c.otherwise }]
        : [];
    }
    if (c.kind === 'linesIn') {
      const table = lineAnswersOf(revision, machine.entity.targetId).find(
        (one) => one.relationId === c.relationId,
      );
      const choice = table?.choices.find((one) => one.fieldId === c.fieldId);
      return table && choice
        ? [
            {
              kind: c.kind,
              relationId: c.relationId,
              lineEntityId: table.lineEntityId,
              ...(table.numberFieldId
                ? { numberFieldId: table.numberFieldId }
                : {}),
              ...(table.titleFieldId
                ? { titleFieldId: table.titleFieldId }
                : {}),
              ...(c.whenFieldId ? { whenFieldId: c.whenFieldId } : {}),
              fieldId: c.fieldId,
              fieldLabel: choice.label,
              values: [...c.values],
              options: choice.options.map((option) => ({ ...option })),
              ...(c.whenNone ? { whenNone: c.whenNone } : {}),
              readQueryId: table.readQueryId,
              otherwise: c.otherwise,
            },
          ]
        : [];
    }
    const source = linkedStateSource(
      revision,
      machine.entity.targetId,
      c.relationId,
    );
    return source
      ? [
          {
            kind: 'linkedIn',
            relationId: c.relationId,
            targetEntityId: source.targetEntityId,
            targetStateFieldId: source.stateFieldId,
            stateIds: [...c.stateIds],
            readQueryId: source.readQueryId,
            otherwise: c.otherwise,
          },
        ]
      : [];
  });
}

/** One booking that waits, as a sentence may name it. */
export interface WaitingBooking {
  /** "Rental orders Rental 2", or null when the person may not read it. */
  readonly by: string | null;
  readonly state: 'hold' | 'confirmed' | 'inUse';
  readonly start: string;
  readonly end: string;
}
const BOOKING_WORDS = {
  hold: 'held',
  confirmed: 'confirmed',
  inUse: 'handed over',
} as const;
const either = (labels: readonly string[]) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;

const comesBackLater = (others: string) =>
  `${others.charAt(0).toUpperCase()}${others.slice(1)}: it comes back when every one of them has let it go.`;
export const MOVE_CONDITION_SENTENCES = Object.freeze({
  /** The fact alone: what a warning says, and what a refusal starts with. */
  linked: (
    linkedType: string,
    title: string | null,
    state: string | null,
    wanted: readonly string[],
  ) =>
    title && state
      ? `${linkedType} ${title} is ${state}, not ${either(wanted)}.`
      : `The linked ${linkedType} is not ${either(wanted)}.`,
  booked: (subject: string, bookings: readonly WaitingBooking[]) => {
    const seen = bookings.filter((b) => b.by !== null);
    if (!seen.length)
      return `${subject} is booked. You cannot see which record booked it.`;
    const more = bookings.length - seen.length;
    return `${subject} is booked: ${seen
      .slice(0, 3)
      .map((b) => `${b.by!}, ${BOOKING_WORDS[b.state]}, ${b.start} to ${b.end}`)
      .join('; ')}${more || seen.length > 3 ? '; and more' : ''}.`;
  },
  /** GREEN-TAG-1: the record a step opens has what this one had. `others`: who
   * else still has it, in words (`stillHeldBy`). */
  passesOn: (opened: string, held: string, others: string | null) =>
    `The ${opened} record it opens then has ${held}, and this record no longer has it.${others ? ` ${comesBackLater(others)}` : ''}`,
  sharedWith: (opened: string, held: string, others: string | null) =>
    `The ${opened} record it opens takes ${held}, which is not free.${others ? ` ${comesBackLater(others)}` : ''}`,
  /** A cancelled or archived record lets go of what it has. */
  left: (heldType: string, title: string | null, state: string | null) =>
    `${title ? `${heldType} ${title}` : `The linked ${heldType}`} stays ${state ?? 'where it is'} and this record no longer has it. Unless another record has it too, somebody who may brings it back by hand.`,
  /** GREEN-TAG-1: the lines that do not have one of the wanted answers. */
  lines: (
    subject: string,
    field: string,
    wanted: readonly string[],
    unmet: readonly {
      /** The line in words, or null when the person may not read it. */
      readonly line: string | null;
      readonly answer: string | null;
    }[],
    /** The record has no line at all. */
    none: boolean,
  ) => {
    if (none) return `${subject} has no lines to answer.`;
    const named = unmet.slice(0, 5).map(({ line, answer }) => {
      const name = line ?? 'a line you cannot see';
      return answer === null
        ? `${name} has no ${field}`
        : `${name} is ${answer}`;
    });
    return `${named.join(', ')}${unmet.length > 5 ? `, and ${String(unmet.length - 5)} more` : ''}. ${field} must be ${either(wanted)}.`;
  },
  parts: (
    subject: string,
    lines: readonly {
      readonly number: string;
      readonly item: string | null;
      readonly outstanding: string;
      /** More was taken than the line asks for: it goes back. */
      readonly back: boolean;
    }[],
  ) =>
    `${subject} waits for its lines: ${lines
      .slice(0, 5)
      .map(
        (one) =>
          `line ${one.number}${one.item ? ` (${one.item})` : ''} has ${one.outstanding} ${one.back ? 'to put back' : 'not taken from stock'}`,
      )
      .join(', ')}${lines.length > 5 ? ', and more' : ''}.`,
  clocks: (subject: string, many: number) =>
    many === 1
      ? `Someone is still clocked in on ${subject}.`
      : `${String(many)} people are still clocked in on ${subject}.`,
  refused: (move: string, fact: string) =>
    `${move} is not possible now. ${fact} Nothing was changed.`,
  warned: (fact: string) => `${fact} You can still confirm.`,
  /** A Task's move of a record that one of its earlier steps makes. */
  unlooked: (move: string) =>
    `${move} moves a record this Task creates first, so whether something speaks against it could not be looked at yet.`,
});
