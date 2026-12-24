// postgres-suite: postgres-102 (estimate 372 s)
/**
 * WRITE-FENCE-1 fix round (reads/WF1-review.md, LEAD-C2 rulings F3 and F4):
 * the swap holds the pointer FOR UPDATE for the shortest time, and what
 * Customize tells the operator about a swap it could not settle is true.
 *
 *  (F3) a storage migration of another tenant holds the migration lock: the
 *       X12 probe tries the shared form ONCE under the pointer and the swap
 *       rolls back at once (55P03); Customize backs off outside the
 *       transaction and ends "Waiting for in-flight changes" in seconds, not
 *       after a retry loop per attempt under the pointer.
 *  (F4) the swap commits and its acknowledgment is lost, and the kernel
 *       stays unreachable through the retries: Customize reports the outcome
 *       as UNCONFIRMED, never "Nothing was switched yet", and the same change
 *       reports the committed verification status once the kernel is reachable.
 */
import assert from 'node:assert/strict';
import { createServer, connect, type Socket } from 'node:net';
import test from 'node:test';
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { MODULE_STORAGE_MIGRATION_LOCK } from '../../packages/platform-runtime/src/module-storage-transition.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  chainPatchedAuthored,
  DRAFTED_CHAIN,
} from '../helpers/derived-chains-fixture.js';
import {
  l,
  NS as RENTAL_NS,
  rentalApplication,
} from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  codeOf,
  holding,
  settle,
  waiters,
  within,
} from '../helpers/write-fence-race.js';

/**
 * Forward the selected transaction's COMMIT, then drop its reply and cut all
 * subsequent connections through the proxy.
 */
