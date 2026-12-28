import { z } from 'zod';

import type { OutsideAudience } from './outside-view-schema.js';

/** OUTSIDE-1: how a page stands in a design, by itself like that of a view. */
export const MAX_OUTSIDE_PAGES = 32;
export const MAX_OUTSIDE_PAGE_PARTS = 16;
export const MAX_OUTSIDE_WORDS = 4_000;
export const OUTSIDE_LAYOUTS = ['cards', 'table'] as const;
export type OutsideLayout = (typeof OUTSIDE_LAYOUTS)[number];

const once = (all: readonly unknown[]) => new Set(all).size === all.length;

export const outsidePageSchemas = (id: z.ZodType<string>) => ({
  outsidePages: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        pageId: id,
        /** The last word of its web address. */
        address: z
          .string()
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
          .max(80),
        title: z.string().trim().min(1).max(80),
        /** `customer`: only for somebody who is signed in as a customer. */
        audience: z.enum(['everyone', 'customer']),
        /** The page a visit begins with. */
        opensFirst: z.literal(true).optional(),
        parts: z
          .array(
            z.discriminatedUnion('kind', [
              /** Plain words: "# " begins a heading, "- " a line of a list. */
              z.strictObject({
                kind: z.literal('words'),
                text: z.string().trim().min(1).max(MAX_OUTSIDE_WORDS),
              }),
              /** The records of one view. */
              z.strictObject({
                kind: z.literal('records'),
                viewId: id,
                as: z.enum(OUTSIDE_LAYOUTS),
              }),
              /** A button to another page. */
              z.strictObject({ kind: z.literal('page'), pageId: id }),
            ]),
          )
          .min(1)
          .max(MAX_OUTSIDE_PAGE_PARTS)
          .refine(
            (all) =>
              once(
                all.flatMap((one) =>
                  one.kind === 'words' ? [] : [outsidePartKey(one)],
                ),
              ),
            'A part stands on a page once',
          ),
      }),
    )
    .min(1)
    .max(MAX_OUTSIDE_PAGES)
    .refine(
      (all) => once(all.map(({ pageId }) => pageId)),
      'A page stands once',
    )
    .optional(),
});

export type OutsidePagePart =
  | { readonly kind: 'words'; readonly text: string }
  | {
      readonly kind: 'records';
      readonly viewId: string;
      readonly as: OutsideLayout;
    }
  | { readonly kind: 'page'; readonly pageId: string };
export interface OutsidePage {
  readonly schemaVersion: 'v6';
  readonly pageId: string;
  readonly address: string;
  readonly title: string;
  readonly audience: OutsideAudience;
  readonly opensFirst?: true | undefined;
  readonly parts: readonly OutsidePagePart[];
}

/** One spelling of a part that is listed: what a form and the assistant say. */
export const outsidePartKey = (
  one: Exclude<OutsidePagePart, { kind: 'words' }>,
): string =>
  one.kind === 'page' ? `page ${one.pageId}` : `${one.as} ${one.viewId}`;
