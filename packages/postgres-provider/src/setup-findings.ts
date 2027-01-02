/**
 * GATE-1: what the check of a set-up says of one saved change, or of the live
 * design, for a person who may change this application. It reads two designs
 * and writes nothing, and nothing waits for it or is refused by it.
 */
import type { Pool } from 'pg';

import {
  SETUP_WAIT_MS,
  toldChange,
  toldDesign,
  type ToldSetUp,
} from '../../canonical-model/src/config-told.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import { withinTime } from '../../runtime/src/request-deadline.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import {
  setUpChecker,
  type SetUpAnswer,
  type SetUpChecker,
} from './setup-check.js';
import { workerLogDetail } from './worker-log-detail.js';

/** The same release and policy used to decide which types may be named. */
export interface SetUpPin {
  readonly pointerId: string;
  readonly releaseId: string;
  readonly fence: number;
  readonly policyEpoch: string;
}

/** A change by its own ID: the design it was saved on, and the one it gives. With
 * none, the live design. The right stands in the statement itself: only who
 * may change the whole application gets a row, and RLS keeps to their company. */
const SAVED_SQL = `
    SELECT patch.parent_revision_id AS before, patch.resulting_revision_id AS after
      FROM platform.customization_patches AS patch
     WHERE patch.tenant_id = $1 AND patch.environment_id = $2 AND patch.patch_id = $3::uuid`;
/** STOP-1: a new version of ours, by its own ID: the design it was prepared on, and
 * the one it gives. Only who asks for a version by `versionOf` is answered so. */
const VERSION_SQL = `
    SELECT source.app_package_revision_id AS before, upgrade.candidate_revision_id AS after
      FROM platform.customization_upgrades AS upgrade
      JOIN platform.tenant_releases AS source
        ON (source.tenant_id, source.environment_id, source.release_id)
         = (upgrade.tenant_id, upgrade.environment_id, upgrade.source_release_id)
     WHERE upgrade.tenant_id = $1 AND upgrade.environment_id = $2 AND upgrade.upgrade_id = $3::uuid`;
const VERSION = 'version:';
export const versionOf = (upgradeId: string) => VERSION + upgradeId;
const revisionsSql = (asked: string) => `
  WITH asked AS (${asked}
    UNION ALL
    SELECT release.app_package_revision_id, release.app_package_revision_id
      FROM platform.active_release_pointers AS pointer
      JOIN platform.tenant_releases AS release USING (tenant_id, environment_id, release_id)
     WHERE $3::uuid IS NULL AND pointer.tenant_id = $1 AND pointer.environment_id = $2)
  SELECT before.revision_id AS before_id, before.content_hash AS before_hash,
         after.revision_id AS after_id, after.content_hash AS after_hash
    FROM asked
    JOIN platform.app_package_revisions AS before
      ON before.tenant_id = $1 AND before.revision_id = asked.before
    JOIN platform.app_package_revisions AS after
      ON after.tenant_id = $1 AND after.revision_id = asked.after
   WHERE EXISTS (SELECT FROM platform.customization_permission_roles())
     AND ($4::uuid IS NULL OR EXISTS (
       SELECT FROM platform.active_release_pointers AS active
       JOIN platform.tenant_releases AS live USING (tenant_id, environment_id, release_id)
       WHERE active.tenant_id = $1 AND active.environment_id = $2
         AND active.pointer_id = $4 AND active.release_id = $5 AND active.fence = $6
         AND live.app_package_revision_id = asked.before
         AND COALESCE((SELECT policy_version::text FROM platform.current_policy_epochs
           WHERE tenant_id = $1 AND environment_id = $2), '0') = $7))
   LIMIT 1`;

export type SetupFindings = (
  context: TrustedRequestContext,
  /** Null: the live design. */
  patchId: string | null,
  pin?: SetUpPin,
) => Promise<ToldSetUp | null>;

/** What a server asks for its findings: it keeps what was worked out. Where the
 * check or its reads break, the person reads “not checked”, and the reason goes to
 * the log of the server, for whoever looks after the application. */
export function setupFindingsOf(
  pool: Pool,
  {
    log = (line) => process.stderr.write(line),
    waitMs = SETUP_WAIT_MS,
    check,
  }: {
    readonly log?: (line: string) => void;
    readonly waitMs?: number;
    readonly check?: SetUpChecker;
  } = {},
): SetupFindings {
  const broke = (error: unknown) =>
    log(`SETUP_CHECK_FAILED ${workerLogDetail(error)}\n`);
  const checker = check ?? setUpChecker({ broke });
  return async (context, patchId, pin) => {
    try {
      if (isStaffRequest(context) && !pin?.pointerId) return null;
      if (waitMs <= 0) return { state: 'notInTime' };
      // The pointer and the policy are checked before even a cached answer.
      const found = await withinTime(waitMs, async (remaining) => ({
        said: await findingsOf(pool, context, checker, patchId, remaining, pin),
      }));
      return found === null ? { state: 'notInTime' } : found.said;
    } catch (error) {
      broke(error);
      return { state: 'notChecked' };
    }
  };
}

/** Null: no such change for this person. */
async function findingsOf(
  pool: Pool,
  context: TrustedRequestContext,
  check: SetUpChecker,
  patchId: string | null,
  remaining: () => number,
  pin?: SetUpPin,
): Promise<ToldSetUp | null> {
  const version = patchId?.startsWith(VERSION);
  const [found] = await withTrustedRequestRead(
    pool,
    context,
    async (client) =>
      (
        await client.query<{
          before_id: string;
          before_hash: string;
          after_id: string;
          after_hash: string;
        }>(revisionsSql(version ? VERSION_SQL : SAVED_SQL), [
          context.tenantId,
          context.environmentId,
          version ? patchId!.slice(VERSION.length) : patchId,
          pin?.pointerId ?? null,
          pin?.releaseId ?? null,
          pin?.fence ?? null,
          pin?.policyEpoch ?? null,
        ])
      ).rows,
  );
  if (!found) return null;
  const answer = (revisionId: string, digest: string) =>
    check(
      digest,
      () =>
        withTrustedRequestRead(pool, context, async (client) => {
          const { rows } = await client.query<{ desired_state: Buffer }>(
            `SELECT desired_state FROM platform.app_package_revisions
              WHERE tenant_id = $1 AND revision_id = $2`,
            [context.tenantId, revisionId],
          );
          if (!rows[0]) throw new Error('The design to check is not there.');
          return rows[0].desired_state;
        }),
      remaining(),
    );
  const after = answer(found.after_id, found.after_hash);
  const before =
    found.before_hash === found.after_hash
      ? after
      : answer(found.before_id, found.before_hash);
  const both = await Promise.all([before, after]);
  const why = both.map(({ is }) => is).filter((is) => is !== 'checked');
  if (why.length)
    return { state: why.includes('broke') ? 'notChecked' : 'notInTime' };
  const [was, is] = both as readonly Extract<SetUpAnswer, { is: 'checked' }>[];
  return patchId === null
    ? toldDesign(is!.design)
    : toldChange(was!.design, is!.design);
}
