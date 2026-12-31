/**
 * UPGRADE-REPAIR-1, slice 1: what a signed-in person is told of a newer version
 * of ours. It names nothing of the design, for who reads it may not read all.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { upgradeNotice } from '../../apps/web/src/customize-upgrade-answers.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import type { UpgradeFinding } from '../../packages/customization/src/upgrade-diagnostics.js';
import { refusedStands } from '../../packages/customization/src/upgrade-stands.js';

const finding = (over: Partial<UpgradeFinding>): UpgradeFinding => ({
  code: 'RETIRED_TARGET',
  subject: 'made.up:field.secret_margin',
  expected: 'Secret margin',
  observed: null,
  patchId: 'one',
  memberIndex: 0,
  editIndex: 0,
  ...over,
});

test('as many answers as changes that are asked about; a fault of ours asks none', () => {
  assert.deepEqual(
    refusedStands([
      finding({}),
      finding({ code: 'INCOMPATIBLE_TYPE' }),
      finding({ memberIndex: 1 }),
      finding({ patchId: 'two' }),
    ]),
    { state: 'asks', answers: 3 },
  );
  for (const code of [
    'KIND_NOT_ADMITTED',
    'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
    'WHOLE_PACKAGE_FAILURE',
  ] as const)
    assert.deepEqual(refusedStands([finding({}), finding({ code })]), {
      state: 'ours',
    });
  const nobodys: Partial<UpgradeFinding> = finding({});
  delete nobodys.patchId;
  assert.deepEqual(refusedStands([nobodys as UpgradeFinding]), {
    state: 'ours',
  });
  assert.deepEqual(refusedStands([]), { state: 'ours' });
  assert.deepEqual(refusedStands(undefined), { state: 'ours' });
});

test('the signed-in page says that a version waits, who does the next step, and no name', async () => {
  const page = async (upgradeStands: Parameters<typeof upgradeNotice>[0]) =>
    (
      await renderCustomizeScreen(
        {
          status: async () => ({
            activeChain: [],
            activeFence: 1,
            activeReleaseId: 'release',
            patches: [],
            rollbackAvailable: false,
            upgradeRefusal: null,
            ...(upgradeStands && { upgradeStands }),
            upgrades: [],
          }),
          targets: async () => ({
            recordTypes: [],
            choiceFields: [],
            lists: [],
          }),
          review: { kinds: [], requests: async () => [], send: async () => {} },
        } as never,
        '/?customize',
        null,
      )
    ).html;
  assert.doesNotMatch(await page(undefined), /data-customize-upgrade-stands/u);
  assert.match(
    await page({ state: 'waits' }),
    /Your current version keeps working, and you can go on changing it\. Whoever may approve it finds it under Decisions\./u,
  );
  const asks = await page(refusedStands([finding({})]));
  assert.match(asks, /needs 1 answer from your company\./u);
  assert.match(asks, /tell whoever runs your application/u);
  assert.doesNotMatch(asks, /secret|margin|RETIRED/iu);
  assert.match(await page({ state: 'ours' }), /This is a fault of ours/u);
});
