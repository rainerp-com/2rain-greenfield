import {
  costReads,
  ownCostSources,
} from '../../compiler/src/document-stock-dependencies.js';
import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
  CanonicalIdSchema,
  CanonicalModelError,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { oncePerRelease } from './release-authored.js';

/**
 * PARTS-FROM-STOCK slice 1: "Lines take stock" (`declareLineStock`,
 * `docs/design-notes/PARTS-FROM-STOCK.md` §4.1). One generic member for any
 * company-owned record type with a lines table: a repair order, a
 * fabrication job, a handyman call. It names the line's Item link, its
 * quantity field and where stock comes from; it mints a slip and a return
 * beside the record on the existing `documentStock/v3` binding, which only
 * the draft step can fill, and a person confirms every slip (kernel rule,
 * X9 A7).
 *
 * The shape is the design's whole shape (door D1), so later slices add no
 * key. The button uses either quantity alone or moving average cost.
 *
 * The member names no slip, operation, permission or rule ID: those are
 * derived from the line table and recorded once, before the change is saved
 * (`ids`, door D5), as `bindRatePlan` does.
 */
const id = CanonicalIdSchema;

/** Use the compiler's operand and scope checks before offering valuation.
 * The posting review still checks the operator's live read grants. */
export function hasStockCostInputs(authored: unknown): boolean {
  return costInputs(authored).asked;
}

/** COST-HOME-1: whether goods can also be TAKEN at cost: something in the
 * release must bring them in at one first. An arrival is itself that. */
export function takesAtCost(authored: unknown): boolean {
  const { asked, sourced } = costInputs(authored);
  return asked && sourced;
}

const costInputs = (authored: unknown) =>
  oncePerRelease(authored, 'stockCostInputs', () => costInputsOf(authored));

function costInputsOf(authored: unknown): {
  readonly asked: boolean;
  readonly sourced: boolean;
} {
  let revision: VersionedNormalizedApplicationPackage;
  try {
    revision = normalizeApplicationPackage(
      authored,
    ) as VersionedNormalizedApplicationPackage;
  } catch (error) {
    // A partial change set can still have unresolved dependencies. Do not
    // offer valuation until a complete cost model can be checked.
    if (error instanceof CanonicalModelError)
      return { asked: false, sourced: false };
    throw error;
  }
  const reads = costReads(revision);
  const asked =
    reads.length > 0 &&
    reads.every(
      (r) =>
        r.queryId &&
        r.permissionId &&
        revision.permissions.some(
          (p) =>
            p.permissionId === r.permissionId &&
            p.lifecycle === 'active' &&
            p.action === 'read' &&
            p.resource.targetId === r.entityId,
        ),
    );
  return { asked, sourced: ownCostSources(revision)?.length !== 0 };
}

export const RecordedLineStockIdsSchema = z.strictObject({
  /** `<line table local without custom_>_stock`, plus `_<n>` for a later block on the same line table. */
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),
  slipEntityId: id,
  slipLineEntityId: id,
  returnEntityId: id,
  issueOperationId: id,
  returnOperationId: id,
  takeOperationId: id,
  /** Minted in slice 1 so the return has its own writer; it drafts from slice 2. */
  putBackOperationId: id,
  discardOperationIds: z.array(id).length(2),
  issuePermissionId: id,
  returnPermissionId: id,
  draftPermissionId: id,
  /** The reopen guard (used when the record has a lifecycle) and the line-edit rule. */
  guardRuleIds: z.array(id).min(1),
});
export type RecordedLineStockIds = z.infer<typeof RecordedLineStockIdsSchema>;

