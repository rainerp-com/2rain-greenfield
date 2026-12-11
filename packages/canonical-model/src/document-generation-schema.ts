import { z } from 'zod';

/**
 * X5-DOCGEN slice 1 declarations (see document-generation.ts). One optional
 * v6 key, a list, emitted only when declared (the `documentTaxes` pattern), so
 * a release without it keeps every byte. Slice 1 declares only the `create`
 * target: one record of a tenant type raises one record of another tenant
 * type through that type's own create operation. Later slices add the `bill`
 * target as a new union member.
 */
export interface DocumentGenerationMapping {
  /** A stored field or a link of the source (or of its line). */
  readonly from: string;
  /** A field or a link of the target (or of its line). */
  readonly to: string;
}

export interface DocumentGenerationDeclaration {
  readonly schemaVersion: 'v6';
  /** The generate operation this declaration drives (recorded once). */
  readonly operationId: string;
  /** The button: "Raise repair order". */
  readonly label: string;
  /** A tenant-built, company-owned record type. */
  readonly sourceEntityId: string;
  /** The source states a press is allowed in; absent: every state. */
  readonly gateStateIds?: readonly string[] | undefined;
  readonly target: {
    readonly kind: 'create';
    readonly entityId: string;
    /** A link on the target to the source, written with the source's ID. */
    readonly backLinkRelationId: string;
    readonly header: readonly DocumentGenerationMapping[];
    readonly lines?:
      | {
          /** The source's line table relation (line -> source). */
          readonly fromRelationId: string;
          /** The target's line table relation (line -> target). */
          readonly toRelationId: string;
          readonly map: readonly DocumentGenerationMapping[];
        }
      | undefined;
    readonly repeat: 'once' | 'eachPress';
  };
}

export function documentGenerationSchemas(canonicalId: z.ZodType<string>) {
  const map = z
    .array(z.strictObject({ from: canonicalId, to: canonicalId }))
    .max(24);
  const declaration: z.ZodType<DocumentGenerationDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    operationId: canonicalId,
    label: z.string().min(1).max(60),
    sourceEntityId: canonicalId,
    gateStateIds: z.array(canonicalId).min(1).max(12).optional(),
    target: z.strictObject({
      kind: z.literal('create'),
      entityId: canonicalId,
      backLinkRelationId: canonicalId,
      header: map,
      lines: z
        .strictObject({
          fromRelationId: canonicalId,
          toRelationId: canonicalId,
          map: map.min(1),
        })
        .optional(),
      repeat: z.enum(['once', 'eachPress']),
    }),
  });
  return {
    documentGenerations: z.array(declaration).min(1).max(64).optional(),
  };
}
