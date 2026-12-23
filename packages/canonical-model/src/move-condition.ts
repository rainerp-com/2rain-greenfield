import { z } from 'zod';

import { recordReadQuery } from './record-read-query.js';

/**
 * BOOKING-EDGES-1 (N8): what the owner wants looked at before a lifecycle
 * move, and whether the move is then refused or the person only warned:
 * - `linkedIn`: the record this one links to is in one of the named states
 *   (a record that links to none passes: there is nothing to wait for);
 * - `notBooked`: no booking of this record is held, confirmed or in use.
 *
 * It sits on the move, beside `cancels` and its linked step, and the single
 * state writer decides it under the record's lock for every route. The older
 * guard rule (`guardMove` without these choices) is unchanged.
 */

/** A lower runtime would let a refused move through. Operation family; next
 * above the base's top, renumbered at merge. */
export const MOVE_CONDITION_OPERATION_READER = 186;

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
  // READ-RIGHT-1: the read of the record itself, whatever else reads the type.
  const get = recordReadQuery(
    {
      operations: rows(revision, 'operations'),
      queries: rows(revision, 'queries'),
    },
    targetEntityId,
  );
  // Both sides belong to one company, so the read has the record's company.
  if (!machine || !get || !owned(entityId) || !owned(targetEntityId))
    return null;
  return {
    targetEntityId,
    stateFieldId: String(
      (machine.stateField as Json | undefined)?.fieldId ??
        String(machine.machineId).replace(':', ':derived_state_field.'),
    ),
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
            c.kind === 'linkedIn' ? `${c.relationId}:${c.otherwise}` : c.kind,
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
    if (c.kind === 'notBooked') return [{ ...c }];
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
  /** A cancelled or archived record lets go of what it has. */
  left: (heldType: string, title: string | null, state: string | null) =>
    `${title ? `${heldType} ${title}` : `The linked ${heldType}`} stays ${state ?? 'where it is'} and this record no longer has it. Unless another record has it too, somebody who may brings it back by hand.`,
  refused: (move: string, fact: string) =>
    `${move} is not possible now. ${fact} Nothing was changed.`,
  warned: (fact: string) => `${fact} You can still confirm.`,
  /** A Task's move of a record that one of its earlier steps makes. */
  unlooked: (move: string) =>
    `${move} moves a record this Task creates first, so whether something speaks against it could not be looked at yet.`,
});
