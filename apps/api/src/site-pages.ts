import type { CompanyLook } from '../../../packages/canonical-model/src/company-look.js';
import { escapeHtml as h } from '../../web/src/html.js';
import {
  drawOutsidePage,
  OUTSIDE_ICON_HREF,
  OUTSIDE_STYLESHEET_HREF,
  outsideName,
  outsideText,
  type OutsideAnswer,
  type OutsideDrawing,
  type OutsideShown,
  type OutsideValue,
} from '../../web/src/outside-parts.js';
import {
  OUTSIDE_LANGUAGES,
  OUTSIDE_WORDS,
  type OutsideLanguage,
} from '../../web/src/outside-words.js';
import { FONT_STYLESHEET_HREF } from '../../web/src/surface-assets.js';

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
    };
/** What `platform.outside_page` answers. */
export interface PageAnswer {
  readonly door: string;
  readonly title: string;
  readonly parts: readonly (
    | { readonly kind: 'words'; readonly text: string }
    | {
        readonly kind: 'records';
        readonly view: string;
        readonly as: 'cards' | 'table';
        readonly title: string;
        /** Its records have lines, and so a page of their own. */
        readonly alone: boolean;
      }
    | {
        readonly kind: 'page';
        readonly title: string;
        readonly address: string;
      }
  )[];
}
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
}
/** Where a record and a picture of it are found: enciphered. */
export interface SiteLinks {
  record(view: string, record: string): string;
  picture(view: string, record: string, field: string): string;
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

/** `labels`: of each picture that some record of the list has, so that one
 * without it has a gap there and its columns stay in their place. */
function valuesOf(
  view: string,
  record: RecordAnswer,
  links: SiteLinks,
  language: OutsideLanguage,
  labels: readonly string[],
  alone: boolean,
): readonly OutsideValue[] {
  const values = record.fields.map((one) => said(one, language));
  const name = outsideName(values);
  return [
    ...labels.map((label) => {
      const one = record.pictures?.find((picture) => picture.label === label);
      return {
        label,
        text: null,
        picture: one ? links.picture(view, record.id, one.field) : null,
      };
    }),
    ...values.map((value) =>
      alone && value === name
        ? { ...value, href: links.record(view, record.id) }
        : value,
    ),
  ];
}
const labelsOf = (records: readonly RecordAnswer[]): readonly string[] => [
  ...new Set(
    records.flatMap(({ pictures }) => (pictures ?? []).map((p) => p.label)),
  ),
];

export type SiteDrawing = Pick<
  OutsideDrawing,
  'language' | 'look' | 'parts' | 'title'
>;

/** A page of the company; `read`: what each of its views shows now, null where
 * it shows nothing any more. */
export function drawingOfPage(
  site: Extract<SiteAnswer, { state: 'open' }>,
  page: PageAnswer,
  read: ReadonlyMap<string, RecordsAnswer | null>,
  links: SiteLinks,
): SiteDrawing {
  const language = siteLanguage(site.language);
  const parts = page.parts.map((part): OutsideShown => {
    if (part.kind === 'words') return part;
    if (part.kind === 'page')
      return { kind: 'page', title: part.title, href: `/${part.address}` };
    const { view, as, title, alone } = part;
    const answer = read.get(view);
    const labels = labelsOf(answer?.records ?? []);
    return {
      kind: 'records',
      as,
      title,
      records:
        answer?.records.map((one) =>
          valuesOf(view, one, links, language, labels, alone),
        ) ?? 'unread',
      more: answer?.more ?? false,
    };
  });
  return { title: page.title, look: site.look, language, parts };
}

/** One record of a view, with its lines. */
export function drawingOfRecord(
  site: Pick<Extract<SiteAnswer, { state: 'open' }>, 'language' | 'look'>,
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
    labelsOf([record]),
    false,
  );
  const { lines } = record;
  return {
    title: outsideName(values)?.text ?? OUTSIDE_WORDS[language].nameless,
    look: site.look,
    language,
    parts: [
      { kind: 'record', values },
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

export function sitePage(company: string, drawing: SiteDrawing): string {
  const { attributes, head, header, heading, sections } = drawOutsidePage({
    ...drawing,
    company,
  });
  return `<!doctype html><html ${attributes}><head>${head}</head><body class="outside">${header}<main class="outside-main">${heading}${sections.join('')}</main></body></html>`;
}

/** The two pages that stand in memory and name no company. One answers a wrong
 * address, a record that is not shown, a closed site and a host nobody has; the
 * other says that it comes back. */
const fixed = (word: 'notHere' | 'shortly'): string => {
  const text = OUTSIDE_WORDS.en[word];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="${OUTSIDE_ICON_HREF}"><title>${h(text)}</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${OUTSIDE_STYLESHEET_HREF}"></head><body class="outside"><main class="outside-main"><section class="outside-words"><h1>${h(text)}</h1></section></main></body></html>`;
};
export const NOT_HERE = fixed('notHere');
export const SHORTLY = fixed('shortly');
