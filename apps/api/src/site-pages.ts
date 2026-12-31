import type { CompanyLook } from '../../../packages/canonical-model/src/company-look.js';
import {
  BASKET,
  drawOutsidePage,
  outsideName,
  outsideText,
  type OutsideAnswer,
  type OutsideDrawing,
  type OutsideShown,
  type OutsideValue,
} from '../../web/src/outside-parts.js';
import {
  outsideSeek,
  type OutsideAsked,
  type OutsideLooking,
} from '../../web/src/outside-seek.js';
import {
  OUTSIDE_LANGUAGES,
  OUTSIDE_WORDS,
  type OutsideLanguage,
  type OutsideWordKey,
} from '../../web/src/outside-words.js';

/**
 * OUTSIDE-1, the public site: what the visitor's functions answer, put into the
 * words of a page and drawn by the shared part (outside-parts.ts). It knows the
 * kinds of parts and of fields alone, and it has no other way to make a word: a
 * value without one is left out, and nothing moves into its place.
 */

/** What `platform.outside_site` answers. */
export type SiteAnswer =
  | { readonly state: 'none' | 'shortly'; readonly language: string }
  | {
      readonly state: 'open';
      readonly language: string;
      readonly door: string;
      readonly name: string | null;
      readonly look: CompanyLook | null;
      readonly first: string;
      /** The views whose records people may keep. */
      readonly baskets?: readonly string[];
    };
type OpenSite = Extract<SiteAnswer, { state: 'open' }>;
/** What `platform.guest_kept` answers. */
export type BasketAnswer =
  | Exclude<SiteAnswer, OpenSite>
  | (OpenSite & {
      readonly guest: boolean;
      readonly again: boolean;
      readonly days: number;
      readonly lines: readonly {
        readonly view: string;
        readonly record: string;
        readonly many: number;
        /** None: it is not shown any more. */
        readonly fields?: readonly Said[];
        readonly alone?: boolean;
      }[];
    });
/** What `platform.outside_page` answers. */
export interface PageAnswer {
  readonly door: string;
  readonly title: string;
  readonly parts: readonly (
    | { readonly kind: 'words'; readonly text: string }
    | ({
        readonly kind: 'records';
        readonly view: string;
        readonly as: 'cards' | 'table';
        readonly title: string;
        /** Its records have lines, and so a page of their own. */
        readonly alone: boolean;
      } & OutsideLooking)
    | {
        readonly kind: 'page';
        readonly title: string;
        readonly address: string;
      }
  )[];
}
type PicturePlace = NonNullable<RecordAnswer['pictures']>[number];
type Said = OutsideAnswer & { readonly label: string };
/** What `outside_record` answers, and `outside_records` for each. */
export interface RecordAnswer {
  readonly id: string;
  readonly fields: readonly Said[];
  readonly pictures?: readonly {
    readonly field: string;
    readonly label: string;
  }[];
  readonly lines?: {
    readonly label: string;
    readonly lines: readonly { readonly fields: readonly Said[] }[];
    readonly more: boolean;
  };
}
export interface RecordsAnswer {
  readonly records: readonly RecordAnswer[];
  readonly more: boolean;
  /** The record it should have gone on from is not shown any more, so these
   * are from the beginning. */
  readonly changed?: true;
}
/** What a request asks of one view of a page. */
export interface SiteAsked {
  readonly view: string;
  readonly asked: OutsideAsked;
  /** It goes on from a record: this one, or one whose address is nothing. */
  readonly after?: string | null;
}
/** The views of a page, each once, in the order they stand there. */
export const viewsOf = ({ parts }: PageAnswer) =>
  parts
    .flatMap((part) => (part.kind === 'records' ? [part] : []))
    .filter(
      ({ view }, at, all) => all.findIndex((one) => one.view === view) === at,
    );
/** Where a record and a picture of it are found: enciphered. */
export interface SiteLinks {
  record(view: string, record: string): string;
  picture(view: string, record: string, field: string): string;
  /** Where the page after this record goes on. */
  next(view: string, record: string): string;
  /** What a press names that keeps it. */
  keep(view: string, record: string): string;
}

