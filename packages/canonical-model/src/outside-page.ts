import { outsideFormsOf } from './outside-form.js';
import type { OutsidePage } from './outside-page-schema.js';
import { outsideViewsOf, type OutsideAudience } from './outside-view.js';
import {
  pagePartKey,
  RECORD_LAYOUTS,
  type OutsidePagePart,
} from './page-parts.js';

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
export * from './outside-page-schema.js';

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
    value: pagePartKey(part),
    label,
    part,
  });
  return [
    ...outsideViewsOf(def)
      .filter(
        (one) => audience === 'customer' || one.audience.kind === audience,
      )
      .flatMap(({ viewId, title }) =>
        RECORD_LAYOUTS.map((as) =>
          choice(
            { kind: 'records', viewId, as },
            `${title}, ${as === 'cards' ? 'as cards' : 'as a table'}`,
          ),
        ),
      ),
    // OUTSIDE-1-C6: a form, and of it what it has: its dates, its lines.
    ...(audience === 'everyone'
      ? outsideFormsOf(def).flatMap(({ formId, title, dates, lines }) => [
          choice({ kind: 'form', formId }, `The form “${title}”`),
          ...(dates
            ? [choice({ kind: 'dates', formId }, `The dates of “${title}”`)]
            : []),
          ...(lines
            ? [
                choice(
                  { kind: 'basket', formId },
                  `What was kept for “${title}”`,
                ),
              ]
            : []),
        ])
      : []),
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
      if (part.kind === 'words' || choices.has(pagePartKey(part))) continue;
      const view =
        part.kind === 'records'
          ? outsideViewsOf(def).find((one) => one.viewId === part.viewId)
          : undefined;
      if ('formId' in part) {
        const form = outsideFormsOf(def).find(
          (one) => one.formId === part.formId,
        );
        return no(
          part.formId,
          form && page.audience === 'customer'
            ? `${said} is for signed-in customers, and “${form.title}” asks people nobody knows. Take it off the page, or make a page for everyone.`
            : `${said} shows ${part.kind === 'form' ? 'a form' : part.kind === 'dates' ? 'the dates of a form' : 'what was kept for a form'} that would not be there. Take it off the page first.`,
        );
      }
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
