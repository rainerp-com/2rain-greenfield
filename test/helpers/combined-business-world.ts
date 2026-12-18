/**
 * COMBINED-BUSINESS-1 on PostgreSQL: one shard of the combined business.
 *
 * A shard starts from the shipped release (`from` 0) or from the batches an
 * earlier shard already published, installed as this deployment's own
 * application (`installableRelease`), and then publishes ITS batches through
 * the Customize service a person uses: draft (`visualBuilder`, the isolated
 * compile), approve, activate. Every batch is published through that path in
 * exactly one publishing shard (test/postgres/combined-business-publish-*).
 * The whole chain does not fit one shard: activating the 86-record-type
 * release takes about a minute a batch (local: 931 s for all fifteen), and
 * 90 to 160 s a batch on a typical CI runner, so a publishing shard takes one
 * or two batches and the operating shards install the whole chain and
 * publish nothing (fix-243: `from` and `to` both the chain's length).
 */
import assert from 'node:assert/strict';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { worldOver } from '../agent/agent-world.js';
import {
  base,
  composeBusinesses,
  installableRelease,
  publishBatches,
} from './combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
  type EphemeralPostgres,
} from './postgres.js';

let memo: readonly CustomizationPatch[] | undefined;
/** The combined chain packed into publishable changes (15 today). */
export function combinedBatches(): readonly CustomizationPatch[] {
  memo ??= publishBatches(composeBusinesses().chain);
  return memo;
}

export interface CombinedWorld {
  readonly app: Awaited<ReturnType<typeof startComposedApplication>>;
  readonly world: ReturnType<typeof worldOver>;
  readonly database: EphemeralPostgres;
  readonly databaseUrl: string;
  /** Milliseconds per published batch, for the record. */
  readonly published: readonly { batch: number; ms: number }[];
}

/**
 * Install batches [0, from), publish batches [from, to) through review and
 * activation, run. `from === to` publishes nothing (the operating shards).
 */
export async function withCombinedBusiness(
  label: string,
  range: { readonly from: number; readonly to: number },
  run: (w: CombinedWorld) => Promise<void>,
) {
  const batches = combinedBatches();
  assert.ok(range.to <= batches.length && range.from <= range.to);
  const start =
    range.from === 0
      ? undefined
      : installableRelease(batches.slice(0, range.from));
  await withEphemeralPostgres(
    label,
    async (database) => {
      const { connection } = database;
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const app = await startComposedApplication({
        databaseUrl,
        tenantSlug: label,
        port: 0,
        seedProfile: 'distributor',
        ...(start ? { compiledApplication: start } : {}),
      });
      const opened = await openCustomizeService({
        databaseUrl,
        tenantSlug: label,
        ...(start ? { compiledApplication: start } : {}),
      });
      try {
        const published: { batch: number; ms: number }[] = [];
        for (let batch = range.from; batch < range.to; batch++) {
          const began = performance.now();
          const drafted = await opened.service.draft(
            batches[batch],
            'visualBuilder',
          );
          assert.equal(
            drafted.status,
            'drafted',
            `batch ${String(batch)}: ${JSON.stringify(drafted).slice(0, 800)}`,
          );
          const patchId = (drafted as { patchId: string }).patchId;
          await opened.service.approve(patchId);
          const activated = await opened.service.activate(patchId);
          assert.equal(
            activated.status,
            'activated',
            `batch ${String(batch)}: ${JSON.stringify(activated).slice(0, 800)}`,
          );
          published.push({ batch, ms: Math.round(performance.now() - began) });
        }
        await run({
          app,
          world: worldOver(
            app.runtime,
            String(connection.database),
            databaseUrl,
            label,
          ),
          database,
          databaseUrl,
          published,
        });
      } finally {
        await opened.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

/** Entity ids the batches [from, to) add to the application. */
export function entitiesAddedBy(from: number, to: number): string[] {
  const ids = (n: number) => {
    const applied = applyCustomizationPatches(
      base,
      combinedBatches().slice(0, n),
    );
    assert.equal(applied.status, 'applied');
    return new Set(
      (
        (applied as { authored: Record<string, unknown> }).authored
          .entities as { entityId: string }[]
      ).map((e) => e.entityId),
    );
  };
  const before = ids(from);
  return [...ids(to)].filter((id) => !before.has(id)).sort();
}

/** The active release's operation ids, as the manager's request sees them. */
export function activeOperations(w: CombinedWorld): Promise<Set<string>> {
  return w.app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) =>
      new Set(
        parsePinnedOperationCatalog(view.projections.operation.payload).map(
          (o) => o.operationId,
        ),
      ),
  );
}

/** One publishing shard: batches [from, to), then every added record type is live. */
export async function publishShard(
  label: string,
  from: number,
  to: number,
): Promise<void> {
  const added = entitiesAddedBy(from, to);
  assert.ok(added.length > 0);
  await withCombinedBusiness(label, { from, to }, async (w) => {
    assert.deepEqual(
      w.published.map((p) => p.batch),
      Array.from({ length: to - from }, (_, i) => from + i),
    );
    const live = await activeOperations(w);
    const missing = added.filter(
      (entity) =>
        !live.has(entity.replace(':entity.', ':operation.') + '_create'),
    );
    assert.deepEqual(missing, [], 'record types without a live create');
    console.log(`${label} published`, JSON.stringify(w.published));
  });
}
