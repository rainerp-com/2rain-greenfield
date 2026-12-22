/**
 * PREPARE-LANES-1: the checking areas of one company environment (migration
 * 0223). An area is an environment no person can enter and nothing can go
 * live in; the candidate is staged there under its own release id so that
 * part of its check can run beside the rest (`verification-lanes.ts`).
 */
import { createHash, randomUUID } from 'node:crypto';

import type { CompileSuccess } from '@north-star/compiler';
import type { MintedUuid } from '@north-star/platform-runtime';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';

import { PostgresImmutableReleaseRepository } from './release-repository.js';
import { releaseScopeLockKey } from './verification-leftovers.js';
import {
  CHECKING_AREAS,
  singleVerificationLane,
} from './verification-lanes.js';

/** One checking area; `stage` puts the candidate in it. */
export interface CheckingArea {
  readonly context: TrustedRequestContext;
  readonly stage: () => Promise<{
    readonly evidenceId: MintedUuid;
    readonly releaseId: MintedUuid;
  }>;
}

/** The release id a candidate is staged under in one area: always the same. */
export function areaReleaseId(
  releaseId: string,
  areaEnvironmentId: string,
): MintedUuid {
  const bytes = createHash('sha256')
    .update('northstar.checking-area-release/v1', 'utf8')
    .update(Uint8Array.of(0))
    .update(releaseId, 'utf8')
    .update(Uint8Array.of(0))
    .update(areaEnvironmentId, 'utf8')
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as MintedUuid;
}

/** The areas of one environment, inserted on first use, in a fixed order. */
async function ensureAreas(
  admin: PoolClient,
  home: { readonly tenantId: string; readonly environmentId: string },
): Promise<string[]> {
  const slugs = Array.from(
    { length: CHECKING_AREAS },
    (_, index) => `checking-area-${String(index + 1)}:${home.environmentId}`,
  );
  const read = async () =>
    (
      await admin.query<{ id: string }>(
        `SELECT id FROM platform.environments
          WHERE tenant_id = $1 AND checks_environment_id = $2 AND slug = ANY($3::text[])
          ORDER BY slug`,
        [home.tenantId, home.environmentId, slugs],
      )
    ).rows.map((row) => row.id);
  const found = await read();
  if (found.length === slugs.length) return found;
  for (const slug of slugs)
    await admin.query(
      `INSERT INTO platform.environments (tenant_id, id, slug, checks_environment_id)
       VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id, slug) DO NOTHING`,
      [home.tenantId, randomUUID(), slug, home.environmentId],
    );
  return read();
}

/**
 * Runs `run` with the checking areas to stage the candidate in, holding each
 * area's release-scope lock on `admin`, the connection that already holds the
 * company environment's (so nothing else can be checking there).
 */
export async function withCheckingAreas<T>(
  admin: PoolClient,
  pool: Pool,
  home: TrustedRequestContext,
  candidate: {
    readonly appPackageRevisionId: MintedUuid;
    readonly compiledRelease: CompileSuccess;
    readonly releaseId: MintedUuid;
  },
  run: (areas: readonly CheckingArea[]) => Promise<T>,
): Promise<T> {
  if (singleVerificationLane.getStore()) return run([]);
  const locked: string[] = [];
  try {
    const areas: CheckingArea[] = [];
    const repository = new PostgresImmutableReleaseRepository(pool);
    for (const environmentId of await ensureAreas(admin, home)) {
      const identity = { ...pick(home), environmentId };
      const key = releaseScopeLockKey(identity);
      await admin.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [
        key,
      ]);
      locked.push(key);
      const context = await new AuthenticatedRequestEntryAdapter(
        async () => identity,
      ).enter({});
      areas.push({
        context,
        // Run by the area's own lane, beside the company's.
        stage: async () => {
          const staged = await repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: candidate.appPackageRevisionId,
            compiledRelease: candidate.compiledRelease,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId: areaReleaseId(candidate.releaseId, environmentId),
            tenantId: context.tenantId,
          });
          return {
            evidenceId: staged.verificationEvidenceId,
            releaseId: staged.releaseId,
          };
        },
      });
    }
    return await run(areas);
  } finally {
    for (const key of locked.reverse())
      await admin.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [
        key,
      ]);
  }
}

function pick(context: TrustedRequestContext) {
  return { principalId: context.principalId, tenantId: context.tenantId };
}
