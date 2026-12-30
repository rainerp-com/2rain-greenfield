/**
 * EVERY-LINKED-1: `stays` on a condition about what hangs on a record. The
 * action that looked keeps being true afterwards: while the record stands in
 * a stage it could only come to through that action, nothing that hangs on it
 * is made, reopened, brought back or linked in a stage that would have refused
 * the action. The writer of the linked record asks (`record-stays.ts` of the
 * provider), under a lock on the record.
 */
import { active, rows, stateFieldIdOf, target, } from './record-fact.js';
/** An older runtime would let an open record onto a finished one. */
export const STAYS_FINISHED_OPERATION_READER = 198;
/** Every stage the record reaches only through the stage this move leads to. */
export function stagesBehind(machine, transition) {
    const end = target(transition.toState);
    const reached = new Set();
    const next = [target(machine.initialState)];
    for (let at = next.pop(); at !== undefined; at = next.pop()) {
        if (at === end || reached.has(at))
            continue;
        reached.add(at);
        for (const move of rows(machine, 'transitions'))
            if (target(move.fromState) === at)
                next.push(target(move.toState));
    }
    return target(machine.initialState) === end
        ? []
        : rows(machine, 'states')
            .map((state) => String(state.stateId))
            .filter((id) => !reached.has(id));
}
export const compiledStays = (machine, transition) => ({
    stateFieldId: stateFieldIdOf(machine),
    stateIds: stagesBehind(machine, transition),
});
/**
 * Whether what hangs on a record can be kept so: only people's own actions
 * move and make such records. `guardable` are the machines only a person's
 * generic move moves, `written` the types a server writer makes.
 */
export function keptByPeople(revision, sourceEntityId, guardable, written) {
    const decided = new Set(rows(revision, 'customerLinks').flatMap((link) => link.purpose?.kind === 'decide'
        ? [String(link.entityId)]
        : []));
    return (!written.has(sourceEntityId) &&
        !decided.has(sourceEntityId) &&
        rows(revision, 'stateMachines')
            .filter((m) => active(m) && target(m.entity) === sourceEntityId)
            .every((m) => guardable.has(String(m.machineId))));
}
/** Why a declared `stays` cannot be kept, or null. */
export function staysProblem(revision, machine, transition, condition, guardable, written) {
    if (!condition.stays)
        return null;
    if (condition.otherwise !== 'refuse')
        return 'only an action that is refused can keep what hangs on its record so';
    if (!stagesBehind(machine, transition).length)
        return 'an action that leads to the first stage finishes nothing, so nothing can stay so afterwards';
    const source = target(rows(revision, 'relations').find((r) => r.relationId === condition.relationId)?.sourceEntity);
    return keptByPeople(revision, source, guardable, written())
        ? null
        : 'a record type the system itself makes or moves cannot be kept so on a finished record';
}
/** Presence is decided from the declaration, never from a floor. */
export const declaresStays = (revision) => rows(revision, 'stateMachines').some((machine) => active(machine) &&
    rows(machine, 'transitions').some((t) => rows(t, 'conditions').some((c) => c.stays === true)));
