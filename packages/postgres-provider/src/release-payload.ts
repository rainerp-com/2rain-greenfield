import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import type { Pool } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withRecordRead } from './record-writer-transaction.js';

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

/** One payload that a request does not carry; null: the release has none. */
export function payloadOf(
  pool: Pool,
  view: RequestRuntimeView,
  familyId: string,
): Promise<unknown> {
  const key = `${view.release.contentHash} ${familyId}`;
  const known = payloads.get(key);
  if (known) return known;
  // PROGRAMS-SIGNED-1: also asked inside a press, where the press's own connection
  // holds the sign-in of the person: a second one would wait for it.
  const load = withRecordRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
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
  if (payloads.size >= 16) payloads.delete(payloads.keys().next().value!);
  payloads.set(key, load);
  load.catch(() => payloads.delete(key));
  return load;
}
