import { RESTRICTED_LINK_GROUP } from '@north-star/canonical-model';

/** Group a stored to-one link using only the identity from its authorized join. */
export function linkGroupKeySql(link: string, readableId: string) {
  return `CASE WHEN ${link} IS NULL THEN NULL WHEN ${readableId} IS NULL THEN '${RESTRICTED_LINK_GROUP}' ELSE ${readableId}::text END`;
}
