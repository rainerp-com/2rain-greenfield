import { CAPABILITY_INSERTS } from '../../canonical-model/src/capability-inserts.js';
import { clockedOn } from '../../canonical-model/src/has-now-words.js';
import { engineTransitionMoves } from '../../canonical-model/src/engine-transition-moves.js';
import { CANCEL_EFFECT_SENTENCES, MOVE_BOOKINGS_OPEN, } from '../../canonical-model/src/cancel-effects.js';
import { finishedLinks, holdLinks, passedLinks, stepOf, } from './record-holds.js';
import { hasNow } from './who-has.js';
/** The refusal of finishing a record that still has something. */
export const RECORD_STILL_HAS = 'MODULE_RECORD_STILL_HAS';
const live = (operation) => operation.lifecycle !== 'retired';
const bookingOf = (operation) => 'booking' in operation && live(operation) ? operation.booking : undefined;
const clockOf = (operation) => 'timeClock' in operation && live(operation) ? operation.timeClock : undefined;
const edgesByCatalog = new WeakMap();
/**
 * Every edge an active action makes, of any kind. What an engine does next is
 * read from the binding it runs (`engineTransitionMoves`), beside the moves
 * its action declares.
 */
function edgesOf(catalog) {
    const cached = edgesByCatalog.get(catalog);
    if (cached)
        return cached;
    const engines = engineTransitionMoves({ operations: catalog });
    const said = new Set(engines.map((one) => one.operationId));
    const known = [];
    const unsaid = [];
    for (const operation of catalog.filter(live)) {
        const { effect, operationId } = operation;
        if (effect.kind === 'transitionStateEffect')
            known.push({
                operationId,
                entityId: effect.entity.targetId,
                stateFieldId: effect.stateFieldId,
                from: effect.fromStateId,
                to: effect.toStateId,
                cancels: effect.cancels === true,
                move: operation,
            });
        if (effect.kind !== 'registeredCapabilityEffect')
            continue;
        for (const one of effect.moves ?? [])
            known.push({
                operationId,
                entityId: one.entityId,
                stateFieldId: one.stateFieldId,
                from: one.fromStateId,
                to: one.toStateId,
                cancels: false,
            });
        if (!effect.moves &&
            !said.has(operationId) &&
            !('openItem' in operation && operation.openItem) &&
            CAPABILITY_INSERTS[effect.capability?.targetId]?.moves !== 'none')
            unsaid.push(JSON.stringify(operation));
    }
    const voids = new Set(catalog.flatMap((one) => (voiding(one) ? [one.operationId] : [])));
    for (const one of engines)
        known.push({
            operationId: one.operationId,
            entityId: one.recordTypeId,
            stateFieldId: one.fieldId,
            from: one.from,
            to: one.to,
            cancels: voids.has(one.operationId),
        });
    const edges = { known, unsaid };
    if (Object.isFrozen(catalog))
        edgesByCatalog.set(catalog, edges);
    return edges;
}
const openItemOf = (operation) => 'openItem' in operation ? operation.openItem : undefined;
const voiding = (operation) => openItemOf(operation)?.bindingVersion === 'openItem.void/v1';
/** Whether an action may lead on from this stage. An engine that says nothing
 * of its moves but names the record type counts: a miss, not a lock-out. */
function leadsOn(catalog, of, stage) {
    const { known, unsaid } = edgesOf(catalog);
    return (known.some((one) => one.entityId === of.entityId &&
        one.stateFieldId === of.stateFieldId &&
        one.from === stage &&
        one.to !== stage) || unsaid.some((text) => text.includes(JSON.stringify(of.entityId))));
}
/** Whether no action leads on from where this move ends. */
export function finishes(catalog, move) {
    return !leadsOn(catalog, move, move.toStateId);
}
/**
 * GREEN-TAG-1: the links over which this action hands on what its record has
 * without a step over them: it finishes a record that a step opened, or the
 * record it opens itself takes the thing over.
 */
const handsOn = (catalog, operation) => new Set([
    ...finishedLinks(catalog, operation.effect).map((one) => one.relationId),
    ...passedLinks(catalog, operation).flatMap((one) => one.step ? [] : [one.from.relationId]),
]);
/** STEPS-1: the time blocks in which the pressing person's own clock on this
 * very record is stopped by the action's own list. */
