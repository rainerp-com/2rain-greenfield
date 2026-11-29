import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { MAX_CUSTOMIZATION_CHANGE_PATCHES } from '../../packages/customization/src/patch.js';
import { worldOver } from '../agent/agent-world.js';
import {
  builtins,
  extensionPatches,
} from '../helpers/builtin-extension-kinds.js';
import {
  reconcileOrders,
  runOrders,
} from '../helpers/builtin-order-journey.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

async function installExtensions(databaseUrl: string, tenantSlug: string) {
  const opened = await openCustomizeService({ databaseUrl, tenantSlug });
  try {
    // A change set admits at most sixteen members. Keep each currency before its amount.
    const members = builtins.flatMap(extensionPatches);
    for (
      let start = 0;
      start < members.length;
      start += MAX_CUSTOMIZATION_CHANGE_PATCHES
    ) {
      const patches = members.slice(
        start,
        start + MAX_CUSTOMIZATION_CHANGE_PATCHES,
      );
      const draft = await opened.service.draft(
        { kind: 'changeSet', patches },
        'visualBuilder',
      );
      assert.ok(draft.status === 'drafted', JSON.stringify(draft));
      await opened.service.approve(draft.patchId);
      await opened.service.activate(draft.patchId);
    }
  } finally {
    await opened.close();
  }
}

test(
  'receiving, fulfillment and invoicing preserve all optional scalar extensions and agree with a second tenant on shared tables',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'builtin-kinds',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = {
          databaseUrl,
          port: 0,
          seedProfile: 'distributor',
          purchaseOrdersRequireApproval: true,
        } as const;
        const custom = await startComposedApplication({
          ...options,
          tenantSlug: 'extended',
        });
        try {
          const plain = await startComposedApplication({
            ...options,
            tenantSlug: 'plain',
          });
          try {
            assert.notEqual(
              custom.runtime.identity.tenantId,
              plain.runtime.identity.tenantId,
            );
            await installExtensions(databaseUrl, 'extended');
            const instant = new Date().toISOString();
            const extended = worldOver(
              custom.runtime,
              String(connection.database),
              databaseUrl,
              'extended',
            );
            const uncustomized = worldOver(
              plain.runtime,
              String(connection.database),
              databaseUrl,
              'plain',
            );
            const observed = await runOrders(extended, true, instant);
            const control = await runOrders(uncustomized, false, instant);
            assert.deepEqual(observed, control);
            const reconciled: Awaited<ReturnType<typeof reconcileOrders>>[] =
              [];
            for (const world of [extended, uncustomized])
              reconciled.push(await reconcileOrders(world));
            await t.test(
              'both tenants reconcile identically, with only the known shipment gap',
              () => {
                assert.deepEqual(reconciled[0], reconciled[1]);
                assert.equal(reconciled[0]?.outcome, 'indeterminate');
                assert.deepEqual(reconciled[0]?.codes, [
                  'SOURCE_DOCUMENT_TYPE_UNRECOGNIZED',
                ]);
              },
            );
          } finally {
            await plain.close();
          }
        } finally {
          await custom.close();
        }
      },
      { dataSizeMegabytes: 2048 },
    );
  },
);
