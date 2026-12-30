import { compiledMoveConditions, linkedStatesOf } from './move-condition.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { manyWaitProblem, TOO_MANY_WAITS, waitsHere, } from './record-wait-ring.js';
export function stepDoes(step, 
/** The record's own move cancels it: whatever it does, it lets go. */
cancels, stopped) {
    if (!stopped.has(step.from) && !stopped.has(step.to))
        return 'other';
    // The database reads who has a record from the actions' own steps.
    if (step.asked)
        return 'asked';
    return stopped.has(step.to) &&
        !cancels &&
        (!stopped.has(step.from) || step.keeps === true)
        ? 'keeps'
        : 'lets';
}
/**
 * Whether the step takes a linked record anew: only one that starts where it
 * can be booked. `keeps` alone also says of a step between two stopped stages
 * that this record still has the one it has. Where a booking exchanged that
 * one and is over by now, a step that takes begins again with the link; every
 * other step is about the one the record has (`record_hold_takes`, 0264).
 */
export const takesAnew = (does, from, stopped) => does === 'keeps' && !stopped.has(from);
/**
 * What the step does then. `free`, `stillHeld` and `elsewhere` let go without
 * the step's own move; `goesOn` keeps it where it is; `held` and `wrongState`
 * refuse. A record that has the linked one is never refused for where it
 * stands, so whoever has it can always finish.
 */
export function stepOutcome(does, { from, to }, stopped, { state, has, had, others }) {
    const at = state === from ? 'move' : state === to ? 'alreadyMoved' : 'wrongState';
    if (does === 'other' || state === null)
        return at;
    // What a rule asks for happens as the approver read it, or the whole press is
    // refused: never “finish all the same”, never another way there, and never
    // on a record that another one still has.
    if (does === 'asked')
        return at === 'move' && others ? 'held' : at;
    if (does === 'keeps') {
        if (has)
            return at === 'wrongState' && stopped.has(state) ? 'goesOn' : at;
        // Two jobs on one machine is real; taking it a second time is not.
        return had && others ? 'held' : at;
    }
    if (at === 'alreadyMoved')
        return at;
    if (at !== 'move' && !stopped.has(state))
        return 'free';
    // A record that has nothing to let go moves it between two stopped stages
    // as it always did; out of them nobody does while another has it.
    if (others && (has || at !== 'move' || !stopped.has(to)))
        return 'stillHeld';
    return at === 'move' ? at : 'elsewhere';
}
/** The states of a type, by its state field, in which it cannot be booked. */
export function blockedStatesOf(operations, entityId, stateFieldId) {
    const blocked = new Set();
    for (const operation of operations) {
        const { booking: b, lifecycle } = operation;
        if (lifecycle === 'retired' || !b)
            continue;
        for (const [entity, block] of [
            [b.resourceEntity, b.resourceBlocks],
            [b.memberEntity, b.memberBlocks],
        ])
            if (entity === entityId && block?.fieldId === stateFieldId)
                for (const value of block.values)
                    blocked.add(value);
    }
    return blocked;
}
/**
 * HIRE-RIGHT-1: does this move bring a booked thing into a status that lets a
 * later booking stand? Then the bookings that wait are said before the yes,
 * whether or not the owner asked for that warning on the action.
 */
