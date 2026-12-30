import { z } from 'zod';
const fieldIds = (id) => z
    .array(id)
    .min(1)
    .max(64)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional();
export const roleReadsSchema = (id) => z
    .array(z
    .strictObject({
    schemaVersion: z.literal('v6'),
    roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
    entityId: id,
    hiddenFieldIds: fieldIds(id),
    ownRelationId: id.optional(),
    shownFieldIds: fieldIds(id),
})
    .refine((one) => one.hiddenFieldIds !== undefined ||
    one.ownRelationId !== undefined ||
    one.shownFieldIds !== undefined, 'It hides a field, keeps the role to its own records, or shows a price'))
    .min(1)
    .max(256)
    .refine((all) => new Set(all.map((one) => `${one.roleKey} ${one.entityId}`)).size ===
    all.length, 'One entry for each role and record type')
    .optional();
/**
 * An older server does not know the key and would show everything: a release
 * with it asks for this query-catalog reader.
 */
export const ROLE_READS_QUERY_READER = 223;
