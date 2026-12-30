import type { CompanyLook } from '../../../packages/canonical-model/src/company-look.js';
import { moneyText } from '../../../packages/canonical-model/src/money-text.js';
import type { OutsidePagePart } from '../../../packages/canonical-model/src/page-parts.js';
import { DESIGN_TOKENS } from './design-tokens.js';
import { escapeHtml as h } from './html.js';
import { brandLink, lookAttributes } from './look-attributes.js';
import { MOST_SEARCHED, YES_NO, type OutsideSeek } from './outside-seek.js';
import {
  OUTSIDE_WORDS,
  type OutsideLanguage,
  type OutsideWords,
} from './outside-words.js';
import { FONT_STYLESHEET_HREF, registerStaticAsset } from './surface-assets.js';

/**
 * OUTSIDE-1: how a page for people outside is drawn, by the kind of each part.
 * It is a document of its own and not the application with parts left out: no
 * menu, no command, no script. The preview for staff (outside-page.ts) draws
 * with it today, and the public site will.
 *
 * All of it comes in as words: the parts, the company's look and the language.
 * Nothing here reads, every word is escaped, and it knows kinds of parts and
 * kinds of fields alone. `test/unit/outside-page.test.ts` holds the closed
 * list of all that it may load.
 */

/** One value of a record, as people read it; null: there is none. */
export interface OutsideValue {
  readonly label: string;
  readonly text: string | null;
  /** This part is a picture: its address with us, or null when none is shown. */
  readonly picture?: string | null;
  /** What the record is called leads to the record alone. */
  readonly href?: string;
  /** It was chosen, and what it holds has no word here: neither it nor its
   * label is shown, and no other value moves into its place. */
  readonly leftOut?: true;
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
      /** Of each record what a press names that keeps it; null: nobody can press
       * it here, for it is the preview. */
      readonly keep?: readonly (string | null)[];
      readonly more: boolean;
      /** How people look further in them. */
      readonly seek?: OutsideSeek;
      /** The same view stands above it on this page, with its form. */
      readonly again?: true;
    }
  /** One record alone; what it is called is the heading of the page. */
  | {
      readonly kind: 'record';
      readonly values: readonly OutsideValue[];
      readonly keep?: string | null;
    }
  /** What this browser kept. */
  | {
      readonly kind: 'basket';
      readonly lines: readonly {
        /** Null: it is not shown any more. */
        readonly values: readonly OutsideValue[] | null;
        readonly press: string;
        readonly many: number;
      }[];
      /** Whether there is something to forget, and that it had to end. */
      readonly guest: boolean;
      readonly again: boolean;
      readonly days: number;
    }
  /** Something pressed, sent once more as it was; or a press with a word of its
   * own. */
  | {
      readonly kind: 'press';
      readonly says?: 'forget';
      readonly to: string;
      readonly held: readonly (readonly [string, string])[];
    }
  | {
      readonly kind: 'lines';
      readonly title: string;
      /** `unread`: they failed, or are not this person's to see. */
      readonly lines: readonly (readonly OutsideValue[])[] | 'unread';
      readonly more: boolean;
    }
  | { readonly kind: 'page'; readonly title: string; readonly href: string };

/**
 * One value as the readers for people outside give it (`outside_records`): the
 * kind of its field, what it holds and in what that is counted. Of a choice or
 * a stage it holds the words. Without a `value` there is none that is known.
 */
export interface OutsideAnswer {
  readonly kind?: string;
  readonly value?: unknown;
  readonly unit?: string | null;
  /** Of a date with a time: the day and the hour where it was entered. Without
   * it only the moment is known. */
  readonly local?: string | null;
  /** A link that names nothing, or something that is not shown. */
  readonly notAvailable?: boolean;
}

/**
 * What people read of an answer: null where the field is empty, and undefined
 * where there is no word for it. A choice, a stage or a unit that this release
 * does not know, and a kind of field nobody named here, are left out with their
 * label; what they are kept by is never shown.
 */
