import {
  CanonicalIdSchema,
  TAX_CODE_PATTERN,
} from '@north-star/canonical-model';
import { z } from 'zod';

/**
 * X5-DOCGEN: the Customize member that lets one record raise another
 * (`docs/design-notes/X5-DOCGEN.md` §2.1). The owner names the button, the
 * record it is pressed on, and what it makes: (a) `create`, one record of
 * another type through that type's own create operation, with mapped header
 * values, a link back and up to 100 mapped lines (slice 1); or (b) `bill`,
 * the source's lines as supplied lines of a receivable invoice (slice 2; this
 * version refuses it by name, S36b).
 *
 * The member names no operation or permission ID: those are derived from the
 * source and target and recorded once, before the change is saved (`ids`, a
 * one-way door). It never names an amount.
 */
const id = CanonicalIdSchema;
const map = z.array(z.strictObject({ from: id, to: id })).max(24);
// A catalog tax code (`TEST-GST`), never an ID: the X1 grammar.
const tax = z.union([
  z.strictObject({ code: z.string().regex(TAX_CODE_PATTERN) }),
  z.strictObject({ fieldId: id }),
]);
const role = z.union([
  z.strictObject({ roleId: id }),
  z.strictObject({
    fieldId: id,
    map: z
      .array(z.strictObject({ value: z.string().min(1).max(60), roleId: id }))
      .min(1)
      .max(12),
  }),
]);
const earned = z.union([
  z.strictObject({ kind: z.literal('field'), fieldId: id }),
  z.strictObject({ kind: z.literal('pressDay') }),
]);
const lineSource = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('relation'),
    relation: id,
    amount: id,
    role: role.optional(),
    taxCode: tax.optional(),
    copy: map.optional(),
    /** A7: refuse line edits while billed (`notOnInvoice`) or issued. */
    lock: z.enum(['notOnInvoice', 'notIssued']).optional(),
  }),
]);

export const RecordedGenerationIdsSchema = z.strictObject({
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),
  operationId: id,
  permissionId: id,
});
export type RecordedGenerationIds = z.infer<typeof RecordedGenerationIdsSchema>;

export const DeclareDocumentGenerationSchema = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  schemaVersion: z.literal('v6'),
  /** The button: "Raise repair order". */
  label: z.string().min(1).max(60),
  /** A tenant-built, company-owned record type. */
  source: id,
  /** The source states the button may be used in. */
  gate: z.strictObject({ states: z.array(id).min(1).max(12) }).optional(),
  target: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('create'),
      entity: id,
      /** Required on a tenant target; X5-DOCGEN-3b: optional on a built-in one. */
      backLink: id.optional(),
      header: map,
      lines: z
        .strictObject({
          from: id,
          to: id,
          map: map.min(1),
          /**
           * DOCUMENT-FROM-SOURCE-1: copy only the lines whose `needed` is
           * more than their `have`, writing the difference `into` a field
           * of the new line ("order only what the job is short of").
           */
          short: z.strictObject({ needed: id, have: id, into: id }).optional(),
        })
        .optional(),
      /**
       * X5-DOCGEN-3a: one record per live line of this source line table;
       * the header map may then copy the line's fields and links.
       */
      perLine: z.strictObject({ relation: id }).optional(),
      repeat: z.enum(['once', 'eachPress']).default('once'),
    }),
    z.strictObject({
      kind: z.literal('bill'),
      document: id,
      counterparty: id,
      currency: z.union([
        z.strictObject({ fieldId: id }),
        z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
      ]),
      lines: lineSource,
      earned,
      fence: z.array(id).max(4).optional(),
      holdStates: z.array(id).max(12).optional(),
      gatherFrom: z.union([z.literal('self'), id]).optional(),
    }),
  ]),
  /** Recorded once before the change is saved; never authored. */
  ids: RecordedGenerationIdsSchema.optional(),
});
export type DeclareDocumentGeneration = z.infer<
  typeof DeclareDocumentGenerationSchema
>;

/** The IDs are the server's, assigned when the change is saved. */
export const GENERATION_IDS_ASSIGNED =
  'Button IDs are assigned when the change is saved.';

const local = (entityId: string) =>
  (entityId.split(':')[1] ?? '')
    .split('.')
    .slice(1)
    .join('.')
    .replace(/^custom_/u, '');

/** The stem every derived ID carries: source and target, unprefixed. */
export function generationStem(patch: DeclareDocumentGeneration): string {
  const to =
    patch.target.kind === 'create'
      ? patch.target.entity
      : patch.target.document;
  return `${local(patch.source)}_${local(to)}`.slice(0, 64).replace(/_+$/u, '');
}

export function deriveGenerationIds(
  patch: DeclareDocumentGeneration,
): RecordedGenerationIds {
  const namespace = patch.source.split(':')[0] ?? '';
  const stem = generationStem(patch);
  return RecordedGenerationIdsSchema.parse({
    stem,
    operationId: `${namespace}:operation.custom_${stem}_generate`,
    permissionId: `${namespace}:permission.custom_${stem}_generate`,
  });
}

/** Bind the IDs once, before persistence (replay parses them verbatim). */
export function recordGenerationIds(
  patch: DeclareDocumentGeneration,
): DeclareDocumentGeneration {
  return patch.ids ? patch : { ...patch, ids: deriveGenerationIds(patch) };
}

/** An authored member (drafter, screen, HTTP) never carries `ids`. */
export function authoredGenerationIdsProblem(patch: {
  readonly kind: string;
  readonly patches?: readonly { readonly kind: string }[];
}): string | null {
  const members = patch.kind === 'changeSet' ? (patch.patches ?? []) : [patch];
  return members.some(
    (member) =>
      member.kind === 'declareDocumentGeneration' &&
      (member as { ids?: unknown }).ids !== undefined,
  )
    ? GENERATION_IDS_ASSIGNED
    : null;
}
