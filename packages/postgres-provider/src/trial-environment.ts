/**
 * PUBLISH-CLEAN-1 slice 2: the trial place of a company's environment. Before a
 * version goes live its trials run there: same database, tenant and tables, but
 * another environment, so nobody who works in the company's sees a trial record
 * (migration 0523, docs/design-notes/PUBLISH-CLEAN.md). Nothing is served from it.
 * `admin` is the installer's login; no other may make one or look for one.
 */
import { randomUUID } from 'node:crypto';

import type { CompileSuccess } from '@north-star/compiler';
import type { MintedUuid } from '@north-star/platform-runtime';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type pg from 'pg';

import { PostgresImmutableReleaseRepository } from './release-repository.js';
import type { TrialPlace } from './release-verification-service.js';
import { withTrustedRequestTransaction } from './request-context.js';

type Admin = Pick<pg.Pool | pg.PoolClient, 'query'>;

function contextIn(
  company: TrustedRequestContext,
  environmentId: string,
): Promise<TrustedRequestContext> {
  const { principalId, tenantId } = company;
  return new AuthenticatedRequestEntryAdapter(async () => ({
    environmentId,
    principalId,
    tenantId,
  })).enter({});
}

/** The trial place as the check's own identity there; null before the first check. */
export async function existingTrialContext(
  admin: Admin,
  company: TrustedRequestContext,
): Promise<TrustedRequestContext | null> {
  const { rows } = await admin.query<{ id: string }>(
    'SELECT id FROM platform.environments WHERE (tenant_id, trial_of) = ($1, $2)',
    [company.tenantId, company.environmentId],
  );
  return rows[0] ? contextIn(company, rows[0].id) : null;
}

/**
 * The trial place, made where there is none, with the rights the identity of
 * `company` has in the company's environment now and no other, and this version
 * staged in it. The caller holds the release scope lock of the company's.
 */
export async function trialPlaceFor(
  admin: Admin,
  pool: pg.Pool,
  company: TrustedRequestContext,
  compiledRelease: CompileSuccess,
  /** The package revision is kept by tenant: both candidates rest on one. */
  appPackageRevisionId: MintedUuid,
): Promise<TrialPlace> {
  const made = await admin.query<{ id: string }>(
    'SELECT platform.trial_environment($1, $2, $3) AS id',
    [company.tenantId, company.environmentId, company.principalId],
  );
  const context = await contextIn(company, made.rows[0]!.id);
  const staged = await withTrustedRequestTransaction(pool, context, (client) =>
    client.query<{ release_id: MintedUuid; evidence_id: MintedUuid }>(
      `SELECT release_id, verification_evidence_id AS evidence_id
         FROM platform.tenant_releases
        WHERE (tenant_id, environment_id, content_hash) = ($1, $2, $3)
        ORDER BY created_at LIMIT 1`,
      [context.tenantId, context.environmentId, compiledRelease.releaseRoot],
    ),
  );
  const row = staged.rows[0];
  if (row)
    return { context, evidenceId: row.evidence_id, releaseId: row.release_id };
  const releaseId = randomUUID() as MintedUuid;
  const { verificationEvidenceId } =
    await new PostgresImmutableReleaseRepository(
      pool,
    ).stageTenantReleaseCandidate(
      context,
      {
        appPackageRevisionId,
        compiledRelease,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId,
        tenantId: context.tenantId,
      },
      true,
    );
  return { context, evidenceId: verificationEvidenceId, releaseId };
}
