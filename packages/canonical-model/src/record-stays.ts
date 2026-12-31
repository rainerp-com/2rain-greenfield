/**
 * EVERY-LINKED-1: `stays` on a condition about what hangs on a record. The
 * action that looked keeps being true afterwards: while the record stands in
 * a stage it could only come to through that action, nothing that hangs on it
 * is made, reopened, brought back or linked in a stage that would have refused
 * the action. The writer of the linked record asks (`record-stays.ts` of the
 * provider), under a lock on the record.
 */
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

/** An older runtime would let an open record onto a finished one. */
export const STAYS_FINISHED_OPERATION_READER = 198;

export interface CompiledStays {
  /** The record's own stage field, and the stages that are behind the action. */
  readonly stateFieldId: string;
  readonly stateIds: string[];
}

/** Every stage the record reaches only through the stage this move leads to. */
export function stagesBehind(machine: unknown, transition: unknown): string[] {
  const end = target((transition as Json).toState);
  const reached = new Set<string>();
  const next = [target((machine as Json).initialState)];
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    if (at === end || reached.has(at)) continue;
    reached.add(at);
    for (const move of rows(machine, 'transitions'))
      if (target(move.fromState) === at) next.push(target(move.toState));
  }
  return target((machine as Json).initialState) === end
    ? []
    : rows(machine, 'states')
        .map((state) => String(state.stateId))
        .filter((id) => !reached.has(id));
}

export const compiledStays = (
  machine: unknown,
  transition: unknown,
): CompiledStays => ({
  stateFieldId: stateFieldIdOf(machine as Json),
  stateIds: stagesBehind(machine, transition),
});

/**
 * Whether what hangs on a record can be kept so: only people's own actions
 * move and make such records. `guardable` are the machines only a person's
 * generic move moves, `written` the types a server writer makes.
 */
export function keptByPeople(
  revision: unknown,
  sourceEntityId: string,
  guardable: ReadonlySet<string>,
  written: ReadonlySet<string>,
): boolean {
  const decided = new Set(
    rows(revision, 'customerLinks').flatMap((link) =>
      (link.purpose as Json | undefined)?.kind === 'decide'
        ? [String(link.entityId)]
        : [],
    ),
  );
  return (
    !written.has(sourceEntityId) &&
    !decided.has(sourceEntityId) &&
    rows(revision, 'stateMachines')
      .filter((m) => active(m) && target(m.entity) === sourceEntityId)
      .every((m) => guardable.has(String(m.machineId)))
  );
}

interface Staying {
  readonly kind: string;
  readonly relationId?: string | undefined;
  readonly otherwise: string;
  readonly stays?: true | undefined;
}
/** Why a declared `stays` cannot be kept, or null. */
export function staysProblem(
  revision: unknown,
  machine: unknown,
  transition: unknown,
  condition: Staying,
  guardable: ReadonlySet<string>,
  written: () => ReadonlySet<string>,
): string | null {
  if (!condition.stays) return null;
  if (condition.otherwise !== 'refuse')
    return 'only an action that is refused can keep what hangs on its record so';
  if (!stagesBehind(machine, transition).length)
    return 'an action that leads to the first stage finishes nothing, so nothing can stay so afterwards';
  const source = target(
    rows(revision, 'relations').find(
      (r) => r.relationId === condition.relationId,
    )?.sourceEntity,
  );
  return keptByPeople(revision, source, guardable, written())
    ? null
    : 'a record type the system itself makes or moves cannot be kept so on a finished record';
}

/** Presence is decided from the declaration, never from a floor. */
export const declaresStays = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        rows(t, 'conditions').some((c) => c.stays === true),
      ),
  );
