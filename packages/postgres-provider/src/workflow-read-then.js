import { engineCatalogue, listsTold, } from '../../canonical-model/src/engine-sources.js';
import { fieldsThere } from '../../canonical-model/src/role-reads.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { catalogueReads, mayReadRestsWhole, restsOfRead, } from './workflow-engine-reads.js';
function restsThen(design) {
    const named = (key) => new Set(design.workflows?.flatMap(({ grants }) => grants?.[key] ?? []));
    const engines = [...named('reads')];
    const catalogue = engines.length
        ? catalogueReads(engineCatalogue(design))
        : null;
    const plain = new Set((design.fields ?? []).map(({ fieldId }) => fieldId));
    return new Map([
        ...engines.flatMap((id) => {
            const rests = restsOfRead(catalogue, id);
            return rests ? [[id, { rests }]] : [];
        }),
        ...[...named('queries')].flatMap((id) => {
            const query = design.queries?.find(({ queryId }) => queryId === id);
            const type = query?.sourceEntity?.targetId;
            if (type === undefined)
                return [];
            // Its columns, what it adds up or is narrowed by, and what is worked out
            // for the type.
            const text = JSON.stringify(query);
            const fieldIds = [...fieldsThere(design, type)].filter((fieldId) => !plain.has(fieldId) || text.includes(`"${fieldId}"`));
            return [
                [id, { rests: [{ queryIds: [], fieldIds }], asItself: true }],
            ];
        }),
    ]);
}
/** A release never changes, so what is asked of its design is worked out once
 * for each process. Only that is kept, never a design. */
function keeping(most) {
    const kept = new Map();
    return (key, make) => {
        const asked = kept.get(key) ??
            make().catch((error) => {
                kept.delete(key);
                throw error;
            });
        // Asked again last: the first one goes when there are too many.
        kept.delete(key);
        kept.set(key, asked);
        if (kept.size > most)
            kept.delete(kept.keys().next().value);
        return asked;
    };
}
export function workflowReadsThen(pool, asker) {
    // As many releases as one look at the runs can name.
    const rests = keeping(500);
    const there = keeping(8);
    const designOf = async (view, releaseId, make) => {
        const context = trustedContextForRequestRuntimeView(view);
        const { rows } = await withTrustedRequestTransaction(pool, context, (client) => client.query(`SELECT revision.desired_state AS design
             FROM platform.tenant_releases AS release
             JOIN platform.app_package_revisions AS revision
               ON (revision.tenant_id, revision.revision_id) =
                  (release.tenant_id, release.app_package_revision_id)
            WHERE (release.tenant_id, release.environment_id, release.release_id) = ($1, $2, $3)`, [context.tenantId, context.environmentId, releaseId]), 'read committed');
        return rows[0]
            ? make(JSON.parse(rows[0].design.toString('utf8')))
            : null;
    };
    /** Whether they may be told all that this read rested on in that release.
     * What a query named by itself tells today was asked already. */
    return async (view, id, company, releaseId) => {
        if (!releaseId)
            return false;
        const live = view.release.releaseId;
        const at = `${view.tenantId} ${view.environmentId}`;
        const was = (await rests(`${at} ${releaseId}`, () => designOf(view, releaseId, restsThen)))?.get(id);
        const now = await there(`${at} ${live}`, () => designOf(view, live, (design) => fieldsThere(design)));
        if (!was || !now)
            return false;
        // Gone from the live design: nobody asked today's question of it.
        if (was.asItself &&
            !registeredSemanticQueryFromPinnedView(view, id))
            return false;
        for (const one of was.rests)
            if (listsTold(one).some((queryId) => !registeredSemanticQueryFromPinnedView(view, queryId)) ||
                [
                    ...one.fieldIds,
                    ...(one.nameFieldIds ?? []),
                    ...(one.names ?? []).flatMap(({ fieldIds }) => fieldIds),
                    ...(one.links ?? []).map(({ relationId }) => relationId),
                ].some((fieldId) => !now.has(fieldId)))
                return false;
        return mayReadRestsWhole(await asker(view), view, was.rests, company);
    };
}
