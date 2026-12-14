import { z } from 'zod';

/**
 * The document-posting block's wire schema (DOCUMENT-POSTING slice 1), apart
 * from its checks so the language schemas can import it without the
 * predicate kernel. See document-posting.ts.
 */
export const DOCUMENT_POSTING_BINDING_VERSION = 'documentPosting/v1' as const;

export const COST_OBJECT_BINDING_VERSION = 'documentPosting/v2' as const;

/** ME-3a: one to four ledger dimension kinds, sorted by dimension ID. */
export const LEDGER_DIMENSION_BINDING_VERSION = 'documentPosting/v3' as const;

export const STOCK_ISSUE_BINDING_VERSION = 'documentStock/v1' as const;

export const STOCK_RETURN_BINDING_VERSION = 'documentStock/v2' as const;

export const STOCK_VALUED_BINDING_VERSION = 'documentStock/v3' as const;

export const STOCK_RECEIVE_BINDING_VERSION = 'documentStock/v4' as const;

const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const roleKey = z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/u);
const roleMap = z
  .record(roleKey, id)
  .refine((value) => Object.keys(value).length <= 64);

const documentPosting = z.strictObject({
  bindingVersion: z.literal(DOCUMENT_POSTING_BINDING_VERSION),
  engine: id,
  header: z.strictObject({ entity: id }),
  lines: z.strictObject({ relation: id }),
  state: z.strictObject({ field: id, from: id, to: id }),
  roles: roleMap.refine((value) => Object.keys(value).length >= 1),
  options: roleMap,
});
export const DocumentPostingBinding = z.union([
  documentPosting,
  documentPosting.extend({
    bindingVersion: z.literal(COST_OBJECT_BINDING_VERSION),
    costObject: z.strictObject({
      scope: z.enum(['header', 'line']),
      relationId: id,
    }),
  }),
  documentPosting.extend({
    bindingVersion: z.literal(LEDGER_DIMENSION_BINDING_VERSION),
    dimensions: z
      .array(
        z.strictObject({
          dimensionId: roleKey,
          scope: z.enum(['header', 'line']),
          relationId: id,
        }),
      )
      .min(1)
      .max(4),
  }),
  documentPosting.extend({
    bindingVersion: z.enum([
      STOCK_ISSUE_BINDING_VERSION,
      STOCK_RETURN_BINDING_VERSION,
    ]),
    effect: z.literal('issue'),
    costing: z.literal('quantityOnly'),
  }),
  documentPosting.omit({ lines: true }).extend({
    bindingVersion: z.literal(STOCK_RETURN_BINDING_VERSION),
    effect: z.literal('return'),
    costing: z.literal('quantityOnly'),
    issueOperation: id,
  }),
  documentPosting.extend({
    bindingVersion: z.literal(STOCK_VALUED_BINDING_VERSION),
    effect: z.literal('issue'),
    costing: z.enum(['quantityOnly', 'movingAverage']),
  }),
  documentPosting.omit({ lines: true }).extend({
    bindingVersion: z.literal(STOCK_VALUED_BINDING_VERSION),
    effect: z.literal('return'),
    costing: z.enum(['quantityOnly', 'movingAverage']),
    issueOperation: id,
  }),
  // A fresh inflow is independent of any prior issue. Quantity-only is
  // explicit and cannot carry a price, a return reference or an issue sign.
  documentPosting.extend({
    bindingVersion: z.literal(STOCK_RECEIVE_BINDING_VERSION),
    effect: z.literal('receive'),
    costing: z.literal('quantityOnly'),
  }),
]);
export type DocumentPostingBinding = z.infer<typeof DocumentPostingBinding>;
