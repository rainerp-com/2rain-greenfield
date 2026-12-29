// postgres-suite: postgres-262 (estimate 387 s)
/**
 * EXT-FIELDS-1: every added field kind on item, location, party, purchase and
 * sales order holds its value while the item is received, reserved, shipped
 * and invoiced; quantities, amounts and reconciliation equal a second tenant
 * that added nothing.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import test from 'node:test';
import { promisify } from 'node:util';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { MAX_CUSTOMIZATION_CHANGE_PATCHES } from '../../packages/customization/src/patch.js';
import { COMPANY, worldOver, type AgentWorld } from '../agent/agent-world.js';
import {
  builtins,
  extensionPatches,
} from '../helpers/builtin-extension-kinds.js';
import { runOrders } from '../helpers/builtin-order-journey.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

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

async function reconcile(world: AgentWorld) {
  const { tenantId, environmentId, principalId } = world.runtime.identity;
  const url = new URL(world.databaseUrl);
  url.username = 'north_star_runtime';
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      '--import',
      'tsx',
      'scripts/reconcile-inventory.ts',
      tenantId,
      environmentId,
      principalId,
      COMPANY,
    ],
    { env: { ...process.env, DATABASE_URL: url.href } },
  ).catch((error: unknown) => {
    // The CLI also prints its report on exit 2 (discrepant) or 3 (indeterminate).
    if (
      error instanceof Error &&
      'stdout' in error &&
      typeof error.stdout === 'string' &&
      error.stdout.trim()
    )
      return { stdout: error.stdout };
    throw error;
  });
  const report = JSON.parse(stdout.trim().split('\n').at(-1)!) as {
    outcome: string;
    findings: unknown[];
  };
  // RECONCILE-SHIPMENTS-1 gave shipments an expected effect, so every tenant
  // now reconciles consistent; any finding is extension harm.
  const codes = report.findings
    .map((finding) => (finding as { code?: unknown }).code)
    .sort();
  return { outcome: report.outcome, codes };
}

test(
  'receiving, fulfillment and invoicing preserve all optional scalar extensions and agree with a second tenant on shared tables',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'builtin-kinds',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = {
          databaseUrl,
          port: 0,
          seedProfile: 'distributor',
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
            const reconciled: Awaited<ReturnType<typeof reconcile>>[] = [];
            for (const world of [extended, uncustomized])
              reconciled.push(await reconcile(world));
            const { rows } = await pool.query<{ mb: number }>(
              'SELECT (pg_database_size(current_database())/1048576)::int mb',
            );
            console.log(`# database size ${String(rows[0]!.mb)} MB`);
            await t.test(
              'both tenants reconcile identically and cleanly',
              () => {
                assert.deepEqual(reconciled[0], reconciled[1]);
                assert.deepEqual(reconciled[0], {
                  outcome: 'consistent',
                  codes: [],
                });
              },
            );
          } finally {
            await plain.close();
          }
        } finally {
          await custom.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
