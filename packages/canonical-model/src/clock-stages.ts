import { lineParent } from './block-host.js';
import { hasStageMeaning, isCancelledEnd } from './bill-stages.js';
import { engineTransitionMoves } from './engine-transition-moves.js';
import {
  TimeClockOperationBinding,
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
  /** Nothing goes on from here and the owner did not mark it as work in
   * progress, or only a cancelling action leads here. */
  readonly over: boolean;
}
export interface ClockStageOwner {
  readonly entityId: string;
  readonly label: string;
  readonly stateFieldId: string;
  readonly stages: readonly ClockStage[];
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
  const moves = rows(machine, 'transitions')
    .filter(active)
    .map((t) => ({
      from: target(t.fromState),
      to: target(t.toState),
      cancels: t.meaning === 'cancels',
    }))
    .filter((move) => move.from !== move.to);
  // An authored operation names its lifecycle only once it is retired.
  const engine = engineTransitionMoves({
    operations: rows(definition, 'operations').map((operation) => ({
      lifecycle: 'active',
      ...operation,
    })),
  }).filter((move) => move.recordTypeId === entityId);
  return {
    entityId,
    stateFieldId: String(
      (machine.stateField as Json | undefined)?.fieldId ??
        `${String(space)}:derived_state_field.${String(local)}`,
    ),
    stages: rows(machine, 'states').map((state) => {
      const id = String(state.stateId);
      const goesOn =
        moves.some((move) => move.from === id) ||
        engine.some((move) => move.from === id);
      const into = moves.filter((move) => move.to === id);
      const means = (meaning: 'blocked' | 'inProgress') =>
        hasStageMeaning(definition.surfaces, id, meaning);
      const cancelled =
        (into.length > 0 && into.every((move) => move.cancels)) ||
        isCancelledEnd(id, moves, means('blocked'));
      return {
        id,
        label: String(state.label ?? id),
        over: cancelled || (!goesOn && !means('inProgress')),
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

/** Every active Clock in of a design, with the rules it carries. */
export function clockInRules(definition: unknown): readonly {
  readonly entityId: string;
  readonly rules: readonly ClockStageRule[];
}[] {
  return rows(definition, 'operations').flatMap((operation) => {
    const clock = operation.timeClock as Json | undefined;
    return active(operation) && clock?.operation === 'clockIn'
      ? [
          {
            entityId: String(clock.entityId),
            rules: (clock.stages ?? []) as readonly ClockStageRule[],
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
    `At ${stage} the work on ${label} is over: no action leads on from it, or only a cancelling action leads to it. A clock cannot start there. Leave ${stage} out of the stages at which people may clock in.`,
  shape:
    'The stages at which a clock may start belong to Clock in alone, and are stages of the record people clock on or of the record it is a line of.',
} as const;

/** The compiler's check of the rules of every Clock in; null when all hold. */
export function clockStagesProblem(
  definition: unknown,
): TimeClockProblem | null {
  for (const operation of rows(definition, 'operations')) {
    const clock = operation.timeClock as Json | undefined;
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
