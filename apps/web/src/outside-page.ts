import type { OutsidePage } from '../../../packages/canonical-model/src/outside-page.js';
import type { OutsidePagePart } from '../../../packages/canonical-model/src/page-parts.js';
import type { FormerCosts } from '../../../packages/canonical-model/src/outside-costs.js';
import type { BoundOutsideLinks } from '../../../packages/canonical-model/src/outside-binding.js';
import type {
  OutsideLinked,
  OutsideRecords,
} from '../../../packages/postgres-provider/src/outside-records-read.js';
export type { OutsideLinked } from '../../../packages/postgres-provider/src/outside-records-read.js';
import { DESIGN_TOKENS } from './design-tokens.js';
import type { OutsideDoorWords } from './outside-door.js';
import {
  drawOutsideForm,
  OUTSIDE_FORM_STYLES,
  type OutsideFormShown,
} from './outside-form-parts.js';
import { FONT_STYLESHEET_HREF, registerStaticAsset } from './surface-assets.js';
import { SURFACE_CLIENT_SCRIPT } from './surface-client.js';

/**
 * OUTSIDE-1, slice 3: how a page for people outside is drawn, by the kind of
 * each part. It is a document of its own and not the application with parts
 * left out: no menu, no command, no script. Today only staff open it, as a
 * preview; the public site will draw with the same component. Only the band for
 * staff above the page can hold a button, and then it holds the one script of
 * our pages as well, so that the Enter of a hand scanner presses none.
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

/** One value of a record, as people read it; null: there is none. */
export interface OutsideValue {
  readonly label: string;
  readonly text: string | null;
  /** This part is a picture: its address with us, or null when there is none. */
  readonly picture?: string | null;
  /** What the record is called leads to the record alone. */
  readonly href?: string;
}
/** A part with what it shows, ready to be drawn. */
export type OutsideShown =
  | Extract<OutsidePagePart, { kind: 'words' }>
  | {
      readonly kind: 'records';
      readonly as: 'cards' | 'table';
      readonly title: string;
      /** `unread`: it failed, or is not this person's to see; `whose`: it is
       * for one customer and none is chosen. */
      readonly records:
        readonly (readonly OutsideValue[])[] | 'unread' | 'whose';
      readonly more: boolean;
    }
  /** One record alone; what it is called is the heading of the page. */
  | { readonly kind: 'record'; readonly values: readonly OutsideValue[] }
  | {
      readonly kind: 'lines';
      readonly title: string;
      /** `unread`: they failed, or are not this person's to see. */
      readonly lines: readonly (readonly OutsideValue[])[] | 'unread';
      readonly more: boolean;
      /** For staff who look at the preview: which lines do not go out. */
      readonly note?: string;
    }
  | OutsideFormShown
  | { readonly kind: 'page'; readonly title: string; readonly href: string };

