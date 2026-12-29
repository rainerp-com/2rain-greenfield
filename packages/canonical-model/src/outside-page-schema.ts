import { z } from 'zod';

import type { OutsideAudience } from './outside-view-schema.js';
import {
  outsidePartSchema,
  partsStandOnce,
  type OutsidePagePart,
} from './page-parts.js';

/** OUTSIDE-1: how a page stands in a design, by itself like that of a view. */
export const MAX_OUTSIDE_PAGES = 32;
export const MAX_OUTSIDE_PAGE_PARTS = 16;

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
          .array(outsidePartSchema(id))
          .min(1)
          .max(MAX_OUTSIDE_PAGE_PARTS)
          .refine(partsStandOnce, 'A part stands on a page once'),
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

export interface OutsidePage {
  readonly schemaVersion: 'v6';
  readonly pageId: string;
  readonly address: string;
  readonly title: string;
  readonly audience: OutsideAudience;
  readonly opensFirst?: true | undefined;
  readonly parts: readonly OutsidePagePart[];
}
