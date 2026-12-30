import { z } from 'zod';

/**
 * OUTSIDE-1, piece E: how "How long it is kept" stands in a design. By itself,
 * for `schemas.ts` reads it, and what works on a rule reads the schemas.
 */
export const MAX_ERASINGS = 64;
export const MAX_ERASING_PARTS = 64;
export const MAX_ERASING_DAYS = 36_500;

/** "Do not erase": no role has it until a company ticks it (`role-choices.ts`). */
export const ERASING_HOLD_GRANT = [
  'northstar.erasing:permission.hold',
  'northstar.erasing:resource.records',
] as const;

const once = (all: readonly string[]) => new Set(all).size === all.length;
const days = z.number().int().min(1).max(MAX_ERASING_DAYS);

/** What goes: a field of the record or of its lines, what a files field keeps,
 * and the two things beside a record that are no fields. */
const partSchema = (id: z.ZodType<string>) =>
  z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('field'), fieldId: id }),
    z.strictObject({
      kind: z.literal('line'),
      relationId: id,
      fieldId: id,
    }),
    z.strictObject({
      kind: z.literal('files'),
      fieldId: id,
      /** Not a proof for the books: a bill or a booking does not hold it. */
      noProof: z.literal(true).optional(),
    }),
    z.strictObject({ kind: z.literal('notes') }),
    z.strictObject({ kind: z.literal('workLog') }),
  ]);

export const erasingSchemas = (id: z.ZodType<string>) => ({
  erasings: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        /** Its own: a type may keep a photo 30 days and the rest 180. */
        erasingId: id,
        entityId: id,
        title: z.string().trim().min(1).max(80),
        parts: z
          .array(partSchema(id))
          .min(1)
          .max(MAX_ERASING_PARTS)
          .refine((all) => once(all.map(erasingPartKey)), 'A part goes once'),
        /** The days count from this. */
        after: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('made') }),
          z.strictObject({ kind: z.literal('changed') }),
          z.strictObject({ kind: z.literal('stage'), stateId: id }),
          z.strictObject({ kind: z.literal('date'), fieldId: id }),
        ]),
        days,
        /** Kept this long after its last change, whatever else is said. */
        atLeast: days.optional(),
        /** Said for every type with stages, "in every stage" in words too. */
        stages: z
          .discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('every') }),
            z.strictObject({
              kind: z.literal('named'),
              stateIds: z
                .array(id)
                .min(1)
                .max(64)
                .refine(once, 'A stage is named once'),
            }),
          ])
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_ERASINGS)
    .refine(
      (all) => once(all.map(({ erasingId }) => erasingId)),
      'A rule stands once',
    )
    .optional(),
});

export type ErasingPart =
  | { readonly kind: 'field'; readonly fieldId: string }
  | {
      readonly kind: 'line';
      readonly relationId: string;
      readonly fieldId: string;
    }
  | {
      readonly kind: 'files';
      readonly fieldId: string;
      readonly noProof?: true | undefined;
    }
  | { readonly kind: 'notes' }
  | { readonly kind: 'workLog' };

/** One part in one word, as the form, the note and the database name it. */
export const erasingPartKey = (part: ErasingPart): string =>
  part.kind === 'line'
    ? `line ${part.relationId}>${part.fieldId}`
    : 'fieldId' in part
      ? `${part.kind} ${part.fieldId}`
      : part.kind;

export interface Erasing {
  readonly schemaVersion: 'v6';
  readonly erasingId: string;
  readonly entityId: string;
  readonly title: string;
  readonly parts: readonly ErasingPart[];
  readonly after:
    | { readonly kind: 'made' }
    | { readonly kind: 'changed' }
    | { readonly kind: 'stage'; readonly stateId: string }
    | { readonly kind: 'date'; readonly fieldId: string };
  readonly days: number;
  readonly atLeast?: number | undefined;
  readonly stages?:
    | { readonly kind: 'every' }
    | { readonly kind: 'named'; readonly stateIds: readonly string[] }
    | undefined;
}
