import type { FormerCosts } from '../../../packages/canonical-model/src/outside-costs.js';
import type { BoundOutsideLinks } from '../../../packages/canonical-model/src/outside-binding.js';
import type {
  OutsideLinked,
  OutsideRecords,
} from '../../../packages/postgres-provider/src/outside-records-read.js';
export type { OutsideLinked } from '../../../packages/postgres-provider/src/outside-records-read.js';
import type { OutsideDoorWords } from './outside-door.js';
import {
  drawOutsidePage,
  type OutsideDrawing,
  type OutsideShown,
} from './outside-parts.js';
import type { OutsideAsked } from './outside-seek.js';
import {
  drawOutsideForm,
  OUTSIDE_FORM_STYLES,
  type OutsideFormShown,
} from './outside-form-parts.js';
import { escapeHtml as h } from './html.js';
import { registerStaticAsset } from './surface-assets.js';
import { SURFACE_CLIENT_SCRIPT } from './surface-client.js';

/**
 * OUTSIDE-1, slice 3: a page for people outside as staff see it before anybody
 * does. The page itself is drawn by the shared part (outside-parts.ts), as the
 * public site will draw it; what is here stands around it, for staff alone: the
 * band above, and a word beside a part. Only that band can hold a button, and
 * then it holds the one script of our pages as well, so that the Enter of a
 * hand scanner presses none.
 *
 * All of it comes in as words. Nothing here reads, and every word is escaped.
 */
export const OUTSIDE_PARAMETER = 'outside';
export const CUSTOMER_PARAMETER = 'customer';

export interface OutsideRecordsPageGateway {
  formerCosts(view: never): Promise<FormerCosts>;
  read(
    view: never,
    request: {
      readonly company: string;
      readonly viewId: string;
      readonly customer: string | null;
      readonly record?: string | null;
      readonly asked?: OutsideAsked & { readonly after?: string | null };
    },
  ): Promise<OutsideRecords>;
  linked(
    view: never,
    request: {
      readonly company: string;
      readonly links: BoundOutsideLinks;
      readonly recordIds: readonly string[];
      readonly customer: string | null;
      readonly withinMs: number;
    },
  ): Promise<OutsideLinked>;
}

/** A part of the page, and what staff read beside it: which lines do not go
 * out. The page itself does not say it. */
export type OutsidePreviewed =
  (OutsideShown & { readonly note?: string }) | OutsideFormShown;
const isForm = (part: OutsidePreviewed): part is OutsideFormShown =>
  'form' in part;

export interface OutsidePreview {
  readonly note: string;
  /** Values that the page does not show, or not as people outside read them:
   * why, and what each is called and where it stands. The page itself does not
   * say it. */
  readonly leftOut?: readonly {
    readonly why: string;
    readonly names: readonly string[];
  }[];
  /** What the person can choose: the company, and whose page it is. */
  readonly choices: readonly {
    readonly label: string;
    readonly options: readonly {
      readonly label: string;
      readonly href: string;
      readonly current: boolean;
    }[];
  }[];
  readonly back: string;
  /** Whether these pages are open to people outside; none where that is not
   * offered. */
  readonly door?: OutsideDoorWords;
}

const STYLES = `
.outside-preview{background:var(--ink);color:var(--sheet);font-size:14px;padding:10px 20px;display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center}
.outside-preview p{margin:0}
.outside-preview :focus-visible{outline-color:currentColor}
.outside-preview nav{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
.outside-preview a{min-width:44px;min-height:44px;display:inline-flex;align-items:center}
.outside-preview a[aria-current]{font-weight:600;text-decoration:none}
.outside-preview section{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;border-top:1px solid var(--muted);padding-top:8px}
.outside-preview form{display:flex;gap:12px}
.outside-preview button{font:inherit;min-height:44px;padding:0 16px;border:1px solid var(--sheet);border-radius:999px;background:transparent;color:var(--sheet);cursor:pointer}
.outside-lines+.outside-beside{margin-top:-42px}
@media (max-width:600px){.outside-lines+.outside-beside{margin-top:-26px}}
`;
const PREVIEW_STYLESHEET_HREF = registerStaticAsset(
  'outside-preview',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(STYLES + OUTSIDE_FORM_STYLES, 'utf8'),
  true,
);

/** The whole document of one page, with the band for staff around it. */
export function outsideDocument(
  page: Pick<OutsideDrawing, 'title' | 'look' | 'language'>,
  company: string,
  parts: readonly OutsidePreviewed[],
  preview: OutsidePreview,
): string {
  const drawn = drawOutsidePage({
    ...page,
    company,
    parts: parts.map((part) =>
      isForm(part) ? { kind: 'words' as const, text: '' } : part,
    ),
  });
  const sections = drawn.sections.map((section, at) => {
    const part = parts[at]!;
    // OUTSIDE-1-C6: a form is no part of the public site's program yet, for
    // nothing can be sent there. The preview alone draws it.
    if (isForm(part)) return drawOutsideForm(h, part, at);
    const { note } = part;
    return note
      ? `${section}<aside class="outside-quiet outside-beside" aria-label="For staff only">For staff only: ${h(note)}</aside>`
      : section;
  });
  const leftOut = (preview.leftOut ?? [])
    .map(
      ({ why, names }) =>
        `<p data-outside-left-out>${h(`${why}: ${names.join(', ')}`)}</p>`,
    )
    .join('');
  const choices = preview.choices
    .map(
      ({ label, options }) =>
        `<nav aria-label="${h(label)}"><span>${h(label)}:</span>${options
          .map(
            (one) =>
              `<a href="${h(one.href)}"${one.current ? ' aria-current="true"' : ''}>${h(one.label)}</a>`,
          )
          .join('')}</nav>`,
    )
    .join('');
  const door = preview.door
    ? `<section aria-label="Open or closed" data-outside-door>${preview.door.said.map((one) => `<p>${h(one)}</p>`).join('')}${preview.door.sign ? `<p><span data-staff-decisions>${h(preview.door.sign)}</span></p>` : ''}${
        preview.door.buttons.length
          ? `<form method="post">${preview.door.buttons.map((one) => `<button name="outsideDoor" value="${one.press}">${h(one.label)}</button>`).join('')}</form><script>${SURFACE_CLIENT_SCRIPT}</script>`
          : ''
      }</section>`
    : '';
  return `<!doctype html><html ${drawn.attributes}><head>${drawn.head}<meta name="robots" content="noindex"><link rel="stylesheet" href="${PREVIEW_STYLESHEET_HREF}"></head><body class="outside"><aside class="outside-preview" aria-label="Preview" data-outside-preview><p>${h(preview.note)}</p>${leftOut}${choices}<a href="${h(preview.back)}">Back to Customize</a>${door}</aside>${drawn.header}<main class="outside-main">${drawn.heading}${sections.join('')}</main></body></html>`;
}
