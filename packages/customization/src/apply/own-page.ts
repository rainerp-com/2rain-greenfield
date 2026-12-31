import { engineQuestions } from '../../../canonical-model/src/engine-sources.js';
import {
  MAX_OWN_PAGES,
  ownPageChoices,
  ownPageProblem,
  ownPagesOf,
  talksThatAsk,
  tooWideForSide,
  type OwnPage,
} from '../../../canonical-model/src/own-page.js';
import {
  arrangedMenu,
  ownMenuOf,
} from '../../../canonical-model/src/own-menu.js';
import { pageFormWords, partsOfPageForm } from '../page-form.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  refusal,
  slug,
  version,
} from './shared.js';

/** Where a page stands in the menu, as the form says it. */
export const NOT_IN_MENU = 'none';
export const TOP_OF_MENU = 'top';
/** CHAT-BLOCK-1: the panel at the right, beside every page. */
export const AT_THE_SIDE = 'side';
/** A panel that holds nothing, as the form and the assistant say it. */
export const HOLDS_NOTHING = 'nothing';
/** ARRANGE-MENU-1: in a menu the company arranged it stands where that says. */
export const menuWord = (page: OwnPage, design: unknown): string => {
  if (page.side) return AT_THE_SIDE;
  if (ownMenuOf(design)) {
    const { top, groups, noLink } = arrangedMenu(design);
    if (noLink.includes(page.pageId)) return NOT_IN_MENU;
    if (top.includes(page.pageId)) return TOP_OF_MENU;
    const group = groups.find(({ entries }) => entries.includes(page.pageId));
    if (group) return group.groupId;
  }
  return page.menu ? (page.menu.module ?? TOP_OF_MENU) : NOT_IN_MENU;
};
/** The places its form offers: the groups the menu has. */
export const menuGroups = (
  design: unknown,
): readonly { readonly value: string; readonly label: string }[] =>
  ownMenuOf(design)
    ? arrangedMenu(design).groups.map(({ groupId, label }) => ({
        value: groupId,
        label,
      }))
    : (
        ((design as Json).modules ?? []) as readonly {
          readonly moduleId: string;
          readonly label: string;
        }[]
      ).map(({ moduleId, label }) => ({ value: moduleId, label }));
/** What is asked while it is drafted: a group of the menu is one it has. */
export function pagePlaceAsks(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFirstPage' }>,
): Outcome | null {
  const { menu } = patch;
  return menu?.includes(':menu.') &&
    !menuGroups(authored).some(({ value }) => value === menu)
    ? refusal(
        'CUSTOMIZE_FIRST_PAGE_INVALID',
        `Choose a listed place in the menu (${menu}).`,
      )
    : null;
}
/** A place in the arranged menu changes with the page's own; one that was not
 * named there stands where its page says. */
function standsNow(authored: Json, pageId: string, place: string | null): void {
  const own = ownMenuOf(authored);
  if (!own) return;
  const without = (ids: readonly string[]) => ids.filter((id) => id !== pageId);
  const groups = own.groups
    .map((one) => ({
      ...one,
      entries: [
        ...without(one.entries),
        ...(one.groupId === place ? [pageId] : []),
      ],
    }))
    .filter(({ entries }) => entries.length > 0);
  authored.ownMenu = {
    ...own,
    top: [...without(own.top), ...(place === TOP_OF_MENU ? [pageId] : [])],
    groups,
    noLink: [
      ...without(own.noLink),
      ...(place === NOT_IN_MENU ? [pageId] : []),
    ],
  };
}

const PAGE_SPACE = ':page.custom_';

/**
 * PAGES-1: a page of the company's own, whole: a new one, all of one that
 * stands (`page`), or that one taken off. What the form does not say of a page
 * that stands (its name, roles, place) stays. No permission, list or record is
 * written.
 */