export function ownClockOuts(catalog, { effect }) {
    const steps = effect.kind === 'transitionStateEffect' ? (effect.linkedSteps ?? []) : [];
    return new Set(steps.flatMap((step) => {
        if (step.operationKind !== 'action' || step.relationId)
            return [];
        const clock = catalog
            .filter((one) => one.operationId === step.operationId)
            .map(clockOf)[0];
        return clock?.operation === 'clockOut' ? [clock.blockId] : [];
    }));
}
/** The clocks somebody can and must stop before the record goes on: a
 * forgotten one, or one whose person's account is closed, locks nothing. */
export const clocksToStop = (has, recordId, stops) => has.filter((one) => one.source === 'clock' &&
    one.canEnd &&
    !one.forgotten &&
    !(one.mine && one.holder.recordId === recordId && stops.has(one.by)));
/** More links than this at once are not walked: the record finishes. */
const MOST_LINKS = 10;
/**
 * The record's own actions, in the order to press them, by which it comes to
 * an end having given back more than this move would leave out; null where
 * there are none. A way back counts only if it can be followed to its end:
 * - it is never a cancelling one: nobody is told to cancel a record in order
 *   to close it;
 * - an action that gives something back and is itself the end counts only
 *   where nothing stays out: else two of them would each name the other;
 * - an action with a step on something it has that is archived cannot be
 *   pressed, nor one whose step has nothing to do with bookings and begins
 *   where the thing does not stand then;
 * - a step on another record than those it has can be done where that record
 *   stands at its start or its end now; a step that may stay undone never
 *   stops its action. Of every other one it is not known, nor of a step that
 *   is no move (a slip, a bill, a booking, a clock). Such an action may stand
 *   on the way, but nothing is given back by it or after it: only what was
 *   given back before it counts.
 * Of all ends the one that leaves the fewest out is taken, so whatever is
 * pressed last along the way is itself never refused; among those, the one
 * that takes the fewest presses until the last thing is given back.
 */
function wayBack(catalog, move, 
/** The links over which something is out that can still be given back, and
 * those of them this move leaves out. */
links, leaves, 
/** The links over which what is out is archived since. */
gone, 
/** The stage each thing that is out stands in now, by link, and that of
 * every other record a step of its own moves. */
stands) {
    if (links.length > MOST_LINKS)
        return null;
    const own = edgesOf(catalog).known.filter((one) => one.entityId === move.entityId &&
        one.stateFieldId === move.stateFieldId &&
        one.from !== one.to &&
        !one.cancels);
    const steps = (edge) => (edge.move?.effect.linkedSteps ?? []).flatMap((step) => {
        const target = 
        // COMPANY-RULES-1: a rule may answer no: nothing is known of its step.
        step.operationKind === 'move' && step.relationId && !step.rule
            ? catalog.find((one) => live(one) &&
                one.operationId === step.operationId &&
                one.effect.kind === 'transitionStateEffect')
            : undefined;
        return target
            ? [
                {
                    link: step.relationId,
                    does: stepOf(catalog, edge.move, step.relationId, target.effect)
                        .does,
                    from: target.effect.fromStateId,
                    to: target.effect.toStateId,
                    /** The action goes on without it. */
                    passes: step.whenRefused === 'goOn',
                },
            ]
            : [];
    });
    const walk = [
        {
            stage: move.fromStateId,
            out: links,
            stands,
            unsure: false,
            pressed: [],
            needed: 0,
        },
    ];
    const seen = new Set();
    let best = null;
    const begins = ({ link, from, to, passes }, now) => passes || [from, to].includes(now[link] ?? '');
    for (const at of walk)
        for (const edge of own.filter(({ from }) => from === at.stage)) {
            const does = steps(edge);
            const more = (edge.move?.effect.linkedSteps?.length ?? 0) > does.length;
            const passed = edge.move && handsOn(catalog, edge.move);
            if (does.some((one) => gone.has(one.link) ||
                // It would take something anew, unless it stays undone there.
                (one.does === 'keeps' &&
                    !at.out.includes(one.link) &&
                    !(one.passes &&
                        at.stands[one.link] !== undefined &&
                        !begins({ ...one, passes: false }, at.stands))) ||
                (one.does === 'other' &&
                    at.out.includes(one.link) &&
                    !begins(one, at.stands))))
                continue;
            const unsure = at.unsure ||
                more ||
                does.some((one) => !at.out.includes(one.link) &&
                    // To let go of what it does not have is never refused.
                    !(one.does === 'lets' && at.stands[one.link] !== undefined) &&
                    !(one.passes && at.stands[one.link] !== undefined) &&
                    !begins({ ...one, passes: false }, at.stands));
            const out = at.out.filter((link) => !passed?.has(link) &&
                !does.some((one) => one.link === link && one.does === 'lets'));
            const gives = out.length < at.out.length;
            if (gives && unsure)
                continue;
            const pressed = [...at.pressed, edge.operationId];
            const next = {
                stage: edge.to,
                out,
                stands: does.reduce((now, { link, from, to }) => ({
                    ...now,
                    [link]: [from, to].includes(now[link] ?? '') ? to : now[link],
                }), at.stands),
                unsure,
                pressed,
                needed: gives ? pressed.length : at.needed,
            };
            if (!leadsOn(catalog, move, edge.to)) {
                if ((!gives || !out.length) &&
                    out.length < leaves.size &&
                    out.every((link) => leaves.has(link)) &&
                    (!best ||
                        out.length < best.out.length ||
                        (out.length === best.out.length &&
                            (next.needed < best.needed ||
                                (next.needed === best.needed && best.unsure && !unsure)))))
                    best = next;
                continue;
            }
            const key = JSON.stringify([edge.to, out, next.stands, unsure]);
            if (seen.has(key))
                continue;
            seen.add(key);
            walk.push(next);
        }
    if (!best)
        return null;
    const { out, pressed, needed } = best;
    return {
        press: pressed.slice(0, needed),
        given: new Set([...leaves].filter((link) => !out.includes(link))),
    };
}
const asks = new WeakMap();
/** Whether anything in this release can be had at all. */
export function anythingHeld(catalog) {
    const known = asks.get(catalog);
    if (known !== undefined)
        return known;
    const answer = holdLinks(catalog).length > 0 ||
        catalog.some((one) => Boolean(bookingOf(one) ?? clockOf(one)));
    if (Object.isFrozen(catalog))
        asks.set(catalog, answer);
    return answer;
}
/** On what each clock runs, for `clockedOn`. */
export const whereClocked = (clocks, recordId) => clocks.map((one) => ({
    line: one.holder.recordId === recordId ? null : (one.line ?? ''),
}));
/** A booked thing whose own design says that it never comes back: it stands
 * in a stage that stops bookings and from which no action leads on (lost,
 * sold, scrapped). Nobody is asked to return it, which would be untrue. */
