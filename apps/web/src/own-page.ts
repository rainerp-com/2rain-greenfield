import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

import type { RegisteredReport } from '../../../packages/canonical-model/src/declared-report.js';
import { escapeHtml as h } from './html.js';
import { OWN_FRAME_SCRIPT } from './own-page-client.js';
import { registerStaticAsset } from './surface-assets.js';

/**
 * PAGES-1: a page the company made for its own people, by the kind of each
 * part. Nothing is drawn twice: a list is the list's own page asked for as a
 * piece, and the record at the side is its own page in a frame of ours. This
 * file knows the address of such a page, the place of a piece on it and what a
 * page of ours leaves away in a frame. It names no list, record type or page.
 */
export const OWN_PAGE_PARAMETER = 'own';
/** `at.<part>`: how one list of the page is read now. */
export const PLACE_STATE = 'at.';
/** `typing.<part>`: a row that is open to be typed in. No address keeps it. */
export const PLACE_TYPING = 'typing.';
/** The record or empty form beside the page. */
export const SHOWN_RECORD = 'show';

/**
 * How a page is asked for: as a piece of a company's own page, or by a frame of
 * our own site. Neither has the menu, the top bar or their reads.
 */
export type DrawnAs = 'piece' | 'frame';
const asked = new AsyncLocalStorage<DrawnAs>();
export const drawnAs = (): DrawnAs | undefined => asked.getStore();
export const drawAs = <T>(as: DrawnAs, work: () => T): T => asked.run(as, work);
/** The empty forms a page has a button of its own for: its lists offer none. */
const creates = new AsyncLocalStorage<ReadonlySet<string>>();
export const createStandsOnPage = (formId: string): boolean =>
  creates.getStore()?.has(formId) ?? false;
export const besideCreates = <T>(
  forms: ReadonlySet<string>,
  work: () => T,
): T => creates.run(forms, work);

/** Why a bar pressed would leave a list with other records than it counted, in
 * words that go on from "because"; null where the list can be kept to them. */
export function whyBarsStandApart(
  {
    revision: { body },
    columns,
  }: Pick<RegisteredReport, 'revision' | 'columns'>,
  list: {
    /** Both are cut by the design in the same way. */
    readonly sameRecords: boolean;
    /** The stages and choices it can be kept to. */
    readonly fields: ReadonlySet<string>;
  },
): string | null {
  const of = (one: object): string | null =>
    'kind' in one &&
    one.kind === 'direct' &&
    'fieldId' in one &&
    !('via' in one && one.via)
      ? String(one.fieldId)
      : null;
  const by = body.dimensions.map(of);
  const { voidPapers } = body as { voidPapers?: { fieldId: string } };
  if (body.source.grain !== 'record')
    return 'the bars count lines and the list shows whole records';
  if (!list.sameRecords)
    return 'the report and the list do not hold the same records';
  if (voidPapers && !by.includes(voidPapers.fieldId))
    return 'the bars leave void papers out and the list shows them too';
  if (columns.some(({ currency }) => currency?.kind === 'stored'))
    return 'a bar adds up one currency and the list shows all of them';
  if (
    'columns' in body ||
    !by.length ||
    by.some((field) => field === null || !list.fields.has(field))
  )
    return 'the list cannot be kept to what the bars go by';
  return null;
}
/** The line under the bars, where no list of the page is filtered by them. */
export const barsWords = (
  lists: readonly (string | null | undefined)[],
): string | null => {
  const [why] = lists.flatMap((one) => (typeof one === 'string' ? [one] : []));
  return why === undefined || lists.includes(null)
    ? null
    : `A bar does not filter the list on this page, because ${why}.`;
};

type Headers = Readonly<Record<string, string | string[] | undefined>>;
/** Whether a frame of our own site asks. A missing header is a no, so no other
 * site can hold a page of ours. */
export const asksInOurFrame = (headers: Headers): boolean =>
  headers['sec-fetch-dest'] === 'iframe' &&
  headers['sec-fetch-site'] === 'same-origin';

