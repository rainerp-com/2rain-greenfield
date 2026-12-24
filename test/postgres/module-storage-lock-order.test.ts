// postgres-suite: postgres-294 (estimate 120 s)
// STORAGE-DEADLOCK-1: preparing a change's storage must take a live table's
// lock BEFORE it changes that table's grants. A grant rewrites the table's
// catalog row without locking the table; statistics gathering (autovacuum's
// ANALYZE) holds the table and then wants that row. The old order (row, then
// table) made the two wait for each other and PostgreSQL cancelled the change
// with "deadlock detected". A second session plays autovacuum's part here, in
// a fixed order, so nothing depends on when autovacuum happens to run.
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { provisionInventoryScope } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { PostgresReleaseVerificationService } from '../../packages/postgres-provider/src/release-verification-service.js';
import { base, ent, NS, parse } from '../helpers/line-stock-fixture.js';
import { deadlocks } from '../helpers/line-totals-suite.js';
import {
  emptyModuleDefinition,
  goLive,
  goLiveThroughAttempt,
  prepare,
  prepareForAttempt,
  projectionPayload,
  recordPreparation,
  stage,
  withLineageHarness,
  type Harness,
  type Staged,
} from '../helpers/module-storage-retire-harness.js';

/** The application plus its changes, as Customize builds it. */
function changed(change: unknown): Record<string, unknown> {
  const applied = applyCustomizationPatches(
    base(),
    (Array.isArray(change) ? change : [change]).map(parse),
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const { authored } = applied as unknown as {
    authored: { package: Record<string, unknown> } & Record<string, unknown>;
  };
  // This harness compiles without the sandbox gate; storage is the same.
  authored.package.provenance = 'firstParty';
  return authored;
}

const storageTarget = (compiled: Staged['compiled']) =>
  projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );

const tableOf = (staged: Staged, entityId: string) =>
  storageTarget(staged.compiled).entities.find(
    (entity) => entity.entityId === entityId,
  )!.physicalTableName;

/** Wait until the storage login waits for `table`'s own lock. */
async function storageWaitsFor(harness: Harness, table: string): Promise<void> {
  for (let attempt = 0; attempt < 6000; attempt += 1) {
    const { rows } = await harness.admin.query<{ waiting: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM pg_locks AS held
           JOIN pg_stat_activity AS session ON session.pid = held.pid
          WHERE session.usename = 'north_star_module_materializer'
            AND held.relation = $1::regclass
            AND held.mode = 'ShareRowExclusiveLock' AND NOT held.granted
       ) AS waiting`,
      [table],
    );
    if (rows[0]!.waiting) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`the preparation never waited for ${table}`);
}

/** One preparation of `change` while another session gathers statistics on
 *  `lockedEntity`: both must finish. */
async function meetsStatistics(
  harness: Harness,
  live: Staged,
  change: unknown,
  lockedEntity: string,
  /** What runs while the other session holds the table. */
  run?: (staged: Staged) => Promise<() => Promise<unknown>>,
): Promise<void> {
  const staged = await stage(harness, changed(change), live.compiled);
  const work = run ? await run(staged) : () => prepare(harness, staged);
  const table = `north_star_module."${tableOf(live, lockedEntity)}"`;
  const statistics = await harness.admin.connect();
  let preparing: Promise<string> | undefined;
  try {
    await statistics.query('BEGIN');
    // The preparation, not this session, is the one that reports a cycle.
    await statistics.query("SET LOCAL deadlock_timeout = '30s'");
    // The lock ANALYZE takes first, and autovacuum with it.
    await statistics.query(
      `LOCK TABLE ${table} IN SHARE UPDATE EXCLUSIVE MODE`,
    );
    preparing = work().then(
      () => 'prepared',
      (error: unknown) => `refused: ${(error as Error).message}`,
    );
    await storageWaitsFor(harness, table);
    // Its last step: the table's catalog row.
    await statistics.query(`ANALYZE ${table}`);
    await statistics.query('COMMIT');
  } finally {
    // Never leave the preparation waiting behind a failed step.
    await statistics.query('ROLLBACK').catch(() => undefined);
    statistics.release();
    await preparing;
  }
  assert.equal(await preparing, 'prepared');
}

test('a storage preparation and statistics gathering on the same live table both finish', async (t) => {
  await withLineageHarness('storage-lock-order', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);
    await provisionInventoryScope(
      harness.admin,
      {
        environmentId: harness.context.environmentId,
        principalId: harness.context.principalId,
        tenantId: harness.context.tenantId,
      } as Parameters<typeof provisionInventoryScope>[1],
      '0'.repeat(64),
      COMPOSED_APPLICATION_INVENTORY_SCOPE,
    );
    const live = await stage(harness, base(), empty.compiled);
    await prepare(harness, live);
    const verification = new PostgresReleaseVerificationService(
      harness.runtime,
      INVENTORY_PROVIDER_ERROR_MAPPINGS,
      [
        INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
        RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
      ],
    );
    await goLive(harness, live, verification);

    const before = await deadlocks(harness.admin);
    await t.test('a new record type that belongs to a company', () =>
      meetsStatistics(
        harness,
        live,
        {
          kind: 'addRecordType',
          label: 'Lock order company',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        storageTarget(live.compiled).entities.find(
          (entity) => entity.legalEntityMaster !== undefined,
        )!.entityId,
      ),
    );

    await t.test('a new link to an existing record type', () =>
      meetsStatistics(
        harness,
        live,
        {
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Lock order link',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
              kind: 'addLink',
              entity: ent('lock_order_link'),
              label: 'Place',
              target: `${NS}:entity.location`,
            },
          ],
        },
        `${NS}:entity.location`,
      ),
    );
    // BATCH-253: the case of a type in use. Both tables are there already, so
    // the link is made by a step of the approved go-live, not by the review.
    await t.test(
      'a new link between two existing record types, in a go-live step',
      async () => {
        const visit = {
          kind: 'addRecordType',
          label: 'Lock order visit',
          fields: [{ label: 'Name', type: 'text', required: true }],
        };
        const inUse = await stage(harness, changed(visit), live.compiled);
        await prepare(harness, inUse);
        await goLive(harness, inUse, verification);
        await meetsStatistics(
          harness,
          inUse,
          [
            visit,
            {
              kind: 'addLink',
              entity: ent('lock_order_visit'),
              label: 'Place',
              target: `${NS}:entity.location`,
            },
          ],
          `${NS}:entity.location`,
          async (staged) => {
            const ready = await prepareForAttempt(harness, staged);
            await recordPreparation(harness, staged, ready);
            return () =>
              goLiveThroughAttempt(harness, staged, ready, {
                recorded: true,
                failBeforeSwap: true,
              });
          },
        );
      },
    );
    assert.equal(
      await deadlocks(harness.admin, before),
      before,
      'PostgreSQL cancelled a deadlock',
    );
  });
});