function goneForGood(catalog, { held, stands }) {
    if (stands === undefined)
        return false;
    return catalog.map(bookingOf).some((booking) => {
        const blocks = booking?.resourceEntity === held.entityId
            ? booking.resourceBlocks
            : booking &&
                'memberEntity' in booking &&
                booking.memberEntity === held.entityId
                ? booking.memberBlocks
                : undefined;
        return (blocks?.values.includes(stands) === true &&
            !leadsOn(catalog, { entityId: held.entityId, stateFieldId: blocks.fieldId }, stands));
    });
}
/** Whether this step of an action lets go of what its link names. */
function letsGo(catalog, source, step) {
    const target = catalog.find((one) => live(one) &&
        one.operationId === step.operationId &&
        one.effect.kind === 'transitionStateEffect');
    if (target === undefined || step.relationId === undefined)
        return false;
    const { does } = stepOf(catalog, source, step.relationId, target.effect);
    return does === 'lets' || does === 'asked';
}
/** Of all a record has, what a person can and must give back first. */
export function mustGiveBack(catalog, move, writer, has, 
/** Where the other records stand that the record's own steps move. */
others = {}) {
    const { effect } = writer;
    const steps = effect.kind === 'transitionStateEffect' ? (effect.linkedSteps ?? []) : [];
    const cancels = effect.kind === 'transitionStateEffect' && effect.cancels === true;
    // An action the owner told to wait for the clocks asks the same clocks by
    // itself (`clocksStopped`), and says how many to whoever may read the time.
    const waits = effect.kind === 'transitionStateEffect' &&
        (effect.conditions ?? []).some((one) => one.kind === 'clocksStopped' && one.otherwise === 'refuse');
    // What this very action gives back by its own step is not kept: End takes
    // the loader to its check, and its booking is returned before or after. A
    // step its owner marked "still has it" gives nothing back.
    const own = new Set(steps.flatMap((step) => step.operationKind === 'move' &&
        step.relationId &&
        letsGo(catalog, writer, {
            operationId: step.operationId,
            relationId: step.relationId,
        })
        ? [step.relationId]
        : []));
    const givenBack = new Set(has.flatMap((one) => one.holder.recordId === move.recordId &&
        one.relationId !== undefined &&
        own.has(one.relationId)
        ? [one.held.recordId]
        : []));
    return {
        bookings: has.filter((one) => one.source === 'booking' &&
            !one.part &&
            !givenBack.has(one.held.recordId) &&
            !goneForGood(catalog, one) &&
            catalog
                .map(bookingOf)
                .some((booking) => booking?.ownerEntity === one.holder.entityId &&
                booking.slotId === one.by &&
                booking.operation === 'return')),
        clocks: waits
            ? []
            : clocksToStop(has, move.recordId, ownClockOuts(catalog, writer)).filter((one) => catalog
                .map(clockOf)
                .some((clock) => clock?.entityId === one.holder.entityId &&
                clock.blockId === one.by &&
                clock.operation === 'clockOut')),
        // A cancelled record lets go of what its steps took, and says so.
        steps: cancels
            ? null
            : stepsToGiveBack(catalog, move, new Set([...own, ...handsOn(catalog, writer)]), has, others),
    };
}
function stepsToGiveBack(catalog, move, 
/** The links of which this move's own steps let go. */
own, has, others) {
    const taken = has.filter((one) => one.relationId !== undefined && one.holder.recordId === move.recordId);
    const gone = new Set(taken.filter((one) => !one.canEnd).map((one) => one.relationId));
    const links = new Set(taken.map((one) => one.relationId).filter((link) => !gone.has(link)));
    const leaves = new Set([...links].filter((link) => !own.has(link)));
    if (!leaves.size)
        return null;
    const way = wayBack(catalog, move, [...links], leaves, gone, {
        ...others,
        ...Object.fromEntries(taken.map((one) => [one.relationId, one.stands])),
    });
    return (way && {
        has: taken.filter((one) => way.given.has(one.relationId)),
        press: way.press,
    });
}
export const FINISH_SENTENCES = Object.freeze({
    /** `where`: this record, or the lines of it (`clockedOn`). How many people
     * are clocked in on lines is not said: that time is a right of its own. */
    clocks: (move, many, where, onLines = false) => `${move} cannot go ahead while ${many === 1 ? 'someone is' : `${onLines ? '' : `${String(many)} `}people are`} still clocked in on ${where}. ${many === 1 ? 'That person presses' : 'Each of them presses'} Clock out first, then ${move} again. Nothing was changed.`,
    step: (move, took, press) => {
        const it = took.length === 1 ? 'it' : 'them';
        return `${move} cannot go ahead while this record still has what ${listed(took)} took. ${press.length === 1
            ? `Press ${press[0]} first: it gives ${it} back.`
            : `First press ${press.join(', then ')}, in this order: together they give ${it} back.`} Nothing was changed.`;
    },
});
const listed = (words) => words.length < 2
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
/**
 * Under the record's row lock, in the transaction of the move: the refusal of
 * a finishing move, in the words of the block that still has something out, or
 * null. The caller throws it, which takes the whole move back.
 */
