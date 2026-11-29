// postgres-suite: postgres-38 (estimate 240 s)
/**
 * WRITE-FENCE-1 on PostgreSQL (docs/design-notes/WRITE-FENCE-1.md): an
 * ordinary UI write races a release swap whose live-row check (X12) refuses
 * a stored-computation change over records. Two transactions, both orders:
 *
 *  (B) the write is admitted under the old release and paused before its
 *      fence; the swap commits; the write then refuses by name and stores
 *      nothing (without the fence it would commit a row under a release that
 *      is no longer live).
 *  (A) the write holds its fence and is paused before commit; the swap waits
 *      on the pointer row, then sees the committed row and refuses (without
 *      the fence it would swap over the uncommitted row).
 *
 * A third session (the blocker) holds the lock the write needs next, so each
 * interleaving is forced, not timed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  chainPatchedAuthored,
  DRAFTED_CHAIN,
} from '../helpers/derived-chains-fixture.js';
import {
  h,
  l,
  NS,
  PARENT,
  rentalApplication,
} from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
  promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
const codeOf = (outcome: Settled<unknown>): string | undefined =>
  outcome.ok
    ? (outcome.value as { error?: { code?: string } } | undefined)?.error?.code
    : (outcome.error as { code?: string }).code;

/** Resolves once `count` lock requests wait, or `settled` finishes first. */
async function waiters(
  pool: Pool,
  count: number,
  settled: Promise<unknown>,
): Promise<boolean> {
  let done = false;
  void settled.finally(() => {
    done = true;
  });
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const result = await pool.query<{ waiting: string }>(
      'SELECT count(*) AS waiting FROM pg_locks WHERE NOT granted',
    );
    if (Number(result.rows[0]?.waiting) >= count) return true;
    if (done) return false;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

test(
  'WRITE-FENCE-1: a UI write racing a swap either commits before the swap sees it or refuses after; never under a release that is no longer live',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'write-fence',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = rentalApplication(chainPatchedAuthored());
        const runtime = await startRuntime(databaseUrl, 'write-fence', {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'write-fence',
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
                  entity: `${NS}:entity.custom_rental_contract_lines`,
                  value: { kind: 'createOnly', fieldId: l(field) },
                },
                'visualBuilder',
              );
              assert.ok(change.status === 'drafted', JSON.stringify(change));
              // Approved while the lines table is empty.
              await service.approve(change.patchId);
              return change.patchId;
            };
            const header = await world.invoke('custom_rental_contract_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: { [h('name')]: 'Spring hire', [h('currency')]: 'USD' },
            });
            assert.equal(header.outcome, 'succeeded', JSON.stringify(header));
            const lineInput = (n: string) => ({
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [l('line_number')]: n,
                [l('item')]: 'Excavator',
                [l('days')]: '2',
                [l('daily_rate')]: '10',
              },
              relations: { [PARENT]: header.readBack!.recordId },
            });
            const lines = physicalNameFor(
              'table',
              `${NS}:entity.custom_rental_contract_lines`,
            );
            const { tenantId, environmentId } = world.runtime.identity;
            // Live rows of the tenant's environment, the kernel probe's own
            // rule: release verification archives the records it arranges.
            const lineCount = async (recordId?: string) =>
              Number(
                (
                  await pool.query<{ n: string }>(
                    `SELECT count(*) AS n FROM north_star_module.${lines}
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND ${recordId ? 'record_id = $3' : 'archived_at IS NULL'}`,
                    recordId
                      ? [tenantId, environmentId, recordId]
                      : [tenantId, environmentId],
                  )
                ).rows[0]?.n,
              );

            // (B) swap first. The blocker holds the write's idempotency
            // serializer, which the trust service takes before the fence.
            const first = await createOnly('item');
            let racedId = '';
            const key = randomUUID();
            const blockerB = await pool.connect();
            try {
              await blockerB.query('BEGIN');
              await blockerB.query(
                'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
                [
                  [
                    tenantId.toLowerCase(),
                    environmentId.toLowerCase(),
                    `${NS}:operation.custom_rental_contract_lines_create`,
                    key,
                  ].join('\u001f'),
                ],
              );
              const raced = lineInput('1');
              racedId = raced.recordId;
              const write = settle(
                world.invoke('custom_rental_contract_lines_create', raced, {
                  idempotencyKey: key,
                }),
              );
              assert.ok(
                await waiters(pool, 1, write),
                'the write did not pause at its idempotency serializer',
              );
              const swapped = await settle(service.activate(first));
              assert.ok(
                swapped.ok,
                `the swap over an empty table was refused: ${String(codeOf(swapped))}`,
              );
              await blockerB.query('COMMIT');
              const late = await write;
              assert.equal(
                codeOf(late),
                'MODULE_WRITE_RELEASE_MOVED',
                `a write admitted under the old release was not refused after the swap: ${JSON.stringify(late)}`,
              );
            } finally {
              await blockerB.query('ROLLBACK').catch(() => undefined);
              blockerB.release();
            }
            assert.equal(
              await lineCount(racedId),
              0,
              'a row committed under a release that is no longer live',
            );
            assert.equal(await lineCount(), 0);

            // (A) write first. The blocker holds the header table, whose row
            // a line write locks after its fence (ADR-0094 obligation 9).
            const second = await createOnly('days');
            const blockerA = await pool.connect();
            try {
              await blockerA.query('BEGIN');
              await blockerA.query(
                `LOCK TABLE north_star_module.${physicalNameFor('table', `${NS}:entity.custom_rental_contract`)} IN EXCLUSIVE MODE`,
              );
              const write = settle(
                world.invoke(
                  'custom_rental_contract_lines_create',
                  lineInput('2'),
                ),
              );
              assert.ok(
                await waiters(pool, 1, write),
                'the write did not pause at the header lock',
              );
              const swap = settle(service.activate(second));
              const waited = await waiters(pool, 2, swap);
              await blockerA.query('COMMIT');
              const saved = await write;
              assert.ok(
                saved.ok && saved.value.outcome === 'succeeded',
                `the fenced write did not commit: ${JSON.stringify(saved)}`,
              );
              const swapResult = await swap;
              assert.ok(
                waited,
                'the swap did not wait for an in-flight write holding its fence',
              );
              assert.equal(
                codeOf(swapResult),
                'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
                'the swap went live over a row its check could not see',
              );
            } finally {
              await blockerA.query('ROLLBACK').catch(() => undefined);
              blockerA.release();
            }
            assert.equal(await lineCount(), 1);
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
