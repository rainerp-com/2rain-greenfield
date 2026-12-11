import { CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

/**
 * BOM-3a: "Lines can contain another list" (`declareStructure`,
 * `docs/design-notes/BOM-PLANNING.md` §4.1). One generic member for any
 * company-owned record type with a lines table whose lines may link to
 * another record of the same type: a parts list, a recipe, a kit, a job
 * template. The platform keeps the type acyclic on every write and opens it
 * to any depth (≤ 8) with quantities multiplied.
 *
 * The shape is the design's whole shape, so later packets add no key.
 * BOM-3a builds the structure; the roll-up (`rollUp`) is BOM-3b and apply
 * refuses it in a sentence until then. Nothing is minted: the member names an
 * existing optional link on the lines to the same record type (the owner
 * adds it with "Add a link"), so it records no IDs.
 */
const id = CanonicalIdSchema;

export const DeclareStructureSchema = z.strictObject({
  kind: z.literal('declareStructure'),
  schemaVersion: z.literal('v6'),
  /** S: a company-owned record type you built ("Parts list"). */
  recordType: id,
  /** Its lines table's parent relation. */
  lines: id,
  /** An optional link on those lines to the same record type ("Sub-list"). */
  child: id,
  /** A number field on the lines: how many per one of this list. */
  quantity: id,
  /** A number field on the record: how many one list makes (absent = 1). */
  batch: id.optional(),
  /** A link on the lines to an Item (a leaf part). */
  item: id.optional(),
  /** A link on the record to the Item this list makes (planning). */
  makes: id.optional(),
  /** A yes/no field on the record: "Default list for this item". */
  isDefault: id.optional(),
  /** A yes/no field on the lines: "Build inside" (absent = always opened). */
  explode: id.optional(),
  /** Rolled-up numbers, such as cost (BOM-3b). */
  rollUp: z
    .array(
      z.strictObject({
        label: z.string().min(1).max(60),
        leaf: z.union([
          z.strictObject({ lineField: id }),
          z.strictObject({ itemField: id }),
        ]),
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/u)
          .optional(),
      }),
    )
    .max(4)
    .default([]),
});
export type DeclareStructure = z.infer<typeof DeclareStructureSchema>;

/** What the drafter reads (design §8). */
export const STRUCTURE_DRAFTER_GUIDANCE =
  'A parts list, recipe, kit or job template is a record type with a lines table. When a line can itself be another list of the same type, add an optional link on the lines to that same record type (addLink), then declareStructure: recordType, lines (the lines parent relation), child (that link), quantity (a number field on the lines), and optionally batch (a number field on the record: how many one list makes), item (a line link to Item), makes (a record link to Item), isDefault (a yes/no on the record) and explode (a yes/no on the lines). Leave rollUp out.';
