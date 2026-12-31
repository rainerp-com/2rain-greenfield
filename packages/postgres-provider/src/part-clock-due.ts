/**
 * BOOKS-PARTS-1: whoever takes a part of an engine off reads how much of its
 * work by the clock is due at that moment. It is told beside the change and is
 * no part of what is signed: the clock goes on while somebody reads.
 */
import type { PoolClient } from 'pg';

import { enginePart } from '../../canonical-model/src/engine-parts.js';
import { REVERSALS_SOURCE } from '../../canonical-model/src/pressed-facts-source.js';
import type { CustomizationPatch } from '../../customization/src/index.js';
import { waitingReversals } from './journal-reversals.js';

/** What is due now, by the source that lists it; null where nothing is. */
const DUE: Readonly<
  Record<string, (client: PoolClient) => Promise<string | null>>
> = {
  [REVERSALS_SOURCE]: async (client) => {
    const { total, totals } = await waitingReversals(client);
    return total
      ? `${String(total)} ${total === 1 ? 'journal waits' : 'journals wait'} to be reversed now, ${totals.map(({ currency, amount }) => `${currency} ${amount}`).join(' and ')}. ${total === 1 ? 'It is' : 'They are'} reversed all the same.`
      : null;
  },
};

/** Whether what is due by that source can be told: every source that a part
 * names in `clock.due` needs a reader above (`placed-things.test.ts`). */
export const tellsWhatIsDue = (sourceId: string): boolean =>
  Object.hasOwn(DUE, sourceId);

export async function partClockSentence(
  client: PoolClient,
  patch: CustomizationPatch,
): Promise<string | null> {
  const said: string[] = [];
  for (const member of patch.kind === 'changeSet' ? patch.patches : [patch]) {
    if (member.kind !== 'declareEnginePart' || member.show) continue;
    const part = enginePart(member.part);
    const due = part && part.clock !== 'none' && part.clock.due;
    const words = due ? await DUE[due]?.(client) : null;
    if (part && words) said.push(`“${part.label}”: ${words}`);
  }
  return said.length ? said.join(' ') : null;
}
