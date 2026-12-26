import { lineParent } from './block-host.js';
import {
  hasStageMeaning,
  isCancelledEnd,
  type StageMove,
} from './bill-stages.js';
import { engineTransitionMoves } from './engine-transition-moves.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { movesOfType } from './record-fact.js';
import {
  dayClockEntities,
  TimeClockOperationBinding,
  type ClockOpenWork,
  type ClockStageRule,
  type TimeClockProblem,
} from './time-clock.js';

/**
 * CLOCK-FIX-1: at which stages a clock may start. The owner ticks stages of
 * the record people clock on, or of the record whose line it is. The rule
 * stands in Clock in's own binding and nowhere else, so an app without it is
 * what it was, and Clock out has nothing to ask. `time_apply` decides, under
 * the lock of that record.
 */

/**
 * Reader rung 209 (operation family): an older runtime does not know the rule
 * and would offer and explain a clock the database refuses.
 */
export const CLOCK_STAGE_OPERATION_READER = 209;
/** OPENED-FILLS-1: an older runtime would refuse the binding's new part. */
export const CLOCK_OPEN_WORK_OPERATION_READER = 241;
/** The same rung in the surface family: the credit for corrected time. */
export const CORRECTED_TIME_SURFACE_READER = 209;

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const active = (row: Json) => row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');

export interface ClockStage {
  readonly id: string;
  readonly label: string;
  /** `stageIsOver`: marked as Success with nothing leading on, or only a
   * cancelling action leads here. */
  readonly over: boolean;
}
export interface ClockStageOwner {
  readonly entityId: string;
  readonly label: string;
  readonly stateFieldId: string;
  readonly stages: readonly ClockStage[];
}

/** Every move of a record type that a release makes, its engines' included, as
 * stages, with the field they are written to. */
export const stageMovesOf = (
  operations: readonly unknown[],
  entityId: string,
): readonly (StageMove & { readonly stateFieldId: string })[] => [
  ...movesOfType(operations, entityId).map((move) => ({
    from: String(move.fromStateId),
    to: String(move.toStateId),
    cancels: move.cancels === true,
    stateFieldId: String(move.stateFieldId),
  })),
  ...engineTransitionMoves({ operations })
    .filter((move) => move.recordTypeId === entityId)
    .map(({ from, to, fieldId }) => ({
      from,
      to,
      cancels: false,
      stateFieldId: fieldId,
    })),
];

/**
 * CLOCK-CLOSED-1: whether a record at this stage can still be approved anew:
 * some actions lead out of the approved stages, or it is in none, and one
 * leads into them. Where not, what waits for an approval waits for ever. A
 * stage that is not known (null) is no reason to say so.
 */
export function approvableAgain(
  operations: readonly unknown[],
  entityId: string,
  stage: string | null,
  approved: readonly string[],
): boolean {
  if (stage === null) return true;
  const moves = stageMovesOf(operations, entityId);
  const seen = new Set([stage]);
  for (const at of seen)
    for (const move of moves) {
      if (move.from !== at) continue;
      if (!approved.includes(at) && approved.includes(move.to)) return true;
      seen.add(move.to);
    }
  return false;
}

/**
 * The one meaning of "the work is over", read from what the owner said and
 * never guessed from the shape: only cancelling actions lead to the stage, or
 * nothing leads on from it and it is marked as Success. An end with another
 * mark or none ("Ready for pick-up") cannot be told from work that goes on
 * and is not over. The first stage never is, though an action may cancel a
 * record by taking it back there. `first`: undefined where it is not known;
 * then a stage that leads on needs the mark Blocked as well.
 */
function stageIsOver(
  id: string,
  moves: readonly StageMove[],
  surfaces: unknown,
  first: string | undefined,
): boolean {
  const real = moves.filter((move) => move.from !== move.to);
  const into = real.filter((move) => move.to === id);
  const leadsOn = real.some((move) => move.from === id);
  const blocked = hasStageMeaning(surfaces, id, 'blocked');
  return leadsOn
    ? id !== first &&
        into.length > 0 &&
        into.every((move) => move.cancels) &&
        (first !== undefined || blocked)
    : isCancelledEnd(id, real, blocked) ||
        hasStageMeaning(surfaces, id, 'success');
}

