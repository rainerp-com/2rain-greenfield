import { z } from 'zod';
import { RESTRICTED_LINK_GROUP } from '@north-star/canonical-model';
/** Group a stored to-one link using only the identity from its authorized join. */
export function linkGroupKeySql(link, readableId) {
    return `CASE WHEN ${link} IS NULL THEN NULL WHEN ${readableId} IS NULL THEN '${RESTRICTED_LINK_GROUP}' ELSE ${readableId}::text END`;
}
/** A Map can narrow its bounded candidate probe by a group before pagination. */
export function linkGroupRoutePredicate(route, link, readable, bind) {
    if (route === '')
        return `${link} IS NULL`;
    if (route === RESTRICTED_LINK_GROUP)
        return readable
            ? `${link} IS NOT NULL AND NOT ${readable(link)}`
            : `${link} IS NOT NULL`;
    if (!readable || !z.uuid().safeParse(route).success)
        return 'FALSE';
    const id = bind(route) + '::uuid';
    return `${link} = ${id} AND ${readable(id)}`;
}
