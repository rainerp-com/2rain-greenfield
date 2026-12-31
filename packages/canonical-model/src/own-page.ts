import { z } from 'zod';
import { formedSources, standsAnywhere } from './engine-sources.js';
import {
  firstPageChoices,
  firstPageProblem,
  firstPagesOf,
  type FirstPageChoice,
} from './first-page.js';
import { engineQuestions, type ProvidedQuestion } from './engine-sources.js';
import {
  pagePartKey,
  partsStandOnce,
  staffPartSchema,
  type ListedPagePart,
  type StaffPagePart,
  type TryPart,
} from './page-parts.js';

/**
 * PAGES-1: pages a company makes for its own people, beside the first pages of
 * roles. One optional v6 key, `ownPages`. A page says who sees it and what
 * stands on it; it is no right, and a part a person may not see is not there.
 * A role's first page can be one of them (`opensFirstFor`).
 */
export const OWN_PAGE_SURFACE_READER = 294;
/** CHAT-BLOCK-1: a page that stands at the side. An older reader refuses it. */
export const SIDE_PAGE_SURFACE_READER = 311;
export const MAX_OWN_PAGES = 64;
export const MAX_OWN_PAGE_PARTS = 12;
/** Each is read whole, as on its own page. */
export const MAX_OWN_PAGE_LISTS = 4;
/** Each is asked again whenever the page is read. */
export const MAX_OWN_PAGE_QUESTIONS = 4;
/** OUTSIDE-1-B1: an older reader would not know a part that asks. */
export const TRY_IT_SURFACE_READER = 322;

const once = (all: readonly unknown[]) => new Set(all).size === all.length;
const roleKey = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);

export const ownPageSchemas = (id: z.ZodType<string>) => ({
  ownPages: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        pageId: id,
        title: z.string().trim().min(1).max(80),
        roles: z
          .array(roleKey)
          .min(1)
          .max(32)
          .refine(once, 'A role is named once'),
        /** The roles that begin with it. */
        opensFirstFor: z
          .array(roleKey)
          .min(1)
          .max(32)
          .refine(once, 'A role is named once')
          .optional(),
        /** In the menu: beside the groups, or in the group of a module. */
        menu: z.strictObject({ module: id.optional() }).optional(),
        /** CHAT-BLOCK-1: it is the panel at the right of every page, for these
         * roles. It has no other place, and it alone may hold nothing: then
         * there is no panel, and no button for it. */
        side: z.literal(true).optional(),
        parts: z
          .array(staffPartSchema(id))
          .max(MAX_OWN_PAGE_PARTS)
          .refine(partsStandOnce, 'A part stands on a page once'),
      }),
    )
    .refine(
      (all) => all.every(({ side, parts }) => side || parts.length > 0),
      'A page shows something',
    )
    .min(1)
    .max(MAX_OWN_PAGES)
    .refine(
      (all) => once(all.map(({ pageId }) => pageId)),
      'A page stands once',
    )
    .optional(),
});
export interface OwnPage {
  readonly schemaVersion: 'v6';
  readonly pageId: string;
  readonly title: string;
  readonly roles: readonly string[];
  readonly opensFirstFor?: readonly string[] | undefined;
  readonly menu?: { readonly module?: string | undefined } | undefined;
  readonly side?: true | undefined;
  readonly parts: readonly StaffPagePart[];
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};

export const ownPagesOf = (def: unknown): readonly OwnPage[] =>
  rows(def, 'ownPages') as unknown as readonly OwnPage[];
export const declaresOwnPages = (def: unknown): boolean =>
  ownPagesOf(def).length > 0;

export const declaresSidePages = (def: unknown): boolean =>
  ownPagesOf(def).some(({ side }) => side);

const tryParts = (page: OwnPage): readonly TryPart[] =>
  page.parts.filter((part): part is TryPart => part.kind === 'try');
/** OUTSIDE-1-B1: the questions its pages ask, by their IDs. */
export const questionsAsked = (def: unknown): ReadonlySet<string> =>
  new Set(
    ownPagesOf(def).flatMap((page) =>
      tryParts(page).map(({ question }) => question),
    ),
  );

