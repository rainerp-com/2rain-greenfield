import {
  MAX_OUTSIDE_PAGES,
  outsidePageProblem,
  outsidePartChoices,
  outsidePartKey,
  outsidePagesOf,
  type OutsidePage,
  type OutsidePagePart,
} from '../../../canonical-model/src/outside-page.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  free,
  refusal,
  slug,
  version,
} from './shared.js';

/** What a page says and shows, as the form and the assistant write it. */
export function outsidePageWords(page: OutsidePage): {
  readonly texts: readonly string[];
  readonly parts: readonly string[];
} {
  const texts: string[] = [];
  const parts = page.parts.map((part) => {
    if (part.kind !== 'words') return outsidePartKey(part);
    texts.push(part.text);
    return `text ${String(texts.length)}`;
  });
  return { texts, parts };
}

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
  const texts = patch.texts ?? [];
  const parts: OutsidePagePart[] = [];
  const placed = new Set<string>();
  for (const value of patch.parts) {
    if (placed.has(value)) return refuse('Choose each part once.');
    placed.add(value);
    const nth = /^text ([1-9]\d?)$/u.exec(value)?.[1];
    if (nth !== undefined) {
      const text = texts[Number(nth) - 1]?.trim();
      if (!text)
        return refuse(`Text ${nth} is empty. Write it, or leave it out.`);
      parts.push({ kind: 'words', text });
      continue;
    }
    const part = choices.get(value);
    if (!part) return refuse(`Choose a listed part (${value}).`);
    parts.push(part);
  }
  const unplaced = texts.findIndex(
    (text, at) => text.trim() !== '' && !placed.has(`text ${String(at + 1)}`),
  );
  if (unplaced >= 0)
    return refuse(
      `Text ${String(unplaced + 1)} stands nowhere on the page. Choose its place, or leave it empty.`,
    );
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
      outsidePageWords(one),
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