async function withAcknowledgmentLost<T>(
  port: number,
  phase: 'swap' | 'verification',
  run: (proxyPort: number, cut: () => boolean) => Promise<T>,
): Promise<T> {
  const marker = Buffer.from(
    phase === 'swap'
      ? 'UPDATE platform.active_release_pointers'
      : 'INSERT INTO platform.release_activation_verification_receipts',
  );
  let cut = false;
  const sockets = new Set<Socket>();
  const server = createServer((downstream) => {
    sockets.add(downstream);
    downstream.on('close', () => sockets.delete(downstream));
    downstream.on('error', () => undefined);
    if (cut) {
      downstream.destroy();
      return;
    }
    const upstream = connect(port, '127.0.0.1');
    upstream.on('error', () => downstream.destroy());
    let selected = false;
    let dropping = false;
    downstream.on('data', (chunk: Buffer) => {
      if (cut && !dropping) {
        downstream.destroy();
        upstream.destroy();
        return;
      }
      if (chunk.includes(marker)) selected = true;
      if (selected && chunk.includes(Buffer.from('COMMIT'))) {
        cut = true;
        dropping = true;
      }
      upstream.write(chunk);
    });
    upstream.on('data', (chunk: Buffer) => {
      if (dropping) {
        // The server commits; its answer never arrives.
        downstream.destroy();
        upstream.end();
        return;
      }
      if (!downstream.destroyed) downstream.write(chunk);
    });
    downstream.on('close', () => {
      if (!dropping) upstream.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    return await run(address.port, () => cut);
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test(
  'WRITE-FENCE-1 fix round: a swap behind a migration lock rolls back at once, and a swap whose acknowledgment was lost is reported unconfirmed',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'write-fence-swap',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = rentalApplication(chainPatchedAuthored());
        const runtime = await startRuntime(databaseUrl, 'write-fence-swap', {
          compiledApplication,
        });
        try {
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'write-fence-swap',
            compiledApplication: compiledApplication as never,
          });
          try {
            const service = opened.service;
            const drafted = await service.draft(DRAFTED_CHAIN, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
            const createOnly = async (field: string) => {
              const change = await service.draft(
                {
                  kind: 'addDerivedValue',
                  schemaVersion: 'v6',
                  entity: `${RENTAL_NS}:entity.custom_rental_contract_lines`,
                  value: { kind: 'createOnly', fieldId: l(field) },
                },
                'visualBuilder',
              );
              assert.ok(change.status === 'drafted', JSON.stringify(change));
              const approval = await service.approve(change.patchId);
              return {
                change,
                activationAttemptId: approval.activationAttemptId,
              };
            };
            const fence = async () =>
              Number(
                (
                  await pool.query<{ fence: string }>(
                    `SELECT pointer.fence FROM platform.active_release_pointers AS pointer
                       JOIN platform.tenants AS tenant ON tenant.id = pointer.tenant_id
                      WHERE tenant.slug = $1`,
                    ['write-fence-swap'],
                  )
                ).rows[0]?.fence,
              );

            // (F3) a migration of another tenant holds the migration lock
            // exclusively; the swap's X12 probe (a stored computation over
            // the lines table) must not wait or retry under the pointer.
            const behindMigration = await createOnly('item');
            const before = await fence();
            await holding(
              pool,
              (blocker) =>
                blocker.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
                  MODULE_STORAGE_MIGRATION_LOCK.key,
                ]),
              async (release) => {
                const started = Date.now();
                const waited = await within(
                  settle(service.activate(behindMigration.change.patchId)),
                  15_000,
                );
                const elapsed = Date.now() - started;
                await release();
                assert.ok(
                  waited !== 'pending',
                  `the swap retried the migration lock under the pointer (still pending after ${String(elapsed)} ms)`,
                );
                assert.equal(
                  codeOf(waited),
                  'CUSTOMIZE_ACTIVATION_WAITING',
                  `a swap behind a migration lock did not end as a retryable wait: ${JSON.stringify(waited)}`,
                );
              },
            );
            assert.equal(await fence(), before, 'a refused swap moved');
            const { tenantId, environmentId } = runtime.identity;
            const system = await trustedContext({
              tenantId,
              environmentId,
              principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
            });
            const repeatableRead = new pg.Pool({
              ...connection,
              user: 'north_star_runtime',
              options: '-c default_transaction_isolation=repeatable\\ read',
            });
            try {
              const reader = new PostgresReleaseActivationService(
                repeatableRead,
              );
              // A shared pointer lock lets the retry prepare, then stops its
              // swap while it owns the attempt. The evidence reader queues on
              // that attempt before the receipt exists.
              await holding(
                pool,
                (client) =>
                  client.query(
                    'SELECT 1 FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2 FOR SHARE',
                    [tenantId, environmentId],
                  ),
                async (release) => {
                  const retry = settle(
                    service.activate(behindMigration.change.patchId),
                  );
                  assert.ok(
                    await waiters(pool, 1, retry),
                    'the swap did not reach the held pointer',
                  );
                  const evidence = settle(
                    reader.readSwapEvidence(system, {
                      activationAttemptId: behindMigration.activationAttemptId,
                    }),
                  );
                  assert.ok(
                    await waiters(pool, 2, evidence),
                    'the evidence reader did not wait on the swapping attempt',
                  );
                  await release();
                  const [settled, observed] = await Promise.all([
                    retry,
                    evidence,
                  ]);
                  assert.ok(
                    settled.ok,
                    `the same change did not settle once the migration finished: ${String(codeOf(settled))}`,
                  );
                  assert.ok(
                    observed.ok &&
                      observed.value !== 'NOT_SWAPPED' &&
                      observed.value.status === 'SWAPPED_VERIFY_PENDING',
                    'the evidence reader missed the receipt committed while it waited',
                  );
                  assert.equal(
                    observed.value.activationAttemptId,
                    behindMigration.activationAttemptId,
                  );
                  assert.equal(
                    observed.value.releaseId,
                    behindMigration.change.releaseId,
                  );
                },
              );
            } finally {
              await repeatableRead.end();
            }
            assert.equal(await fence(), before + 1);

            for (const { phase, readable, field } of [
              { phase: 'verification', readable: true, field: 'daily_rate' },
              { phase: 'swap', readable: true, field: 'discount' },
              { phase: 'swap', readable: false, field: 'days' },
            ] as const) {
              const { change, activationAttemptId } = await createOnly(field);
              const beforeLost = await fence();
              const expected = {
                status: 'activated',
                releaseId: change.releaseId,
                releaseRoot: change.releaseRoot,
              };
              await withAcknowledgmentLost(
                Number(connection.port),
                phase,
                async (proxyPort, cut) => {
                  const disconnected = new pg.Pool({
                    ...connection,
                    host: '127.0.0.1',
                    port: proxyPort,
                    user: 'north_star_runtime',
                  });
                  disconnected.on('error', () => undefined);
                  disconnected.on('connect', (client) =>
                    client.on('error', () => undefined),
                  );
                  let sawReceipt = false;
                  const retrying = await openCustomizeService({
                    databaseUrl,
                    tenantSlug: 'write-fence-swap',
                    compiledApplication: compiledApplication as never,
                    activationKernel: (runtimePool) =>
                      readable
                        ? new (class extends PostgresReleaseActivationService {
                            override async readSwapEvidence(
                              ...args: Parameters<
                                PostgresReleaseActivationService['readSwapEvidence']
                              >
                            ) {
                              const evidence =
                                await new PostgresReleaseActivationService(
                                  runtimePool,
                                ).readSwapEvidence(...args);
                              sawReceipt = evidence !== 'NOT_SWAPPED';
                              assert.equal(
                                args[1].activationAttemptId,
                                activationAttemptId,
                              );
                              // G2: a later connection loss on the same ID cannot
                              // discard the receipt just read.
                              const retry = await super.activate(...args);
                              assert.equal(retry.status, 'RECONCILING');
                              return evidence;
                            }
                          })(disconnected)
                        : new PostgresReleaseActivationService(disconnected),
                  });
                  try {
                    const reported = await settle(
                      retrying.service.activate(change.patchId),
                    );
                    assert.ok(cut(), `the ${phase} never reached its commit`);
                    if (!readable) {
                      assert.notEqual(
                        codeOf(reported),
                        'CUSTOMIZE_ACTIVATION_WAITING',
                        `a committed swap was reported as "Nothing was switched yet": ${JSON.stringify(reported)}`,
                      );
                      assert.equal(
                        codeOf(reported),
                        'CUSTOMIZE_ACTIVATION_UNCONFIRMED',
                      );
                      assert.match(
                        (reported as { error: Error }).error.message,
                        /^We could not confirm whether the switch happened; checking again/u,
                      );
                    } else {
                      assert.ok(
                        sawReceipt,
                        'the lost-ack recovery never saw its swap receipt',
                      );
                      if (phase === 'verification')
                        assert.deepEqual(
                          reported,
                          { ok: true, value: expected },
                          'the lost verification acknowledgment did not return the receipted release',
                        );
                      else
                        assert.equal(
                          codeOf(reported),
                          'CUSTOMIZE_ACTIVATION_UNVERIFIED',
                        );
                    }
                  } finally {
                    await retrying.close();
                    await disconnected.end();
                  }
                },
              );
              // Retry the same patch through a healthy connection. The receipts
              // for this attempt must already justify the answer.
              const receipts = await pool.query(
                `SELECT swap.activated_release_id, release.content_hash, verification.status
                 FROM platform.release_activation_swap_receipts AS swap
                 LEFT JOIN platform.release_activation_verification_receipts AS verification
                   USING (tenant_id, environment_id, activation_attempt_id, pointer_id, activated_release_id, fence)
                 JOIN platform.tenant_releases AS release
                   ON (release.tenant_id, release.environment_id, release.release_id) =
                      (swap.tenant_id, swap.environment_id, swap.activated_release_id)
                WHERE swap.tenant_id = $1 AND swap.environment_id = $2 AND swap.activation_attempt_id = $3`,
                [tenantId, environmentId, activationAttemptId],
              );
              assert.deepEqual(receipts.rows, [
                {
                  activated_release_id: change.releaseId,
                  content_hash: change.releaseRoot,
                  status: phase === 'verification' ? 'SWAPPED_VERIFIED' : null,
                },
              ]);
              if (phase === 'verification') {
                assert.deepEqual(
                  await service.activate(change.patchId),
                  expected,
                );
                // A verified successor must not supply its IDs for an earlier patch.
                assert.deepEqual(
                  await service.activate(behindMigration.change.patchId),
                  {
                    status: 'activated',
                    releaseId: behindMigration.change.releaseId,
                    releaseRoot: behindMigration.change.releaseRoot,
                  },
                );
              } else {
                await assert.rejects(service.activate(change.patchId), {
                  code: 'CUSTOMIZE_ACTIVATION_UNVERIFIED',
                });
                if (readable) await service.recover(); // Verify explicitly before drafting the next case.
              }
              assert.equal(await fence(), beforeLost + 1);
            }
          } finally {
            await opened.close();
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
