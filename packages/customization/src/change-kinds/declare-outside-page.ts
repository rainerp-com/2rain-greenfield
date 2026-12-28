import { z } from 'zod';
import {
  MAX_OUTSIDE_PAGE_PARTS,
  MAX_OUTSIDE_WORDS,
  outsidePagesOf,
  outsidePartChoices,
} from '../../../canonical-model/src/outside-page.js';
import {
  OUTSIDE_AUDIENCES,
  type OutsideAudience,
} from '../../../canonical-model/src/outside-view.js';
import {
  applyOutsidePage,
  outsidePageWords,
} from '../apply/declare-outside-page.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

const MAX_TEXTS = 8;
interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A new page for these people, or one that stands. */
export interface OutsidePageOffer {
  readonly audience: OutsideAudience;
  readonly parts: readonly Choice[];
  readonly now?: {
    readonly page: string;
    readonly title: string;
    readonly texts: readonly string[];
    readonly parts: readonly string[];
    readonly opensFirst: boolean;
  };
}

/**
 * OUTSIDE-1. The persisted member, and the drafter's input as it is: all of
 * one page. `page` names one that stands; without parts it is taken off.
 */
export const OutsidePagePatch = z.strictObject({
  kind: z.literal('declareOutsidePage'),
  audience: z.enum(OUTSIDE_AUDIENCES),
  /** The page that is changed or taken off; left out for a new one. */
  page: draftId.optional(),
  title: z.string().trim().min(1).max(80).optional(),
  /** A visit begins with this page. */
  opensFirst: z.literal('yes').optional(),
  /** What the page says; `parts` places them, as "text 1", "text 2". */
  texts: z.array(z.string().max(MAX_OUTSIDE_WORDS)).max(MAX_TEXTS).optional(),
  parts: z.array(z.string().min(1).max(400)).max(MAX_OUTSIDE_PAGE_PARTS),
});

export function outsidePageOffers(
  definition: Readonly<Record<string, unknown>>,
): OutsidePageOffer[] {
  const texts = Array.from({ length: MAX_TEXTS }, (_, at) => ({
    value: `text ${String(at + 1)}`,
    label: `Text ${String(at + 1)}`,
  }));
  const partsFor = (audience: OutsideAudience, page?: string) => [
    ...texts,
    ...outsidePartChoices(definition, audience, page).map(
      ({ value, label }) => ({ value, label }),
    ),
  ];
  return OUTSIDE_AUDIENCES.flatMap((audience) => [
    { audience, parts: partsFor(audience) },
    ...outsidePagesOf(definition)
      .filter((one) => one.audience === audience)
      .map((one) => ({
        audience,
        parts: partsFor(audience, one.pageId),
        now: {
          page: one.pageId,
          title: one.title,
          ...outsidePageWords(one),
          opensFirst: one.opensFirst === true,
        },
      })),
  ]);
}

const now = (offer: unknown) => (offer as OutsidePageOffer).now;

export const outsidePageKind = defineChangeKind({
  kind: 'declareOutsidePage',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_OUTSIDE_PAGE_INVALID',
    repairable: true,
    rules: [
      'declareOutsidePage states a whole page: its title, up to eight texts, and up to sixteen parts in their order, each once. A part is a listed value (a view of “Show outside” as cards or as a table, or a button to another page) or "text 1" to "text 8", which places that text. Every text has a place. page names one that stands; left out it is a new one; page without parts takes it off. A page for everyone shows only views for everyone. One page at most has opensFirst. It is refused when it changes nothing. A view or a page that a page still shows cannot be taken away: take it off the page first.',
    ],
  },
  targets: { key: 'outsidePageOffers', offers: outsidePageOffers },
  apply: applyOutsidePage,
  drafter: {
    input: OutsidePagePatch,
    guidance:
      'Use declareOutsidePage for a page of a site or portal. The owner asks for a site, a shop, a landing page, a page of what they rent or sell, or a page where customers find their own records. It shows records only through views of “Show outside”; when the view is not listed, propose declareOutsideView first and the page after it is approved. Write the texts yourself, short and plain, in the words of the business: "# " begins a heading, "- " a line of a list, an empty line a new paragraph. Say nothing that the owner did not tell you: no price, promise, year, number of customers, certificate or praise. A good page begins with one text (a heading and one or two sentences), then the records as cards, then how to reach the company. audience customer is for a page only a signed-in customer opens. To change a page, name it in page and state everything it should have, also what stays: its texts, all parts and opensFirst; with no parts it is taken off. Propose at most one page at a time. No site opens by it and nobody outside sees it: say so, and that staff can look at it as a preview.',
    examples: [
      {
        kind: 'declareOutsidePage',
        audience: 'everyone',
        title: 'Pumps for hire',
        opensFirst: 'yes',
        texts: [
          '# Pumps for hire\nPick a pump and ask us for the days you need it.',
        ],
        parts: ['text 1', 'cards northstar.app:outside_view.custom_example'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Outside page: “${label}”` : 'A page for people outside',
    fields: [
      {
        name: 'title',
        label: 'Name of the page',
        control: 'text',
        maxLength: 80,
        value: (offer) => now(offer)?.title ?? '',
      },
      {
        name: 'opensFirst',
        label: 'A visit begins with this page',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes' }],
        chosen: (offer) => (now(offer)?.opensFirst ? ['yes'] : []),
      },
      {
        name: 'texts',
        label:
          'Texts. “# ” begins a heading, “- ” a line of a list, an empty line a new paragraph',
        control: 'texts',
        places: MAX_TEXTS,
        maxLength: MAX_OUTSIDE_WORDS,
        chosen: (offer) => now(offer)?.texts ?? [],
      },
      {
        name: 'parts',
        label: 'What stands on the page, in this order',
        control: 'ordered',
        places: MAX_OUTSIDE_PAGE_PARTS,
        options: (offer) => (offer as OutsidePageOffer).parts,
        chosen: (offer) => now(offer)?.parts ?? [],
      },
    ],
    offerInput: (offer) => {
      const { audience } = offer as OutsidePageOffer;
      const page = now(offer)?.page;
      return { audience, ...(page && { page }) };
    },
    offerLabel: (offer) => {
      const who =
        (offer as OutsidePageOffer).audience === 'everyone'
          ? 'for everyone'
          : 'for signed-in customers';
      const title = now(offer)?.title;
      return title ? `“${title}”, ${who}: change` : `New page ${who}`;
    },
    seeHref: (offer) => {
      const id = now(offer)?.page;
      return id && `/?${new URLSearchParams({ outside: id }).toString()}`;
    },
    listed: true,
  },
});
