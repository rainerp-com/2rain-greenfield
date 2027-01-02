import { createHash } from 'node:crypto';

import {
  isLiveForm,
  type SourceForm,
} from '../../../packages/canonical-model/src/source-forms.js';
import { escapeHtml as h } from './html.js';
import { LIVE_PARTS_SCRIPT } from './live-parts-client.js';
import { registerStaticAsset } from './surface-assets.js';

/**
 * CHAT-BLOCK-1: the parts that are live, drawn by the FORM a source declares
 * (`source-forms.ts`) and by nothing else: a talk, what runs and where it
 * stands, tasks to tick off. They stand on any page and in the place at the
 * side. The markup holds no word anybody wrote: the script asks the door of the
 * source for them, as the person who looks.
 */
export interface LivePart {
  readonly source: string;
  readonly form: SourceForm;
  /** What the company, or the place, calls it. */
  readonly title: string;
  /** The door it asks: the name in the address `/?<door>=<what>`. */
  readonly door: string;
  /** Many talks that are kept, side by side; else one, for as long as the
   * server remembers it. */
  readonly many: boolean;
  /** One talk, that of the page itself: it has no name and no list. */
  readonly fixed?: true;
  /** EXCEL-IN-1: its box takes a file of rows. */
  readonly files?: true;
  /** What the page says of itself, where its address does not. */
  readonly page?: string;
  /** In the place at the side: the company of the page it stands beside. */
  readonly company?: string | undefined;
  /** It is about the person alone, whatever record is on the screen. */
  readonly mine?: true;
  /** What one row is called, and several. */
  readonly called?: readonly [string, string];
  /** The list whose rows open the talks of this door. */
  readonly others?:
    { readonly source: string; readonly form: SourceForm } | undefined;
}
export const othersTitle = ({ called }: Pick<LivePart, 'called'>): string =>
  `Other ${called?.[1] ?? 'talks'}`;

/** On a page: a talk offers the others itself, in its own place. The script
 * takes it away where their list stands on the page as a part of its own. */
const othersOnPage = (part: LivePart, id: string): string => {
  const { others, ...talk } = part;
  if (!others) return '';
  const title = othersTitle(part);
  return `<div class="live-others" data-live-others><button type="button" data-live-show-chats aria-expanded="false" aria-controls="${id}-others-chats">${h(title)}<span class="live-badge" data-live-needs hidden></span></button>${livePartInner({ ...talk, ...others, title }, `${id}-others`, false)}</div>`;
};

const TALK = (
  { source, form, title, many, fixed, files, called }: LivePart,
  id: string,
  heading: boolean,
): string => {
  if (form.kind !== 'talk') return '';
  const [one] = called ?? ['talk'];
  const { box, takes } = form;
  const label = box?.label ?? 'Write a message';
  const named = many
    ? `<div class="live-named" data-live-named><h3 data-live-name>New ${h(one)}</h3>${takes.includes('name') ? '<button type="button" data-live-rename hidden>Rename</button>' : ''}${heading ? '' : `<button type="button" data-live-new>New ${h(one)}</button>`}</div><form class="live-naming" data-live-name-form hidden><label class="visually-hidden" for="${id}-name">What this ${h(one)} is called</label><input id="${id}-name" name="name" maxlength="120" autocomplete="off"><button type="submit">Save</button><button type="button" data-live-name-cancel>Cancel</button></form><p class="live-empty live-muted" data-live-empty hidden>${h(box?.empty ?? 'Nothing was said yet.')}</p>`
    : fixed
      ? `<p class="live-empty live-muted" data-live-empty hidden>${h(box?.empty ?? 'Nothing was said yet.')}</p>`
      : '';
  const say = takes.includes('say')
    ? `<form data-live-form><label class="visually-hidden" for="${id}-input">${h(label)}</label><textarea id="${id}-input" name="text" rows="2" placeholder="${h(box?.hint ?? label)}"></textarea>${files ? '<label class="live-file">Attach a file<input type="file" data-live-file accept=".xlsx,.csv,.txt,.tsv"></label>' : ''}<button type="submit">Send</button></form>`
    : '<p class="live-over live-muted" data-live-only-read>This can be read here, not written in.</p>';
  return `<div class="live-talk" data-live-part="talk" data-live-source="${h(source)}">${named}<div class="live-log" data-live-log aria-live="polite" tabindex="0" aria-label="${h(title)}"></div><div class="live-status" data-live-status role="status" hidden><span data-live-step>Working</span><span data-live-elapsed>0 s</span><button type="button" data-live-stop hidden>Stop</button></div>${many ? '<p class="live-over live-muted" data-live-over hidden></p>' : ''}${say}<p class="live-muted live-spend" data-live-spend hidden></p></div>`;
};

