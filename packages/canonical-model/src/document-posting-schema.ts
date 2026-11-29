import { z } from 'zod';

/**
 * The document-posting block's wire schema (DOCUMENT-POSTING slice 1), apart
 * from its checks so the language schemas can import it without the
 * predicate kernel. See document-posting.ts.
 */
export const DOCUMENT_POSTING_BINDING_VERSION = 'documentPosting/v1' as const;

export const STOCK_ISSUE_BINDING_VERSION = 'documentStock/v1' as const;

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
export const DocumentPostingBinding = z.discriminatedUnion('bindingVersion', [
  documentPosting,
  documentPosting.extend({
    bindingVersion: z.literal(STOCK_ISSUE_BINDING_VERSION),
    effect: z.literal('issue'),
    costing: z.literal('quantityOnly'),
  }),
]);
export type DocumentPostingBinding = z.infer<typeof DocumentPostingBinding>;
