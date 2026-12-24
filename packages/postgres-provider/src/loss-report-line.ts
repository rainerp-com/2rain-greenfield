import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * LOST-UNIT-1A: the one line "Report lost" adds to a record, and its undo takes
 * off. The unit is reported lost at whatever stage its record is, and most
 * types close their lines once the record is agreed; so for this line alone the
 * stage of its parent is not asked. Every right, check and receipt of the line's
 * own operation stays. Only the loss report sets it, around that operation.
 */
interface LossLine {
  readonly relationId: string;
  readonly parentId: string;
}
const adding = new AsyncLocalStorage<LossLine>();

export const withLossLine = <T>(line: LossLine, run: () => Promise<T>) =>
  adding.run(line, run);

/** Whether the line written now is that one, over this very link. */
export function isLossLine(relationId: string, parentId: string): boolean {
  const line = adding.getStore();
  return line?.relationId === relationId && line.parentId === parentId;
}