export function outsideText(
  { kind, value, unit, local, notAvailable }: OutsideAnswer,
  language: OutsideLanguage = 'en',
): string | null | undefined {
  const say = OUTSIDE_WORDS[language];
  if (notAvailable) return say.notAvailable;
  if (value === null || value === '') return null;
  if (kind === 'boolean')
    return typeof value === 'boolean' ? (value ? say.yes : say.no) : undefined;
  if (typeof value !== 'string') return undefined;
  const day = (at: Date) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(at);
  const amount = () =>
    unit && /^[A-Z]{3}$/u.test(unit)
      ? `${moneyText(value)} ${unit}`
      : undefined;
  const number = value.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1');
  switch (kind) {
    case 'text':
    case 'address':
    case 'enum':
    case 'time':
      return value;
    case 'integer':
    case 'exactDecimal':
      // A plain number has no unit; one that has a currency is an amount.
      return unit ? amount() : number;
    case 'quantity':
      return unit ? `${number} ${unit}` : undefined;
    case 'money':
      return amount();
    case 'date': {
      const at = new Date(`${value.slice(0, 10)}T00:00:00Z`);
      return Number.isFinite(at.getTime()) ? day(at) : value;
    }
    case 'dateTime': {
      // The hour people come at is the one of the place, as it was entered.
      if (local !== undefined) {
        const there = new Date(`${String(local).slice(0, 19)}Z`);
        return Number.isFinite(there.getTime())
          ? `${day(there)}, ${there.toISOString().slice(11, 16)}`
          : undefined;
      }
      const at = new Date(value);
      if (!Number.isFinite(at.getTime())) return value;
      // Midnight is a moment as every other: only a `date` is a day alone.
      return `${new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(at)} UTC`;
    }
    default:
      return undefined;
  }
}

/** Where the basket stands and where its presses go: no page of a company has an
 * address with a stroke in it. */
export const BASKET = Object.freeze({
  page: '/b/',
  keep: '/b/keep',
  forget: '/b/forget',
});
/** The most of one line. */
export const MOST_KEPT = 999;

