/**
 * LINES-MOVE-1: the one confirmed move of lines that a request carries. A
 * line's record is never changed by an edit (LINK-SET-LATER, A9); the page of
 * the record lifts that for the lines a person ticked and said yes to, around
 * the ordinary edit of each. So the line keeps the right, the rules, the
 * guards and the audit of its edit. No other door sets the mark: the
 * assistant, the API, a workflow or an import reaches the same writer without
 * it, and the line stays where it is.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
const moving = new AsyncLocalStorage();
export const whileLineMoves = (move, run) => moving.run(move, run);
export function activeLineMoving(write) {
    const move = moving.getStore();
    return move &&
        write.effectKind === 'updateRecordEffect' &&
        move.entityId === write.entityId &&
        move.recordId === write.recordId.toLowerCase()
        ? move
        : undefined;
}