const STANDING = (
  { source, form, title, called }: LivePart,
  id: string,
  heading: boolean,
): string => {
  if (form.kind !== 'standing') return '';
  const [one] = called ?? ['one'];
  const all = form.takes.includes('stopAll')
    ? '<button type="button" data-live-stop-all hidden>Stop all</button>'
    : '';
  return `<nav id="${id}-chats" class="live-side live-chats" data-live-part="standing" data-live-source="${h(source)}" data-live-chats aria-label="${h(title)}"><header>${heading ? `<h3>${h(title)}</h3>` : '<h3></h3>'}${all}</header><input type="search" data-live-find aria-label="Find a ${h(one)}" placeholder="Find a ${h(one)}" hidden><div class="live-rows" data-live-rows><p class="live-muted">Loading</p></div></nav>`;
};

const TICKS = (
  { source, form, title }: LivePart,
  id: string,
  heading: boolean,
): string => {
  if (form.kind !== 'ticks') return '';
  const add = form.takes.includes('add')
    ? `<form data-live-task-form><label class="visually-hidden" for="${id}-task">New task</label><input id="${id}-task" name="title" maxlength="200" autocomplete="off" placeholder="Add a task"><button type="submit">Add</button></form>`
    : '';
  // On a page it stands in a region of that name already.
  const tag = heading ? 'section' : 'div';
  return `<${tag} id="${id}-tasks" class="live-side live-tasks" data-live-part="ticks" data-live-source="${h(source)}" data-live-tasks${heading ? ` aria-label="${h(title)}"` : ''}>${heading ? `<header><h3>${h(title)}</h3></header>` : ''}${add}<p class="live-error" data-live-task-error role="alert" hidden></p><div class="live-rows" data-live-task-rows></div></${tag}>`;
};

/** A part by its form alone, inside a place that has its own heading or not. */
export const livePartInner = (
  part: LivePart,
  id: string,
  heading = true,
): string =>
  part.form.kind === 'talk'
    ? TALK(part, id, heading)
    : part.form.kind === 'standing'
      ? STANDING(part, id, heading)
      : TICKS(part, id, heading);

/** What the script reads of a place: its door, and how its rows are called. */
export const liveDoorMarks = ({
  door,
  many,
  fixed,
  called,
}: Pick<LivePart, 'door' | 'many' | 'fixed' | 'called'>): string =>
  ` data-live-door="${h(door)}"${many ? ' data-live-many' : ''}${fixed ? ' data-live-fixed' : ''}${called ? ` data-live-called="${h(called[0])}" data-live-called-many="${h(called[1])}"` : ''}`;

/** A part of a page, under the title the company gave it. */
export function renderLivePart(part: LivePart, id: string): string {
  const inner = `${othersOnPage(part, id)}${livePartInner(part, id, false)}`;
  const marks = `${part.page ? ` data-live-page="${h(part.page)}"` : ''}${part.company ? ` data-live-company="${h(part.company)}"` : ''}${part.mine ? ' data-live-mine' : ''}${liveDoorMarks(part)}`;
  // Two drawings with one sign are the same part, whatever happened in it.
  const sign = createHash('sha256').update(`${marks} ${inner}`).digest('hex');
  return `<div class="live-scope live-on-page" data-live-sign="${sign.slice(0, 16)}" data-live-holder="${part.form.kind}" data-live-with="${h(part.form.kind === 'standing' ? (part.form.opens ?? part.source) : part.source)}"${marks}>${inner}</div>`;
}

export const showsLive = (show: string): boolean => isLiveForm(show);