const STYLES = `
*{box-sizing:border-box}
.outside{margin:0;font:16px/1.6 var(--f-ui);color:var(--ink);background:var(--paper)}
.outside a{color:inherit}
.outside :focus-visible{outline:3px solid var(--focus-ring-surface);outline-offset:3px}
.outside-head{max-width:1120px;margin:0 auto;padding:28px 24px 0;font-weight:600;letter-spacing:-.01em}
.outside-main{max-width:1120px;margin:0 auto;padding:24px 24px 96px;display:grid;grid-template-columns:minmax(0,1fr);gap:56px}
.outside-words{max-width:680px}
.outside-words h1{font-size:clamp(34px,6vw,60px);line-height:1.05;letter-spacing:-.03em;margin:32px 0 20px;text-wrap:balance}
.outside-words h2,.outside-records h2,.outside-lines h2{font-size:26px;line-height:1.2;letter-spacing:-.02em;margin:0 0 14px;text-wrap:balance}
.outside-words p{margin:0 0 14px;font-size:18px;color:var(--ink-2)}
.outside-words ul{margin:0 0 14px;padding-left:20px;font-size:18px;color:var(--ink-2)}
.outside-cards{list-style:none;margin:0;padding:0;display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}
.outside-cards li{background:var(--sheet);border:1px solid var(--rule);border-radius:var(--r-lg);padding:22px;display:flex;flex-direction:column;gap:14px}
.outside-cards h3{margin:0;font-size:19px;line-height:1.3;letter-spacing:-.01em;overflow-wrap:anywhere}
.outside-cards dl{margin:auto 0 0;display:grid;gap:8px}
.outside-cards dl div{display:flex;justify-content:space-between;gap:16px;border-top:1px solid var(--rule);padding-top:8px}
.outside-cards dt{color:var(--muted);font-size:14px}
.outside-cards dd{margin:0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.outside-cards .outside-picture{display:grid;place-items:center;width:calc(100% + 44px);max-width:none;margin:-22px -22px 0;aspect-ratio:4/3;object-fit:cover;background:var(--sunk);color:var(--ink-2);font-size:14px;border-radius:calc(var(--r-lg) - 1px) calc(var(--r-lg) - 1px) 0 0}
.outside-cards .outside-picture~.outside-picture{margin-top:0;border-radius:0}
.outside-record{max-width:680px}
.outside-record .outside-picture{display:block;width:100%;max-height:480px;object-fit:contain;background:var(--sunk);border-radius:var(--r-lg);margin:0 0 20px}
.outside-record span.outside-picture{padding:24px;color:var(--ink-2);text-align:center}
.outside-record dl{margin:0;background:var(--sheet);border:1px solid var(--rule);border-radius:var(--r-lg);padding:8px 22px}
.outside-record dl div{display:flex;justify-content:space-between;gap:16px;padding:12px 0}
.outside-record dl div+div{border-top:1px solid var(--rule)}
.outside-record dt{color:var(--muted)}
.outside-record dd{margin:0;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.outside-table .outside-picture{display:block;width:72px;height:54px;object-fit:cover;border-radius:calc(var(--r-lg)/2)}
.outside-table{overflow-x:auto;background:var(--sheet);border:1px solid var(--rule);border-radius:var(--r-lg)}
.outside-table table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.outside-table th,.outside-table td{text-align:left;padding:calc(var(--row-y) + 1px) 18px;border-bottom:1px solid var(--rule)}
.outside-table th{font-size:14px;font-weight:500;color:var(--muted);white-space:nowrap}
.outside-table tbody tr:last-child td{border-bottom:0}
.outside-quiet{color:var(--muted);margin:14px 0 0}
.outside-button{display:inline-flex;align-items:center;min-height:48px;padding:0 24px;border-radius:999px;background:var(--accent);color:var(--on-accent)!important;text-decoration:none;font-weight:600}
:root[data-corners="square"] .outside-button{border-radius:var(--r-lg)}
/* Finger-sized everywhere, not on a touch screen alone. */
.outside-cards h3 a,.outside-table td>a{display:inline-flex;align-items:center;min-width:44px;min-height:44px}
.outside-ask{display:flex;flex-wrap:wrap;gap:14px 16px;align-items:end;margin:0 0 20px}
.outside-ask label{display:grid;gap:4px;font-size:14px;color:var(--ink-2);min-width:0}
.outside-ask input,.outside-ask select{font:inherit;font-size:16px;min-height:44px;max-width:100%;padding:0 12px;color:var(--ink);background:var(--sheet);border:1px solid var(--ink-2);border-radius:var(--r-lg)}
.outside-ask button{font:inherit;font-weight:600;min-height:44px;padding:0 22px;border:0;border-radius:999px;background:var(--accent);color:var(--on-accent);cursor:pointer}
:root[data-corners="square"] .outside-ask button{border-radius:var(--r-lg)}
.outside-head{display:flex;justify-content:space-between;align-items:center;gap:16px}
.outside-head a{display:inline-flex;align-items:center;min-width:44px;min-height:44px}
.outside-press{font:inherit;font-weight:600;min-height:44px;padding:0 22px;border:1px solid var(--ink-2);border-radius:999px;background:var(--sheet);color:var(--ink);cursor:pointer}
.outside-press:disabled{cursor:default}
:root[data-corners="square"] .outside-press{border-radius:var(--r-lg)}
.outside-kept{display:flex;flex-wrap:wrap;gap:8px;align-items:end}
.outside-kept label{display:grid;gap:4px;font-size:14px;color:var(--ink-2)}
.outside-kept input{font:inherit;font-size:16px;min-height:44px;width:88px;padding:0 12px;color:var(--ink);background:var(--sheet);border:1px solid var(--ink-2);border-radius:var(--r-lg)}
.outside-record form{margin:20px 0 0}
.outside-basket>form{margin:20px 0 0}
.outside-further{display:flex;flex-wrap:wrap;gap:8px 24px;margin:20px 0 0}
.outside-further a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
@media (max-width:600px){.outside-main{gap:40px;padding-bottom:64px}}
`;
export const OUTSIDE_STYLESHEET_HREF = registerStaticAsset(
  'outside-parts',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(DESIGN_TOKENS + STYLES, 'utf8'),
  true,
);

/** No picture beside the title. It has an address with us, so that a browser
 * neither asks for one nor needs leave to load another kind of address. */
export const OUTSIDE_ICON_HREF = registerStaticAsset(
  'outside-icon',
  'svg',
  'image/svg+xml',
  Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>', 'utf8'),
  false,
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
const nameOf = (row: readonly OutsideValue[], say: OutsideWords): string =>
  outsideName(row)?.text ?? say.nameless;
/** A text, and where it leads to the record, the link to it. */
const linked = (one: OutsideValue | undefined, empty: string) => {
  const text = h(one?.text ?? empty);
  return one?.href ? `<a href="${h(one.href)}">${text}</a>` : text;
};
const picture = (src: string, name: string) =>
  `<img class="outside-picture" loading="lazy" alt="${h(name)}" src="${h(src)}">`;

const hidden = (held: readonly (readonly [string, string])[]) =>
  held
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${h(name)}" value="${h(value)}">`,
    )
    .join('');
