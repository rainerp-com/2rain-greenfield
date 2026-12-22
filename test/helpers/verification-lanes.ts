import assert from 'node:assert/strict';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import {
  preparationTimesListener,
  type PreparationTimes,
} from '../../packages/postgres-provider/src/preparation-clock.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import {
  projectionBinding,
  readVerifiedServing,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { singleVerificationLane } from '../../packages/postgres-provider/src/verification-lanes.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { ownerSession } from './staff-preview-client.js';

/** A change document that archives its record. */
const ARCHIVED = `'[{"fieldId": "archiveStatus", "newState": {"state": "VALUE", "value": true}}]'::jsonb`;

export interface Prepared {
  readonly status: string;
  readonly times: PreparationTimes;
  /** The codes the worker logged for a design whose check found a fault. */
  readonly codes: readonly string[];
}

/**
 * PREPARE-LANES-1: designs sent for review and prepared by the staff
 * worker's own step, in one lane or in three, and what each environment
 * holds afterwards. A design here is a role: it adds no storage, so several
 * can wait for review on one live release, and its check is the whole plan.
 */
export async function lanesJourney(f: BrowserStaffFixture, signedIn?: string) {
  const { pool, realm, review } = f;
  assert.ok(review);
  const { tenantId, environmentId } = realm;
  const handle = signedIn ?? (await ownerSession(f));
  const owner = await staffRequestEntry(review.runtime, () => ({
    tenantId,
    environmentId,
    digest: digest(handle),
    foreground: false,
  })).enter({});
  const live = await readVerifiedServing(review.runtime, owner);
  assert.ok(live);
  const base = {
    pointerId: live.pointerId,
    releaseId: live.releaseId,
    fence: live.fence,
  };
  return {
    /** Drafts a role and sends it for review. */
    async send(key: string) {
      const drafted = await review.drafting.draftStaffPreview(
        {
          kind: 'saveStaffRole',
          role: {
            roleKey: key,
            label: key.replace(/-/gu, ' '),
            applicationPermissions: [
              'northstar.app:permission.inventory_transaction_read',
            ],
          },
        },
        owner,
        base,
      );
      assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
      const { patchId, releaseId } = drafted as {
        patchId: string;
        releaseId: string;
      };
      await review.drafting.requestStaffReview(patchId, owner, base);
      return { patchId, releaseId };
    },
    /** One pass of the worker's request step. */
    async prepare(lanes: 1 | 3): Promise<Prepared> {
      let times: PreparationTimes | undefined;
      const codes: string[] = [];
      const log = console.error;
      console.error = (...parts: unknown[]) => {
        // A check that found a fault is logged by its own code.
        if (parts[0] === 'STAFF_REVIEW_NOT_REPRODUCIBLE')
          codes.push(String((parts[1] as { code?: unknown }).code));
        log(...parts);
      };
      const run = () =>
        preparationTimesListener.run(
          (heard) => void (times = heard),
          () => review.prepareRequested(),
        );
      try {
        const outcomes =
          lanes === 1
            ? await singleVerificationLane.run(true, run)
            : await run();
        assert.equal(outcomes.length, 1, JSON.stringify(outcomes));
        assert.ok(times);
        console.log(`lanes ${String(lanes)} ${JSON.stringify(times)}`);
        return { status: outcomes[0]!.status, times, codes };
      } finally {
        console.error = log;
      }
    },
    async evidence(releaseId: string) {
      const { rows } = await pool.query<{
        provider_run_id: string;
        result_count: number;
        scenarios: string[];
      }>(
        `SELECT e.provider_run_id, e.result_count,
                ARRAY(SELECT r.scenario_id || ' ' || r.scenario_fingerprint || ' ' || (r.negative_probe_digest IS NULL)
                        FROM platform.release_verification_results r
                       WHERE r.verification_evidence_id = e.verification_evidence_id
                       ORDER BY 1) AS scenarios
           FROM platform.release_verification_evidence e
           JOIN platform.tenant_releases t USING (verification_evidence_id)
          WHERE t.release_id = $1`,
        [releaseId],
      );
      return rows[0] ?? null;
    },
    preparations: async (patchId: string) =>
      (
        await pool.query(
          `SELECT 1 FROM platform.release_activation_preparations WHERE staff_review_patch_id = $1`,
          [patchId],
        )
      ).rowCount,
    /** The checking areas, in lane order. */
    areas: async () =>
      (
        await pool.query<{ id: string }>(
          `SELECT id FROM platform.environments
            WHERE checks_environment_id = $1 ORDER BY slug`,
          [environmentId],
        )
      ).rows.map((row) => row.id),
    now: async () =>
      (await pool.query<{ at: string }>('SELECT clock_timestamp()::text AS at'))
        .rows[0]!.at,
    /**
     * Records an audited create wrote since `from`, by environment: how many,
     * and how many of them are not archived now.
     */
    async written(from: string) {
      const { rows } = await pool.query<{
        environment_id: string;
        created: number;
        live: number;
      }>(
        `WITH last AS (
           SELECT DISTINCT ON (d.environment_id, d.record_type, d.record_id)
                  d.environment_id, d.changes @> ${ARCHIVED} AS archived
             FROM platform.trust_business_change_documents d
             JOIN (SELECT DISTINCT environment_id, record_type, record_id
                     FROM platform.trust_business_change_documents
                    WHERE revision = 1 AND recorded_at >= $1::timestamptz) c
               USING (environment_id, record_type, record_id)
            ORDER BY d.environment_id, d.record_type, d.record_id,
                     d.revision DESC, d.recorded_at DESC)
         SELECT environment_id, count(*)::int AS created,
                count(*) FILTER (WHERE NOT archived)::int AS live
           FROM last GROUP BY 1`,
        [from],
      );
      return new Map(
        rows.map((row) => [
          row.environment_id,
          { created: row.created, live: row.live },
        ]),
      );
    },
  };
}

let storage: StorageTargetPayloadV1 | undefined;

/** The table and column a field or link of the built-in release is stored in. */
export function moduleColumn(entityId: string, memberId: string) {
  storage ??= projectionBinding(
    parseCompiledApplication(
      readCompiledRelease('apps/web/release/app.compiled'),
    ).application.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  ).payload as unknown as StorageTargetPayloadV1;
  const entity = storage.entities.find((e) => e.entityId === entityId);
  const column =
    entity?.columns.find((c) => c.canonicalFieldId === memberId)
      ?.physicalName ??
    storage.relations.find((r) => r.relationId === memberId)?.relationColumn
      .physicalName;
  assert.ok(entity && column, `${memberId} has no column`);
  return { table: entity.physicalTableName, column };
}
