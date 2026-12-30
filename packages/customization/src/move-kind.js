/**
 * MOVE-KIND-1: the catalog the Customize form ("What a move means") reads:
 * one target per record type you built that has a lifecycle, with each of
 * its moves, whether the owner declared it as cancelling the record, and
 * whether its label reads like a cancellation (a suggestion only). The
 * change itself is an ordinary `extendLifecycle` member with `meanings`,
 * which the AI drafter can propose with the same labels.
 */
import { lineStockMintedEntities } from '../../canonical-model/src/line-stock.js';
import { isLineEntity } from './apply/editor.js';
import { isTenantId } from './apply/shared.js';
import { MOVE_KIND_SENTENCES, cancelMarkProblem, looksLikeCancellation, } from './apply/move-meaning.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const targetOf = (value) => value && typeof value === 'object'
    ? value.targetId
    : undefined;
export function moveKindTargets(source) {
    const minted = lineStockMintedEntities(source);
    const entities = new Map(rows(source, 'entities').map((e) => [String(e.entityId), e]));
    return rows(source, 'stateMachines')
        .flatMap((machine) => {
        const entity = String(targetOf(machine.entity));
        const host = entities.get(entity);
        if (machine.lifecycle === 'retired' ||
            !host ||
            host.lifecycle === 'retired' ||
            !isTenantId(entity) ||
            minted.has(entity) ||
            // Owner ruling 2: a line table's own move cannot cancel yet.
            isLineEntity(source, entity))
            return [];
        const stateLabel = (ref) => String(rows(machine, 'states').find((st) => st.stateId === targetOf(ref))
            ?.label ?? targetOf(ref));
        // CANCEL-EFFECTS-1: the answer apply would give were this move ticked.
        const blockedIfTicked = (t) => cancelMarkProblem({
            ...source,
            stateMachines: rows(source, 'stateMachines').map((m) => m === machine
                ? {
                    ...m,
                    transitions: rows(m, 'transitions').map((x) => x === t ? { ...x, meaning: 'cancels' } : x),
                }
                : m),
        }, entity);
        const moves = rows(machine, 'transitions').map((t) => {
            const cancels = t.meaning === 'cancels';
            const blocked = cancels ? null : blockedIfTicked(t);
            return {
                label: String(t.label),
                from: stateLabel(t.fromState),
                to: stateLabel(t.toState),
                cancels,
                suggested: !cancels && looksLikeCancellation(String(t.label)),
                ...(blocked ? { blocked } : {}),
            };
        });
        return moves.length
            ? [{ entity, label: String(host.label ?? entity), moves }]
            : [];
    })
        .sort((a, b) => a.label.localeCompare(b.label));
}
/**
 * The `extendLifecycle` member for the boxes as submitted: one meaning per
 * move whose box changed. Throws the sentence the form shows when nothing
 * changed or a move is not listed.
 */
export function draftMoveKinds(targets, entity, cancelling, 
/**
 * Review L3: the moves whose box was ticked when the form was shown. A
 * box the owner did not change is left alone, even if another change has
 * marked the move since the form was opened.
 */
shownTicked) {
    const target = targets.find((t) => t.entity === entity);
    if (!target)
        throw new Error('Choose a record type you built that has a lifecycle.');
    const unknown = cancelling.find((label) => !target.moves.some((m) => m.label === label));
    if (unknown !== undefined)
        throw new Error(MOVE_KIND_SENTENCES.noAction(unknown));
    const meanings = target.moves
        .filter((m) => m.cancels !== cancelling.includes(m.label) &&
        (shownTicked === undefined ||
            shownTicked.includes(m.label) !== cancelling.includes(m.label)))
        .map((m) => ({ action: m.label, cancels: !m.cancels }));
    // CANCEL-EFFECTS-1 (rulings 4 and 6): refused here exactly as apply would.
    const blocked = meanings
        .filter((m) => m.cancels)
        .map((m) => target.moves.find((x) => x.label === m.action)?.blocked)
        .find((sentence) => sentence !== undefined);
    if (blocked)
        throw new Error(blocked);
    if (!meanings.length)
        throw new Error('Tick or untick a move to change whether it cancels the record.');
    return {
        kind: 'extendLifecycle',
        entity,
        states: [],
        transitions: [],
        meanings,
    };
}
/**
 * The plain sentences for a drafted meaning change: what each changed move
 * now means, and a suggestion for each label that reads like a cancellation
 * but is not ticked.
 */
export function moveKindSentences(target, meanings) {
    const said = meanings.map((m) => m.cancels
        ? `${m.action} cancels the ${target.label}. ${MOVE_KIND_SENTENCES.cancels} ${MOVE_KIND_SENTENCES.keepsRelease} ${MOVE_KIND_SENTENCES.alreadyCancelled}`
        : `${m.action} no longer cancels the ${target.label}. Where it releases held stock today, it still does.`);
    const suggested = target.moves
        .filter((m) => m.suggested && !meanings.some((x) => x.action === m.label && x.cancels))
        .map((m) => MOVE_KIND_SENTENCES.suggest(m.label));
    return [...said, ...suggested];
}
