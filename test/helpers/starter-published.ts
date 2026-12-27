/**
 * STARTER-2: the first rounds of the starter, live on a company nothing is
 * entered in, published as an owner's own changes through Customize's service
 * (draft, approval, activation). A journey that clicks only a later round
 * begins here: all five rounds in one go take longer than a test file may.
 */
import assert from 'node:assert/strict';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import type {
  CustomizationPatch,
  StarterDefinition,
} from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { company, takeAll } from './starter-rounds.js';
import type { StarterWorld } from './starter-world.js';

/** Each group of rounds (counted from 0) as one change. */
export async function publishRounds(
  world: Pick<StarterWorld, 'server'>,
  groups: readonly (readonly number[])[],
  starter: StarterDefinition = DISTRIBUTION_STARTER,
): Promise<readonly string[]> {
  const shop = company(starter);
  const rounds = takeAll(shop);
  const changes = shop.changes.map(
    ({ change }) => change as CustomizationPatch,
  );
  const opened = await openCustomizeService(world.server);
  try {
    for (const group of groups) {
      const patches = group.flatMap((round) => {
        const change = changes[round]!;
        return change.kind === 'changeSet' ? [...change.patches] : [change];
      });
      const drafted = await opened.service.draft(
        { kind: 'changeSet', patches } as CustomizationPatch,
        'visualBuilder',
      );
      assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
      await opened.service.approve(drafted.patchId);
      const live = await opened.service.activate(drafted.patchId);
      assert.equal(live.status, 'activated', JSON.stringify(live));
    }
  } finally {
    await opened.close();
  }
  return groups.flat().flatMap((round) => rounds[round]!);
}
