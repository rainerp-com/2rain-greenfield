/**
 * UPGRADE-REPAIR-1, slice 1: what a signed-in person is told of a newer version
 * of ours. It names nothing of the design, for who reads it may not read all.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { upgradeNotice } from '../../apps/web/src/customize-upgrade-answers.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import type { UpgradeFinding } from '../../packages/customization/src/upgrade-diagnostics.js';
import {
  upgradeStandsOf,
  type UpgradeKnown,
  type UpgradeStands,
} from '../../packages/customization/src/upgrade-stands.js';

const finding = (over: Partial<UpgradeFinding> = {}): UpgradeFinding => ({
  code: 'RETIRED_TARGET',
  subject: 'made.up:field.secret_margin',
  expected: 'Secret margin',
  observed: null,
  patchId: 'one',
  memberIndex: 0,
  editIndex: 0,
  ...over,
});
const told = (...findings: UpgradeFinding[]): UpgradeKnown => ({
  told: {
    ...(findings[0] && { code: findings[0].code }),
    report: { findings },
  },
});
const nobodys = finding();
delete (nobodys as Partial<UpgradeFinding>).patchId;
const waiting = { approved: false, putUp: true, storage: false };

const KEEPS =
  'Your current version keeps working, and you can go on changing it.';
const RUNS = /tell whoever runs your application/iu;

/** Every state, what brings it, and what it says. */
const STATES: {
  readonly [State in UpgradeStands['state']]: {
    readonly from: readonly UpgradeKnown[];
    readonly stands?: Partial<UpgradeStands>;
    readonly says: RegExp;
    readonly never?: RegExp;
  };
} = {
  preparing: { from: [{}], says: /is being prepared\./u, never: /Decisions/u },
  prepared: {
    from: [{ waiting: { ...waiting, putUp: false } }],
    says: /ready and will be put up for a decision/u,
    never: /finds it under Decisions/u,
  },
  waits: {
    from: [{ waiting }],
    says: /ready\. .*Whoever may approve it finds it under Decisions\. Whoever made one of your changes cannot approve it, except the owner, when everybody who can approve has made one\. If nobody finds it there, name another second approver who made none of them\.<\/p>/u,
  },
  approved: {
    from: [{ waiting: { ...waiting, approved: true } }],
    says: /is approved and not live yet/u,
    never: /Decisions/u,
  },
  wentBack: {
    from: [{ waiting: { ...waiting, putUp: false, wentBack: true } }],
    says: /your company went back from it\. It stands ready with the answers it was given, and is not put up for a decision by itself/u,
    never: /finds it under Decisions/u,
  },
  notPutUp: {
    from: [
      { waiting, told: { code: 'STORAGE_REFUSED', staging: true } },
      {
        waiting: { ...waiting, putUp: false },
        told: { code: 'KIND_NOT_ADMITTED', staging: true },
      },
    ],
    says: /ready but could not be put up for a decision/u,
    never: /Decisions|fault of ours/u,
  },
  underWay: {
    from: [
      { told: { code: 'CUSTOMIZE_UNDER_WAY' } },
      { told: { code: 'CUSTOMIZE_UNDER_WAY', staging: true }, waiting },
    ],
    says: /It has to wait: somebody is on the clock, or something is booked/u,
  },
  unitsOut: {
    from: [
      { waiting, told: { code: 'CUSTOMIZE_STOCK_UNITS_OUT', staging: true } },
      { told: { code: 'CUSTOMIZE_STOCK_UNITS_OUT' } },
    ],
    says: /until every unit that is handed over has come back: press Return/u,
    never: /finds it under Decisions|fault of ours/u,
  },
  asks: {
    from: [
      told(
        finding(),
        finding({ code: 'INCOMPATIBLE_TYPE' }),
        finding({ memberIndex: 1 }),
        // One change that is refused can be answered, whatever its code.
        finding({ patchId: 'two', code: 'WHOLE_PACKAGE_FAILURE' }),
      ),
    ],
    stands: { answers: 3 },
    says: /needs 3 answers from your company\./u,
    never: /secret|margin|RETIRED|fault of ours/iu,
  },
  keepButtons: {
    from: [
      {
        told: {
          code: 'WHOLE_PACKAGE_FAILURE',
          settles: 'keepButtons',
          report: { findings: [nobodys] },
        },
      },
    ],
    says: /would take away buttons that you have/u,
    never: /fault of ours/u,
  },
  ours: {
    from: [
      told(finding({ code: 'KIND_NOT_ADMITTED' })),
      told(finding(), finding({ code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE' })),
    ],
    says: /This is a fault of ours, and your company has nothing to answer/u,
    never: /you need not do anything/u,
  },
  stopped: {
    from: [
      told(),
      told(nobodys),
      told(finding(), { ...nobodys, code: 'WHOLE_PACKAGE_FAILURE' }),
      { told: { code: 'WHOLE_PACKAGE_FAILURE' } },
    ],
    says: /could not be prepared\. .*can see why/u,
    never: /fault of ours|need not/u,
  },
};

test('every state a newer version can stand in, and its sentence', () => {
  for (const [state, { from, stands, says, never }] of Object.entries(STATES))
    for (const known of from) {
      const found = upgradeStandsOf(known);
      assert.deepEqual(found, { state, ...stands }, JSON.stringify(known));
      const notice = upgradeNotice(found);
      assert.match(notice, says);
      assert.ok(notice.includes(KEEPS), state);
      if (never) assert.doesNotMatch(notice, never);
      assert.equal(
        RUNS.test(notice),
        ['asks', 'keepButtons', 'ours'].includes(state),
        state,
      );
    }
  assert.match(
    upgradeNotice({ state: 'asks', answers: 1 }),
    /needs 1 answer from/u,
  );
});

test('storage that waits with it is said only where it does', () => {
  const at = (approved: boolean, storage: boolean) =>
    upgradeNotice(
      upgradeStandsOf({ waiting: { ...waiting, approved, storage } }),
    );
  assert.match(
    at(true, true),
    /once the new version is live, or after 23 hours\./u,
  );
  assert.doesNotMatch(at(true, false), /adds a field/u);
  // Nobody approved it: a change of the company goes first.
  assert.doesNotMatch(at(false, true), /adds a field/u);
});

test('the signed-in page shows it, and nothing where there is none', async () => {
  const page = async (upgradeStands?: UpgradeStands, keeps = false) =>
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
            enginePartOffers: keeps
              ? [{ value: 'a b', label: 'Books on “Company” (add it)', keeps }]
              : [],
          }),
          review: {
            kinds: keeps ? ['declareEnginePart'] : [],
            requests: async () => [],
            send: async () => {},
          },
        } as never,
        '/?customize',
        null,
      )
    ).html;
  assert.doesNotMatch(await page(), /data-customize-upgrade-stands/u);
  assert.ok(
    (await page({ state: 'waits' })).includes(
      upgradeNotice({ state: 'waits' }),
    ),
  );
  // BATCH-303: where the press stands on the page, the notice points to it.
  const kept = await page({ state: 'keepButtons' }, true);
  assert.match(kept, /data-keep-buttons/u);
  assert.match(
    kept,
    /Press “Keep these buttons” further down on this page\./u,
    'BATCH-303 the notice denies the press below it',
  );
  assert.doesNotMatch(kept, /cannot be done on this page/u);
  assert.match(
    await page({ state: 'keepButtons' }),
    /cannot be done on this page yet/u,
  );
});