/**
 * LOOSE-ENDS-271 (REPAIR S21): the stages of a record type at which its work
 * is over, read from a release: the same that Customize does not offer for a
 * clock. No clock starts there, whether or not the owner chose stages. Null
 * when there is none.
 */
export function overStagesOf(
  operations: readonly unknown[],
  surfaces: unknown,
  entityId: string,
  /** The stage a record starts in, by the field that keeps it. */
  firstOf?: (stateFieldId: string) => string | undefined,
): ClockStageRule | null {
  const moves = stageMovesOf(operations, entityId);
  const [any] = moves;
  if (!any) return null;
  const first = firstOf?.(any.stateFieldId);
  const stateIds = [
    ...new Set(moves.flatMap(({ from, to }) => [from, to])),
  ].filter((id) => stageIsOver(id, moves, surfaces, first));
  return stateIds.length
    ? { entityId, stateFieldId: any.stateFieldId, stateIds }
    : null;
}

/** A record type's stages, in its lifecycle's order; null without one. */
function stagesOf(
  definition: Json,
  entityId: string,
): Omit<ClockStageOwner, 'label'> | null {
  const machines = rows(definition, 'stateMachines').filter(
    (m) => active(m) && target(m.entity) === entityId,
  );
  if (machines.length !== 1) return null;
  const machine = machines[0]!;
  const [space, local] = String(machine.machineId).split(':');
  const moves: readonly StageMove[] = [
    ...rows(machine, 'transitions')
      .filter(active)
      .map((t) => ({
        from: target(t.fromState),
        to: target(t.toState),
        cancels: t.meaning === 'cancels',
      })),
    // An authored operation names its lifecycle only once it is retired.
    ...engineTransitionMoves({
      operations: rows(definition, 'operations').map((operation) => ({
        lifecycle: 'active',
        ...operation,
      })),
    })
      .filter((move) => move.recordTypeId === entityId)
      .map(({ from, to }) => ({ from, to, cancels: false })),
  ];
  return {
    entityId,
    stateFieldId: String(
      (machine.stateField as Json | undefined)?.fieldId ??
        `${String(space)}:derived_state_field.${String(local)}`,
    ),
    stages: rows(machine, 'states').map((state) => {
      const id = String(state.stateId);
      return {
        id,
        label: String(state.label ?? id),
        over: stageIsOver(
          id,
          moves,
          definition.surfaces,
          target(machine.initialState),
        ),
      };
    }),
  };
}

/** Whose stages can decide a clock on `entityId`: its own, its record's. */
export function clockStageOwners(
  definition: unknown,
  entityId: string,
): readonly ClockStageOwner[] {
  const parent = lineParent(definition as never, entityId);
  return [entityId, ...(parent ? [parent.entityId] : [])].flatMap((id) => {
    const found = stagesOf(definition as Json, id);
    const label = rows(definition, 'entities').find(
      (e) => e.entityId === id && active(e),
    )?.label;
    return found && label !== undefined
      ? [{ ...found, label: String(label) }]
      : [];
  });
}

export interface ClockWorkOwner extends ClockStageOwner {
  /** Its link to the record the time would else go on. */
  readonly relationId: string;
}
/**
 * OPENED-FILLS-1: what belongs to records of `entityId` and has a clock of its
 * own: their lines, and types with one link to them. With the stages in which
 * a clock can start there: over is what is over, or what the owner left out
 * for that type's own clock.
 */
