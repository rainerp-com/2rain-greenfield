import { z } from 'zod';
import { engineQuestions } from '../../../canonical-model/src/engine-sources.js';
import {
  MAX_FIRST_PAGE_PARTS,
  firstPageChoices,
  firstPagePartKey,
  firstPagesOf,
} from '../../../canonical-model/src/first-page.js';
import {
  MAX_OWN_PAGE_PARTS,
  MAX_OWN_PAGE_QUESTIONS,
  ownPageChoices,
  ownPagesOf,
  ownPageThatOpens,
  talksThatAsk,
  tooWideForSide,
} from '../../../canonical-model/src/own-page.js';
import {
  MAX_ANSWER_WORDS,
  MAX_PAGE_WORDS,
  MOST_TO_ASK,
} from '../../../canonical-model/src/page-parts.js';
import type { EngineCatalogue } from '../../../canonical-model/src/engine-sources.js';
import { unplacedThings } from '../../../canonical-model/src/placed-things.js';
import { applyFirstPage } from '../apply/declare-first-page.js';
import {
  AT_THE_SIDE,
  HOLDS_NOTHING,
  NOT_IN_MENU,
  TOP_OF_MENU,
  menuWord,
} from '../apply/own-page.js';
import {
  pageAskChoices,
  pageFormFields,
  pageFormWords,
  pageTextChoices,
  type PageFormAsk,
  type PageFormChoice as Choice,
  type PageFormLimits,
} from '../page-form.js';
import { defineChangeKind } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

/** One role of the company, what its page can show, and what it shows now. */
interface RolePageOffer {
  readonly roleKey: string;
  readonly roleLabel: string;
  readonly parts: readonly Choice[];
  readonly now: readonly string[];
}
/** PAGES-1: a new page of the company's own, or one that stands. */
interface OwnPageOffer {
  readonly roleKey?: undefined;
  /** CHAT-BLOCK-1: the panel at the right, and what is not offered for it. */
  readonly side?: {
    readonly not: readonly string[];
    /** The parts that stay, for their questions are seen nowhere else. */
    readonly stay: readonly string[];
  };
  readonly roles: readonly Choice[];
  readonly menus: readonly Choice[];
  readonly parts: readonly Choice[];
  /** OUTSIDE-1-B1: what a page can ask; left out where nothing answers. */
  readonly questions?: readonly Choice[];
  /** What stands on the page, in the form's words; nothing for a new one. */
  readonly now: readonly string[];
  readonly page?: {
    readonly page: string;
    readonly title: string;
    readonly roles: readonly string[];
    readonly opensFirstFor: readonly string[];
    readonly menu: string;
    readonly texts: readonly string[];
    readonly asks?: readonly (PageFormAsk | null)[];
  };
}
export type FirstPageOffer = RolePageOffer | OwnPageOffer;

const LIMITS: PageFormLimits = {
  texts: 8,
  characters: MAX_PAGE_WORDS,
  parts: Math.max(MAX_FIRST_PAGE_PARTS, MAX_OWN_PAGE_PARTS),
};
const answerWords = z.string().trim().min(1).max(MAX_ANSWER_WORDS);
const roleKey = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
/**
 * FIRST-PAGE-1. The persisted member, and the drafter's input as it is. With
 * `roleKey` it states the whole first page of that role; without it (PAGES-1)
 * a page of the company's own, `page` naming one that stands. No parts takes
 * the page off.
 */
export const FirstPagePatch = z.strictObject({
  kind: z.literal('declareFirstPage'),
  roleKey: roleKey.optional(),
  page: draftId.optional(),
  title: draftName.optional(),
  /** Who sees it. */
  roles: z.array(roleKey).max(32).optional(),
  /** The roles that begin with it. */
  opensFirstFor: z.array(roleKey).max(32).optional(),
  /** A module, "top", "none", or "side": the panel at the right. */
  menu: z.string().min(1).max(180).optional(),
  /** What the page says; `parts` places them, as "text 1", "text 2". */
  texts: z
    .array(z.string().max(LIMITS.characters))
    .max(LIMITS.texts)
    .optional(),
  /** OUTSIDE-1-B1: what the page asks, and its answers in the company's words;
   * `parts` places them, as "question 1"; null is a place left empty. Closed in
   * the real sign-in by this very word (`staff-review-kinds.ts`). */
  asks: z
    .array(
      z
        .strictObject({
          question: draftId,
          title: draftName.optional(),
          yes: answerWords,
          no: answerWords,
          unsure: answerWords,
          most: z.int().min(1).max(MOST_TO_ASK),
        })
        .nullable(),
    )
    .max(MAX_OWN_PAGE_QUESTIONS)
    .optional(),
  parts: z.array(z.string().min(1).max(800)).max(LIMITS.parts),
});

