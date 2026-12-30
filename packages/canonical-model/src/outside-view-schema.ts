import { z } from 'zod';

import { placeToken } from './link-label.js';

/**
 * OUTSIDE-1: how a view stands in a design. By itself, for `schemas.ts` reads
 * it, and what works on a view reads the schemas.
 */
export const MAX_OUTSIDE_PARTS = 16;
export const MAX_OUTSIDE_LINE_FIELDS = 8;
export const MAX_OUTSIDE_STAGES = 64;
export const MAX_OUTSIDE_VIEWS = 64;
export const MAX_OUTSIDE_NARROWS = 4;

/** What a view can show of a record by one of its own fields; a field of a
 * record it names by a link (`linked`) and its `lines` stand beside them. */
export const OUTSIDE_PARTS = ['field', 'picture'] as const;
export type OutsidePart = (typeof OUTSIDE_PARTS)[number];
export const OUTSIDE_AUDIENCES = ['everyone', 'customer'] as const;
export type OutsideAudience = (typeof OUTSIDE_AUDIENCES)[number];

const once = (all: readonly string[]) => new Set(all).size === all.length;
const placesOnce = (all: readonly OutsideRecordPart[]) =>
  once(all.map(placeOf));

/** A field of the record a link names, one link away. */
const linkedPart = (id: z.ZodType<string>) =>
  z.strictObject({
    kind: z.literal('linked'),
    relationId: id,
    fieldId: id,
  });
export const outsideViewSchemas = (id: z.ZodType<string>) => ({
  outsideViews: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        /** Its own, so a type may be shown in several ways: sold, and rented. */
        viewId: id,
        entityId: id,
        /** `customer`: only records whose link names who is signed in. */
        audience: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('everyone') }),
          z.strictObject({ kind: z.literal('customer'), relationId: id }),
        ]),
        /** What an outsider reads over it. */
        title: z.string().trim().min(1).max(80),
        /** In the order they are shown. Tagged, so that a figure of an engine
         * can stand beside them when it is built. `picture`: what a files
         * field for one file keeps, so that a company says which. `lines`:
         * the lines of the record by the link that makes them its own, last
         * and of one kind; they are shown where one record is. */
        parts: z
          .array(
            z.discriminatedUnion('kind', [
              z.strictObject({ kind: z.enum(OUTSIDE_PARTS), fieldId: id }),
              linkedPart(id),
              z.strictObject({
                kind: z.literal('lines'),
                relationId: id,
                parts: z
                  .array(
                    z.discriminatedUnion('kind', [
                      z.strictObject({ kind: z.literal('field'), fieldId: id }),
                      linkedPart(id),
                    ]),
                  )
                  .min(1)
                  .max(MAX_OUTSIDE_LINE_FIELDS)
                  .refine(placesOnce, 'A field is shown once'),
              }),
            ]),
          )
          .min(1)
          .refine(
            (all) =>
              outsideRecordParts({ parts: all }).length <= MAX_OUTSIDE_PARTS,
            `At most ${String(MAX_OUTSIDE_PARTS)} fields are shown`,
          )
          .refine(
            (all) => placesOnce(outsideRecordParts({ parts: all })),
            'A field is shown once',
          )
          .refine(
            (all) => all.slice(0, -1).every(({ kind }) => kind !== 'lines'),
            'The lines stand once, after everything else',
          ),
        /** Only records in one of these. Said for every type with stages. */
        stateIds: z
          .array(id)
          .min(1)
          .max(MAX_OUTSIDE_STAGES)
          .refine(once, 'A stage is named once')
          .optional(),
        /** Only records that say yes here; empty counts as no. */
        only: z
          .strictObject({ kind: z.literal('yes'), fieldId: id })
          .optional(),
        /** By a field it shows; else as the records came in no known order. */
        order: z
          .strictObject({
            fieldId: id,
            direction: z.enum(['ascending', 'descending']),
          })
          .optional(),
        /** The choices and yes-or-no fields it shows by which people outside
         * may narrow it. They have no order of their own: it is that of the
         * parts. */
        narrowBy: z
          .array(id)
          .min(1)
          .max(MAX_OUTSIDE_NARROWS)
          .refine(once, 'A field is named once')
          .optional(),
        /** People outside may search the texts it shows. */
        search: z.literal(true).optional(),
        /** People outside may keep its records in a basket. */
        basket: z.literal(true).optional(),
      }),
    )
    .min(1)
    .max(MAX_OUTSIDE_VIEWS)
    .refine(
      (all) => once(all.map(({ viewId }) => viewId)),
      'A view stands once',
    )
    .optional(),
});

/** A part that is one field of the record itself. */
export interface OutsideFieldPart {
  readonly kind: OutsidePart;
  readonly fieldId: string;
}
/** A field of the record that a link names, read by the list of its type. */
export interface OutsideLinkedPart {
  readonly kind: 'linked';
  readonly relationId: string;
  readonly fieldId: string;
}
export type OutsideRecordPart = OutsideFieldPart | OutsideLinkedPart;
export interface OutsideLinesPart {
  readonly kind: 'lines';
  /** The link that makes them lines of the record. */
  readonly relationId: string;
  readonly parts: readonly (
    { readonly kind: 'field'; readonly fieldId: string } | OutsideLinkedPart
  )[];
}
export type OutsideViewPart = OutsideRecordPart | OutsideLinesPart;

/** One part in one word: the field, or `link>field`, as papers say it. */
export const placeOf = (part: OutsideRecordPart): string =>
  placeToken({
    fieldId: part.fieldId,
    via: part.kind === 'linked' ? [{ relationId: part.relationId }] : undefined,
  });

export interface OutsideView {
  readonly schemaVersion: 'v6';
  readonly viewId: string;
  readonly entityId: string;
  readonly audience:
    | { readonly kind: 'everyone' }
    | { readonly kind: 'customer'; readonly relationId: string };
  readonly title: string;
  readonly parts: readonly OutsideViewPart[];
  readonly stateIds?: readonly string[] | undefined;
  readonly only?:
    { readonly kind: 'yes'; readonly fieldId: string } | undefined;
  readonly order?:
    | {
        readonly fieldId: string;
        readonly direction: 'ascending' | 'descending';
      }
    | undefined;
  readonly narrowBy?: readonly string[] | undefined;
  readonly search?: true | undefined;
  readonly basket?: true | undefined;
}

type Parts = { readonly parts: readonly OutsideViewPart[] };
export const outsideRecordParts = ({
  parts,
}: Parts): readonly OutsideRecordPart[] =>
  parts.flatMap((part) => (part.kind === 'lines' ? [] : [part]));
export const outsideLinesPart = ({
  parts,
}: Parts): OutsideLinesPart | undefined =>
  parts.flatMap((part) => (part.kind === 'lines' ? [part] : []))[0];
