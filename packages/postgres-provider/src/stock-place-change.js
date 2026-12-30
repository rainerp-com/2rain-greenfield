/**
 * MOVE-IN-BOOKS-1: a link that says where a booked record sits ("Kept at") may
 * be put right after the first save, and never without its stock. Only the
 * write of a link asks this, for the link an active stock transfer reads as its
 * `location` (`stockPlaceRelations`), whoever declared the operation.
 *
 * Order (ADR-0094 point 9, and the posting kernel's own): the stock keys of the
 * item at both places, then the record's row. The keys are planned from the
 * record as it is read before its row is locked; if it changed meanwhile, the
 * keys are not all held and the person tries again.
 */
import { escapeIdentifier } from 'pg';
import { stockPlaceRelations } from '../../canonical-model/src/link-set.js';
import { holdsStockIdentities, } from './stock-serializer.js';
export const isStockPlace = (catalog, relationId) => stockPlaceRelations(catalog).has(relationId);
/** The item at the place it names now and at the new one. */
export async function stockPlaceIdentities(client, storage, catalog, write, scope) {
    if (!isStockPlace(catalog, write.relationId))
        return [];
    const operations = catalog.operations;
    const items = operations.flatMap(({ documentPosting: posting, lifecycle }) => lifecycle !== 'retired' &&
        posting?.effect === 'transfer' &&
        posting.roles?.location === write.relationId
        ? [String(posting.roles.item)]
        : []);
    const column = (relationId) => escapeIdentifier(storage.relations.find((r) => r.relationId === relationId).relationColumn
        .physicalName);
    const source = storage.relations.find((r) => r.relationId === write.relationId).sourceEntityId;
    const table = escapeIdentifier(storage.entities.find((e) => e.entityId === source).physicalTableName);
    const { rows } = await client.query([...new Set(items)]
        .map((item) => `SELECT u.${column(item)}::text AS item,u.${column(write.relationId)}::text AS place
             FROM north_star_module.${table} u
            WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id)=($1,$2,$3,$4)
              AND u.${column(item)} IS NOT NULL`)
        .join(' UNION '), [scope.tenantId, scope.environmentId, write.company, write.recordId]);
    return rows.flatMap(({ item, place }) => [place, write.target].flatMap((locationId) => locationId
        ? [
            {
                tenantId: scope.tenantId,
                environmentId: scope.environmentId,
                legalEntityId: write.company,
                itemId: item,
                locationId: locationId.toLowerCase(),
            },
        ]
        : []));
}
/** Asked under the record's lock: what rests on the old place, or null. */
export async function stockPlaceRest(client, storage, catalog, write, scope) {
    const keys = await stockPlaceIdentities(client, storage, catalog, write, scope);
    if (keys.length && !(await holdsStockIdentities(client, keys)))
        return 'moved';
    const { rows } = await client.query('SELECT north_star_internal.unit_place_rests($1,$2,$3,$4) AS rests', [write.relationId, write.company, write.recordId, write.target]);
    const rest = rows[0].rests;
    if (!rest || rest === 'ownOut')
        return rest;
    // What is refused is said by its real reason: one that is lost lies nowhere.
    const entityId = storage.relations.find(({ relationId }) => relationId === write.relationId)?.sourceEntityId;
    const { rows: lost } = await client.query('SELECT north_star_internal.unit_lost_on($1,$2)::text AS day', [entityId, write.recordId]);
    return lost[0]?.day ? { lostOn: lost[0].day } : rest;
}
