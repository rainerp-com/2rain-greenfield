import { CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

/**
 * BOM-5 ITEM-FLOW: "Lines count toward stock planning" (`declareItemFlow`,
 * `docs/design-notes/BOM-PLANNING.md` §5, amendments 13 and 14). One generic
 * member for any company-owned record type with a lines table: a work
 * order's parts, a repair order's parts, a job's materials (demand), or the
 * lines of an inbound transfer (supply). The open remainder of each line --
 * its quantity less what it records as done, never below zero -- counts for
 * its item, in its record's company, while the record is in one of the
 * declared states. Apply adds it to Stock by item and the Buying worklist:
 * demand into Committed, supply into On order, and Projected becomes usable
 * plus On order less Committed. A business that declares no flow sees both
 * Lists exactly as before.
 *
 * Slice scope (one line each in the packet record): the lines carry the
 * flow (a header-level flow, the planner's dates and drafts and the `make`
 * link wait for BOM-6b and BOM-7b, which read them). Demand can use
 * confirmed issues less full returns from the same lines.
 */
const id = CanonicalIdSchema;

export const DeclareItemFlowSchema = z.strictObject({
  kind: z.literal('declareItemFlow'),
  schemaVersion: z.literal('v6'),
  /** The flow's name in the business's own words: "Work orders", "Jobs". */
  label: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/[\p{L}\p{N}]/u, 'a label needs at least one letter or digit'),
  direction: z.enum(['demand', 'supply']),
  /** A tenant, company-owned record type (not itself a line table). */
  recordType: id,
  /** Its line table's parent relation (parentScopedChild of recordType). */
  lines: id,
  /** Line link to an Item. */
  item: id,
  /** Line number field: the quantity, in the item's base unit. */
  quantity: id,
  /** Check a required unit on each line against the linked item's base unit on save. */
  baseUnitField: id.optional(),
  /** What is already done, subtracted per line and never below zero. */
  settled: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('none') }),
    z.strictObject({ kind: z.literal('field'), field: id }),
    z.strictObject({ kind: z.literal('lineStock') }),
  ]),
  /** The record's states in which its lines count (not its first, not a final one). */
  states: z.array(id).min(1).max(8),
});
export type DeclareItemFlow = z.infer<typeof DeclareItemFlowSchema>;
