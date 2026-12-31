import { randomUUID } from 'node:crypto';

import type { UpgradeAnswer } from '../../packages/customization/src/index.js';
import type { UpgradePlace } from '../../packages/customization/src/upgrade-answers.js';
import { recordedChanges } from './stored-start.js';

type Json = Record<string, unknown>;

/** UPGRADE-REPAIR-1: these changes, as a company that made them has them live. */
export function answeredChain(base: Json, changes: readonly unknown[]) {
  const chain = recordedChanges(changes as never);
  const patchIds = chain.map(() => randomUUID() as string);
  return {
    base,
    chain,
    patchIds,
    origins: chain.map((_, index) => ({
      patchId: patchIds[index]!,
      differentBase: true,
      ...(index === 0 && { parent: base }),
    })),
  };
}
export const leaves = (
  place: UpgradePlace,
  also: readonly UpgradePlace[] = [],
): UpgradeAnswer => ({
  ...place,
  findings: [{ code: 'ASKED', subject: 'ASKED' }],
  from: '0'.repeat(64),
  answer: { do: 'leaveOut', with: [...also] },
});
