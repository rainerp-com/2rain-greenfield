import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import type { Pool, PoolClient } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  mayJoinRecordWrite,
  withRecordRead,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';

/** What a release holds of one kind, by content hash: it never changes. */
const payloads = new Map<string, Promise<unknown>>();

export async function storageOf(
  pool: Pool,
  view: RequestRuntimeView,
): Promise<StorageTargetPayloadV1> {
  const plan = await payloadOf(pool, view, PROJECTION_FAMILY_IDS.storageTarget);
  if (!plan) throw new Error('The release has no single storage plan');
  return plan as StorageTargetPayloadV1;
}

/**
 * One payload that a request does not carry; null: the release has none.
 *
 * PROGRAMS-APPS-SIGNED-1: asked inside a press it is read in the press's own
 * transaction, which holds the signed-in person's session: another one would wait
 * for the press itself (STAFF_SESSION_HELD). Such a read is kept once it is there,
 * and not before: nobody else waits for a transaction that is not theirs.
 */
export function payloadOf(
  pool: Pool,
  view: RequestRuntimeView,
  familyId: string,
): Promise<unknown> {
  const key = `${view.release.contentHash} ${familyId}`;
  const known = payloads.get(key);
  if (known) return known;
  const context = trustedContextForRequestRuntimeView(view);
  const joins = mayJoinRecordWrite(pool, context);
  const load = (joins ? withRecordRead : withTrustedRequestRead)(
    pool,
    context,
    async (client: PoolClient) => {
      const found = await client.query<{ body: string }>(
        `SELECT convert_from(blob.canonical_bytes,'UTF8') AS body
           FROM platform.tenant_release_projection_links p
           JOIN platform.tenant_release_chunk_links l USING (tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.read_tenant_release_artifacts($1) blob
             ON blob.content_hash=l.chunk_hash AND blob.artifact_kind='projectionChunk'
          WHERE (p.tenant_id,p.environment_id,p.release_id,p.projection_family_id)=($2,$3,$1,$4)`,
        [view.release.releaseId, view.tenantId, view.environmentId, familyId],
      );
      if (found.rows.length > 1)
        throw new Error('The release has more than one ' + familyId);
      return found.rows[0] ? (JSON.parse(found.rows[0].body) as unknown) : null;
    },
  );
  const keep = () => {
    if (payloads.size >= 16) payloads.delete(payloads.keys().next().value!);
    payloads.set(key, load);
  };
  if (joins) load.then(keep, () => undefined);
  else {
    keep();
    load.catch(() => payloads.delete(key));
  }
  return load;
}
