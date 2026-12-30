import { PROJECTION_FAMILY_IDS, } from '@north-star/compiler';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';
/** What a release holds of one kind, by content hash: it never changes. */
const payloads = new Map();
export async function storageOf(pool, view) {
    const plan = await payloadOf(pool, view, PROJECTION_FAMILY_IDS.storageTarget);
    if (!plan)
        throw new Error('The release has no single storage plan');
    return plan;
}
/** One payload that a request does not carry; null: the release has none. */
export function payloadOf(pool, view, familyId) {
    const key = `${view.release.contentHash} ${familyId}`;
    const known = payloads.get(key);
    if (known)
        return known;
    const load = withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
        const found = await client.query(`SELECT convert_from(blob.canonical_bytes,'UTF8') AS body
           FROM platform.tenant_release_projection_links p
           JOIN platform.tenant_release_chunk_links l USING (tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.read_tenant_release_artifacts($1) blob
             ON blob.content_hash=l.chunk_hash AND blob.artifact_kind='projectionChunk'
          WHERE (p.tenant_id,p.environment_id,p.release_id,p.projection_family_id)=($2,$3,$1,$4)`, [view.release.releaseId, view.tenantId, view.environmentId, familyId]);
        if (found.rows.length > 1)
            throw new Error('The release has more than one ' + familyId);
        return found.rows[0] ? JSON.parse(found.rows[0].body) : null;
    });
    if (payloads.size >= 16)
        payloads.delete(payloads.keys().next().value);
    payloads.set(key, load);
    load.catch(() => payloads.delete(key));
    return load;
}