export const DeclareLineStockSchema = z
  .strictObject({
    kind: z.literal('declareLineStock'),
    schemaVersion: z.literal('v6'),
    /** A tenant, company-owned record type (not itself a line table). */
    recordType: id,
    /** Its line table's parent relation (parentScopedChild of recordType). */
    lines: id,
    /** What the lines hold, in the business's own word. Default: the line table's label. */
    noun: z.string().min(1).max(40).optional(),
    /** Line link to an Item. Lines without an item move nothing. */
    item: id,
    /** Line number field: the quantity, in the item's base unit. */
    quantity: id,
    /** Maximum to prepare from each individual line on one slip. */
    limitPerSlip: id.optional(),
    /** Optional line field naming the unit; a unit that is not the item's base unit refuses. */
    unit: id.optional(),
    /** INVENTORY-FOR-CUSTOM-APPS-1: the clerk enters quantity and unit here;
     * quantity and unit above become the stock figures the conversion writes. */
    enteredUnits: z.strictObject({ quantity: id, unit: id }).optional(),
    /** Where stock comes from: a link to a Location on the line or on the record. */
    location: z.discriminatedUnion('on', [
      z.strictObject({ on: z.literal('line'), link: id }),
      z.strictObject({ on: z.literal('header'), link: id }),
    ]),
    /** When stock leaves. Each business chooses. */
    take: z.discriminatedUnion('when', [
      z.strictObject({ when: z.literal('move'), moves: z.array(id).min(1) }),
      z.strictObject({ when: z.literal('line') }),
      z.strictObject({
        when: z.literal('button'),
        /**
         * APPROVAL-COMPOSES-1: the record's lifecycle states in which the
         * button prepares a slip (state IDs). While a slip waits, no move may
         * take the record out of them. With an approval on the move into one
         * of them, an unapproved record cannot take stock.
         */
        inStates: z.array(id).min(1).max(12).optional(),
      }),
    ]),
    /**
     * CUSTOM-RESERVATION-SOURCE-1: hold stock for the open lines. Each business
     * chooses the moves that hold (`on`) and release (`releaseOn`); a move back
     * to the start always releases, and preparing a slip relieves the hold.
     */
    hold: z
      .strictObject({
        on: z.array(id).min(1).max(64),
        releaseOn: z.array(id).max(64).optional(),
      })
      .optional(),
    /**
     * APPROVAL-COMPOSES-1 (review fix): when the record's lifecycle has an
     * approval, Take, Put back and the hold run only after it by default. The
     * owner names here, explicitly, the take steps (`take`, state IDs) and the
     * hold moves (`hold`, move IDs) that may run before the approval; each
     * must be one that really can, and the preview says so in plain words.
     */
    beforeApproval: z
      .strictObject({
        take: z.array(id).max(12).optional(),
        hold: z.array(id).max(64).optional(),
      })
      .optional(),
    /** Show full return preparation and history on the issue slip. */
    returnPanel: z.literal(true).optional(),
    /**
     * RETURN-PART-2: a person says how many of each line come back, whether they
     * are sent again, and may name a place whose stock is not offered. Without
     * it a slip comes back whole. On lines that already take stock, the same
     * member with every recorded choice repeated adds it; nothing else does.
     */
    partReturns: z.literal(true).optional(),
    /**
     * PART-FOR-JOB-1: what these lines are short of can be ordered for them on
     * a record type whose lines count as On order (`recordType`). Its lines
     * gain an optional link to these lines, and with `expected` its record a
     * date; what a confirmed receipt brings in for a line is held for it. On
     * lines that already take stock, the same member with every recorded
     * choice repeated adds it; nothing else does.
     */
    orderedOn: z
      .strictObject({ recordType: id, expected: z.literal(true).optional() })
      .optional(),
    /**
     * DROP-SHIP-1: the supplier can deliver what is ordered for these lines
     * straight to the customer. The lines gain a yes/no, the order a "Deliver
     * to" filled from `address`, a text field of the record. Only on lines
     * that can be ordered for already, every recorded choice repeated.
     */
    direct: z.strictObject({ address: id }).optional(),
    /** Moves that need every line settled first (slice 2). */
    settledOn: z.array(id).optional(),
    /** Moves that need everything back first (slice 4). */
    putBackOn: z.array(id).default([]),
    /** withCost = movingAverage (slice 3); quantityOnly = no money. */
    costing: z.enum(['withCost', 'quantityOnly']),
    /** COST-OBJECT-SOURCES-1: record each take's cost of sales against the
     * record it is taken for (`record`). Needs withCost and the record type
     * marked as a cost object. */
    costObjectLink: z.literal('record').optional(),
    /** Recorded once before the change is saved; never authored. */
    ids: RecordedLineStockIdsSchema.optional(),
  })
  .refine((member) => !member.enteredUnits || member.unit !== undefined, {
    message: 'Entered units need the unit field the conversion writes.',
  });