export function sendsWhereLaterIsBooked(operations, effect) {
    const to = effect;
    if (to.kind !== 'transitionStateEffect' ||
        to.conditions?.some((c) => c.kind === 'notBooked'))
        return false;
    return operations.some((operation) => {
        const { booking: b, lifecycle } = operation;
        return (lifecycle !== 'retired' &&
            b?.resourceEntity === to.entity?.targetId &&
            b?.resourceBlocks?.fieldId === to.stateFieldId &&
            b?.resourceBlocks?.later?.includes(to.toStateId ?? '') === true);
    });
}
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const target = (value) => String(value?.targetId ?? '');
const live = (row) => row.lifecycle !== 'retired';
function typeOf(design, machine) {
    const revision = design;
    const entityId = target(machine.entity);
    const operations = rows(revision, 'operations').filter(live);
    const moves = rows(machine, 'transitions').map((transition) => {
        const id = String(transition.transitionId);
        const isOwn = (op) => target(op.effect?.transition) === id;
        const own = operations.filter(isOwn).map((op) => String(op.operationId));
        const waits = new Map();
        const add = (relationId, wait) => waits.set(relationId, [...(waits.get(relationId) ?? []), wait]);
        for (const c of compiledMoveConditions(revision, machine, transition) ?? [])
            if (c.kind === 'linkedIn' && c.otherwise === 'refuse')
                add(c.relationId, { states: c.stateIds, guard: false });
            else if (c.kind === 'linkedHereIn' && c.otherwise === 'refuse')
                add(waitsHere(c.relationId), { states: c.stateIds, guard: false });
        for (const rule of rows(revision, 'formulaRules')) {
            if (!live(rule) ||
                rule.effect !== 'refuse' ||
                !own.some((op) => rule.boundOperationIds?.includes(op)))
                continue;
            const shape = linkedStatesOf(rule.predicate);
            if (shape)
                add(shape.relationId, { states: shape.stateIds, guard: true });
        }
        const steps = stepsOfMove(design, transition).flatMap((one) => {
            const moved = operations.find((op) => op.operationId === one.operationId);
            return one.operationKind === 'move' && moved
                ? [
                    {
                        relationId: String(one.relationId),
                        move: target(moved.effect.transition),
                        ...(one.keeps === true ? { keeps: true } : {}),
                        // COMPANY-RULES-1: a rule may answer no, and the action goes on.
                        ...(one.whenRefused === 'goOn' || one.rule
                            ? { goesOn: true }
                            : {}),
                        ...(one.rule ? { asked: true } : {}),
                    },
                ]
                : [];
        });
        return {
            id,
            label: String(transition.label),
            from: target(transition.fromState),
            to: target(transition.toState),
            cancels: transition.meaning === 'cancels',
            retired: !own.length && rows(revision, 'operations').some(isOwn),
            waits,
            steps,
        };
    });
    const states = rows(machine, 'states');
    return {
        entityId,
        label: String(rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
            entityId),
        initial: target(machine.initialState),
        stateField: String(machine.stateField?.fieldId ??
            String(machine.machineId).replace(':', ':derived_state_field.')),
        moves,
        name: (stateId) => String(states.find((s) => s.stateId === stateId)?.label ?? stateId),
    };
}
const either = (labels) => labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)}`;
/** GREEN-TAG-1: over which links a record that a step opens has the linked
 * one from its first stage on, as `holdLinks` finds them in a release. */
function openedLinks(revision) {
    return new Set(rows(revision, 'operations')
        .filter(live)
        .flatMap((operation) => {
        const opens = operation.opens;
        return opens
            ? [
                ...rows(opens, 'header').map((one) => one.to),
                ...rows(opens, 'links')
                    .filter((one) => one.to === 'booked')
                    .map((one) => one.relationId),
            ].map((link) => `${String(opens.entityId)} ${String(link)}`)
            : [];
    }));
}
/**
 * Pairs of records of a design that would wait for each other for good, each
 * in one sentence naming both changes. The owner's own rules can still do
 * this: a record that waits for a stage the linked one reaches only when the
 * record itself lets go. One record of each type, linked to each other, is
 * walked through every order of moves: a problem is a pair from which the
 * holder can never let go although it could if the other did not wait for it,
 * or a move that never comes for the same reason. A dead end that is not
 * mutual (a scrapped unit) is the owner's.
 */
export function mutualWaits(revision) {
    const { pairs, many } = waitsOf(revision, true);
    return many && many !== TOO_MANY_WAITS
        ? [...pairs, { ...many, older: false }]
        : pairs;
}
/**
 * The pairs alone, for the compiler, which judges recorded changes again at
 * every compile. FACTS-1's rule over many records is asked by Customize, of
 * the change that is being saved: so it can still be made stricter later
 * without locking a company out of its own design.
 */
export const pairWaits = (revision) => waitsOf(revision, false).pairs;
/** The first of them, for whoever needs one sentence. */
export const mutualWaitProblem = (revision) => mutualWaits(revision)[0] ?? null;
/** FACTS-1: the design has more rules and steps between its record types than
 * are followed, so whether they wait for each other for good is not known. */
export const mutualWaitUnchecked = (revision) => waitsOf(revision, true).many === TOO_MANY_WAITS;
function waitsOf(revision, many) {
    const found = [];
    const design = mergedSteps(revision);
    const machines = rows(design, 'stateMachines').filter(live);
    const relations = rows(revision, 'relations').filter(live);
    const types = new Map();
    const type = (entityId) => {
        const known = types.get(entityId);
        const machine = machines.find((m) => target(m.entity) === entityId);
        if (known || !machine)
            return known;
        const read = typeOf(design, machine);
        types.set(entityId, read);
        return read;
    };
    for (const relation of relations) {
        const [a, b] = [
            type(target(relation.sourceEntity)),
            type(target(relation.targetEntity)),
        ];
        if (!a || !b || a === b)
            continue;
        const link = String(relation.relationId);
        const back = relations
            .filter((r) => target(r.sourceEntity) === b.entityId &&
            target(r.targetEntity) === a.entityId)
            .map((r) => String(r.relationId));
        if (!a.moves.some((m) => m.waits.has(link)) &&
            !b.moves.some((m) => back.some((r) => m.waits.has(r))))
            continue;
        const blocked = blockedStatesOf(rows(revision, 'operations'), b.entityId, b.stateField);
        for (const reverse of back.length ? back : [null]) {
            const problem = pairProblem(a, b, link, reverse, blocked);
            if (problem)
                found.push(problem);
        }
    }
    if (!many)
        return { pairs: found, many: null };
    // FACTS-1 (B1): a rule over many records that waits for itself. An action
    // that was taken off is pressed by nobody.
    const pressed = new Map();
    const ofMany = (entityId) => {
        const own = pressed.get(entityId) ?? type(entityId);
        if (own && !pressed.has(entityId))
            pressed.set(entityId, {
                ...own,
                moves: own.moves.filter((move) => !move.retired),
            });
        return pressed.get(entityId);
    };
    const opened = openedLinks(revision);
    return {
        pairs: found,
        many: manyWaitProblem(revision, ofMany, (own, to, link) => {
            const blocked = blockedStatesOf(rows(revision, 'operations'), to.entityId, type(to.entityId).stateField);
            return {
                blocked,
                opened: opened.has(`${own.entityId} ${link}`),
                does: (move, step, edge) => stepDoes({
                    from: edge.from,
                    to: edge.to,
                    keeps: step.keeps,
                    asked: step.asked,
                }, move.cancels === true, blocked),
                outcome: (does, edge, now) => stepOutcome(does, edge, blocked, now),
            };
        }),
    };
}
const keyOf = (pair) => pair.map(String).join('\u0000');
function pairProblem(a, b, link, reverse, blocked) {
    // Wherever it stands in the action's list: it moves a record once at most.
    const overLink = (move) => move.steps.find((one) => one.relationId === link);
    const movedBy = (move) => b.moves.find((m) => m.id === overLink(move)?.move);
    const moves = a.moves.filter((move) => !move.retired);
    const does = (move, step) => stepDoes({
        from: step.from,
        to: step.to,
        keeps: overLink(move)?.keeps,
        asked: overLink(move)?.asked,
    }, move.cancels, blocked);
    const gives = moves.filter((move) => {
        const step = movedBy(move);
        return step && does(move, step) === 'lets';
    });
    const unmet = (move, by, state) => (by === null ? [] : (move.waits.get(by) ?? [])).find((wait) => !wait.states.includes(state));
    /** The pairs one press leads to, each with the move that led there. */
    const next = ([x, y, has], without) => {
        const found = [];
        const waits = (move, state) => !without.backWaits && unmet(move, reverse, state) !== undefined;
        for (const move of a.moves) {
            if (move.from !== x || unmet(move, link, y))
                continue;
            const step = movedBy(move);
            if (!step) {
                found.push({ move, pair: [move.to, y, has && !move.cancels] });
                continue;
            }
            // COMPANY-RULES-1: the rule may answer no; nothing is moved or let go.
            const asked = overLink(move)?.asked === true;
            if (asked)
                found.push({ move, pair: [move.to, y, has && !move.cancels] });
            const it = does(move, step);
            const outcome = stepOutcome(it, step, blocked, {
                state: y,
                has,
                had: has,
                others: false,
            });
            if (outcome === 'wrongState' ||
                (outcome === 'move' && waits(step, move.to))) {
                // STEPS-1: the action goes on without a step that may stay undone. It
                // takes nothing then, and lets go of what it lets go of.
                if (overLink(move)?.goesOn && !asked)
                    found.push({ move, pair: [move.to, y, it === 'keeps' && has] });
                continue;
            }
            found.push({
                move,
                pair: [move.to, outcome === 'move' ? step.to : y, it === 'keeps'],
            });
        }
        for (const move of b.moves)
            if (move.from === y &&
                !waits(move, x) &&
                !(!without.holds && has && blocked.has(y) && !blocked.has(move.to)))
                found.push({ move, pair: [x, move.to, has] });
        return found;
    };
    const walk = (from, without) => {
        const seen = new Map(from.map((pair) => [keyOf(pair), pair]));
        const pressed = new Set();
        for (const pair of seen.values())
            for (const { move, pair: to } of next(pair, without)) {
                pressed.add(move);
                seen.set(keyOf(to), seen.get(keyOf(to)) ?? to);
            }
        return { pairs: [...seen.values()], pressed };
    };
    const wanted = (type, wait) => either(wait.states.map((state) => type.name(state)));
    // 1. A holder that can never let go.
    const everyB = [b.initial, ...b.moves.flatMap((m) => [m.from, m.to])];
    const started = [...new Set(everyB)].map((y) => [a.initial, y, false]);
    const letsGo = (pair, without) => walk([pair], without).pairs.some(([, , has]) => !has);
    for (const pair of walk(started, {}).pairs) {
        const [, y, has] = pair;
        const give = gives.find((m) => !m.cancels) ?? gives[0];
        if (!give || !has || !blocked.has(y) || letsGo(pair, {}))
            continue;
        if (letsGo(pair, { holds: true })) {
            const held = walk([pair], {}).pairs;
            const waiting = [...gives, ...a.moves].find((m) => held.some(([p, q]) => m.from === p && unmet(m, link, q)));
            if (!waiting)
                continue;
            const wait = unmet(waiting, link, y) ?? waiting.waits.get(link)[0];
            const own = movedBy(waiting);
            return {
                older: wait.guard,
                subject: waiting.id,
                rule: `“${waiting.label}” on ${a.label} waits until the linked ${b.label} is ${wanted(b, wait)}, but the linked step of “${give.label}” on ${a.label} is what lets the ${b.label} go from ${b.name(y)}. Neither could ever be done. ${wait.guard && own && wait.states.includes(own.to)
                    ? `Make the rule leave out a record with no ${b.label} linked: then it does not stop the action that brings the ${b.label} there itself. If that rule is live already, leave the linked step off “${give.label}” instead.`
                    : `Let the rule wait for a stage the ${b.label} can reach before that, or take the linked step off “${give.label}”.`}`,
            };
        }
        if (reverse === null || !letsGo(pair, { backWaits: true }))
            continue;
        const step = movedBy(give);
        const wait = (step.waits.get(reverse) ?? []).find((one) => !one.states.includes(give.to));
        if (wait)
            return {
                older: wait.guard,
                subject: step.id,
                rule: `“${step.label}” on ${b.label} waits until the linked ${a.label} is ${wanted(a, wait)}, but the linked step of “${give.label}” on ${a.label} does it while the ${a.label} goes to ${a.name(give.to)}. Neither could ever be done. Let the rule wait for ${a.name(give.to)} too, or take the linked step off “${give.label}”.`,
            };
    }
    // 2. Two rules that wait for each other from the first day.
    if (reverse === null)
        return null;
    const first = [[a.initial, b.initial, false]];
    const both = walk(first, {}).pressed;
    const alone = walk(first, { backWaits: true }).pressed;
    for (const move of a.moves) {
        const wait = move.waits.get(link)?.[0];
        if (!wait || both.has(move) || !alone.has(move))
            continue;
        const other = b.moves.find((m) => m.waits.has(reverse) && !both.has(m));
        if (!other)
            continue;
        return {
            older: wait.guard && other.waits.get(reverse)[0].guard,
            subject: move.id,
            rule: `“${move.label}” on ${a.label} waits until the linked ${b.label} is ${wanted(b, wait)}, and “${other.label}” on ${b.label} waits until the linked ${a.label} is ${wanted(a, other.waits.get(reverse)[0])}. Neither could ever be done. Change one of the two rules.`,
        };
    }
    return null;
}