/** The page a role begins with, if it is one of these. */
export const ownPageThatOpens = (
  def: unknown,
  role: string,
): OwnPage | undefined =>
  ownPagesOf(def).find((page) => page.opensFirstFor?.includes(role));

export interface OwnPageChoice {
  readonly value: string;
  readonly label: string;
  readonly part: Exclude<
    ListedPagePart,
    { kind: 'records' | 'late' | 'form' | 'dates' | 'basket' }
  >;
  /** The right its rows ask for, where there is one. */
  readonly permissionId: string | null;
}
const ofFirstPage = (choice: FirstPageChoice): readonly OwnPageChoice[] =>
  // Late is a list like any other; its older spelling is not offered.
  choice.part.kind === 'late' ? [] : [{ ...choice, part: choice.part }];

/** What can stand on such a page beside words, by the names people know. */
export const ownPageChoices = (
  def: unknown,
  /** The page itself, which leads nowhere from itself. */
  pageId?: string,
  gone?: ReadonlySet<string>,
): readonly OwnPageChoice[] => [
  ...firstPageChoices(def, gone).flatMap(ofFirstPage),
  // What stands at the side is there already: no button leads to it.
  ...ownPagesOf(def)
    .filter((one) => one.pageId !== pageId && !one.side)
    .map((one) => {
      const part = { kind: 'page' as const, pageId: one.pageId };
      return {
        value: pagePartKey(part),
        label: `Button to the page “${one.title}”`,
        part,
        permissionId: null,
      };
    }),
];

type Shown = { readonly surfaceId: string; readonly viewId?: string };
/**
 * CHAT-BLOCK-1: why a part cannot stand in the narrow place at the side, or
 * null. Only what draws at a width of its own: everything else a page can hold
 * reads there as it does on a phone, and a list shows its first rows.
 */
export const tooWideForSide = (
  def: unknown,
): ((part: StaffPagePart) => string | null) => {
  const drawn = new Set(
    rows(def, 'logicBlocks').flatMap(({ draws }) => {
      const at = draws as Shown | undefined;
      return at ? [`${at.surfaceId} ${at.viewId ?? ''}`] : [];
    }),
  );
  return (part) =>
    part.kind === 'list' && drawn.has(`${part.surface} ${part.view ?? ''}`)
      ? TOO_WIDE
      : null;
};
export const TOO_WIDE =
  'a view that a program of your company draws needs the width of a page';

/**
 * CHAT-BLOCK-1: the talks whose questions wait for a yes in the talk itself, by
 * the label of their source. No list shows those questions, so a panel keeps
 * such a talk: a question that nobody can find is worse than a part too many.
 */
export const talksThatAsk = (
  def: unknown,
): readonly { readonly value: string; readonly label: string }[] =>
  [...formedSources(def).values()].flatMap((source) =>
    source.form.kind === 'talk' &&
    source.form.takes.includes('answer') &&
    standsAnywhere(source)
      ? [
          {
            value: pagePartKey({
              kind: 'known',
              source: source.sourceId,
              show: 'talk',
            }),
            label: source.label,
          },
        ]
      : [],
  );

export interface PageProblem {
  readonly rule: string;
  readonly subject: string;
}