export interface OutsidePreview {
  readonly note: string;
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

const h = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const STYLES = `
*{box-sizing:border-box}
.outside{margin:0;font:16px/1.6 var(--f-ui);color:var(--ink);background:var(--paper)}
.outside a{color:inherit}
.outside :focus-visible{outline:3px solid var(--focus-ring-surface);outline-offset:3px}
.outside-preview{background:var(--ink);color:var(--sheet);font-size:14px;padding:10px 20px;display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center}
.outside-preview p{margin:0}
.outside-preview :focus-visible{outline-color:currentColor}
.outside-preview nav{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
.outside-preview a{min-height:32px;display:inline-flex;align-items:center}
.outside-preview a[aria-current]{font-weight:600;text-decoration:none}
.outside-preview section{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;border-top:1px solid var(--muted);padding-top:8px}
.outside-preview form{display:flex;gap:12px}
.outside-preview button{font:inherit;min-height:36px;padding:0 16px;border:1px solid var(--sheet);border-radius:999px;background:transparent;color:var(--sheet);cursor:pointer}
.outside-head{max-width:1120px;margin:0 auto;padding:28px 24px 0;font-weight:600;letter-spacing:-.01em}
.outside-main{max-width:1120px;margin:0 auto;padding:24px 24px 96px;display:grid;grid-template-columns:minmax(0,1fr);gap:56px}
.outside-words{max-width:680px}
.outside-words h1{font-size:clamp(34px,6vw,60px);line-height:1.05;letter-spacing:-.03em;margin:32px 0 20px;text-wrap:balance}
.outside-words h2,.outside-records h2,.outside-lines h2{font-size:26px;line-height:1.2;letter-spacing:-.02em;margin:0 0 14px;text-wrap:balance}
.outside-words p{margin:0 0 14px;font-size:18px;color:var(--ink-2)}
.outside-words ul{margin:0 0 14px;padding-left:20px;font-size:18px;color:var(--ink-2)}
.outside-cards{list-style:none;margin:0;padding:0;display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}
.outside-cards li{background:var(--sheet);border:1px solid var(--rule);border-radius:16px;padding:22px;display:flex;flex-direction:column;gap:14px}
.outside-cards h3{margin:0;font-size:19px;line-height:1.3;letter-spacing:-.01em;overflow-wrap:anywhere}
.outside-cards dl{margin:auto 0 0;display:grid;gap:8px}
.outside-cards dl div{display:flex;justify-content:space-between;gap:16px;border-top:1px solid var(--rule);padding-top:8px}
.outside-cards dt{color:var(--muted);font-size:14px}
.outside-cards dd{margin:0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.outside-cards .outside-picture{display:grid;place-items:center;width:calc(100% + 44px);max-width:none;margin:-22px -22px 0;aspect-ratio:4/3;object-fit:cover;background:var(--sunk);color:var(--ink-2);font-size:14px;border-radius:15px 15px 0 0}
.outside-cards .outside-picture~.outside-picture{margin-top:0;border-radius:0}
.outside-record{max-width:680px}
.outside-record .outside-picture{display:block;width:100%;max-height:480px;object-fit:contain;background:var(--sunk);border-radius:16px;margin:0 0 20px}
.outside-record span.outside-picture{padding:24px;color:var(--ink-2);text-align:center}
.outside-record dl{margin:0;background:var(--sheet);border:1px solid var(--rule);border-radius:16px;padding:8px 22px}
.outside-record dl div{display:flex;justify-content:space-between;gap:16px;padding:12px 0}
.outside-record dl div+div{border-top:1px solid var(--rule)}
.outside-record dt{color:var(--muted)}
.outside-record dd{margin:0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.outside-table .outside-picture{display:block;width:72px;height:54px;object-fit:cover;border-radius:8px}
.outside-table{overflow-x:auto;background:var(--sheet);border:1px solid var(--rule);border-radius:16px}
.outside-table table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.outside-table th,.outside-table td{text-align:left;padding:13px 18px;border-bottom:1px solid var(--rule)}
.outside-table th{font-size:14px;font-weight:500;color:var(--muted);white-space:nowrap}
.outside-table tbody tr:last-child td{border-bottom:0}
.outside-quiet{color:var(--muted);margin:14px 0 0}
.outside-button{display:inline-flex;align-items:center;min-height:48px;padding:0 24px;border-radius:999px;background:var(--accent);color:var(--on-accent)!important;text-decoration:none;font-weight:600}
/* As in the application: finger-sized on a touch screen, and on a narrow one. */
@media (pointer:coarse),(max-width:900px){.outside-preview a,.outside-cards h3 a,.outside-table td>a{display:inline-flex;align-items:center;min-width:44px;min-height:44px}}
@media (max-width:600px){.outside-main{gap:40px;padding-bottom:64px}}
`;
export const OUTSIDE_STYLESHEET_HREF = registerStaticAsset(
  'outside-page',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(DESIGN_TOKENS + STYLES + OUTSIDE_FORM_STYLES, 'utf8'),
  true,
);

/** The marks a text may have; everything else is plain words. */
function words(text: string, heading: (words: string) => string): string {
  return text
    .split(/\n\s*\n/u)
    .map((block) => {
      const out: string[] = [];
      let list: string[] = [];
      let lines: string[] = [];
      const close = () => {
        if (lines.length) out.push(`<p>${lines.map(h).join('<br>')}</p>`);
        if (list.length)
          out.push(
            `<ul>${list.map((one) => `<li>${h(one)}</li>`).join('')}</ul>`,
          );
        lines = [];
        list = [];
      };
      for (const line of block.split('\n').map((one) => one.trim())) {
        if (line.startsWith('# ')) {
          close();
          out.push(heading(h(line.slice(2).trim())));
        } else if (line.startsWith('- ')) {
          if (lines.length) close();
          list.push(line.slice(2).trim());
        } else if (line) {
          if (list.length) close();
          lines.push(line);
        }
      }
      close();
      return out.join('');
    })
    .join('');
}

/** What a record is called: the first of its values that is no picture. */
export const outsideName = (
  row: readonly OutsideValue[],
): OutsideValue | undefined => row.find((one) => one.picture === undefined);
const nameOf = (row: readonly OutsideValue[]): string =>
  outsideName(row)?.text ?? '';
/** A text, and where it leads to the record, the link to it. */
const linked = (one: OutsideValue | undefined, empty: string) => {
  const text = h(one?.text ?? empty);
  return one?.href ? `<a href="${h(one.href)}">${text}</a>` : text;
};
const picture = (src: string, name: string) =>
  `<img class="outside-picture" loading="lazy" alt="${h(name)}" src="${h(src)}">`;

/** A picture where there is one, or the words why it is not shown. */
const pictures = (row: readonly OutsideValue[]) =>
  row
    .filter((one) => one.picture !== undefined)
    .map((one) =>
      one.picture
        ? picture(one.picture, nameOf(row))
        : `<span class="outside-picture">${h(one.text ?? '')}</span>`,
    );
const facts = (values: readonly OutsideValue[]) =>
  values.length
    ? `<dl>${values.map(({ label, text }) => `<div><dt>${h(label)}</dt><dd>${h(text ?? '–')}</dd></div>`).join('')}</dl>`
    : '';
export const NAMELESS = 'Without a name';
const quiet = (text: string) => `<p class="outside-quiet">${text}</p>`;
const UNREAD = 'This cannot be shown just now.';
const MORE = 'There are more. Ask us.';
const table = (
  title: string,
  rows: readonly [
    readonly OutsideValue[],
    ...(readonly (readonly OutsideValue[])[]),
  ],
) =>
  `<div class="outside-table" tabindex="0" role="region" aria-label="${h(title)}"><table><thead><tr>${rows[0].map(({ label }) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr>${row.map((one) => `<td>${one.picture ? picture(one.picture, nameOf(row)) : linked(one, '–')}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`;

/** One record alone, below its name. */
function record({ values }: Extract<OutsideShown, { kind: 'record' }>): string {
  const name = outsideName(values);
  // A picture there is none of is a gap on a card, and nothing here.
  const seen = pictures(values.filter((one) => one.picture || one.text));
  const said = facts(
    values.filter((one) => one.picture === undefined && one !== name),
  );
  return seen.length || said
    ? `<section class="outside-record" data-outside-part="record">${seen.join('')}${said}</section>`
    : '';
}

function lines(part: Extract<OutsideShown, { kind: 'lines' }>): string {
  const { lines: rows, title } = part;
  const [first, ...rest] = rows === 'unread' ? [] : rows;
  const body =
    rows === 'unread'
      ? quiet(UNREAD)
      : first
        ? table(title, [first, ...rest])
        : part.more
          ? ''
          : quiet('There are no lines.');
  return `<section class="outside-lines" data-outside-part="lines"><h2>${h(title)}</h2>${body}${part.more ? quiet(MORE) : ''}${part.note ? `<aside class="outside-quiet" aria-label="For staff only">For staff only: ${h(part.note)}</aside>` : ''}</section>`;
}

function records(part: Extract<OutsideShown, { kind: 'records' }>): string {
  const { records: rows, title } = part;
  if (typeof rows === 'string')
    return `<section class="outside-records" data-outside-part="records"><h2>${h(title)}</h2>${quiet(rows === 'whose' ? 'Each customer sees their own here.' : UNREAD)}</section>`;
  const [first, ...rest] = rows;
  const body =
    first === undefined
      ? quiet('There is nothing here at the moment.')
      : part.as === 'table'
        ? table(title, [first, ...rest])
        : `<ul class="outside-cards">${rows
            .map((row) => {
              // The first value is what the card is called; an empty one is
              // left out, for a card has room only for what there is.
              // A picture stands above the name, wherever it was chosen.
              const [name, ...others] = row.filter(
                (one) => one.picture === undefined,
              );
              return `<li>${pictures(row).join('')}<h3>${linked(name, NAMELESS)}</h3>${facts(others.filter(({ text }) => text !== null))}</li>`;
            })
            .join('')}</ul>`;
  return `<section class="outside-records" data-outside-part="records"><h2>${h(title)}</h2>${body}${part.more ? quiet(MORE) : ''}</section>`;
}

/** The whole document of one page. */
export function outsideDocument(
  page: Pick<OutsidePage, 'title'>,
  company: string,
  parts: readonly OutsideShown[],
  preview: OutsidePreview,
): string {
  // One main heading: the first the company wrote, else the page's name.
  let main = false;
  const heading = (text: string) => {
    if (main) return `<h2>${text}</h2>`;
    main = true;
    return `<h1>${text}</h1>`;
  };
  const drawn = parts
    .map((part, at) => {
      switch (part.kind) {
        case 'words':
          return `<section class="outside-words" data-outside-part="words">${words(part.text, heading)}</section>`;
        case 'page':
          return `<p data-outside-part="page"><a class="outside-button" href="${h(part.href)}">${h(part.title)}</a></p>`;
        case 'records':
          return records(part);
        case 'record':
          return record(part);
        case 'lines':
          return lines(part);
        case 'form':
        case 'dates':
        case 'basket':
          return drawOutsideForm(h, part, at);
      }
    })
    .join('');
  const title = main
    ? ''
    : `<section class="outside-words">${heading(h(page.title))}</section>`;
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
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="icon" href="data:,"><title>${h(page.title)} · ${h(company)}</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${OUTSIDE_STYLESHEET_HREF}"></head><body class="outside"><aside class="outside-preview" aria-label="Preview" data-outside-preview><p>${h(preview.note)}</p>${choices}<a href="${h(preview.back)}">Back to Customize</a>${door}</aside><header class="outside-head">${h(company)}</header><main class="outside-main">${title}${drawn}</main></body></html>`;
}
