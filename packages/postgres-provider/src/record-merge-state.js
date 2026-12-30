import { AsyncLocalStorage } from 'node:async_hooks';
/**
 * MERGE-RECORDS-1 (docs/design-notes/MERGE-RECORDS.md): "merged into" is a
 * change of the duplicate's own archive, kept in the immutable change document
 * that archive writes. A record is merged while it is archived at the very
 * revision such a document names: restoring it takes the merge back.
 */
export const MERGED_INTO = 'mergedInto';
/** The stock posting of the same transaction, when stock moved with it. */
export const MERGED_STOCK = 'mergedStock';
/** On a posting that carried returned goods on from a part merged away: the
 * return it followed. Its document names the part at its archived revision. */
export const MERGED_CARRY = 'mergedCarry';
const active = new AsyncLocalStorage();
export const runMerge = (merge, run) => active.run(merge, run);
export function activeMerge(entityId, recordId) {
    const merge = active.getStore();
    return merge?.entityId === entityId &&
        merge.recordId.toLowerCase() === recordId.toLowerCase()
        ? merge
        : undefined;
}
/**
 * Every archive of this type that named a target, as the runtime login (the
 * module role cannot read the trust tables). `mergedInto` is the literal the
 * partial index of migration 0257 is built on.
 */
export async function readMergeDocuments(client, entityId, recordId = null) {
    const { rows } = await client.query(`SELECT d.record_id AS source, d.revision::text AS revision,
            merged.target, merged.stock AS "stockTransactionId",
            d.execution_principal_id::text AS by, d.recorded_at::text AS at
       FROM platform.trust_business_change_documents d
       CROSS JOIN LATERAL (
         SELECT max(c#>>'{newState,value}') FILTER (WHERE c->>'fieldId'='mergedInto') AS target,
                max(c#>>'{newState,value}') FILTER (WHERE c->>'fieldId'='mergedStock') AS stock
           FROM jsonb_array_elements(d.changes) c) merged
      WHERE d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb
        AND d.record_type=$1 AND ($2::text IS NULL OR d.record_id=$2)`, [entityId, recordId]);
    return rows;
}
/** The same documents for some records of any type, as the runtime login. */
export async function readMergedRecords(client, recordIds) {
    const { rows } = await client.query(`SELECT d.record_type AS "recordType", d.record_id AS source,
            d.revision::text AS revision, '' AS target,
            NULL AS "stockTransactionId", '' AS by, '' AS at
       FROM platform.trust_business_change_documents d
      WHERE d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb
        AND d.record_id=ANY($1::text[])`, [recordIds]);
    return rows;
}
const quoted = (name) => `"${name.replace(/"/gu, '""')}"`;
/** The documents whose record is still archived at that revision, module role. */
export async function standingMerges(client, entity, documents) {
    if (!documents.length)
        return [];
    const { rows } = await client.query(`SELECT r.${quoted(entity.recordIdentity.column)}::text AS source,
            r.${quoted(entity.optimisticRevision.column)}::text AS revision
       FROM north_star_module.${quoted(entity.physicalTableName)} r
      WHERE r.${quoted(entity.recordIdentity.column)}=ANY($1::uuid[])
        AND r.${quoted(entity.archive.archivedAtColumn)} IS NOT NULL`, [[...new Set(documents.map((d) => d.source))]]);
    const standing = new Map(rows.map((r) => [r.source, r.revision]));
    return documents.filter((d) => standing.get(d.source) === d.revision);
}
/** Where each merged record leads, following A into B into C. */
export function finalTargets(merges) {
    const next = new Map(merges.map((m) => [m.source, m.target]));
    return new Map([...next.keys()].map((source) => {
        const seen = new Set([source]);
        let target = next.get(source);
        while (next.has(target) && !seen.has(target)) {
            seen.add(target);
            target = next.get(target);
        }
        return [source, target];
    }));
}
/** Where each of `ids` that is merged away leads. Called as the runtime login,
 * which alone reads the archive documents; `asModule` reads the records. */
export async function mergedInto(client, storage, entityId, ids, asModule) {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity || !(await readMergedRecords(client, ids)).length)
        return new Map();
    const documents = await readMergeDocuments(client, entityId);
    const targets = finalTargets(await asModule(() => standingMerges(client, entity, documents)));
    return new Map([...targets].filter(([source]) => ids.includes(source)));
}
/** Did goods that came back under this record go on to the one it was merged
 * into? Read as the runtime login; the record is archived at `revision`. */
export async function carriedOn(client, entityId, recordId, revision) {
    const { rowCount } = await client.query(`SELECT 1 FROM platform.trust_business_change_documents d
      WHERE (d.record_type,d.record_id,d.revision)=($1,$2,$3)
        AND d.changes @> $4::jsonb LIMIT 1`, [entityId, recordId, revision, JSON.stringify([{ fieldId: MERGED_CARRY }])]);
    return !!rowCount;
}