export function firstPageOffers(
  definition: Readonly<Record<string, unknown>>,
  _past: unknown,
  catalogue: Pick<EngineCatalogue, 'sources'>,
): FirstPageOffer[] {
  const roles = (definition.staffRoles ?? []) as readonly {
    readonly roleKey: string;
    readonly label: string;
    readonly applicationPermissions: 'all' | readonly string[];
  }[];
  if (roles.length === 0) return [];
  // BOOKS-PARTS-1: nothing of a part that is not placed is offered; what stands
  // on a page already stays in its form, and is there again with the part.
  const unplaced = unplacedThings(definition, catalogue);
  const stands = (
    { part, value }: { readonly part: object; readonly value: string },
    now: readonly string[] = [],
  ) =>
    !('surface' in part) ||
    !unplaced.has(String(part.surface)) ||
    now.includes(value);
  const choices = firstPageChoices(definition);
  const pages = firstPagesOf(definition);
  const ofRoles: RolePageOffer[] = roles
    // A role that begins with a page of the company's own has its page.
    .filter((one) => !ownPageThatOpens(definition, one.roleKey))
    .map(({ roleKey: key, label, applicationPermissions: may }) => {
      const now = (pages.find((page) => page.roleKey === key)?.parts ?? []).map(
        firstPagePartKey,
      );
      return {
        roleKey: key,
        roleLabel: label,
        // A part the role has no right to would never be on its page. SMART-LIST-1:
        // Late is a list like any other now; the older part stays where it is.
        parts: choices
          .filter(
            ({ permissionId, part, value }) =>
              stands({ part, value }, now) &&
              (part.kind !== 'late' || now.includes(value)) &&
              (may === 'all' ||
                permissionId === null ||
                may.includes(permissionId)),
          )
          .map(({ value, label: name }) => ({ value, label: name })),
        now,
      };
    })
    .filter(({ parts, now }) => parts.length > 0 || now.length > 0)
    .sort((a, b) => a.roleLabel.localeCompare(b.roleLabel));
  const sees = roles
    .map((one) => ({ value: one.roleKey, label: one.label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const menus = [
    { value: TOP_OF_MENU, label: 'In the menu, above the groups' },
    ...(
      (definition.modules ?? []) as readonly {
        readonly moduleId: string;
        readonly label: string;
      }[]
    ).map((one) => ({
      value: one.moduleId,
      label: `In the menu, under “${one.label}”`,
    })),
    { value: NOT_IN_MENU, label: 'Not in the menu' },
  ];
  const questions = [...engineQuestions(definition).values()].map(
    ({ questionId, label }) => ({ value: questionId, label }),
  );
  const asking = questions.length ? { questions } : {};
  const partsFor = (page?: string, now?: readonly string[]) => [
    ...pageTextChoices(LIMITS),
    ...(questions.length ? pageAskChoices(MAX_OWN_PAGE_QUESTIONS) : []),
    ...ownPageChoices(definition, page)
      .filter((one) => stands(one, now))
      .map(({ value, label }) => ({ value, label })),
  ];
  // CHAT-BLOCK-1: the same form for the panel, without what is too wide for it.
  const wide = tooWideForSide(definition);
  const refused = ownPageChoices(definition).flatMap(({ part, label }) => {
    const why = wide(part);
    return why === null ? [] : [{ label, why }];
  });
  const sideFor = (now?: readonly string[]) => ({
    side: {
      not: refused.map(({ label, why }) => `${label} (${why})`),
      stay: talksThatAsk(definition).map(({ label }) => label),
    },
    menus: [],
    parts: [
      ...pageTextChoices(LIMITS),
      ...ownPageChoices(definition).flatMap(({ part, value, label }) =>
        wide(part) === null && stands({ part, value }, now)
          ? [{ value, label }]
          : [],
      ),
      {
        value: HOLDS_NOTHING,
        label: 'Nothing: no panel, and no button for it in the top bar',
      },
    ],
  });
  const own: OwnPageOffer[] = [
    { roles: sees, menus, parts: partsFor(), ...asking, now: [] },
    { roles: sees, ...sideFor(), now: [] },
    ...ownPagesOf(definition).map((one) => {
      const { texts, parts, asks } = pageFormWords(one.parts);
      return {
        roles: sees,
        ...(one.side
          ? sideFor(parts)
          : { menus, parts: partsFor(one.pageId, parts), ...asking }),
        now: one.side && !parts.length ? [HOLDS_NOTHING] : parts,
        page: {
          page: one.pageId,
          title: one.title,
          roles: one.roles,
          opensFirstFor: one.opensFirstFor ?? [],
          menu: menuWord(one),
          texts,
          ...(asks && { asks }),
        },
      };
    }),
  ];
  return [...ofRoles, ...own];
}

const own = (offer: unknown) => {
  const one = offer as FirstPageOffer;
  return one.roleKey === undefined ? one : undefined;
};
const [texts, parts] = pageFormFields<FirstPageOffer>(
  LIMITS,
  (offer) => ({
    choices: offer.parts,
    now: { texts: own(offer)?.page?.texts ?? [], parts: offer.now },
  }),
  (offer) => own(offer) !== undefined,
);

export const firstPageKind = defineChangeKind({
  kind: 'declareFirstPage',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_FIRST_PAGE_INVALID',
    repairable: true,
    rules: [
      'declareFirstPage states a whole page: listed parts, each once, at most twelve, in the order they stand on it; no parts takes it off. With roleKey it is the first page of that role, of parts alone. Without roleKey it is a page of the company’s own: title and roles (listed role keys) are needed for a new one; page names one that stands, and then what is left out of title, roles, opensFirstFor, menu and texts stays as it is. opensFirstFor holds only roles that see the page, and a role begins with one page. menu is a listed place, or "side" for the panel at the right of every page: a role has one, it has no opensFirstFor, and as its only part "nothing" leaves neither panel nor button. A talk that asks for a yes stays in it. At most four lists. "text 1" to "text 8" place the texts, and every text has a place; so do "question 1" to "question 4" with asks, each a listed question with the words for yes, no and unsure and the highest number that may be asked (most). It is refused when it changes nothing. A list, a saved view, a report, a form, a page, what a question asks about or what gives the rows of a list that a page still shows cannot be taken away: take it off the page first.',
    ],
  },
  targets: { key: 'firstPageOffers', offers: firstPageOffers },
  apply: applyFirstPage,
  drafter: {
    input: FirstPagePatch,
    guidance:
      'Use declareFirstPage for their own desk, cockpit or dashboard, or what a role meets first. It is a page or screen where people see and act. A new page: title, roles (listed keys of who sees it), parts, and opensFirstFor for the roles that should begin with it. To change it: page, and every part it should have, also those there now; title, roles, menu and texts that you leave out stay. parts are listed values in the order the owner wants: a number of records or a sum (card), a list with its filters and buttons (list), a report with its chart, a button that makes a record (create), a button to another page (page). A tile pressed filters the list of the same name on the page, so put both there; a record opens beside the list. "text 1" places the first of texts; write a text only when asked for one. asks is for "let us try whether something is free" or what a time would cost: choose the listed question, and most 1 unless they say more; asking saves and holds nothing. What is late, or waits, is a list of its own like any other (saveListView over a source): make it first, then show it here. With roleKey instead, and parts alone, it is the older first page of one role, which shows the first rows of a list; use it only to change a page listed so. With menu "side" the page is the panel at the right, beside every page, for its roles: state its parts, the chat with the AI among them; a list shows its first rows there. Without one a role has the panel as it comes. No parts takes a page off. Each part is shown only as far as the person’s own rights go; publishing gives nobody a right and changes no record.',
    examples: [
      {
        kind: 'declareFirstPage',
        roleKey: 'office',
        parts: [
          'card northstar.app:surface.custom_late_list',
          'list northstar.app:surface.custom_example_list',
          'create northstar.app:surface.custom_example_form',
        ],
      },
      {
        kind: 'declareFirstPage',
        title: 'Counter',
        roles: ['office'],
        opensFirstFor: ['office'],
        parts: [
          'card northstar.app:surface.custom_example_list',
          'list northstar.app:surface.custom_example_list',
        ],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Page: “${label}”` : 'A page of your own, or the first of a role',
    fields: [
      {
        name: 'title',
        label: 'Name of the page',
        control: 'text',
        maxLength: 80,
        now: (offer) => own(offer)?.page?.title ?? '',
        shown: (offer) => own(offer) !== undefined,
      },
      {
        name: 'roles',
        label: 'Who sees it',
        control: 'checkboxes',
        options: (offer) => own(offer)?.roles ?? [],
        chosen: (offer) => own(offer)?.page?.roles ?? [],
        shown: (offer) => own(offer) !== undefined,
      },
      {
        name: 'opensFirstFor',
        label: 'Who begins with it',
        control: 'checkboxes',
        options: (offer) => own(offer)?.roles ?? [],
        chosen: (offer) => own(offer)?.page?.opensFirstFor ?? [],
        shown: (offer) => own(offer) !== undefined && !own(offer)?.side,
      },
      {
        name: 'menu',
        label: 'Its place',
        control: 'select',
        options: (offer) => own(offer)?.menus ?? [],
        now: (offer) => own(offer)?.page?.menu ?? TOP_OF_MENU,
        shown: (offer) => own(offer) !== undefined && !own(offer)?.side,
      },
      texts,
      {
        name: 'asks',
        label: 'Question',
        control: 'groups',
        places: MAX_OWN_PAGE_QUESTIONS,
        shown: (offer) => (own(offer)?.questions?.length ?? 0) > 0,
        groups: (offer) =>
          (own(offer)?.page?.asks ?? []).map((one) =>
            Object.fromEntries(
              Object.entries(one ?? {}).map(([name, value]) => [
                name,
                String(value),
              ]),
            ),
          ),
        of: [
          {
            name: 'question',
            label: 'What it asks',
            control: 'select',
            options: (offer) => own(offer)?.questions ?? [],
          },
          {
            name: 'title',
            label: 'Heading (empty: the question itself)',
            control: 'text',
            maxLength: 80,
          },
          {
            name: 'yes',
            label: 'Said for yes (a price needs none)',
            control: 'text',
            maxLength: MAX_ANSWER_WORDS,
            starts: 'Yes',
          },
          {
            name: 'no',
            label: 'Said for no (a price needs none)',
            control: 'text',
            maxLength: MAX_ANSWER_WORDS,
            starts: 'No',
          },
          {
            name: 'unsure',
            label: 'Said when it cannot be told',
            control: 'text',
            maxLength: MAX_ANSWER_WORDS,
            starts: 'Ask us',
          },
          {
            name: 'most',
            label:
              'Highest number that may be asked of one thing. Of what is free, asking for 1, 2, 3 and so on up to it finds how many there are; of a price it finds nothing',
            control: 'number',
            starts: '1',
          },
        ],
      },
      parts,
    ],
    offerInput: (offer) => {
      const one = offer as FirstPageOffer;
      return one.roleKey !== undefined
        ? { roleKey: one.roleKey }
        : one.page
          ? { page: one.page.page }
          : one.side
            ? { menu: AT_THE_SIDE }
            : {};
    },
    offerLabel: (offer) => {
      const one = offer as FirstPageOffer;
      if (one.roleKey === undefined)
        return one.page
          ? `“${one.page.title}”: change${one.side ? ' (the panel at the right)' : ''}`
          : one.side
            ? 'The panel at the right, for a role'
            : 'New page';
      return `${one.roleLabel}${one.now.length ? ' (has a page now)' : ''}`;
    },
    offerNote: (offer) => {
      const side = own(offer)?.side;
      return side
        ? `It is beside every page for the roles you tick; a role without one has the panel as it comes. The place is narrow: a list shows its first rows and opens whole at a press. ${side.not.length ? `Not offered here: ${side.not.join('; ')}.` : 'Everything a page can hold can stand here now.'}${side.stay.map((one) => ` “${one}” stays in it: what it wants to do waits there for a yes, and no other list shows that yet.`).join('')}`
        : null;
    },
    listed: true,
  },
});
