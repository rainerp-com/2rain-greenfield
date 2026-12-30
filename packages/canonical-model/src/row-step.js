import { accountRowSteps, pinnedAccountStep } from './account-row-step.js';
import { journalRowSteps, pinnedJournalSteps } from './journal-row-step.js';
import { linkableMove } from './linked-step.js';
import { openItemRowSteps, pinnedOpenItemStep, } from './open-item-row-step.js';
import { active, rows, target } from './record-fact.js';
import { recordCodesOf } from './record-codes.js';
import { STEP_CATALOG } from './step-catalog.js';
export const ASKED = 'asked.';
export const askedColumn = (name) => `${ASKED}${name}`;
const moveStep = (operationId, label) => ({
    kind: 'move',
    operationId,
    label,
    posts: false,
    asks: [],
    needs: [],
    writes: [],
    key: [],
    undo: null,
    says: `Each record then does “${label}”, in the same step, under the right of the person who confirms.`,
});
/** Moves out of the first stage. One that needs an approval, or posts, is not
 * offered: no figures of it stand on a page of rows. */
function moveRowSteps(def, entityId) {
    if (rows(def, 'postingRules').some((rule) => rule.sourceTypeId === entityId || rule.sourceEntityId === entityId))
        return [];
    const machine = rows(def, 'stateMachines').find((m) => active(m) && target(m.entity) === entityId);
    if (!machine)
        return [];
    const first = target(machine.initialState);
    return rows(def, 'operations').flatMap((op) => {
        const move = linkableMove(def, String(op.operationId), entityId);
        const transition = rows(machine, 'transitions').find((t) => t.transitionId === move?.transitionId);
        return move &&
            !move.problem &&
            !move.needsApproval &&
            target(transition?.fromState) === first
            ? [moveStep(String(op.operationId), String(op.label))]
            : [];
    });
}
/** SCAN-1: a new record gets the code its row brings, under the edit of its
 * type. The code stays with the record when the list is taken back, as the code
 * of any removed record does. */
const codeStep = (operationId) => {
    const { label, asks } = STEP_CATALOG.addCode.onRow;
    return {
        kind: 'addCode',
        operationId,
        label,
        posts: false,
        asks: asks.map((ask) => ({
            name: ask.id,
            column: askedColumn(ask.id),
            label: ask.label,
            kind: 'textFieldType',
            ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
            fills: [],
        })),
        needs: [],
        writes: [],
        key: asks.map((ask) => askedColumn(ask.id)),
        undo: null,
        says: 'Each record then gets the code its row says, in the same step, under the right to edit it of the person who confirms. A code that is in use already refuses its row.',
    };
};
const codeRowSteps = (def, entityId) => recordCodesOf(def).some((one) => one.entityId === entityId)
    ? rows(def, 'operations')
        .filter((op) => active(op) &&
        op.effect?.kind ===
            'updateRecordEffect' &&
        target(op.effect.entity) === entityId)
        .map(({ operationId }) => String(operationId))
        .sort()
        .slice(0, 1)
        .map(codeStep)
    : [];
/** Everything the catalogue offers for a new record of this type. */
export const rowStepsOf = (def, entityId) => [
    ...openItemRowSteps(def, entityId),
    ...journalRowSteps(def, entityId),
    ...accountRowSteps(def, entityId),
    ...moveRowSteps(def, entityId),
    ...codeRowSteps(def, entityId),
].filter(({ kind }) => STEP_CATALOG[kind].onRow);
export const rowStepOf = (def, entityId, operationId, kind) => rowStepsOf(def, entityId).find((one) => isStep(one, operationId, kind));
/** An operation with one step is named by itself; of several, those beside the
 * first by their kind too. */
export const isStep = (one, operationId, kind) => one.operationId === operationId &&
    (one.byKind ? one.kind === kind : kind === undefined);
/**
 * The same of a pinned release, whose bytes name the operation and nothing of
 * the catalogue: what an entry asks and says is of today, so a word or an ask
 * of ours that changes never changes a release a company has.
 */
export function pinnedRowStep(operations, entityId, operationId, isText, kind) {
    const op = operations.find((one) => one.operationId === operationId);
    if (op?.lifecycle !== 'active')
        return undefined;
    if (op.openItem)
        return pinnedOpenItemStep(operations, entityId, operationId, isText);
    const own = [
        ...pinnedJournalSteps(op, entityId),
        ...pinnedAccountStep(op, entityId),
    ];
    if (own.length || kind !== undefined)
        return own.find((one) => isStep(one, operationId, kind));
    if (op.effect.kind === 'updateRecordEffect' &&
        op.effect.entity?.targetId === entityId)
        return codeStep(operationId);
    return op.effect.kind === 'transitionStateEffect' &&
        op.effect.entity?.targetId === entityId
        ? moveStep(operationId, op.label ?? STEP_CATALOG.move.onRow.label)
        : undefined;
}