/** One button that sends what it holds; its own name for whoever hears it. */
const press = (
  to: string,
  held: readonly (readonly [string, string])[],
  text: string,
  of?: string,
) =>
  `<form method="post" action="${h(to)}">${hidden(held)}<button class="outside-press"${of === undefined ? '' : ` aria-label="${h(`${text}: ${of}`)}"`}>${h(text)}</button></form>`;
/** The button that keeps this record, or one that only shows where it stands. */
const keeps = (what: string | null, name: string, say: OutsideWords) =>
  what === null
    ? `<button type="button" class="outside-press" disabled aria-label="${h(`${say.keep}: ${name}`)}">${h(say.keep)}</button>`
    : press(BASKET.keep, [['what', what]], say.keep, name);

/** The gap where a card has no picture. */
const NO_PICTURE = '<span class="outside-picture"></span>';

/** Each picture of a row, or the gap where it would be. */
const pictures = (row: readonly OutsideValue[], say: OutsideWords) =>
  row
    .filter((one) => one.picture !== undefined)
    .map((one) =>
      one.picture ? picture(one.picture, nameOf(row, say)) : NO_PICTURE,
    );
const facts = (all: readonly OutsideValue[], say: OutsideWords) => {
  const values = all.filter(({ leftOut }) => !leftOut);
  return values.length
    ? `<dl>${values.map(({ label, text }) => `<div><dt>${h(label)}</dt><dd>${h(text ?? say.empty)}</dd></div>`).join('')}</dl>`
    : '';
};
const quiet = (text: string) => `<p class="outside-quiet">${h(text)}</p>`;

/** The columns of these rows, each by its label and by how many of the row
 * before it have the same one. A value that was left out leaves its place in
 * its row; a column in which all were left out is not there at all. */
function columnsOf(rows: readonly (readonly OutsideValue[])[]) {
  const order: string[] = [];
  const labels = new Map<string, string>();
  const placed = rows.map((row) => {
    const cells = new Map<string, OutsideValue>();
    let after = -1;
    for (const one of row) {
      const same = row
        .slice(0, row.indexOf(one))
        .filter(({ label }) => label === one.label).length;
      const key = `${String(same)} ${one.label}`;
      if (!labels.has(key)) {
        order.splice(after + 1, 0, key);
        labels.set(key, one.label);
      }
      after = order.indexOf(key);
      cells.set(key, one);
    }
    return cells;
  });
  const shown = order.filter((key) =>
    placed.some((cells) => cells.has(key) && !cells.get(key)!.leftOut),
  );
  return { labels: shown.map((key) => labels.get(key)!), order: shown, placed };
}
const table = (
  title: string,
  rows: readonly (readonly OutsideValue[])[],
  say: OutsideWords,
  keep?: readonly (string | null)[],
): string => {
  const { labels, order, placed } = columnsOf(rows);
  // Where the column with the link to the record is not there, for in no row it
  // has a word, the first one that is there takes the link.
  const first = order.find((key) =>
    placed.some(
      (cells) => cells.has(key) && cells.get(key)!.picture === undefined,
    ),
  );
  const links = rows.map((row) => row.find(({ href }) => href)?.href);
  if (!order.length || (first === undefined && links.some(Boolean)))
    return cards(rows, say, keep);
  const linkedCell = (at: number, key: string): OutsideValue | undefined => {
    const cells = placed[at]!;
    const href = links[at];
    return key !== first ||
      !href ||
      order.some((one) => cells.get(one)?.href === href)
      ? cells.get(key)
      : {
          ...(cells.get(key) ?? { label: '', text: null, leftOut: true }),
          href,
        };
  };
  const cell = (row: readonly OutsideValue[], one: OutsideValue | undefined) =>
    !one || (one.leftOut && !one.href)
      ? ''
      : one.picture
        ? picture(one.picture, nameOf(row, say))
        : linked(one, one.leftOut ? say.nameless : say.empty);
  return `<div class="outside-table" tabindex="0" role="region" aria-label="${h(title)}"><table><thead><tr>${labels.map((label) => `<th scope="col">${h(label)}</th>`).join('')}${keep ? `<th scope="col">${h(say.basket)}</th>` : ''}</tr></thead><tbody>${rows
    .map(
      (row, at) =>
        `<tr>${order.map((key) => `<td>${cell(row, linkedCell(at, key))}</td>`).join('')}${keep ? `<td>${keeps(keep[at]!, nameOf(row, say), say)}</td>` : ''}</tr>`,
    )
    .join('')}</tbody></table></div>`;
};
const cards = (
  rows: readonly (readonly OutsideValue[])[],
  say: OutsideWords,
  keep?: readonly (string | null)[],
): string =>
  `<ul class="outside-cards">${rows
    .map((row, at) => {
      // The first value is what the card is called; an empty one is left out,
      // for a card has room only for what there is. A picture stands above the
      // name, wherever it was chosen.
      const [name, ...others] = row.filter((one) => one.picture === undefined);
      return `<li>${pictures(row, say).join('')}<h3>${linked(name, say.nameless)}</h3>${facts(
        others.filter(({ text }) => text !== null),
        say,
      )}${keep ? keeps(keep[at]!, nameOf(row, say), say) : ''}</li>`;
    })
    .join('')}</ul>`;

