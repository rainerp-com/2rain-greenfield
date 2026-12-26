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

import type { LineHoldsBefore } from '../../runtime/src/semantic-operation-gateway.js';

export interface LineMoving {
  readonly entityId: string;
  readonly recordId: string;
  /** The line's link to its record. */
  readonly relationId: string;
  readonly from: string;
  readonly to: string;
  /** On the way back: what is held for the line, as it was before. */
  readonly holds?: LineHoldsBefore | undefined;
  /** With the last line: all of them. What a line's parts are for is asked
   * only then, when the lines that name each other are together again. */
  readonly all:
    readonly { readonly entityId: string; readonly recordId: string }[] | null;
}
const moving = new AsyncLocalStorage<LineMoving>();
export const whileLineMoves = <T>(move: LineMoving, run: () => Promise<T>) =>
  moving.run(move, run);
export function activeLineMoving(write: {
  readonly entityId: string;
  readonly recordId: string;
  readonly effectKind: string;
}): LineMoving | undefined {
  const move = moving.getStore();
  return move &&
    write.effectKind === 'updateRecordEffect' &&
    move.entityId === write.entityId &&
    move.recordId === write.recordId.toLowerCase()
    ? move
    : undefined;
}