/** A short name for the place of a part, the same whatever its number. */
export const placeOf = (partKey: string): string =>
  'p' + createHash('sha256').update(partKey).digest('hex').slice(0, 10);

const NAMED = new Set([
  'id',
  'for',
  'form',
  'list',
  'headers',
  'aria-activedescendant',
  'aria-controls',
  'aria-describedby',
  'aria-labelledby',
  'aria-owns',
]);
/** A tag with its attributes. The pages write text and values escaped, so a `<`
 * begins a tag and a quote ends a value. */
const TAG = /<(\/?)([a-z][a-z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/giu;
const ATTRIBUTE =
  /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/gu;
const plain = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

type Attributes = Map<string, string | null>;
const attributesOf = (text: string): Attributes =>
  new Map(
    [...text.matchAll(ATTRIBUTE)].map((found) => [
      found[1]!,
      found[2] ?? found[3] ?? found[4] ?? null,
    ]),
  );
const written = (all: Attributes) =>
  [...all]
    .map(([name, value]) =>
      value === null ? ` ${name}` : ` ${name}="${value}"`,
    )
    .join('');
/** Each tag as `change` leaves it; one it does not touch keeps its bytes. */
function eachTag(
  html: string,
  change: (
    name: string,
    attributes: Attributes,
  ) => { readonly name?: string; readonly changed: boolean },
): string {
  return html.replace(TAG, (tag, end: string, name: string, rest: string) => {
    if (end) {
      const next = change(`/${name.toLowerCase()}`, new Map());
      return next.name ? `<${next.name}>` : tag;
    }
    const attributes = attributesOf(rest.replace(/\/\s*$/u, ''));
    const next = change(name.toLowerCase(), attributes);
    if (!next.changed && !next.name) return tag;
    return `<${next.name ?? name}${written(attributes)}${/\/\s*$/u.test(rest) ? '/' : ''}>`;
  });
}

export interface Placed {
  readonly place: string;
  /** The list's own address, with how it is read now. */
  readonly address: string;
  readonly surfaceId: string;
  /** The parameters that say how the list is read, and whose it is. */
  readonly reads: ReadonlySet<string>;
  /** The address the panel opens for a link, or null where it is none. */
  readonly opens: (link: URLSearchParams) => string | null;
}
/**
 * A list's own drawing at one place of a page: everything that names something
 * inside it names it at this place, so a list can stand on a page twice; every
 * form says where it is sent; and a link says what it is to the page: another
 * way to read this list, or something the panel opens. Its addresses stay.
 */
export function atPlace(html: string, at: Placed): string {
  return eachTag(html, (name, attributes) => {
    let changed = false;
    const set = (key: string, value: string) => {
      attributes.set(key, value);
      changed = true;
    };
    for (const [key, value] of [...attributes]) {
      if (value === null || !NAMED.has(key)) continue;
      set(
        key,
        value
          .split(/\s+/u)
          .filter(Boolean)
          .map((id) => `${id}-${at.place}`)
          .join(' '),
      );
    }
    if (name === 'form' && !attributes.has('action'))
      set('action', h(at.address));
    if (name === 'a') {
      const href = plain(attributes.get('href') ?? '');
      if (href.startsWith('#') && href.length > 1)
        set('href', `${h(href)}-${at.place}`);
      else if (href.startsWith('/?')) {
        const link = new URL(href, 'http://own.page').searchParams;
        const own =
          link.get('surface') === at.surfaceId &&
          [...link.keys()].every((key) => at.reads.has(key));
        const opens = own ? null : at.opens(link);
        if (own) set('data-own-reads', '');
        else if (opens !== null) set('data-own-open', h(opens));
      }
    }
    // The page has the one first heading.
    if (name === 'h1' || name === '/h1')
      return { name: name.replace('1', '2'), changed: true };
    return { changed };
  });
}

/** Plain words: "# " begins a heading, "- " a line of a list. */
export function pageWords(text: string): string {
  return text
    .replaceAll('\r\n', '\n')
    .split(/\n{2,}/u)
    .map((block) => {
      const out: string[] = [];
      let lines: string[] = [];
      let items: string[] = [];
      const flush = () => {
        if (lines.length) out.push(`<p>${lines.map(h).join('<br>')}</p>`);
        if (items.length)
          out.push(
            `<ul>${items.map((one) => `<li>${h(one)}</li>`).join('')}</ul>`,
          );
        lines = [];
        items = [];
      };
      for (const line of block.split('\n')) {
        if (line.startsWith('# ')) {
          flush();
          out.push(`<h2>${h(line.slice(2).trim())}</h2>`);
        } else if (line.startsWith('- ')) {
          if (lines.length) flush();
          items.push(line.slice(2).trim());
        } else if (line.trim()) {
          if (items.length) flush();
          lines.push(line.trim());
        }
      }
      flush();
      return out.join('');
    })
    .join('');
}

export interface OwnPart {
  readonly key: string;
  readonly html: string;
  /** Parts of one group in a row stand together. */
  readonly group: 'tiles' | 'links' | 'charts' | 'panel';
}
export interface OwnPageView {
  readonly pageId: string;
  readonly title: string;
  /** Another way to begin the day, where this person has more than one. */
  readonly choice: string;
  readonly parts: readonly OwnPart[];
  readonly noCompany: boolean;
  /** This page as it is read now, without what no address keeps. */
  readonly address: string;
  /** What the assistant is told of it. */
  readonly tells: string;
  readonly show: string | null;
}

const FRAME_NAME = 'own-panel-first';
/** The page around its parts, and the place of the record beside it. */
export function ownPageBody(page: OwnPageView): string {
  const groups: { group: OwnPart['group']; html: string[] }[] = [];
  for (const { group, html } of page.parts) {
    const last = groups.at(-1);
    if (last?.group === group && group !== 'panel') last.html.push(html);
    else groups.push({ group, html: [html] });
  }
  const drawn = groups
    .map(({ group, html }) =>
      group === 'charts'
        ? `<div class="first-page-charts">${html.join('')}</div>`
        : `<div class="launcher-tiles">${
            group === 'tiles'
              ? `<ul>${html.join('')}</ul>`
              : group === 'links'
                ? `<div class="surface-heading__actions">${html.join('')}</div>`
                : html.join('')
          }</div>`,
    )
    .join('');
  const none = page.noCompany
    ? '<p role="status" data-first-page-no-company>No company is open to you, so what belongs to a company is not shown here.</p>'
    : '';
  const nothing =
    page.parts.length || page.noCompany
      ? ''
      : '<p role="status" data-own-nothing>Nothing on this page is yours to see.</p>';
  return `<div class="own-page" data-own-page="${h(page.pageId)}" data-own-address="${h(page.address)}" data-page-tells="${h(page.tells)}" data-page-called="${h(page.title)}"><section class="surface-grid own-page__main"><div class="launcher-tiles"><h1 id="own-page-title" tabindex="-1">${h(page.title)}</h1><p role="status" class="own-page__status" data-own-status></p><button type="button" class="secondary-action" data-own-unfold hidden>Show what was open</button></div>${page.choice}<div class="own-page__parts" data-own-parts>${drawn}${none}${nothing}</div></section>${panel(page.show)}</div>`;
}
const panel = (show: string | null) =>
  `<aside class="own-panel" data-own-panel aria-label="What is open beside the page"${show ? '' : ' hidden'}><header class="own-panel__head"><button type="button" class="secondary-action" data-own-close><span class="own-panel__close">Close</span><span class="own-panel__back">Back to the page</span></button><a class="own-panel__whole" data-own-whole href="${h(show ?? '#')}">Open it in the whole window</a></header><p role="status" class="own-panel__status" data-own-panel-status hidden></p><div class="own-panel__frame" data-own-frame-place>${show ? `<iframe name="${FRAME_NAME}" title="What is open beside the page" src="${h(show)}"></iframe>` : ''}</div></aside>`;

/**
 * What a frame of ours asked for and does not get there: a page that belongs in
 * the whole window. The script sends the window there, or shuts the panel when
 * it is a list the page has; without one the link does.
 */
export const awayFromFrame = (asked: string) => {
  // Two at its head would name another site.
  const href = asked.replace(/^\/{2,}/u, '/');
  return {
    statusCode: 200,
    html: `<!doctype html><html lang="en" data-own-frame data-own-away="${h(href)}"><head><meta charset="utf-8"><title>Opens in the whole window</title></head><body><main><p>This opens in the whole window.</p><a href="${h(href)}" target="_top">Open it</a></main></body></html>`,
  };
};

/** Any answer to a frame of ours: a link or form that leads to another address
 * leaves the frame, and our script stands in it. */
export function inOurFrame(html: string): string {
  if (!html) return html;
  const out = eachTag(html, (name, attributes) => {
    const key = name === 'a' ? 'href' : name === 'form' ? 'action' : null;
    const to = key && attributes.get(key);
    if (name === 'html' && !attributes.has('data-own-frame')) {
      attributes.set('data-own-frame', '');
      return { changed: true };
    }
    if (!to || attributes.has('target') || /^(?:\/\?|\?|#)/u.test(plain(to)))
      return { changed: false };
    attributes.set('target', '_top');
    return { changed: true };
  });
  const at = out.lastIndexOf('</body>');
  const script = `<script>${OWN_FRAME_SCRIPT}</script>`;
  return at < 0 ? out + script : out.slice(0, at) + script + out.slice(at);
}

/** The sources a page may hold in a frame, as one directive: a browser reads
 * only the first `frame-src`. */
export const frameSources = (sources: readonly string[]): string =>
  sources.length ? `; frame-src ${[...new Set(sources)].join(' ')}` : '';

export const OWN_PAGE_STYLESHEET_HREF = registerStaticAsset(
  'own-page',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(
    `
.own-page{display:flex;align-items:flex-start;gap:var(--gap)}
.own-page__main{flex:1 1 0;min-width:0}
.own-page__parts{grid-column:1/-1;display:grid;gap:var(--gap);min-width:0}
.own-page__parts>*{min-width:0}
.own-page__status:empty{display:none}
.own-page [data-own-list]{min-width:0}
.own-page [data-own-list]>.own-narrowed{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;margin:0 0 8px}
.own-page .launcher-tile[aria-current]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.own-page [aria-busy=true]{opacity:.7}
.own-words{max-width:70ch}
.own-try h2{margin:0 0 4px}
.own-try [data-try-said] ul{margin:4px 0;padding:0;list-style:none}
.own-try [data-try-said] li{display:flex;flex-wrap:wrap;gap:4px 12px;padding:4px 0}
.own-words h2{margin:0 0 8px}
.own-words p,.own-words ul{margin:0 0 8px}
.own-panel{flex:0 0 min(46%,640px);position:sticky;top:64px;height:calc(100vh - 80px);display:flex;flex-direction:column;border:1px solid var(--rule);border-radius:var(--r-sm);background:var(--sheet);overflow:hidden}
.own-panel[hidden]{display:none}
.own-panel__head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid var(--rule)}
.own-panel__back{display:none}
.own-panel__status{margin:0;padding:12px}
.own-panel__frame{flex:1;min-height:0;position:relative}
.own-panel__frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:var(--sheet)}
.own-panel__frame iframe[data-own-coming]{visibility:hidden}
.own-ask{border:1px solid var(--rule);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);max-width:min(420px,90vw);padding:20px}
.own-ask::backdrop{background:rgb(0 0 0/.35)}
.own-ask div{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
html[data-own-frame] body{background:var(--sheet)}
html[data-own-frame] .workspace{padding:0;margin:0;min-height:0}
@media (max-width:900px){
.own-panel{position:fixed;inset:0;z-index:80;height:auto;flex:none;border:0;border-radius:0}
.own-panel__back{display:inline}.own-panel__close{display:none}
.own-panel__head button{min-height:44px}
body:has(.own-panel:not([hidden])){overflow:hidden}
}
@media print{.own-panel{display:none}}
`,
    'utf8',
  ),
  true,
);