export function clockWorkOwners(
  definition: unknown,
  entityId: string,
): readonly ClockWorkOwner[] {
  const days = dayClockEntities(definition);
  if (days.has(entityId)) return [];
  // The record it is a line of decides by its stage (`clockStageOwners`), also
  // where that record links back to one of its lines.
  const parent = lineParent(definition as never, entityId)?.entityId;
  return clockInRules(definition).flatMap((work) => {
    const links = rows(definition, 'relations').filter(
      (r) =>
        active(r) &&
        r.cardinality === 'manyToOne' &&
        target(r.sourceEntity) === work.entityId &&
        target(r.targetEntity) === entityId,
    );
    if (
      links.length !== 1 ||
      work.entityId === entityId ||
      work.entityId === parent ||
      days.has(work.entityId)
    )
      return [];
    const own = work.rules.find((rule) => rule.entityId === work.entityId);
    return clockStageOwners(definition, work.entityId)
      .filter((owner) => owner.entityId === work.entityId)
      .map((owner) => ({
        ...owner,
        relationId: String(links[0]!.relationId),
        stages: owner.stages.map((stage) => ({
          ...stage,
          over: stage.over || own?.stateIds.includes(stage.id) === false,
        })),
      }));
  });
}

/** Every active Clock in of a design, with the rules it carries. */
export function clockInRules(definition: unknown): readonly {
  readonly entityId: string;
  readonly rules: readonly ClockStageRule[];
  readonly openWork?: ClockOpenWork;
}[] {
  return rows(definition, 'operations').flatMap((operation) => {
    const clock = operation.timeClock as Json | undefined;
    return active(operation) && clock?.operation === 'clockIn'
      ? [
          {
            entityId: String(clock.entityId),
            rules: (clock.stages ?? []) as readonly ClockStageRule[],
            ...(clock.openWork === undefined
              ? {}
              : { openWork: clock.openWork as ClockOpenWork }),
          },
        ]
      : [];
  });
}

/** Whether any operation carries the rule, retired ones too: a strict reader
 * parses those as well. */
export const hasClockStages = (definition: unknown): boolean =>
  rows(definition, 'operations').some((operation) => {
    const clock = operation.timeClock as Json | undefined;
    // Corrected time and the day clock are told by the same reader: an older
    // one would parse neither the operation nor a page that names it.
    return (
      clock?.stages !== undefined ||
      clock?.day !== undefined ||
      clock?.operation === 'correct'
    );
  });

/** Whether a Clock in asks which open work it is for, retired ones too. */
export const hasClockOpenWork = (definition: unknown): boolean =>
  rows(definition, 'operations').some(
    (operation) =>
      (operation.timeClock as Json | undefined)?.openWork !== undefined,
  );

