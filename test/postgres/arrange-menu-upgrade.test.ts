// postgres-suite: postgres-901 (estimate 150 s)
/**
 * ARRANGE-MENU-1: a company arranged its menu, and a next version of ours has a
 * list more and a list less. The choice stays, the new list stands where our
 * design puts it, at the end, and is said to be new; the one that went leaves,
 * and the upgrade is not stopped.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { shippedVersion, withOurs } from '../helpers/shipped-version.js';

type Json = Record<string, unknown>;
const surface = (local: string) => `northstar.app:surface.${local}`;
const GOES = surface('inventory_value_list');
const COMES = surface('item_buying_list');
const KEPT = surface('item_list');
const OFF = surface('price_list_list');

/** Ours, as it was or will be without one of its lists. */
const without = (gone: string): Json => {
  const ours = withOurs([], '1.0.0');
  const surfaces = ours.surfaces as Json[];
  assert.ok(surfaces.some(({ surfaceId }) => surfaceId === gone));
  return {
    ...ours,
    surfaces: surfaces.filter(({ surfaceId }) => surfaceId !== gone),
  };
};

test('an arranged menu goes along with a new version that has a list more and a list less', async () => {
  await withEphemeralPostgres(
    'arrange-menu-upgrade',
    async ({ connection }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'arranged',
      };
      const at = async <T>(
        compiledApplication: unknown,
        work: (
          service: Awaited<ReturnType<typeof openCustomizeService>>['service'],
          upgrade: Awaited<
            ReturnType<typeof openComposedApplicationRuntime>
          >['customizationUpgrade'],
        ) => Promise<T>,
      ): Promise<T> => {
        const starts = { ...options, compiledApplication };
        const runtime = await openComposedApplicationRuntime(starts);
        const opened = await openCustomizeService(starts);
        try {
          return await work(opened.service, runtime.customizationUpgrade);
        } finally {
          await opened.close();
          await runtime.close();
        }
      };
      const first = shippedVersion(without(COMES));
      await at(first.envelope, async (service) => {
        const [offer] = (await service.targets()).menuOffers!;
        const rest = offer!.entries
          .map(({ entry }) => entry)
          .filter((id) => ![GOES, KEPT, OFF].includes(id));
        const drafted = await service.draft(
          {
            kind: 'declareMenu',
            groups: [
              { name: 'Things', entries: [GOES, KEPT] },
              { name: 'The rest', entries: rest },
            ],
            noLink: [OFF],
          },
          'visualBuilder',
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        await service.activate(drafted.patchId);
      });

      const second = shippedVersion(without(GOES), first);
      await at(second.envelope, async (service, upgrade) => {
        assert.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
        await service.approve(upgrade.upgradeId);
        await service.activate(upgrade.upgradeId);
        const [offer] = (await service.targets()).menuOffers!;
        const { groups, noLink } = offer!.now;
        // The choice stays, without the list that went.
        assert.equal(groups[0]!.label, 'Things');
        assert.deepEqual(groups[0]!.entries, [KEPT]);
        assert.deepEqual(noLink, [OFF]);
        assert.ok(!offer!.entries.some(({ entry }) => entry === GOES));
        // The new one stands last, in the group its design names.
        assert.deepEqual(groups.at(-1)!.entries, [COMES]);
        assert.deepEqual(
          offer!.entries.filter(({ fresh }) => fresh).map((one) => one.entry),
          [COMES],
        );
        // And a next change of the menu is an ordinary one.
        const drafted = await service.draft(
          { kind: 'declareMenu', asItComes: true },
          'visualBuilder',
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        await service.activate(drafted.patchId);
        assert.equal((await service.targets()).menuOffers![0]!.arranged, false);
      });
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
