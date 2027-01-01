// postgres-suite: postgres-280 (estimate 131 s)
import { RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receivables-capability-executor.js';
import { PAYABLES_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/payables-capability-executor.js';
import { FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/fulfillment-capability-executor.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  createComposedApplicationRuntime,
  reconcileInventoryScopeToPointer,
  type PointerState,
  parseCompiledApplication,
  type ComposedApplicationRuntime,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  firstPartyAuthored,
  compiledApplication,
  migrationsDirectory,
  equipment,
  listEquipment,
  createEquipment,
} from '../helpers/customization-fixture.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';

test(
  'standard boot diagnoses an invalid or refused successor and serializes its verified swap',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'boot-verified',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = { databaseUrl, tenantSlug: 'verified-standard-boot' };
        const installed = await openComposedApplicationRuntime(options);
        const previous = installed.activeReleaseId;
        const { tenantId, environmentId } = installed.identity;
        await installed.close();
        const next = platformLabelVariant('New catalog code');
        const malformed = platformLabelVariant(
          'Wrong predecessor',
          false,
          undefined,
          next.envelope,
        );
        malformed.envelope.applications.splice(-2, 1);
        async function assertServesPrevious(
          compiledApplication: unknown,
          stands?: string,
        ) {
          const boot = await openComposedApplicationRuntime({
            ...options,
            compiledApplication,
          });
          try {
            assert.equal(boot.activeReleaseId, previous);
            assert.equal(boot.customizationUpgrade?.status, 'refused');
            assert.equal(
              await boot.entry.run({}, (view) => view.release.releaseId),
              previous,
            );
            if (!stands) return;
            // It has no change of its own, and is told all the same.
            const customize = await openCustomizeService({
              ...options,
              compiledApplication,
            });
            try {
              const status = await customize.service.status();
              assert.equal(status.activeChain.length, 0);
              assert.equal(status.upgradeStands?.state, stands);
            } finally {
              await customize.close();
            }
          } finally {
            await boot.close();
          }
        }
        const unreadable = await openComposedApplicationRuntime({
          ...options,
          get compiledApplication(): unknown {
            throw new SyntaxError('malformed successor JSON');
          },
        });
        try {
          assert.equal(unreadable.activeReleaseId, previous);
          assert.equal(unreadable.customizationUpgrade?.status, 'refused');
        } finally {
          await unreadable.close();
        }
        await assertServesPrevious(malformed.envelope);
        await pool.query(`CREATE FUNCTION public.refuse_successor() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test successor refused'; END $$;
      CREATE TRIGGER refuse_successor BEFORE UPDATE ON platform.active_release_pointers
        FOR EACH ROW EXECUTE FUNCTION public.refuse_successor()`);
        try {
          await assertServesPrevious(next.envelope, 'stopped');
        } finally {
          await pool.query(
            'DROP TRIGGER refuse_successor ON platform.active_release_pointers',
          );
        }

        const holder = await pool.connect();
        let opening: Promise<ComposedApplicationRuntime> | undefined;
        try {
          await holder.query('BEGIN');
          await holder.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
            [`northstar.release-scope:${tenantId}:${environmentId}`],
          );
          const holderPid = (
            await holder.query<{ pid: number }>(
              'SELECT pg_backend_pid() AS pid',
            )
          ).rows[0]!.pid;
          opening = createComposedApplicationRuntime({
            ...options,
            compiledApplication: next.envelope,
            localDemoIdentity: true,
            migrationsDirectory,
            providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: INVENTORY_WRITE_INVARIANTS,
            capabilityOperationExecutorFactories: [
              INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
              RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
              FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY,
              RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY,
              PAYABLES_CAPABILITY_EXECUTOR_FACTORY,
            ],
          });
          void opening.catch(() => undefined);
          const deadline = performance.now() + 120_000;
          // Observe from a separate autocommit session so a statistics
          // snapshot taken before the boot connected cannot hide it.
          while (
            !(
              await pool.query(
                'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
                [holderPid],
              )
            ).rowCount
          ) {
            if (performance.now() > deadline)
              throw new Error('boot did not reach the release scope lock');
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          const physical = await holder.query<{ release_id: string }>(
            'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2',
            [tenantId, environmentId],
          );
          assert.equal(
            physical.rows[0]!.release_id,
            previous,
            'first-party boot waits for the lock before swapping',
          );
        } finally {
          await holder.query('ROLLBACK');
          holder.release();
          if (opening) {
            const boot = await opening;
            try {
              assert.equal(
                boot.releaseRoot,
                next.envelope.applications.at(-1)!.releaseRoot,
              );
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                const current = (
                  await client.query<PointerState>(
                    `SELECT pointer_id AS "pointerId", release_id AS "releaseId", fence::int AS fence
                     FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2`,
                    [tenantId, environmentId],
                  )
                ).rows[0]!;
                await client.query(
                  'UPDATE platform.inventory_posting_configurations SET contract_release_root=$3 WHERE tenant_id=$1 AND environment_id=$2',
                  [tenantId, environmentId, installed.releaseRoot],
                );
                assert.equal(
                  await reconcileInventoryScopeToPointer(
                    client,
                    boot.identity,
                    { ...current, fence: current.fence - 1 },
                  ),
                  null,
                );
                const scopes = await client.query<{
                  contract_release_root: string;
                }>(
                  'SELECT DISTINCT contract_release_root FROM platform.inventory_posting_configurations WHERE tenant_id=$1 AND environment_id=$2',
                  [tenantId, environmentId],
                );
                assert.deepEqual(scopes.rows, [
                  { contract_release_root: installed.releaseRoot },
                ]);
                assert.equal(
                  await reconcileInventoryScopeToPointer(
                    client,
                    boot.identity,
                    current,
                  ),
                  boot.releaseRoot,
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            } finally {
              await boot.close();
            }
          }
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'a record-type upgrade stages for approval and an unknown live kind can roll back',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'refused-upgrade',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'refused-record-type',
        };
        const installed = {
          ...options,
          compiledApplication: platformLabelVariant(
            'Original stock identifier',
            true,
          ).envelope,
        };
        const runtime = await openComposedApplicationRuntime(installed);
        const original = await openCustomizeService(installed);
        const recordId = randomUUID();
        const base = runtime.activeReleaseId;
        let source: string;
        let patchId: string;
        try {
          const change = await original.service.draft(
            equipment,
            'declarativeEditor',
          );
          assert.ok(change.status === 'drafted');
          patchId = change.patchId;
          await original.service.approve(patchId);
          source = (await original.service.activate(patchId)).releaseId;
          assert.equal(
            (await createEquipment(runtime, recordId)).outcome,
            'succeeded',
          );
        } finally {
          await original.close();
          await runtime.close();
        }
        const next = options;
        for (const kind of ['addRecordType', 'futurePatchKind']) {
          if (kind === 'futurePatchKind') {
            // Model a row written by a newer parser in this disposable tenant.
            await pool.query(
              'ALTER TABLE platform.customization_patches DROP CONSTRAINT customization_patches_shape',
            );
            await pool.query(
              'ALTER TABLE platform.customization_patches DISABLE RULE customization_patches_reject_update',
            );
            const payload = Buffer.from(JSON.stringify({ kind }));
            await pool.query(
              'UPDATE platform.customization_patches SET patch_kind=$1,payload=$2,payload_digest=$3 WHERE patch_id=$4',
              [
                kind,
                payload,
                createHash('sha256').update(payload).digest('hex'),
                patchId,
              ],
            );
            await pool.query(
              'ALTER TABLE platform.customization_patches ENABLE RULE customization_patches_reject_update',
            );
            // That newer version's approval names the change as it wrote it.
            await pool.query(
              'ALTER TABLE platform.release_approvals DISABLE RULE release_approvals_reject_update',
            );
            await pool.query(
              `UPDATE platform.release_approvals
                  SET approved_changes = jsonb_build_array(jsonb_build_object('patch',$1::text,'digest',$2::text))
                WHERE approved_changes @> jsonb_build_array(jsonb_build_object('patch',$1::text))`,
              [patchId, createHash('sha256').update(payload).digest('hex')],
            );
            await pool.query(
              'ALTER TABLE platform.release_approvals ENABLE RULE release_approvals_reject_update',
            );
          }
          const boot = await openComposedApplicationRuntime(next);
          const opened = await openCustomizeService(next);
          try {
            assert.equal(boot.activeReleaseId, source);
            assert.deepEqual(
              (await listEquipment(boot)).records.map((r) => r.recordId),
              [recordId],
            );
            const status = await opened.service.status();
            if (kind === 'addRecordType') {
              assert.equal(boot.customizationUpgrade?.status, 'drafted');
              assert.equal(status.upgradeRefusal, null);
            } else {
              assert.equal(boot.customizationUpgrade?.status, 'refused');
              assert.equal(status.upgradeRefusal?.code, 'KIND_NOT_ADMITTED');
            }
            assert.equal(status.activeChain[0]?.kind, kind);
            if (kind === 'futurePatchKind') {
              const cli = execFileSync(
                process.execPath,
                [
                  '--import',
                  'tsx',
                  'apps/api/scripts/customize-cli.ts',
                  'status',
                ],
                {
                  encoding: 'utf8',
                  env: {
                    ...process.env,
                    DATABASE_URL: options.databaseUrl,
                    NORTH_STAR_TENANT_SLUG: options.tenantSlug,
                  },
                },
              );
              assert.match(cli, /Platform upgrade refused: KIND_NOT_ADMITTED/u);
              assert.match(cli, /futurePatchKind/u);
              // STARTER-2: the page itself opens and offers the way back.
              const page = await renderCustomizeScreen(
                opened.service,
                '/?customize',
                null,
              );
              assert.equal(page.statusCode, 200, page.html);
              assert.match(
                page.html,
                /The new version could not be prepared.*This is a fault of ours/su,
              );
              assert.match(page.html, /Roll back the latest change/u);
              assert.match(page.html, /data-starter-unreadable/u);
              const step = await opened.service.draftStarter('distribution', [
                { step: 'purchase-orders', name: 'Purchase orders' },
              ]);
              assert.ok(step.outcome.status === 'refused');
              assert.match(step.outcome.message, /cannot be read now/u);
              const report = status.upgradeRefusal?.report;
              assert.ok(report);
              assert.deepEqual(
                JSON.parse(
                  cli.split('\n').find((line) => line.startsWith('{'))!,
                ),
                report,
              );
              const target =
                parseCompiledApplication(compiledApplication).application;
              const pkg =
                normalizeApplicationPackage(firstPartyAuthored).package;
              const identity = {
                version: 'northstar.upgrade-report/v1',
                tenantId: boot.identity.tenantId,
                environmentId: boot.identity.environmentId,
                sourceReleaseId: source,
                sourceFence: String(status.activeFence),
                targetPackageId: pkg.packageId,
                targetVersion: pkg.version,
                targetRoot: target.compiled.releaseRoot,
                approvalMode: 'Manual',
              };
              assert.deepEqual(
                { ...report, findings: [], blocked: [] },
                {
                  ...identity,
                  upgradeId: createHash('sha256')
                    .update(canonicalize(identity))
                    .digest('hex'),
                  findings: [],
                  blocked: [],
                },
              );
              const log = t.mock.method(console, 'error', () => {});
              await pool.query(
                'ALTER TABLE platform.customization_patches RENAME TO unavailable_patches',
              );
              try {
                const transient = await opened.service.prepareUpgrade();
                assert.ok(transient.status === 'refused');
                assert.equal(transient.code, 'UPGRADE_PREPARATION_FAILED');
              } finally {
                await pool.query(
                  'ALTER TABLE platform.unavailable_patches RENAME TO customization_patches',
                );
              }
              assert.deepEqual(
                log.mock.calls.map((call) => call.arguments),
                [
                  [
                    'UPGRADE_PREPARATION_FAILED',
                    { errorClass: 'DatabaseError', errorCode: '42P01' },
                  ],
                ],
              );
              // Fail only the disclosure read of the customized revision. The
              // independent KIND_NOT_ADMITTED verdict has already been computed.
              const query = pg.Client.prototype.query;
              let disclosureReads = 0;
              const fault = t.mock.method(
                pg.Client.prototype,
                'query',
                function (this: pg.Client, ...args: unknown[]) {
                  if (
                    typeof args[0] === 'string' &&
                    args[0].startsWith(
                      'SELECT desired_state, content_hash FROM platform.app_package_revisions',
                    )
                  ) {
                    disclosureReads++;
                    throw new Error('private disclosure read detail');
                  }
                  return Reflect.apply(query, this, args);
                },
              );
              // Metered pools bind each client's query method on connection.
              const disclosure = await openCustomizeService(next);
              try {
                const transient = await disclosure.service.prepareUpgrade();
                assert.equal(disclosureReads, 1);
                assert.ok(transient.status === 'refused');
                assert.equal(transient.code, 'UPGRADE_PREPARATION_FAILED');
              } finally {
                fault.mock.restore();
                await disclosure.close();
              }
              assert.deepEqual(log.mock.calls.at(-1)?.arguments, [
                'UPGRADE_PREPARATION_FAILED',
                { errorClass: 'Error', errorCode: 'UNKNOWN' },
              ]);
              log.mock.restore();
              assert.deepEqual(
                (await opened.service.status()).upgradeRefusal,
                status.upgradeRefusal,
              );
              assert.equal(report.sourceReleaseId, source);
              assert.equal(report.sourceFence, String(status.activeFence));
              assert.deepEqual(
                report.findings.map((f) => [f.patchId, f.code, f.subject]),
                [[patchId, 'KIND_NOT_ADMITTED', kind]],
              );
              await assert.rejects(
                opened.service.rollback(base),
                /live release changed/iu,
              );
              await assert.rejects(
                opened.service.rollback(source, String(status.activeFence - 1)),
                /live release changed/iu,
              );
              assert.equal(
                (
                  await opened.service.rollback(
                    source,
                    String(status.activeFence),
                  )
                ).releaseId,
                base,
              );
              assert.equal(
                (await opened.service.status()).activeChain.length,
                0,
              );
            }
          } finally {
            await opened.close();
            await boot.close();
          }
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
