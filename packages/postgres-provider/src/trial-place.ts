/**
 * PUBLISH-CLEAN-1 (docs/design-notes/PUBLISH-CLEAN.md): where a version is tried
 * before it goes live. An environment of the same tenant beside the company's:
 * the same tables, so the storage that was prepared for the version is what is
 * tried, and row security between the two, so nobody who works sees a trial
 * record. Nothing is ever live in it.
 */
import { randomUUID } from 'node:crypto';

import type { MintedUuid } from '@north-star/platform-runtime';
import type pg from 'pg';

import { AuthenticatedRequestEntryAdapter } from '../../runtime/src/request-context.js';
import type {
  ParsedRelease,
  PersistedReleaseIdentity,
} from './composed-application-runtime.js';
import { PostgresImmutableReleaseRepository } from './release-repository.js';
import type { TrialPlace } from './release-verification-service.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * The trial place of `context`'s environment with `release` staged in it. The
 * identity the check runs as holds there what it holds here, no more.
 */
export async function trialPlace(
  pool: pg.Pool,
  installer: pg.Pool,
  context: TrustedRequestContext,
  identity: PersistedReleaseIdentity,
  release: ParsedRelease,
): Promise<TrialPlace> {
  const { tenantId, environmentId, principalId } = context;
  const client = await installer.connect();
  let place: string;
  try {
    const { rows } = await client.query<{ place: string }>(
      'SELECT platform.trial_environment($1, $2, $3) AS place',
      [tenantId, environmentId, principalId],
    );
    place = rows[0]!.place;
  } finally {
    client.release();
  }
  const there = await new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId,
    environmentId: place,
    principalId,
  })).enter({});
  const { rows } = await withTrustedRequestTransaction(pool, there, (own) =>
    own.query<{ release_id: MintedUuid; evidence_id: MintedUuid }>(
      `SELECT release_id, verification_evidence_id AS evidence_id
         FROM platform.tenant_releases
        WHERE tenant_id = $1 AND environment_id = $2 AND content_hash = $3
        ORDER BY created_at LIMIT 1`,
      [tenantId, place, release.compiled.releaseRoot],
    ),
  );
  if (rows[0])
    return {
      context: there,
      releaseId: rows[0].release_id,
      evidenceId: rows[0].evidence_id,
    };
  const staged = await new PostgresImmutableReleaseRepository(
    pool,
  ).stageTenantReleaseCandidate(there, {
    appPackageRevisionId: identity.revisionId,
    compiledRelease: release.compiled,
    createdBy: principalId,
    environmentId: place,
    releaseId: randomUUID() as MintedUuid,
    tenantId,
  });
  return {
    context: there,
    releaseId: staged.releaseId,
    evidenceId: staged.verificationEvidenceId,
  };
}