export const siteLanguage = (language: string): OutsideLanguage =>
  OUTSIDE_LANGUAGES.find((one) => one === language) ?? 'en';

const said = (
  { label, ...answer }: Said,
  language: OutsideLanguage,
): OutsideValue => {
  const text = outsideText(answer, language);
  return text === undefined
    ? { label, text: null, leftOut: true }
    : { label, text };
};

/** `pictures`: the places of a picture that some record of the list fills, so
 * that one without it has a gap there and its columns stay in their place. */
function valuesOf(
  view: string,
  record: RecordAnswer,
  links: SiteLinks,
  language: OutsideLanguage,
  pictures: readonly PicturePlace[],
  alone: boolean,
): readonly OutsideValue[] {
  const values = record.fields.map((one) => said(one, language));
  const name = outsideName(values);
  return [
    ...pictures.map(({ field, label }) => ({
      label,
      text: null,
      picture: record.pictures?.some((one) => one.field === field)
        ? links.picture(view, record.id, field)
        : null,
    })),
    ...values.map((value) =>
      alone && value === name
        ? { ...value, href: links.record(view, record.id) }
        : value,
    ),
  ];
}
/** By their field, for two can be called the same. Each record names its own in
 * the order of the view, so one that only some have stands after the one that
 * comes before it there. */
function picturePlaces(
  records: readonly RecordAnswer[],
): readonly PicturePlace[] {
  const places: PicturePlace[] = [];
  for (const { pictures = [] } of records) {
    let after = -1;
    for (const one of pictures) {
      const at = places.findIndex(({ field }) => field === one.field);
      if (at < 0) places.splice((after += 1), 0, one);
      else after = at;
    }
  }
  return places;
}

export type SiteDrawing = Pick<
  OutsideDrawing,
  'basket' | 'language' | 'look' | 'parts' | 'title'
>;

const basketOf = ({ baskets }: Pick<OpenSite, 'baskets'>) =>
  baskets?.length ? { basket: BASKET.page } : {};

/** What this browser kept, with what is shown of it now. */
export function drawingOfBasket(
  site: Extract<BasketAnswer, { state: 'open' }>,
  links: SiteLinks,
): SiteDrawing {
  const language = siteLanguage(site.language);
  return {
    title: OUTSIDE_WORDS[language].basket,
    look: site.look,
    language,
    basket: BASKET.page,
    parts: [
      {
        kind: 'basket',
        guest: site.guest,
        again: site.again,
        days: site.days,
        lines: site.lines.map(({ view, record, many, fields, alone }) => ({
          values: fields
            ? valuesOf(
                view,
                { id: record, fields },
                links,
                language,
                [],
                alone ?? false,
              )
            : null,
          press: links.keep(view, record),
          many,
        })),
      },
    ],
  };
}

/** A page of the company at its address; `read`: what each of its views shows now, null where
 * it shows nothing any more. */
export function drawingOfPage(
  site: OpenSite,
  page: PageAnswer,
  read: ReadonlyMap<string, RecordsAnswer | null>,
  links: SiteLinks,
  address: string,
  asked: SiteAsked | null,
): SiteDrawing {
  const language = siteLanguage(site.language);
  const views = viewsOf(page);
  const parts = page.parts.map((part): OutsideShown => {
    if (part.kind === 'words') return part;
    if (part.kind === 'page')
      return { kind: 'page', title: part.title, href: `/${part.address}` };
    const { view, as, title, alone } = part;
    const answer = read.get(view);
    const pictures = picturePlaces(answer?.records ?? []);
    const list = views.findIndex((one) => one.view === view);
    const mine = asked?.view === view ? asked : null;
    const last = answer?.more ? answer.records.at(-1) : undefined;
    return {
      kind: 'records',
      as,
      title,
      records:
        answer?.records.map((one) =>
          valuesOf(view, one, links, language, pictures, alone),
        ) ?? 'unread',
      more: answer?.more ?? false,
      ...(site.baskets?.includes(view) && {
        keep: answer?.records.map(({ id }) => links.keep(view, id)) ?? [],
      }),
      seek: outsideSeek(
        list + 1,
        part,
        mine?.asked ?? {},
        { address },
        {
          on: mine?.after !== undefined,
          changed: mine?.after === null || answer?.changed === true,
          after: last ? links.next(view, last.id) : null,
        },
      ),
      ...(views[list] !== part && { again: true as const }),
    };
  });
  return {
    title: page.title,
    look: site.look,
    language,
    parts,
    ...basketOf(site),
  };
}