/** The one check of the block; Customize apply and the compiler call it. */
export function ownPageProblem(
  def: unknown,
  goneSources?: ReadonlySet<string>,
): PageProblem | null {
  const pages = ownPagesOf(def);
  if (pages.length === 0) return null;
  const roles = new Map(
    rows(def, 'staffRoles').map((r) => [String(r.roleKey), String(r.label)]),
  );
  const names = new Map(
    rows(def, 'surfaces').map((s) => [String(s.surfaceId), String(s.label)]),
  );
  const modules = new Set(rows(def, 'modules').map((m) => String(m.moduleId)));
  const titles = new Map(pages.map((one) => [one.pageId, one.title]));
  const opens = new Map(
    firstPagesOf(def).map((one) => [one.roleKey, 'a first page of its own']),
  );
  const panels = new Map<string, string>();
  const listed = new Set(
    ownPageChoices(def, undefined, goneSources).map(({ value }) => value),
  );
  let questions: ReadonlyMap<string, ProvidedQuestion> | undefined;
  for (const page of pages) {
    const no = (subject: string, rule: string) => ({ subject, rule });
    const gone = page.roles.find((key) => !roles.has(key));
    if (gone !== undefined)
      return no(
        page.pageId,
        `The page “${page.title}” is for a role that would no longer be there (${gone}). Take that role off the page first.`,
      );
    if (page.side) {
      if (page.menu || page.opensFirstFor)
        return no(
          page.pageId,
          `“${page.title}” is the panel at the right. It is beside every page, so it has no place in the menu and nobody begins with it.`,
        );
      for (const key of page.roles) {
        const other = panels.get(key);
        if (other !== undefined)
          return no(
            page.pageId,
            `“${roles.get(key) ?? key}” has the panel “${other}” already. Change that one.`,
          );
        panels.set(key, page.title);
      }
    }
    for (const key of page.opensFirstFor ?? []) {
      const role = roles.get(key) ?? key;
      if (!page.roles.includes(key))
        return no(
          page.pageId,
          `“${page.title}” cannot open first for “${role}”: that role does not see the page.`,
        );
      const other = opens.get(key);
      if (other !== undefined)
        return no(
          page.pageId,
          `“${role}” opens ${other} first already. Change that page first.`,
        );
      opens.set(key, `“${page.title}”`);
    }
    if (page.menu?.module !== undefined && !modules.has(page.menu.module))
      return no(
        page.pageId,
        `The page “${page.title}” stands in a part of the menu that would no longer be there. Give it another place first.`,
      );
    if (
      page.parts.filter(({ kind }) => kind === 'list').length >
      MAX_OWN_PAGE_LISTS
    )
      return no(
        page.pageId,
        `“${page.title}” can show ${String(MAX_OWN_PAGE_LISTS)} lists. Show the others as a number, or on a page of their own.`,
      );
    if (tryParts(page).length > MAX_OWN_PAGE_QUESTIONS)
      return no(
        page.pageId,
        `“${page.title}” can ask ${String(MAX_OWN_PAGE_QUESTIONS)} questions. Put the others on a page of their own.`,
      );
    for (const part of page.parts) {
      if (part.kind === 'words') continue;
      if (part.kind === 'try') {
        questions ??= engineQuestions(def);
        if (!questions.has(part.question))
          return no(
            page.pageId,
            `“${page.title}” asks a question that nothing would answer any more${part.title ? ` (“${part.title}”)` : ''}. Take it off the page first.`,
          );
        continue;
      }
      if (part.kind === 'page') {
        if (part.pageId === page.pageId)
          return no(page.pageId, `“${page.title}” has a button to itself.`);
        if (pages.find(({ pageId }) => pageId === part.pageId)?.side)
          return no(
            page.pageId,
            `“${page.title}” has a button to a panel, which is beside every page already.`,
          );
        if (!titles.has(part.pageId))
          return no(
            page.pageId,
            `“${page.title}” has a button to a page that would no longer be there. Take it off there first.`,
          );
        continue;
      }
      // What an engine gives is idle once it is gone, as on a first page.
      if (part.kind === 'known' || listed.has(pagePartKey(part))) continue;
      const name = names.get(part.surface);
      return no(
        page.pageId,
        `The page “${page.title}” shows ${name ? `“${name}”` : 'a part'} in a way that would no longer be there. Take that part off the page first.`,
      );
    }
  }
  return null;
}

/** The first pages of roles, and the pages of the company's own. */
export const pagesProblem = (
  def: unknown,
  goneSources?: ReadonlySet<string>,
): PageProblem | null =>
  firstPageProblem(def, goneSources) ?? ownPageProblem(def, goneSources);
