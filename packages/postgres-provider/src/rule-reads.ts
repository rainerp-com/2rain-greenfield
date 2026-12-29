/**
 * LINES-AT-ONCE-1: what the company's own rules and programs read while a
 * record is saved. Whoever shows a person what a save would do binds these too,
 * so a value a rule reads cannot change between the look and the press without
 * a word. It is heard inside one run and told to nobody: only its digest is
 * kept, since the person may not see what a rule reads.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

const listening = new AsyncLocalStorage<string[]>();

/** Called by the save itself, with every value a rule was given. */
export function noteRuleReads(read: () => unknown): void {
  listening.getStore()?.push(JSON.stringify(read()));
}

export async function hearRuleReads<T>(
  work: () => Promise<T>,
): Promise<{ readonly value: T; readonly digest: string }> {
  const heard: string[] = [];
  const value = await listening.run(heard, work);
  return {
    value,
    digest: createHash('sha256').update(JSON.stringify(heard)).digest('hex'),
  };
}