export function applyOwnPage(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFirstPage' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_FIRST_PAGE_INVALID', sentence);
  const pages = ownPagesOf(authored);
  const before = patch.page
    ? pages.find((one) => one.pageId === patch.page)
    : undefined;
  if (patch.page && !before)
    return refuse(`Choose a listed page (${patch.page}).`);
  const others = pages.filter((one) => one !== before);
  const keep = (next: readonly OwnPage[]): Outcome | null => {
    const problem = ownPageProblem({ ...authored, ownPages: next });
    if (problem) return refuse(problem.rule);
    if (next.length) authored.ownPages = next;
    else delete authored.ownPages;
    return null;
  };
  if (patch.parts.length === 0) {
    if (!before) return refuse('Choose what the page shows.');
    // Nobody who names it anew, or writes on it, means to take it off.
    if (
      patch.texts?.some((text) => text !== '') ||
      patch.asks?.some((ask) => ask !== null) ||
      (patch.title && patch.title !== before.title)
    )
      return refuse(
        `State everything “${before.title}” should show, also what stays. To take the page off, leave its texts empty too.`,
      );
    const kept = keep(others);
    if (!kept) standsNow(authored, before.pageId, null);
    return kept;
  }
  const title = patch.title ?? before?.title;
  if (!title) return refuse('Give the page a name.');
  if (others.some((one) => one.title.toLowerCase() === title.toLowerCase()))
    return refuse(
      `There is a page “${title}” already. Change that one, or give this one another name.`,
    );
  const roles = patch.roles ?? before?.roles ?? [];
  if (roles.length === 0) return refuse('Choose who sees the page.');
  const known = new Set(
    list(authored, 'staffRoles').map((one) => String(one.roleKey)),
  );
  const first = patch.opensFirstFor ?? before?.opensFirstFor ?? [];
  const stranger = [...roles, ...first].find((key) => !known.has(key));
  if (stranger !== undefined)
    return refuse(`Choose a listed role (${stranger}).`);
  const place =
    patch.menu ??
    (before ? menuWord(before, authored) : /* a new one */ TOP_OF_MENU);
  const side = place === AT_THE_SIDE;
  const stood = before && menuWord(before, authored);
  // A group of the company's own menu. Gone, its page stands above the groups.
  const isGroup = (id: string) => id.includes(':menu.');
  if (before && Boolean(before.side) !== side)
    return refuse(
      before.side
        ? `“${title}” is the panel at the right and stays it. Make a new page for the menu.`
        : `“${title}” is a page and stays one. Make a new one for the panel at the right.`,
    );
  if (
    !side &&
    place !== NOT_IN_MENU &&
    place !== TOP_OF_MENU &&
    !isGroup(place) &&
    !list(authored, 'modules').some((one) => one.moduleId === place)
  )
    return refuse(`Choose a listed place in the menu (${place}).`);
  const now = before && pageFormWords(before.parts);
  const empty = side && patch.parts.includes(HOLDS_NOTHING);
  // OUTSIDE-1-B1: a question has its place on a page. The panel is read again by
  // itself, and each time would ask the engine anew.
  if (side && (patch.asks ?? now?.asks ?? []).some((one) => one !== null))
    return refuse(
      'A panel asks no question. Put the question on a page of your own.',
    );
  if (empty && (patch.parts.length > 1 || patch.texts?.some((one) => one)))
    return refuse(
      'A panel holds nothing, or it holds parts. Choose one of the two.',
    );
  const asks = side ? [] : (patch.asks ?? now?.asks ?? []);
  const parts = empty
    ? []
    : partsOfPageForm(
        {
          parts: patch.parts,
          texts: patch.texts ?? now?.texts ?? [],
          asks,
        },
        new Map(
          ownPageChoices(authored, before?.pageId).map((one) => [
            one.value,
            one.part,
          ]),
        ),
        // Looked for only where something is asked: the whole design is walked.
        new Set(asks.length ? engineQuestions(authored).keys() : []),
      );
  if (typeof parts === 'string') return refuse(parts);
  if (side) {
    const wide = tooWideForSide(authored);
    const why = parts.map(wide).find((one) => one !== null);
    if (why) return refuse(`This cannot stand in the panel: ${why}.`);
    const left = talksThatAsk(authored).find(
      ({ value }) => !patch.parts.includes(value),
    );
    if (left)
      return refuse(
        `Leave “${left.label}” in the panel. What it wants to do waits there for a yes, and no other list shows those questions yet: nobody would find them.`,
      );
  }
  if (!before && pages.length >= MAX_OWN_PAGES)
    return refuse(
      `At most ${String(MAX_OWN_PAGES)} pages. Take one off first.`,
    );
  // The ID stays when the page gets another name: what points at it holds.
  let pageId = before?.pageId;
  if (!pageId) {
    const namespace = String(list(authored, 'entities')[0]!.entityId).split(
      ':',
    )[0]!;
    // Kept short of what an ID may hold, also with a number behind it.
    const name = `${namespace}${PAGE_SPACE}${(slug(title) || 'page').slice(0, 60).replace(/_+$/u, '')}`;
    pageId = name;
    for (let n = 2; pages.some((one) => one.pageId === pageId); n += 1)
      pageId = `${name}_${String(n)}`;
  }
  const next: OwnPage = {
    schemaVersion: version,
    pageId,
    title,
    roles: [...new Set(roles)],
    ...(first.length && { opensFirstFor: [...new Set(first)] }),
    ...(side && { side }),
    // Where it did not move, its place in the design stays as well: the arranged
    // menu may say another one, or none.
    ...(place === stood
      ? before?.menu && { menu: before.menu }
      : !side &&
        place !== NOT_IN_MENU && {
          menu:
            place === TOP_OF_MENU || isGroup(place) ? {} : { module: place },
        }),
    parts,
  };
  const said = (one: OwnPage) =>
    JSON.stringify([
      one.title,
      [...one.roles].sort(),
      [...(one.opensFirstFor ?? [])].sort(),
      one === before ? stood : place,
      pageFormWords(one.parts),
      one.side,
    ]);
  if (before && said(before) === said(next))
    return refuse(`“${title}” is exactly this already.`);
  const kept = keep([...others, next]);
  if (!kept && place !== stood) standsNow(authored, pageId, place);
  return kept;
}
