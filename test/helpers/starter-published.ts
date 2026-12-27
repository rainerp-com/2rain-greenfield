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
import { company } from './starter-rounds.js';
import type { StarterWorld } from './starter-world.js';

/** Every round as the page hands it over: drafted, not yet recorded. */
export function draftedRounds(starter: StarterDefinition) {
  const shop = company(starter);
  const rounds: { change: CustomizationPatch; steps: readonly string[] }[] = [];
  for (let open = shop.ticked(); open.length; open = shop.ticked()) {
    const set = shop.draft(
      open.map((step) => ({ step: step.id, ...step.names })),
    );
    assert.ok('change' in set, JSON.stringify(set));
    shop.put(set.change);
    rounds.push({
      change: set.change as CustomizationPatch,
      steps: open.map((step) => step.id),
    });
  }
  return rounds;
}

/** Each group of rounds (counted from 0) as one change. */
export async function publishRounds(
  world: Pick<StarterWorld, 'server'>,
  groups: readonly (readonly number[])[],
  starter: StarterDefinition = DISTRIBUTION_STARTER,
): Promise<readonly string[]> {
  const rounds = draftedRounds(starter);
  const opened = await openCustomizeService(world.server);
  try {
    for (const group of groups) {
      const patches = group.flatMap((round) => {
        const { change } = rounds[round]!;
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
  return groups.flat().flatMap((round) => rounds[round]!.steps);
}
