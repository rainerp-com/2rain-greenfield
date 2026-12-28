import { z } from 'zod';

import { outsideViewsOf, type OutsideAudience } from './outside-view.js';

/**
 * OUTSIDE-1, slice 3: a page for people outside the company, made of parts in
 * the company's own order. One optional v6 key, `outsidePages`. Like a view it
 * is a choice and no grant: no site opens by it, and what a part shows is asked
 * when somebody looks. A page names views (`outsideViews`), never a record
 * type, a field or a list, so nothing can stand on it that was not chosen there.
 *
 * It is no surface: a surface has one data source and stands in the menu of
 * staff with their permissions, a page like this has several views and no staff.
 */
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

export const outsidePagesOf = (def: unknown): readonly OutsidePage[] => {
  const found = (def as { outsidePages?: unknown } | null | undefined)
    ?.outsidePages;
  return Array.isArray(found) ? (found as readonly OutsidePage[]) : [];
};
export const declaresOutsidePages = (def: unknown): boolean =>
  outsidePagesOf(def).length > 0;

export interface OutsidePartChoice {
  readonly value: string;
  readonly label: string;
  readonly part: Exclude<OutsidePagePart, { kind: 'words' }>;
}

/** What can stand on a page for these people, beside words. */
export function outsidePartChoices(
  def: unknown,
  audience: OutsideAudience,
  /** The page itself, which leads nowhere from itself. */
  pageId?: string,
): readonly OutsidePartChoice[] {
  const choice = (part: OutsidePartChoice['part'], label: string) => ({
    value: outsidePartKey(part),
    label,
    part,
  });
  return [
    ...outsideViewsOf(def)
      .filter(
        (one) => audience === 'customer' || one.audience.kind === audience,
      )
      .flatMap(({ viewId, title }) =>
        OUTSIDE_LAYOUTS.map((as) =>
          choice(
            { kind: 'records', viewId, as },
            `${title}, ${as === 'cards' ? 'as cards' : 'as a table'}`,
          ),
        ),
      ),
    ...outsidePagesOf(def)
      .filter((one) => one.pageId !== pageId)
      .map((one) =>
        choice(
          { kind: 'page', pageId: one.pageId },
          `Button to the page “${one.title}”`,
        ),
      ),
  ];
}

/** The one check of the block; Customize apply and the compiler call it. */
export function outsidePageProblem(
  def: unknown,
): { readonly rule: string; readonly subject: string } | null {
  const pages = outsidePagesOf(def);
  const taken = new Map<string, string>();
  let first: string | undefined;
  for (const page of pages) {
    const no = (subject: string, rule: string) => ({ subject, rule });
    const said = `The outside page “${page.title}”`;
    const other = taken.get(page.address);
    if (other !== undefined)
      return no(
        page.pageId,
        `${said} has the same address as “${other}” (${page.address}). Give one of them another name.`,
      );
    taken.set(page.address, page.title);
    if (page.opensFirst) {
      if (first !== undefined)
        return no(
          page.pageId,
          `A visit can begin with one page: “${first}” or “${page.title}”.`,
        );
      first = page.title;
    }
    const choices = new Set(
      outsidePartChoices(def, page.audience, page.pageId).map(
        ({ value }) => value,
      ),
    );
    for (const part of page.parts) {
      if (part.kind === 'words' || choices.has(outsidePartKey(part))) continue;
      const view =
        part.kind === 'records'
          ? outsideViewsOf(def).find((one) => one.viewId === part.viewId)
          : undefined;
      return no(
        part.kind === 'page' ? part.pageId : part.viewId,
        view
          ? `${said} is for everyone, and “${view.title}” only for the customer it belongs to. Take it off the page, or make a page for customers.`
          : `${said} shows ${part.kind === 'page' ? 'a button to a page' : 'a view of “Show outside”'} that would not be there. Take it off the page first.`,
      );
    }
  }
  return null;
}