/** One record of a view, with its lines. */
export function drawingOfRecord(
  site: Pick<OpenSite, 'baskets' | 'language' | 'look'>,
  view: string,
  record: RecordAnswer,
  links: SiteLinks,
): SiteDrawing {
  const language = siteLanguage(site.language);
  const values = valuesOf(
    view,
    record,
    links,
    language,
    record.pictures ?? [],
    false,
  );
  const { lines } = record;
  return {
    title: outsideName(values)?.text ?? OUTSIDE_WORDS[language].nameless,
    look: site.look,
    language,
    ...basketOf(site),
    parts: [
      {
        kind: 'record',
        values,
        ...(site.baskets?.includes(view) && {
          keep: links.keep(view, record.id),
        }),
      },
      ...(lines
        ? [
            {
              kind: 'lines' as const,
              title: lines.label,
              lines: lines.lines.map(({ fields }) =>
                fields.map((one) => said(one, language)),
              ),
              more: lines.more,
            },
          ]
        : []),
    ],
  };
}

export function sitePage(company: string | null, drawing: SiteDrawing): string {
  const { attributes, head, header, heading, sections } = drawOutsidePage({
    ...drawing,
    company,
  });
  return `<!doctype html><html ${attributes}><head>${head}</head><body class="outside">${header}<main class="outside-main">${heading}${sections.join('')}</main></body></html>`;
}

/** The pages that stand in memory and name no company, drawn as every other
 * one. One answers a wrong address, a record that is not shown, a closed site
 * and a host nobody has; another says that it comes back. */
const fixed = (
  word: OutsideWordKey,
  parts: SiteDrawing['parts'] = [],
  second?: OutsideWordKey,
) =>
  sitePage(null, {
    title: OUTSIDE_WORDS.en[word],
    language: 'en',
    parts: [
      ...(second
        ? [{ kind: 'words' as const, text: OUTSIDE_WORDS.en[second] }]
        : []),
      ...parts,
    ],
  });
export const NOT_HERE = fixed('notHere');
export const SHORTLY = fixed('shortly');
/** To whoever asks too often. */
export const TOO_MANY = fixed('tooMany');

/** What a press meets that did nothing, or nobody knows what: the same press
 * stands there again, with what was typed. */
export interface PressedAgain {
  readonly to: string;
  readonly held: readonly (readonly [string, string])[];
}
const toBasket = {
  kind: 'page' as const,
  title: OUTSIDE_WORDS.en.basket,
  href: BASKET.page,
};
export const notDonePage = (
  again: PressedAgain,
  why: 'notDone' | 'tooMany' = 'notDone',
): string =>
  fixed(
    why,
    [{ kind: 'press', ...again }],
    why === 'notDone' ? undefined : 'notDone',
  );
export const UNSURE = fixed('unsure', [toBasket]);
const forget = { kind: 'press' as const, to: BASKET.forget, held: [] };
/** "Empty and forget me" whose answer was lost: the same press again does no
 * harm where it was done. */
export const UNSURE_FORGOTTEN = fixed('unsure', [forget, toBasket]);
/** The basket cannot be read; what stands there can be emptied all the same. */
export const BASKET_SHORTLY = fixed('shortly', [{ ...forget, says: 'forget' }]);
export const EMPTIED = fixed('emptied');
/** It cannot be kept: it is not shown any more, or the basket is full. */
export const NOT_KEPT = Object.freeze({
  gone: fixed('gone', [toBasket]),
  full: fixed('full', [toBasket]),
});