export async function finishRefusal(client, given) {
    const { catalog, move, label } = given;
    if (!anythingHeld(catalog))
        return null;
    // What a customer pays, and every other move of money, is never refused
    // because a thing is out: of an open item only voiding ends the record.
    if (openItemOf(given.writer) && !voiding(given.writer))
        return null;
    if (!given.cancelling && !finishes(catalog, move))
        return null;
    const { has, links } = await hasNow(client, given.releaseId, move);
    if (!has.length)
        return null;
    const still = mustGiveBack(catalog, move, given.writer, has, links);
    if (still.bookings.length) {
        const { open, named } = await given.bookings();
        const slots = new Set(still.bookings.map((one) => one.by));
        return {
            code: MOVE_BOOKINGS_OPEN,
            message: CANCEL_EFFECT_SENTENCES.bookingsOpen(label, open.filter((one) => one.state === 'inUse' && slots.has(one.slotId)), named),
            slotIds: [...slots],
        };
    }
    if (still.clocks.length)
        return {
            code: RECORD_STILL_HAS,
            message: FINISH_SENTENCES.clocks(label, still.clocks.length, clockedOn('this record', whereClocked(still.clocks, move.recordId)), still.clocks.some((one) => one.holder.recordId !== move.recordId)),
        };
    if (!still.steps)
        return null;
    const name = (operationId, otherwise) => catalog.find((one) => one.operationId === operationId)?.label ?? otherwise;
    return {
        code: RECORD_STILL_HAS,
        message: FINISH_SENTENCES.step(label, [
            ...new Set(still.steps.has.map((one) => name(one.by, 'an earlier action'))),
        ], still.steps.press.map((one) => name(one, one))),
    };
}
