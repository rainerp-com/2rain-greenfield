import { z } from 'zod';

/**
 * READ-SCOPE-1: what a company keeps from one of its own roles, on one record
 * type. One optional v6 key, `roleReads`, a list, emitted only when declared.
 *
 * It stands beside `staffRoles` and not inside a role: a role is saved whole,
 * so a new version would drop the choice without saying so. It is no grant and
 * changes no role version. It holds for everybody who has the role, in every
 * version of it, as soon as the release is live.
 */
export interface RoleReadDeclaration {
  readonly schemaVersion: 'v6';
  readonly roleKey: string;
  readonly entityId: string;
  /** Fields the role never sees, nor what is worked out from them. */
  readonly hiddenFieldIds?: readonly string[] | undefined;
  /** The link to a person that must name the signed-in one: own records. */
  readonly ownRelationId?: string | undefined;
  /**
   * Prices that start from a cost with a mark-up (`resolvedValues`), which the
   * role sees without the right to see the cost. The cost, the mark-up and the
   * note of where the price came from stay withheld.
   */
  readonly shownFieldIds?: readonly string[] | undefined;
}

const fieldIds = (id: z.ZodType<string>) =>
  z
    .array(id)
    .min(1)
    .max(64)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional();

export const roleReadsSchema = (id: z.ZodType<string>) =>
  z
    .array(
      z
        .strictObject({
          schemaVersion: z.literal('v6'),
          roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
          entityId: id,
          hiddenFieldIds: fieldIds(id),
          ownRelationId: id.optional(),
          shownFieldIds: fieldIds(id),
        })
        .refine(
          (one) =>
            one.hiddenFieldIds !== undefined ||
            one.ownRelationId !== undefined ||
            one.shownFieldIds !== undefined,
          'It hides a field, keeps the role to its own records, or shows a price',
        ),
    )
    .min(1)
    .max(256)
    .refine(
      (all) =>
        new Set(all.map((one) => `${one.roleKey} ${one.entityId}`)).size ===
        all.length,
      'One entry for each role and record type',
    )
    .optional();

/**
 * An older server does not know the key and would show everything: a release
 * with it asks for this query-catalog reader.
 */
export const ROLE_READS_QUERY_READER = 221;
