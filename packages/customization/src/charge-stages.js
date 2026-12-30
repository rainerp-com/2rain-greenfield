import { bookingStatesPrecondition, bookingStatesTargets, } from './booking-states.js';
import { chargeStagesOf, isGenerateCharges, } from '../../canonical-model/src/charge-stages.js';
import { belongsTo } from '../../canonical-model/src/linked-step.js';
import { mergedSteps, stepsOfMove, } from '../../canonical-model/src/merged-steps.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const target = (value) => String(value?.targetId ?? '');
const machineOf = (source, entityId) => rows(source, 'stateMachines').find((m) => m.lifecycle !== 'retired' && target(m.entity) === entityId);
/**
 * LOST-UNIT-1B: the stages an action brings the record to that generates its
 * charges as one of its own steps. It bills there by the owner's choice, so
 * Generate charges works there also by itself, such as after a void.
 */
function stagesBilledByAction(source, entityId) {
    const generates = new Set(rows(source, 'operations').flatMap((o) => o.lifecycle !== 'retired' && isGenerateCharges(o) ? [o.operationId] : []));
    const design = mergedSteps(source);
    return rows(machineOf(design, entityId), 'transitions').flatMap((t) => t.meaning !== 'cancels' &&
        stepsOfMove(design, t).some((step) => (!step.relationId ||
            belongsTo(source, entityId, step.relationId) !== undefined) &&
            generates.has(step.operationId))
        ? [target(t.toState)]
        : []);
}
/** Keeps the stored limit in step with an action, after a step that generates
 * charges was put on it or taken off. No other stage changes. */
export function followBilledStage(authored, entityId, operationId, stage, 
/** LOST-UNIT-2: a line's action generates the charges of its record: then the
 * stages of the line are kept in step, where its own price names them. */
above) {
    const generate = rows(authored, 'operations').find((o) => o.operationId === operationId && isGenerateCharges(o));
    const kept = (now) => {
        const allowed = chargeStagesFor(authored, entityId);
        if (!allowed)
            return null;
        const states = rows(machineOf(authored, entityId), 'states')
            .map((s) => String(s.stateId))
            .filter((state) => (state === stage ? allowed.states : now).includes(state));
        return states.length ? { allowed, states } : null;
    };
    if (generate && above !== undefined) {
        for (const plan of rows(authored, 'billingPlans')) {
            const drafts = plan.bindings?.drafts;
            const within = drafts?.within;
            if (drafts?.generateOperationId !== operationId ||
                within?.relationId !== above ||
                !within?.stages)
                continue;
            const now = kept(within.stages.states);
            if (now)
                within.stages.states = now.states;
        }
        return;
    }
    const limit = generate && chargeStagesOf(generate.precondition);
    const now = limit && kept(limit.states);
    if (generate && now) {
        const { allowed, states } = now;
        generate.precondition = chargeStagesPrecondition({
            stateField: allowed.stateField,
            states,
        });
    }
}
/** The stages, in the lifecycle's own order; null when nothing limits them,
 * none when the stages of its bookings lead to no common one. */
export function chargeStagesFor(source, entityId) {
    const limits = bookingStatesTargets(source).filter((t) => t.ownerEntity === entityId && t.current);
    const [first] = limits;
    if (!first)
        return null;
    const machine = machineOf(source, entityId);
    const moves = rows(machine, 'transitions')
        .filter((t) => t.meaning !== 'cancels')
        .map((t) => ({ from: target(t.fromState), to: target(t.toState) }));
    const reach = (from) => {
        const seen = new Set(from);
        for (const state of seen)
            for (const move of moves)
                if (move.from === state)
                    seen.add(move.to);
        return seen;
    };
    // Several roles: only the stages every one of them allows.
    const allowed = limits.map(({ current }) => {
        const booking = current;
        const after = reach(booking);
        return (state) => booking.includes(state) ||
            (after.has(state) &&
                ![...reach([state])].some((next) => booking.includes(next)));
    });
    const billed = stagesBilledByAction(source, entityId);
    const states = rows(machine, 'states')
        .map((s) => String(s.stateId))
        .filter((state) => allowed.every((allows) => allows(state)) || billed.includes(state));
    return { stateField: first.stateField, states };
}
/** The limit as the operation carries it. */
export const chargeStagesPrecondition = (stages) => bookingStatesPrecondition({
    stateField: stages.stateField,
    states: [...stages.states],
});
/** Whether a stored limit names the lifecycle the record has. */
export function chargeStagesKnown(source, entityId, stages) {
    const machine = machineOf(source, entityId);
    const known = rows(machine, 'states').map((s) => String(s.stateId));
    const [space, local] = String(machine?.machineId).split(':');
    const field = machine?.stateField?.fieldId ??
        `${space}:derived_state_field.${local}`;
    return (field === stages.stateField &&
        new Set(stages.states).size === stages.states.length &&
        stages.states.every((state) => known.includes(state)));
}
/** What the author, the approver and the assistant's reader are told. */
export function chargeStagesSentence(source, entityId, label, generate, precondition) {
    const limit = chargeStagesOf(precondition);
    if (!limit)
        return null;
    const [billed, others] = stageNames(source, entityId, limit.states);
    return (`“${generate}” works only while a ${label} is ${billed}` +
        (others ? `; while it is ${others} it is refused.` : '.'));
}
/** The stages that are billed and the others, by name. */
function stageNames(source, entityId, billed) {
    const states = rows(machineOf(source, entityId), 'states');
    const names = (keep) => states
        .filter((s) => billed.includes(String(s.stateId)) === keep)
        .map((s) => `“${String(s.label)}”`)
        .join(' or ');
    return [names(true), names(false)];
}
/** SEVERAL-UNITS-1: the same of a line that is billed with its record: one that
 * is not in such a stage is left out, and holds up nothing. */
export function lineStagesSentence(source, lineEntityId, label, states) {
    if (!states)
        return null;
    const [billed, others] = stageNames(source, lineEntityId, states);
    return `Of the ${label}, those that are ${billed} are billed${others ? `; one that is ${others} is left out, and named` : ''}.`;
}
/** Said where a booking limit is set or changed: the charges of a price rule
 * that is live already do not follow it by themselves. */
export function chargeLimitWords(source, entityId) {
    const generate = rows(source, 'operations').find((o) => o.lifecycle !== 'retired' &&
        isGenerateCharges(o) &&
        target(rows(source, 'queries').find((q) => q.queryId === target(o.readBack))
            ?.sourceEntity) === entityId);
    if (!generate)
        return null;
    const now = chargeStagesOf(generate.precondition);
    const label = `“${String(generate.label ?? 'Generate charges')}”`;
    if (!now)
        return `${label} keeps working in every stage until a price rule is drafted again.`;
    const states = chargeStagesFor(source, entityId)?.states ?? [];
    return states.length === now.states.length &&
        states.every((state) => now.states.includes(state))
        ? null
        : `${label} keeps the stages it has until a price rule is drafted again.`;
}