/** One record alone, below its name. */
function record(
  { values, keep }: Extract<OutsideShown, { kind: 'record' }>,
  say: OutsideWords,
): string {
  const name = outsideName(values);
  // A picture there is none of is a gap on a card, and nothing here.
  const seen = values.flatMap((one) =>
    one.picture ? [picture(one.picture, nameOf(values, say))] : [],
  );
  const said = facts(
    values.filter((one) => one.picture === undefined && one !== name),
    say,
  );
  const button =
    keep === undefined ? '' : keeps(keep, nameOf(values, say), say);
  return seen.length || said || button
    ? `<section class="outside-record" data-outside-part="record">${seen.join('')}${said}${button}</section>`
    : '';
}

function lines(
  part: Extract<OutsideShown, { kind: 'lines' }>,
  say: OutsideWords,
): string {
  const { lines: rows, title } = part;
  const body =
    rows === 'unread'
      ? quiet(say.unread)
      : rows.length
        ? table(title, rows, say)
        : part.more
          ? ''
          : quiet(say.noLines);
  return `<section class="outside-lines" data-outside-part="lines"><h2>${h(title)}</h2>${body}${part.more ? quiet(say.more) : ''}</section>`;
}

/** What this browser kept, each with its number and what takes it out. */
function basket(
  { lines, guest, again, days }: Extract<OutsideShown, { kind: 'basket' }>,
  say: OutsideWords,
): string {
  const shown = lines.map(({ values, press: what, many }) => {
    const name = values ? nameOf(values, say) : say.gone;
    const [first, ...others] = values ?? [];
    const number = values
      ? `<form class="outside-kept" method="post" action="${BASKET.keep}">${hidden([['what', what]])}<label>${h(say.howMany)}<input type="number" name="many" min="1" max="${String(MOST_KEPT)}" required value="${String(many)}"></label><button class="outside-press" aria-label="${h(`${say.change}: ${name}`)}">${h(say.change)}</button></form>`
      : '';
    return `<li><h3>${values ? linked(first, say.nameless) : h(name)}</h3>${facts(
      others.filter(({ text }) => text !== null),
      say,
    )}${number}${press(
      BASKET.keep,
      [
        ['what', what],
        ['many', '0'],
      ],
      say.takeOut,
      name,
    )}</li>`;
  });
  return `<section class="outside-basket" data-outside-part="basket">${again ? quiet(say.again) : lines.length ? '' : quiet(say.basketEmpty)}${lines.length ? `<ul class="outside-cards">${shown.join('')}</ul>` : ''}${quiet(say.keptFor.replace('{days}', String(days)))}${guest ? press(BASKET.forget, [], say.forget) : ''}</section>`;
}

/** What somebody asks for: words, and one of each choice. It is sent as the
 * address of a page, without script. */
