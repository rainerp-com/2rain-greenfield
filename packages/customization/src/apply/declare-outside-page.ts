import {
  MAX_OUTSIDE_PAGES,
  outsidePageProblem,
  outsidePartChoices,
  outsidePagesOf,
  type OutsidePage,
} from '../../../canonical-model/src/outside-page.js';
import { pageFormWords, partsOfPageForm } from '../page-form.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  free,
  refusal,
  slug,
  version,
} from './shared.js';

const PAGE_SPACE = ':outside_page.custom_';

/**
 * OUTSIDE-1: a page for people outside, whole: a new one, all of one that
 * stands (`page`), or that one taken off. No surface, permission, link or
 * record is written, and no site opens.
 */
export function applyOutsidePage(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOutsidePage' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_OUTSIDE_PAGE_INVALID', sentence);
  const pages = outsidePagesOf(authored);
  const before = patch.page
    ? pages.find((one) => one.pageId === patch.page)
    : undefined;
  if (patch.page && !before)
    return refuse(`Choose a listed page (${patch.page}).`);
  const others = pages.filter((one) => one !== before);
  const keep = (next: readonly OutsidePage[]) => {
    if (next.length) authored.outsidePages = next;
    else delete authored.outsidePages;
  };
  if (patch.parts.length === 0) {
    if (!before) return refuse('Choose what the page shows.');
    if (patch.texts?.some((text) => text !== ''))
      return refuse(
        `Place the texts of “${before.title}” among what it shows, or leave everything empty to take the page off.`,
      );
    // Nobody who names it anew or begins with it means to take it off.
    if (
      (patch.title && patch.title !== before.title) ||
      (patch.opensFirst === 'yes' && !before.opensFirst)
    )
      return refuse(
        `State everything “${before.title}” should show, also what stays. Without that the page would be taken off.`,
      );
    const problem = outsidePageProblem({ ...authored, outsidePages: others });
    if (problem) return refuse(problem.rule);
    keep(others);
    return null;
  }
  const title = patch.title ?? before?.title;
  if (!title) return refuse('Give the page a name.');
  const choices = new Map(
    outsidePartChoices(authored, patch.audience, before?.pageId).map((one) => [
      one.value,
      one.part,
    ]),
  );
  const parts = partsOfPageForm(
    { parts: patch.parts, texts: patch.texts ?? [] },
    choices,
  );
  if (typeof parts === 'string') return refuse(parts);
  // An address stays when the page gets another name: what points at it holds.
  if (!before && pages.some((one) => one.title === title))
    return refuse(
      `There is a page “${title}” already. Change that one, or give this one another name.`,
    );
  const address =
    before?.address ??
    free(slug(title).replaceAll('_', '-'), '-', (name) =>
      pages.some((one) => one.address === name),
    );
  const entity = String(
    (authored.entities as readonly { readonly entityId: string }[])[0]!
      .entityId,
  );
  const pageId =
    before?.pageId ??
    `${entity.split(':')[0]!}${PAGE_SPACE}${address.replaceAll('-', '_')}`;
  if (!before && pages.length >= MAX_OUTSIDE_PAGES)
    return refuse(
      `At most ${String(MAX_OUTSIDE_PAGES)} pages. Take one off first.`,
    );
  const next: OutsidePage = {
    schemaVersion: version,
    pageId,
    address,
    title,
    audience: patch.audience,
    ...(patch.opensFirst === 'yes' && { opensFirst: true as const }),
    parts,
  };
  const said = (one: OutsidePage) =>
    JSON.stringify([
      one.title,
      one.audience,
      one.opensFirst ?? false,
      pageFormWords(one.parts),
    ]);
  if (before && said(before) === said(next))
    return refuse(`“${title}” is exactly this already.`);
  const problem = outsidePageProblem({
    ...authored,
    outsidePages: [...others, next],
  });
  if (problem) return refuse(problem.rule);
  keep([...others, next]);
  return null;
}