const either = (names: readonly string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`
    : (names[0] ?? '');

export const CLOCK_STAGE_SENTENCES = {
  only: (label: string, line: string | null, stages: readonly string[]) =>
    line === null
      ? `People can clock in on ${label} only while it is ${either(stages)}.`
      : `People can clock in on ${line} only while its ${label} is ${either(stages)}.`,
  over: (label: string, stage: string) =>
    `At ${stage} the work on ${label} is over: it is marked as finished and no action leads on from it, or only a cancelling action leads to it. A clock cannot start there. Leave ${stage} out of the stages at which people may clock in.`,
  openWork: (label: string, line: string, stages: readonly string[]) =>
    `While one of the ${line} of a ${label} is ${either(stages)}, a clock starts on one of them and not on the ${label}: the page of the ${label} asks which.`,
  workStage: (line: string, stage: string) =>
    `No clock can start on ${line} at ${stage}, so nobody could clock in while one is there. Leave ${stage} out, or let a clock start there first.`,
  openWorkShape: (label: string) =>
    `Time on ${label} goes on open work that belongs to it: records with time entries of their own and one link to ${label}, at stages they have. That no longer holds. Take the choice off first.`,
  openWorkCircle: (label: string) =>
    `Time on ${label} goes round in a circle: while they are open nobody could clock in on any of them. Take the choice off one of them first.`,
  openWorkStep: (label: string, action: string) =>
    `“${action}” also clocks the person in on ${label}, which is refused while work that belongs to it is open. Take that step off, or leave the choice out.`,
  shape:
    'The stages at which a clock may start belong to Clock in alone, and are stages of the record people clock on or of the record it is a line of.',
} as const;

/** Why the open work a Clock in names does not hold, in a sentence, or null. */
function openWorkProblem(definition: unknown, operation: Json): string | null {
  const parsed = TimeClockOperationBinding.safeParse(operation.timeClock);
  if (!parsed.success || parsed.data.operation !== 'clockIn')
    return CLOCK_STAGE_SENTENCES.shape;
  const { entityId, openWork: rule } = parsed.data;
  const label = String(
    rows(definition, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
  const line = clockWorkOwners(definition, entityId).find(
    (one) => one.entityId === rule!.entityId,
  );
  if (
    line?.stateFieldId !== rule!.stateFieldId ||
    line.relationId !== rule!.relationId ||
    new Set(rule!.stateIds).size !== rule!.stateIds.length ||
    !rule!.stateIds.every((id) => line.stages.some((s) => s.id === id))
  )
    return CLOCK_STAGE_SENTENCES.openWorkShape(label);
  const shut = line.stages.find(
    (stage) => stage.over && rule!.stateIds.includes(stage.id),
  );
  if (shut) return CLOCK_STAGE_SENTENCES.workStage(line.label, shut.label);
  // Followed from one to the next: back here, each would send to another.
  const next = new Map(
    clockInRules(definition).map((one) => [
      one.entityId,
      one.openWork?.entityId,
    ]),
  );
  const seen = new Set([entityId]);
  for (let at: string | undefined = rule!.entityId; at; at = next.get(at)) {
    if (at === entityId) return CLOCK_STAGE_SENTENCES.openWorkCircle(label);
    if (seen.has(at)) break;
    seen.add(at);
  }
  const design = mergedSteps(definition);
  const pressing = rows(design, 'stateMachines')
    .filter(active)
    .flatMap((machine) => rows(machine, 'transitions'))
    .find((move) =>
      stepsOfMove(design, move).some(
        (step) => step.operationId === operation.operationId,
      ),
    );
  return pressing
    ? CLOCK_STAGE_SENTENCES.openWorkStep(label, String(pressing.label))
    : null;
}

/** The compiler's check of the rules of every Clock in; null when all hold. */
export function clockStagesProblem(
  definition: unknown,
): TimeClockProblem | null {
  for (const operation of rows(definition, 'operations')) {
    const clock = operation.timeClock as Json | undefined;
    if (active(operation) && clock?.openWork !== undefined) {
      const rule = openWorkProblem(definition, operation);
      if (rule) return { subject: String(operation.operationId), rule };
    }
    if (!active(operation) || clock?.stages === undefined) continue;
    const subject = String(operation.operationId);
    const parsed = TimeClockOperationBinding.safeParse(clock);
    if (!parsed.success || parsed.data.operation !== 'clockIn')
      return { subject, rule: CLOCK_STAGE_SENTENCES.shape };
    const rules = parsed.data.stages!;
    const owners = clockStageOwners(definition, parsed.data.entityId);
    if (new Set(rules.map((rule) => rule.entityId)).size !== rules.length)
      return { subject, rule: CLOCK_STAGE_SENTENCES.shape };
    for (const rule of rules) {
      const owner = owners.find((one) => one.entityId === rule.entityId);
      if (
        owner?.stateFieldId !== rule.stateFieldId ||
        new Set(rule.stateIds).size !== rule.stateIds.length ||
        !rule.stateIds.every((id) => owner.stages.some((s) => s.id === id))
      )
        return { subject, rule: CLOCK_STAGE_SENTENCES.shape };
      const over = owner.stages.find(
        (stage) => stage.over && rule.stateIds.includes(stage.id),
      );
      if (over)
        return {
          subject,
          rule: CLOCK_STAGE_SENTENCES.over(owner.label, over.label),
        };
    }
  }
  return null;
}
