/**
 * PUBLISH-SET-1: what each published set of the combined business must show
 * in its draft, and, after the last set, that the whole chain is live.
 */
import assert from 'node:assert/strict';

import {
  changeMemberKindEffects,
  changeMemberTitle,
  type ChangeSetPreview,
} from '../../packages/customization/src/index.js';
import {
  activeOperations,
  combinedSets,
  entitiesAddedBy,
  type CombinedWorld,
} from './combined-business-world.js';

export async function checkPublishedSet(
  w: CombinedWorld,
  index: number,
): Promise<void> {
  const change = combinedSets()[index]!;
  const members = change.kind === 'changeSet' ? change.patches : [change];
  const draft = w.drafts.at(-1) as { changeSet?: ChangeSetPreview };
  const preview = draft.changeSet;
  assert.ok(preview, 'a published set has no member sections');
  assert.equal(preview.memberCount, members.length);
  assert.deepEqual(
    preview.members.map((m) => m.title),
    members.map((m) => changeMemberTitle(m)),
  );
  for (const [i, member] of members.entries())
    for (const effect of changeMemberKindEffects(member))
      assert.ok(
        preview.effects.some((e) => e.memberIndex === i && e.effect === effect),
        `${effect} effect missing for change ${String(i + 1)}`,
      );
  console.log(
    `combined-set-${String(index + 1)} preview`,
    JSON.stringify({
      members: preview.memberCount,
      effects: preview.effects.length,
      chars: preview.text.length,
    }),
  );
  if (index !== combinedSets().length - 1) return;
  const live = await activeOperations(w);
  const missing = entitiesAddedBy(0, combinedSets().length, 'sets').filter(
    (entity) =>
      !live.has(entity.replace(':entity.', ':operation.') + '_create'),
  );
  assert.deepEqual(
    missing,
    [],
    'record types of the chain without a live create',
  );
}