export type DeclareLineStock = z.infer<typeof DeclareLineStockSchema>;

/** The IDs are the server's, assigned when the change is saved (design §7.1). */
export const LINE_STOCK_IDS_ASSIGNED =
  'Stock IDs are assigned when the change is saved.';

/** The capability the Take and Put back draft operations run on (§5.1). */
export { LINE_STOCK_DRAFT_CAPABILITY } from '@north-star/canonical-model';

function parts(entityId: string) {
  const [namespace = '', rest = ''] = entityId.split(':');
  const local = rest.split('.').slice(1).join('.');
  return { namespace, local };
}

/**
 * The stem: the line table's local without `custom_`, then `_stock`. A line
 * table's local already carries its record type's, so two line tables of
 * one record type never share a stem (A8). Kept short enough that every
 * derived local stays inside a Customize slug (40 characters).
 */
export function lineStockStem(lineEntityId: string): string {
  const base = parts(lineEntityId)
    .local.replace(/^custom_/u, '')
    .slice(0, 26)
    .replace(/_+$/u, '');
  return `${base}_stock`;
}

/** The IDs a block derives from its stem. */
export function deriveLineStockIds(
  lineEntityId: string,
  stem: string = lineStockStem(lineEntityId),
): RecordedLineStockIds {
  const { namespace } = parts(lineEntityId);
  const ns = (kind: string, suffix: string) =>
    `${namespace}:${kind}.custom_${stem}_${suffix}`;
  return RecordedLineStockIdsSchema.parse({
    stem,
    slipEntityId: ns('entity', 'slip'),
    slipLineEntityId: ns('entity', 'slip_lines'),
    returnEntityId: ns('entity', 'return'),
    issueOperationId: ns('operation', 'slip_take'),
    returnOperationId: ns('operation', 'return_put_back'),
    takeOperationId: ns('operation', 'draft_take'),
    putBackOperationId: ns('operation', 'draft_put_back'),
    discardOperationIds: [
      ns('operation', 'slip_action_discard'),
      ns('operation', 'return_action_discard'),
    ],
    issuePermissionId: ns('permission', 'slip_take'),
    returnPermissionId: ns('permission', 'return_put_back'),
    draftPermissionId: ns('permission', 'draft'),
    // The reopen guard is used only when the record has a lifecycle; both
    // are recorded so a lifecycle added later never re-derives an ID.
    guardRuleIds: [ns('rule', 'reopen'), ns('rule', 'lines_wait')],
  });
}

/**
 * The line entity a parent relation belongs to. Customize names a line
 * table's parent relation `relation.<line local>_parent` (apply/line-table.ts),
 * so recording needs no definition, and a line table made in the same change
 * records the same IDs.
 */
export function lineEntityOfRelation(relationId: string): string {
  const { namespace, local } = parts(relationId);
  return `${namespace}:entity.${local.replace(/_parent$/u, '')}`;
}

/** Bind the IDs once, before persistence (replay parses them verbatim). */
export function recordLineStockIds(patch: DeclareLineStock): DeclareLineStock {
  return patch.ids
    ? patch
    : { ...patch, ids: deriveLineStockIds(lineEntityOfRelation(patch.lines)) };
}

/** An authored member (drafter, screen, HTTP) never carries `ids`. */
export function authoredLineStockIdsProblem(patch: {
  readonly kind: string;
  readonly patches?: readonly { readonly kind: string }[];
}): string | null {
  const members = patch.kind === 'changeSet' ? (patch.patches ?? []) : [patch];
  return members.some(
    (member) =>
      member.kind === 'declareLineStock' &&
      (member as { ids?: unknown }).ids !== undefined,
  )
    ? LINE_STOCK_IDS_ASSIGNED
    : null;
}
