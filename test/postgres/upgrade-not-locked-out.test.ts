// postgres-suite: postgres-910 (estimate 240 s)
/**
 * UPGRADE-REPAIR-1, slice 1: while a new version of ours is refused, or waits
 * for a yes, a company goes on changing its design on the version it has. What
 * was prepared before such a change is prepared again.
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
import { ITEM, shippedVersion, withOurs } from '../helpers/shipped-version.js';

const text = (label: string) => ({
  kind: 'addField',
  entity: ITEM,
  screens: 'record',
  field: { type: 'text', label },
});

test('a refused and a waiting platform upgrade stop no change of the company', async () => {
  await withEphemeralPostgres(
    'upgrade-not-locked-out',
    async ({ connection, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'goes-on',
      };
      type Service = Awaited<ReturnType<typeof openCustomizeService>>;
      const publish = async ({ service }: Service, change: unknown) => {
        const drafted = await service.draft(change, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        await service.activate(drafted.patchId);
        return drafted.patchId;
      };
      const baseOf = async (patchId: string) =>
        (
          await pool.query<{ root: string }>(
            'SELECT base_release_root AS root FROM platform.customization_patches WHERE patch_id = $1',
            [patchId],
          )
        ).rows[0]!.root;

      const first = shippedVersion(withOurs([], '1.0.0'));
      const starts = { ...options, compiledApplication: first.envelope };
      const runtime = await openComposedApplicationRuntime(starts);
      const before = await openCustomizeService(starts);
      let oldBase: string;
      try {
        oldBase = await baseOf(await publish(before, text('Crate count')));
      } finally {
        await before.close();
        await runtime.close();
      }

      // Ours brings a field of the same name: refused, and nobody is stopped.
      const clash = shippedVersion(
        withOurs([{ label: 'Crate count' }], '1.1.0'),
        first,
      );
      const refusedAt = { ...options, compiledApplication: clash.envelope };
      const second = await openComposedApplicationRuntime(refusedAt);
      const during = await openCustomizeService(refusedAt);
      try {
        const refused = second.customizationUpgrade;
        assert.ok(
          refused && 'code' in refused && refused.code === 'FIELD_COLLISION',
          JSON.stringify(refused),
        );
        const shelf = await publish(during, text('Shelf'));
        assert.equal(await baseOf(shelf), oldBase, 'the base it stands on');
        const status = await during.service.status();
        assert.equal(status.activeChain.length, 2);
        assert.equal(
          status.upgradeRefusal?.code,
          'FIELD_COLLISION',
          'the report is made again for the design that is live now',
        );
        assert.equal(
          status.upgradeRefusal.sourceReleaseId,
          status.activeReleaseId,
        );
        await during.service.rollback();
        assert.equal((await during.service.status()).activeChain.length, 1);
      } finally {
        await during.close();
        await second.close();
      }

      // One that fits: it waits, a change goes live, and it is prepared again.
      const fits = shippedVersion(
        withOurs([{ label: 'Dock note' }], '1.2.0'),
        first,
      );
      const waitsAt = { ...options, compiledApplication: fits.envelope };
      const third = await openComposedApplicationRuntime(waitsAt);
      const waiting = await openCustomizeService(waitsAt);
      try {
        const prepared = third.customizationUpgrade;
        assert.ok(prepared?.status === 'drafted', JSON.stringify(prepared));
        // Drafted while it waits, and live after it went: "draft it again".
        const late = await waiting.service.draft(text('Late'), 'visualBuilder');
        assert.ok(late.status === 'drafted');
        const bin = await publish(waiting, text('Bin'));
        assert.equal(await baseOf(bin), oldBase);
        const { upgrades } = await waiting.service.status();
        assert.equal(
          upgrades.find(({ upgradeId }) => upgradeId === prepared.upgradeId)
            ?.state,
          'stale',
        );
        const again = upgrades.filter(({ state }) => state === 'drafted');
        assert.equal(again.length, 1);
        assert.ok(again[0]!.patchIds.includes(bin as never));
        await assert.rejects(waiting.service.approve(prepared.upgradeId), {
          code: 'CUSTOMIZE_DRAFT_STALE',
        });
        await waiting.service.approve(again[0]!.upgradeId);
        await waiting.service.activate(again[0]!.upgradeId);
        const after = await waiting.service.status();
        assert.deepEqual(
          after.activeChain.map(({ displayLabel }) => displayLabel),
          ['Crate count', 'Bin'],
        );
        await assert.rejects(waiting.service.approve(late.patchId), {
          code: 'CUSTOMIZE_DRAFT_STALE',
        });
        const next = await publish(waiting, text('Rack'));
        assert.notEqual(await baseOf(next), oldBase);
      } finally {
        await waiting.close();
        await third.close();
      }

      // A server that is older than the live application changes nothing.
      const old = await openCustomizeService(starts);
      try {
        await assert.rejects(
          old.service.draft(text('Too old'), 'visualBuilder'),
          { code: 'CUSTOMIZE_BASE_MOVED', message: /older version/u },
        );
      } finally {
        await old.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
