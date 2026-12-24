import { AsyncLocalStorage } from 'node:async_hooks';

import type { RegisteredOperationAssignedField } from '../../runtime/src/semantic-operation-gateway.js';

/**
 * NUMBER-OWN-1: the one record an update gives its number. Only "Give numbers"
 * sets it, around the operation gateway's own call, so the update keeps its
 * permission, its stage and approval rules, its checks and its history line,
 * and no caller can ask for a number through an operation's input.
 */
interface NumberingAsk {
  readonly entityId: string;
  readonly recordId: string;
  readonly field: RegisteredOperationAssignedField;
  /** The number, taken under the series' lock that the press holds. */
  readonly number: bigint;
}
const active = new AsyncLocalStorage<NumberingAsk>();

export const runNumbering = <T>(ask: NumberingAsk, run: () => Promise<T>) =>
  active.run(ask, run);

export function activeNumbering(
  entityId: string,
  recordId: string,
): Pick<NumberingAsk, 'field' | 'number'> | undefined {
  const ask = active.getStore();
  return ask?.entityId === entityId &&
    ask.recordId.toLowerCase() === recordId.toLowerCase()
    ? ask
    : undefined;
}