function ask(seek: OutsideSeek, title: string, say: OutsideWords): string {
  const { action, asked, kept, narrow, search } = seek;
  if (!search && !narrow.length) return '';
  const option = (value: string, text: string, chosen: boolean) =>
    `<option value="${h(value)}"${chosen ? ' selected' : ''}>${h(text)}</option>`;
  const choices = narrow.map(({ name, label, words }) => {
    const now = asked.by?.[name];
    const all = words
      ? words.map((word) => [word, word] as const)
      : YES_NO.map((one) => [one, say[one]] as const);
    return `<label>${h(label)}<select name="${h(`by:${name}`)}">${option('', say.all, now === undefined)}${all.map(([value, text]) => option(value, text, value === now)).join('')}</select></label>`;
  });
  return `<form class="outside-ask" method="get" action="${h(action)}" role="search" aria-label="${h(title)}">${hidden(kept)}${search ? `<label>${h(say.find)}<input type="search" name="find" maxlength="${String(MOST_SEARCHED)}" value="${h(asked.search ?? '')}"></label>` : ''}${choices.join('')}<button>${h(say.show)}</button></form>`;
}
/** Where it goes on, and back to the beginning. */
const further = ({ next, start }: OutsideSeek, say: OutsideWords): string =>
  next || start
    ? `<p class="outside-further">${start ? `<a href="${h(start)}">${h(say.start)}</a>` : ''}${next ? `<a href="${h(next)}">${h(say.next)}</a>` : ''}</p>`
    : '';

function records(
  part: Extract<OutsideShown, { kind: 'records' }>,
  say: OutsideWords,
): string {
  const { records: rows, title, seek, again, keep } = part;
  const asked = Boolean(seek?.asked.search ?? seek?.asked.by);
  const body =
    typeof rows === 'string'
      ? quiet(say[rows])
      : rows.length === 0
        ? quiet(asked ? say.nothingFound : say.nothing)
        : part.as === 'table'
          ? table(title, rows, say, keep)
          : cards(rows, say, keep);
  const listed = seek && typeof rows !== 'string' ? seek : undefined;
  return `<section class="outside-records" data-outside-part="records"${listed && !again ? ` id="list-${String(listed.list)}"` : ''}><h2>${h(title)}</h2>${listed && !again ? ask(listed, title, say) : ''}${listed?.changed ? quiet(say.changed) : ''}${body}${listed ? further(listed, say) : typeof rows !== 'string' && part.more ? quiet(say.more) : ''}</section>`;
}

/** All that a page is made of, in words. */
export interface OutsideDrawing {
  readonly title: string;
  /** Null: the page says nothing of whose it is. */
  readonly company: string | null;
  readonly parts: readonly OutsideShown[];
  /** The one the company declared (“Look”), or null for the standard one. */
  readonly look?: CompanyLook | null;
  readonly language?: OutsideLanguage;
  /** People may keep something on this site: where their basket is. */
  readonly basket?: string;
}

/** One page, in the pieces a document is put together from. `sections` holds
 * one text for each part, in their order. */
export function drawOutsidePage({
  title,
  company,
  parts,
  look = null,
  language = 'en',
  basket: basketAt,
}: OutsideDrawing) {
  const say = OUTSIDE_WORDS[language];
  // One main heading: the first the company wrote, else the page's name.
  let main = false;
  const heading = (text: string) => {
    if (main) return `<h2>${text}</h2>`;
    main = true;
    return `<h1>${text}</h1>`;
  };
  const sections = parts.map((part) => {
    switch (part.kind) {
      case 'words':
        return `<section class="outside-words" data-outside-part="words">${words(part.text, heading)}</section>`;
      case 'page':
        return `<p data-outside-part="page"><a class="outside-button" href="${h(part.href)}">${h(part.title)}</a></p>`;
      case 'records':
        return records(part, say);
      case 'record':
        return record(part, say);
      case 'lines':
        return lines(part, say);
      case 'basket':
        return basket(part, say);
      case 'press':
        return press(part.to, part.held, say[part.says ?? 'tryAgain']);
    }
  });
  return {
    attributes: `lang="${language}"${lookAttributes(look)}`,
    head: `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="${OUTSIDE_ICON_HREF}"><title>${h(company === null ? title : `${title} · ${company}`)}</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${OUTSIDE_STYLESHEET_HREF}">${brandLink(look)}`,
    header:
      company === null
        ? ''
        : `<header class="outside-head">${basketAt ? `<span>${h(company)}</span><a href="${h(basketAt)}">${h(say.basket)}</a>` : h(company)}</header>`,
    heading: main
      ? ''
      : `<section class="outside-words">${heading(h(title))}</section>`,
    sections,
  };
}
