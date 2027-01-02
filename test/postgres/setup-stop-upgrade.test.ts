// postgres-suite: postgres-348 (estimate 75 s)
/**
 * STOP-1: a new version of ours that fits by itself, and does not fit with what the
 * company made, is not put up; the company reads why, and goes on with the version it
 * has. Our own version at the first start is asked nothing. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { setUpStop } from '../../packages/postgres-provider/src/setup-stop.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { hireBase, hireRelease } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const SHIPPED = [
  type('Boat'),
  stages('boat', ['Moored', 'At sea', 'Cast off']),
  type('Trip'),
  link('trip', 'Boat', 'boat', true),
  stages('trip', ['Planned', 'Out', 'Leave']),
];
const LEAVE_CASTS_OFF = {
  kind: 'addLinkedStep',
  entity: entity('trip'),
  action: 'Leave',
  link: relation('trip_boat'),
  operation: operation('boat_action_cast_off'),
};
const first = hireRelease(designOf(SHIPPED));
const OURS = designOf([
  ...SHIPPED,
  { kind: 'requireApproval', entity: entity('boat'), action: 'Cast off' },
]);
const next = nextPlatformRelease(
  first as never,
  { ...OURS, package: hireBase().package },
  customPermissionBindings(OURS),
);

test(
  'a new version of ours that does not fit with what the company made waits, and says why',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'setup-stop-upgrade',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'setup-stop-upgrade',
        };
        const stops = { setUpStop: setUpStop() };
        const start = { ...options, compiledApplication: first as never };
        const runtime = await openComposedApplicationRuntime(start);
        const before = await openCustomizeService({ ...start, ...stops });
        try {
          const made = await before.service.draft(
            LEAVE_CASTS_OFF,
            'visualBuilder',
          );
          assert.ok(made.status === 'drafted', JSON.stringify(made));
          await before.service.approve(made.patchId);
          await before.service.activate(made.patchId);
        } finally {
          await before.close();
          await runtime.close();
        }

        const newer = { ...options, compiledApplication: next as never };
        const second = await openComposedApplicationRuntime(newer);
        const on = await openCustomizeService({ ...newer, ...stops });
        const today = await openCustomizeService(newer);
        try {
          const upgrade = second.customizationUpgrade;
          assert.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
          const live = async () => (await on.service.status()).activeReleaseId;
          const was = await live();
          const SAYS = /“Leave”.*“Cast off”/su;
          const page = async (
            form: Record<string, string> | null,
            url = '/?customize',
            of = on.service,
          ) => (await renderCustomizeScreen(of as never, url, form, '')).html;
          await assert.rejects(on.service.approve(upgrade.upgradeId), {
            code: 'CUSTOMIZE_SETUP_FAULT',
            message: SAYS,
          });
          const [put] = await on.service.stageDraftedUpgrades();
          assert.ok(put && 'code' in put, JSON.stringify(put));
          assert.equal(put.code, 'CUSTOMIZE_SETUP_FAULT');
          const { upgradeRefusal } = await on.service.status();
          assert.equal(upgradeRefusal?.code, 'CUSTOMIZE_SETUP_FAULT');
          // What is kept names nothing; the page says it to whoever may read it.
          assert.match(
            upgradeRefusal.message,
            /with what you have now it would bring one thing that does not fit/u,
          );
          assert.doesNotMatch(upgradeRefusal.message, SAYS);
          const VERSION = '/?customize&setup=version';
          const overview = await page(null);
          assert.match(overview, /href="\/\?customize&amp;setup=version"/u);
          let said = await page(null, VERSION);
          for (let tries = 0; said.includes('="notInTime"'); tries += 1) {
            assert.ok(tries < 30, 'the check takes too long');
            said = await page(null, VERSION);
          }
          assert.match(said, SAYS);
          assert.match(said, /data-setup-stops="1"/u);
          const read = { action: 'reviewUpgrade', patchId: upgrade.upgradeId };
          const yes = /data-customize-action="approve"/u;
          assert.doesNotMatch(await page(read), yes);
          for (const html of [
            await page(read, undefined, today.service),
            await page(null, undefined, today.service),
            await page(null, VERSION, today.service),
          ])
            assert.doesNotMatch(html, /setup=version|data-setup-/u);
          assert.match(await page(read, undefined, today.service), yes);
          assert.equal(await live(), was);
          // As it is today it is put up, and the company decides.
          await today.service.approve(upgrade.upgradeId);
        } finally {
          await on.close();
          await today.close();
          await second.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