export const LIVE_PARTS_STYLESHEET_HREF = registerStaticAsset(
  'live-parts',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(
    `
.live-scope .visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.live-scope header{display:flex;align-items:center;gap:8px;min-height:48px;padding:8px 16px;border-bottom:1px solid var(--rule)}
.live-scope header h2{flex:1;margin:0;color:var(--ink);font-size:14px;font-weight:600}
.live-scope button{display:inline-flex;align-items:center;justify-content:center;height:30px;min-height:30px;padding:0 10px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:500 var(--t-caption)/1 var(--f-ui);cursor:pointer}
.live-scope button:hover{background:var(--sunk)}
.live-log{flex:1;display:flex;flex-direction:column;gap:12px;overflow:auto;padding:14px 16px;background:var(--paper)}
.live-me{align-self:flex-end;max-width:85%;padding:8px 12px;border-radius:var(--r-md);background:var(--accent-soft);color:var(--ink);white-space:pre-wrap}
.live-reply{max-width:100%;color:var(--ink-2)}
.live-reply p{margin:0 0 6px}
.live-reply ul{margin:0 0 6px;padding-left:18px}
.live-reply table{width:100%;margin:6px 0;border-collapse:collapse;font-size:var(--t-caption);font-variant-numeric:tabular-nums}
.live-reply th{padding:5px 6px;border-bottom:1px solid var(--rule);color:var(--muted);font-size:var(--t-caption);font-weight:500;text-align:left}
.live-reply td{padding:5px 6px;border-bottom:1px solid var(--rule);color:var(--ink);text-align:left}
.live-heading{margin:0 0 6px;color:var(--ink);font-weight:600}
.live-muted{color:var(--muted);font-size:var(--t-caption)}
.live-error{color:var(--status-blocked-ink)}
.live-links{display:flex;flex-wrap:wrap;gap:6px 10px}
.live-links a,.live-plan a{color:var(--accent-text);font-family:var(--f-mono);font-size:var(--t-caption);text-decoration:none}
.live-plan li a{font-family:inherit}
.live-links a:hover,.live-plan a:hover{text-decoration:underline}
.live-diff{margin:0 0 8px;padding:8px 10px;border-radius:var(--r-md);background:var(--sunk);color:var(--ink);font:400 var(--t-caption)/1.5 var(--f-mono);white-space:pre-wrap}
.live-did{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:6px 0 0;padding:8px 10px;border-radius:var(--r-md);background:var(--status-success-ground);color:var(--status-success-ink)}
.live-plan{margin:6px 0 0;padding:10px 12px;border:1px solid var(--rule-2);border-radius:var(--r-md);background:var(--sheet)}
.live-plan ol,.live-plan ul{margin:0 0 8px;padding-left:18px}
.live-plan table.review-pairs,.live-plan table.review-pairs :is(tbody,tr){display:block}
.live-plan table.review-pairs thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.live-plan table.review-pairs tr{padding:6px 0;border-bottom:1px solid var(--rule)}
.live-plan table.review-pairs td{display:grid;grid-template-columns:minmax(0,40%) minmax(0,1fr);gap:10px;padding:2px 0;border:0}
.live-plan table.review-pairs td::before{content:attr(data-column-label);color:var(--muted)}
.live-plan button{margin:4px 8px 0 0}
.live-plan button:first-of-type{border-color:var(--accent);background:var(--accent);color:var(--paper)}
.live-status{display:flex;align-items:center;gap:8px;padding:8px 16px;border-top:1px solid var(--rule);background:var(--status-inprogress-ground);color:var(--status-inprogress-ink);font-size:var(--t-caption)}
.live-status[hidden]{display:none}
.live-status [data-live-elapsed]{margin-left:auto;font-family:var(--f-mono)}
.live-scope form{display:flex;align-items:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--rule);background:var(--sheet)}
.live-scope textarea{flex:1;min-height:44px;padding:8px 10px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit;resize:vertical}
.live-file{position:relative;flex:none;display:inline-flex;align-items:center;height:36px;padding:0 10px;border:1px solid var(--rule);cursor:pointer;font-size:var(--t-small)}.live-file:focus-within{outline:2px solid var(--accent);outline-offset:2px}.live-scope .live-file input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.live-scope form button[type=submit]{height:36px;border-color:var(--accent);background:var(--accent);color:var(--paper)}
.live-talk{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}
.live-spend{margin:0;padding:0 16px 10px}
.live-badge,.live-count{min-width:18px;padding:3px 5px;border-radius:9px;background:var(--sunk);color:var(--ink-2);font:600 var(--t-caption)/1 var(--f-ui);text-align:center}
.live-badge{background:var(--status-attention-ground);color:var(--status-attention-ink)}
.live-scope :is(.live-badge,.live-count,.live-side,.live-side header,form,p,div,input,section)[hidden]{display:none}
.live-named,.live-scope .live-naming{display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 16px;border:0;border-bottom:1px solid var(--rule);background:var(--sheet)}
.live-named h3{flex:1;min-width:0;margin:0;overflow:hidden;color:var(--ink);font-size:var(--t-small);font-weight:600;text-overflow:ellipsis;white-space:nowrap}
.live-scope input:not([type=checkbox]){flex:1;min-width:0;height:30px;padding:0 8px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit}
.live-empty{margin:0;padding:14px 16px 0;background:var(--paper)}
.live-over{margin:0;padding:12px 16px;border-top:1px solid var(--rule)}
.live-sending{opacity:.6}
.live-between{padding:8px 12px;border-left:3px solid var(--rule-2);background:var(--sheet);color:var(--ink-2)}
.live-between p{margin:0 0 4px}
.live-scope button.live-link{display:inline;height:auto;min-height:0;padding:0;border:0;background:none;color:var(--accent-text);font:inherit;line-height:1.45;text-align:left;overflow-wrap:anywhere}
.live-scope :is(button.live-link,button.live-chat){box-shadow:none}
.live-scope button.live-link:hover{text-decoration:underline}
.live-side{display:none;flex-direction:column;min-width:0;min-height:0;background:var(--sheet)}
.live-scope .live-side>header{min-height:44px}
.live-side header h3{flex:1;margin:0;color:var(--ink);font-size:var(--t-small);font-weight:600}
.live-rows{flex:1;overflow:auto;padding:4px 8px 16px;overflow-wrap:anywhere}
.live-rows>p{padding:0 8px}
.live-scope .live-chats>input{flex:none;margin:8px 16px 4px}
.live-rows :is(ul,ol){margin:0;padding:0;list-style:none}
.live-rows section h3{display:flex;gap:6px;margin:12px 8px 4px;color:var(--muted);font-size:var(--t-caption);font-weight:600}
.live-rows section h3 span{font-weight:400}
.live-rows section>.live-link{margin:4px 8px}
.live-rows section li{display:flex;align-items:center;gap:6px}
.live-scope button.live-chat{flex:1;min-width:0;height:auto;min-height:44px;flex-direction:column;align-items:stretch;justify-content:center;gap:3px;padding:6px 8px;border-color:transparent;text-align:left;line-height:1.35}
.live-scope button.live-chat[aria-current]{border-color:var(--rule-2);background:var(--accent-soft)}
.live-chat span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.live-chat .live-muted{font-size:var(--t-caption);font-weight:400}
[data-live-group=needsYou] .live-chat .live-muted{color:var(--status-attention-ink)}
[data-live-group=working] .live-chat .live-muted{color:var(--status-inprogress-ink)}
.live-tasks form{padding:8px 16px}
.live-tasks>.live-error{margin:0;padding:4px 16px}
.live-tasks li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;padding:8px;border-bottom:1px solid var(--rule)}
.live-tasks li p{margin:2px 0 0}
.live-tasks li input{width:18px;height:18px;margin:0;accent-color:var(--accent)}
.live-task-does{grid-column:2;display:flex;gap:6px;margin-top:4px}
.live-tasks li[data-state=done] .live-task-name,.live-tasks li[data-state=dropped] .live-task-name{color:var(--muted);text-decoration:line-through}
.live-tasks details{margin-top:12px}
.live-scope summary{padding:4px 8px;color:var(--muted);cursor:pointer}
.live-between summary{padding:0}
.live-scope textarea{min-width:0}
.live-log{overflow-wrap:anywhere}
.live-other{padding:8px 12px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet);color:var(--ink-2)}
.live-other p{margin:0 0 4px}
.live-words{white-space:pre-wrap}
.live-before{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}
.live-before p{margin:0}
.live-scope .live-row:hover{background:none}
.live-row{flex:1;display:flex;flex-direction:column;gap:3px;min-width:0;padding:6px 8px}
.live-on-page{display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet);color:var(--ink);font:400 var(--t-small)/1.45 var(--f-ui)}
.live-on-page .live-side{display:flex}
.live-on-page .live-others>button{margin:8px 16px;gap:6px}
.live-on-page .live-others>.live-side,.live-on-page[data-show=chats] .live-talk{display:none}
.live-on-page[data-show=chats] .live-others>.live-side{display:flex}
.live-others[hidden]{display:none}
.live-on-page .live-side header:not(:has(button:not([hidden]))){display:none}
.live-on-page .live-log{min-height:120px;max-height:min(60vh,560px)}
.live-on-page .live-rows{max-height:min(60vh,560px)}
.live-on-page[data-live-one] :is(.live-named,.live-naming,.live-side,.live-empty,.live-over){display:none}
@media (min-width:801px){.live-scope .live-tasks form button[type=submit]{height:30px}}
@media (max-width:800px){.live-scope button.live-link{height:auto;min-height:0;padding:0}.live-scope input:not([type=checkbox]){height:44px;font-size:16px}.live-scope textarea{font-size:16px}.live-scope button,.live-scope form button[type=submit]{height:44px;min-height:44px;padding:0 14px}.live-scope button.live-chat{height:auto}}
`,
    'utf8',
  ),
  true,
);

/** The script and the styles, once on a page that has such a part. */
export function withLiveParts(html: string): string {
  const end = html.lastIndexOf('</body>');
  return end < 0 ||
    !/ data-live-part=|<aside id="side-place"/u.test(html) ||
    html.includes('data-live-script')
    ? html
    : `${html.slice(0, end)}<link rel="stylesheet" href="${LIVE_PARTS_STYLESHEET_HREF}"><script data-live-script>${LIVE_PARTS_SCRIPT}</script>${html.slice(end)}`;
}
