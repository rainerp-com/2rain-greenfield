import type { PressKind } from './menu-count.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { ProvidedSource } from '../../../packages/canonical-model/src/engine-sources.js';
import type { SourceForm } from '../../../packages/canonical-model/src/source-forms.js';
import type { SidePlaceParts } from '../../../packages/canonical-model/src/side-place-defaults.js';
import type { RecordPartAnswer } from '../../../packages/canonical-model/src/record-parts.js';
import { escapeHtml as h } from './html.js';
import {
  liveDoorMarks,
  livePartInner,
  othersTitle,
  renderLivePart,
  withLiveParts,
} from './live-parts.js';
import { SIDE_PARTS_SCRIPT } from './side-parts-client.js';
import { registerStaticAsset } from './surface-assets.js';

/**
 * CHAT-BLOCK-1: the place at the right of every page: a dock on a desktop, a
 * full-height sheet on a narrow screen (ux-grammar decision log). It HOLDS live
 * parts (`live-parts.ts`) and draws none of its own; which ones a company says
 * on a page of its own (`own-page.ts`), or else data (`side-place-defaults.ts`).
 * What the server draws is asked for once it is open. Its own are the button in the top bar, open and
 * closed, how wide it is, and one thing at a time where it is narrow.
 */

/** A door to what is live: `/?<name>=<what>` requests. It asks who it is and
 * what they may do at every request; a part shows only what it answers. */
export interface LiveDoor {
  /** Its name in the address. */
  readonly name: string;
  /** The sources it answers for, each with the form the catalogue gives it. */
  readonly forms: ReadonlyMap<string, SourceForm>;
  /** It answers for the sources no other door names, where it can: asked with
   * the provider of the source. */
  readonly everyOther?: (provider: string) => boolean;
  handle(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ): Promise<boolean>;
  /** It serves the place at the side alone, and no part of a page: behind the
   * real sign-in, until that has its own review. */
  readonly sideOnly?: true;
  /** SIGNIN-KEY-1: what the place says before anybody types. */
  readonly notice?: string;
  /** AI-BASE-1: many talks that are kept, with their list and their tasks. */
  readonly kept?: boolean;
  /** EXCEL-IN-1: its talks take a file of rows, as its act `file`. */
  readonly files?: boolean;
  /** SIGNIN-KEY-1: whether this page's person gets it; absent, yes. */
  readonly offered?: (cookie: string | undefined) => Promise<boolean>;
}

/** The door an address asks for. */
export const doorNamed = (
  doors: readonly LiveDoor[] | undefined,
  url: URL,
): LiveDoor | undefined =>
  doors?.find(({ name }) => url.searchParams.has(name));

/** What the script of a door asks for by itself: while a page is open it looks
 * at its talks every few seconds. */
const BY_ITSELF: readonly (string | null)[] = [
  null,
  'list',
  'chats',
  'watch',
  'older',
  'history',
  'latest',
  'tasks',
  'employees',
];
/** MENU-COUNT-1: whether somebody pressed, by what is asked of a door. The
 * answer to `ask` stays open while it is worked out. */
export const pressOfDoor = (what: string | null): PressKind =>
  what === 'ask' ? 'streamed' : BY_ITSELF.includes(what) ? 'none' : 'press';

/** One source as it is served to the person of one request. */
export type LiveServed = NonNullable<RecordPartAnswer['live']>;
export interface LiveSources {
  /** How a source is served, if it is. `declared`: what the release says of it,
   * for a source no door names. */
  of(source: string, declared?: DeclaredForm): LiveServed | undefined;
}
export type DeclaredForm = Pick<ProvidedSource, 'form' | 'provider'>;
/** Every source the doors of this person serve. Without a list of talks there
 * is one talk alone, so what stands beside it is not served. */
export const servedBy = (doors: readonly LiveDoor[]): LiveSources => {
  const served = new Map(
    doors.flatMap(({ name, forms, kept = false, files, notice }) => {
      const standing = [...forms.values()].find(
        (one) => one.kind === 'standing',
      );
      const called =
        standing?.kind === 'standing' ? standing.called : undefined;
      /** The list whose rows open this talk. */
      const othersOf = (talk: string) => {
        const found =
          kept &&
          [...forms].find(
            ([, form]) => form.kind === 'standing' && form.opens === talk,
          );
        return found ? { source: found[0], form: found[1] } : undefined;
      };
      return [...forms]
        .filter(([, { kind }]) => kept || !standing || kind === 'talk')
        .map(
          ([source, form]) =>
            [
              source,
              {
                form,
                door: name,
                many: kept,
                ...(called && { called }),
                ...(notice && { notice }),
                ...(files && form.kind === 'talk' && { files: true as const }),
                ...(form.kind === 'talk' &&
                  othersOf(source) && { others: othersOf(source)! }),
              },
            ] as const,
        );
    }),
  );
  return {
    of: (source, { form, provider = '' } = {} as DeclaredForm) => {
      const named = served.get(source);
      if (named || !form || doors.some(({ forms }) => forms.has(source)))
        return named;
      const other = doors.find(({ everyOther }) => everyOther?.(provider));
      return (
        other && {
          form,
          door: other.name,
          many: false,
          fixed: true,
          ...(form.kind === 'standing' &&
            form.called && { called: form.called }),
        }
      );
    },
  };
};

const STYLES = `
.side-toggle{display:inline-flex;align-items:center;gap:6px;height:32px;min-height:32px;padding:0 12px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:500 13px/1 var(--f-ui);cursor:pointer}
.side-toggle:hover{background:var(--sunk)}
.side-toggle[aria-expanded=true]{border-color:var(--accent);color:var(--accent-text)}
.side-toggle--inline{margin-left:auto}
.side-toggle--inline+.shell-account{margin-left:0}
.side-toggle--floating{position:fixed;right:16px;bottom:16px;z-index:40;height:44px;min-height:44px;border-color:var(--accent);background:var(--accent);color:var(--paper);box-shadow:var(--shadow-dlg)}
.side-place{position:fixed;top:0;right:0;bottom:0;z-index:70;width:min(420px,100vw);display:flex;flex-direction:column;border-left:1px solid var(--rule);background:var(--sheet);color:var(--ink);box-shadow:var(--shadow-dlg);font:400 13px/1.45 var(--f-ui)}
.side-place[hidden]{display:none}
.side-notice{margin:0;padding:8px 16px;border-top:1px solid var(--rule)}
.side-place{container:live / inline-size}
.side-body{position:relative;flex:1;display:flex;min-height:0}
.side-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 16px;border-bottom:1px solid var(--rule)}
.side-bar button{gap:6px}
.side-bar button[aria-expanded=true]{border-color:var(--accent);color:var(--accent-text)}
.side-bar [data-live-new]{margin-left:auto}
/* Its own parts: those above and below have lists of their own. */
.side-place[data-show=chats] .side-body .live-chats,.side-place[data-show=tasks] .side-body .live-tasks{position:absolute;inset:0;z-index:2;display:flex}
/* One talk alone: no list, no tasks. */
.side-place[data-live-one] :is(.side-bar [aria-controls],.side-body :is(.live-named,.live-naming,.live-side,.live-empty,.live-over)){display:none}
@container live (min-width:720px){
  .side-place:not([data-live-one]) .side-body .live-chats{position:static;display:flex;flex:0 0 clamp(220px,24%,300px);border-right:1px solid var(--rule)}
  .side-place[data-show=tasks]:not([data-live-one]) .side-body .live-tasks{position:static;flex:0 0 clamp(230px,26%,340px);border-left:1px solid var(--rule)}
  .side-bar [data-live-show-chats]{display:none}
}
.side-place [data-live-wide][aria-pressed=true]{border-color:var(--accent);color:var(--accent-text)}
.side-resize{display:none}
.side-stack{display:grid;align-content:start;gap:12px;overflow:auto;padding:12px 16px;border-bottom:1px solid var(--rule)}
.side-stack--above{max-height:42%}
.side-stack--below{max-height:34%;border-top:1px solid var(--rule);border-bottom:0}
.side-place:not(:has(.side-body)) .side-stack{flex:1;max-height:none}
.side-part{min-width:0;overflow-wrap:anywhere}
.side-part[hidden]{display:none}
.side-part[aria-busy=true]{opacity:.7}
.side-part h2,.side-part h3{margin:0 0 6px;font-size:13px;font-weight:600}
.side-part ul{margin:0;padding:0;list-style:none}
.side-part .own-words ul{padding-left:18px;list-style:disc}
.side-part :is(.panel,.panel__heading,.launcher-tile){margin:0;padding:0;border:0;box-shadow:none;background:none}
.side-part .panel__heading{padding-bottom:6px}
.side-part table.review-pairs,.side-part table.review-pairs :is(tbody,tr){display:block;width:auto}
.side-part table.review-pairs thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.side-part table.review-pairs tr{padding:6px 0;border-bottom:1px solid var(--rule)}
.side-part table.review-pairs td{display:grid;grid-template-columns:minmax(0,40%) minmax(0,1fr);gap:10px;padding:2px 0;border:0;text-align:left}
.side-part table.review-pairs td::before{content:attr(data-column-label);color:var(--muted)}
.side-part .live-on-page :is(.live-log,.live-rows){max-height:220px}
@media (min-width:960px){
  body:has(.side-place:not([hidden])){--dock-width:clamp(320px,var(--side-width,420px),50vw)}
  .ledger-viewport{container:ledger / inline-size;margin-right:var(--dock-width,0px)}
  .ledger-viewport:has(.shell-account[open]){position:relative;z-index:71}
  .ledger-viewport .topbar{margin-right:calc(-1 * var(--dock-width,0px));position:sticky;top:0;z-index:58}
  body:has(.side-place:not([hidden])) .topbar{height:48px;flex-wrap:nowrap}
  body:has(.side-place:not([hidden])) .shell-search{order:0;flex:0 1 340px}
  body.standalone:has(.side-place:not([hidden])){padding-right:var(--dock-width)}
  .side-place{width:var(--dock-width);box-shadow:none}
  .ledger-viewport~.side-place{top:48px}
  .side-resize{display:block;position:absolute;left:-5px;top:0;bottom:0;width:10px;cursor:col-resize;touch-action:none;user-select:none}
  .side-resize::after{content:"";position:absolute;inset:0 auto 0 4px;width:1px;background:var(--rule)}
  .side-resize:is(:hover,:focus)::after{width:3px;background:var(--accent)}
}
@media (min-width:801px){.side-place.side-place--wide{width:100vw;border-left:0}.side-place--wide .side-resize{display:none}.side-place--wide .live-log>*{width:100%;max-width:820px;margin-inline:auto}.side-place--wide .live-log>.live-me{width:auto;max-width:640px;margin-right:max(0px,calc(50% - 410px))}}
@media (max-width:800px){.side-place [data-live-wide]{display:none}.side-place{width:100%;border-left:0}.side-toggle--inline{height:36px}}
`;
export const SIDE_PLACE_STYLESHEET_HREF = registerStaticAsset(
  'side-place',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(STYLES, 'utf8'),
  true,
);

/** Where the shell's top bar puts its account menu: the button sits before it. */
const SHELL_ACCOUNT = '<details class="shell-account">';

/** One part of a place its company arranged, in the company's order: rows of a
 * source, live at its door, or something the server draws when it is asked. */
export type SidePart =
  | {
      readonly source: string;
      readonly title: string;
      readonly declared: DeclaredForm;
    }
  | { readonly place: string };
export interface SideArranged {
  /** Where its drawn parts are asked for. */
  readonly asks: string;
  readonly title: string;
  /** The company of the page: words not sent are kept with it. */
  readonly company?: string | undefined;
  readonly parts: readonly SidePart[];
}
/** What a company arranged for this person, told by whoever draws the page: it
 * knows the design and the roles, the place knows neither. */
const told = new AsyncLocalStorage<{ arranged?: SideArranged }>();
export const listeningForSide = <T>(work: () => T): T => told.run({}, work);
export const tellSide = (arranged: SideArranged): void => {
  const here = told.getStore();
  if (here) here.arranged = arranged;
};
export const toldSide = (): SideArranged | undefined =>
  told.getStore()?.arranged;

export interface SidePlace {
  /** What stands there while nobody arranged it. */
  readonly place: SidePlaceParts;
  readonly arranged?: SideArranged | undefined;
  /** What is served to this person. A part of anything else is not there. */
  readonly served: LiveSources;
}

const toggle = (
  label: string,
  many: boolean,
  placement: 'inline' | 'floating',
) =>
  `<button type="button" class="side-toggle side-toggle--${placement}" data-side-toggle aria-expanded="false" aria-controls="side-place">${h(label)}${many ? '<span class="live-badge" data-live-badge hidden></span>' : ''}</button>`;

type Docked = LiveServed & { readonly source: string; readonly title: string };
interface Drawn {
  readonly words: Pick<SidePlaceParts, 'label' | 'close' | 'resize' | 'who'>;
  /** The parts that share one talk and its bar, all of one door. */
  readonly dock: readonly Docked[];
  /** What a company put before them and after them. */
  readonly above: string;
  readonly below: string;
  readonly asks?: string;
}
const listed = (parts: readonly SidePart[], served: LiveSources) =>
  parts.flatMap((part): readonly (Docked | { readonly place: string })[] => {
    if ('place' in part) return [part];
    const one = served.of(part.source, part.declared);
    return one ? [{ ...one, source: part.source, title: part.title }] : [];
  });
const stacked = (
  part: Docked | { readonly place: string },
  at: number,
  company: string | undefined,
) =>
  'place' in part
    ? `<div class="side-part" data-side-part="${h(part.place)}"><p class="live-muted">Loading</p></div>`
    : `<section class="side-part" aria-label="${h(part.title)}"><h3>${h(part.title)}</h3>${renderLivePart({ ...part, mine: true, company }, `side-part-${String(at)}`)}</section>`;

/** A talk without the list of its talks: the list comes along behind a button,
 * so that one that needs an answer is never out of reach. */
const withOthers = (dock: readonly Docked[]): readonly Docked[] => {
  const talk = dock.find(({ others }) => others);
  return !talk?.others || dock.some(({ form }) => form.kind === 'standing')
    ? dock
    : [
        ...dock,
        {
          ...talk,
          ...talk.others,
          title: othersTitle(talk),
        },
      ];
};

/** What stands in the place: as the company arranged it, or as it comes. */
function drawnPlace({ place, arranged, served }: SidePlace): Drawn | null {
  if (!arranged) {
    const parts = listed(
      place.parts.map((part) => ({ ...part, declared: {} as DeclaredForm })),
      served,
    ) as readonly Docked[];
    const dock = parts.filter(({ door }) => door === parts[0]!.door);
    return dock.length ? { words: place, dock, above: '', below: '' } : null;
  }
  const parts = listed(arranged.parts, served);
  if (!parts.length) return null;
  const first = parts.find((one) => 'door' in one && !one.fixed) as
    Docked | undefined;
  const docks = (one: (typeof parts)[number]): one is Docked =>
    'door' in one && !one.fixed && one.door === first?.door;
  const at = parts.findIndex(docks);
  const stack = (from: number, to: number) =>
    parts
      .map((one, index) =>
        index >= from && index < to && !docks(one)
          ? stacked(one, index, arranged.company)
          : '',
      )
      .join('');
  return {
    words: {
      label: arranged.title,
      close: 'Close the panel',
      resize: 'Resize the panel',
      ...(place.who && { who: place.who }),
    },
    dock: withOthers(parts.filter(docks)),
    above: stack(0, at < 0 ? parts.length : at),
    below: at < 0 ? '' : stack(at, parts.length),
    ...(parts.some((one) => 'place' in one) && { asks: arranged.asks }),
  };
}

function markup({ words, dock, above, below, asks }: Drawn): string {
  const [first] = dock;
  const { many = false, called, notice } = first ?? {};
  const one = called?.[0] ?? 'talk';
  const opens = (kind: SourceForm['kind']) =>
    dock.find(({ form }) => form.kind === kind);
  const [talk, list, ticks] = [
    opens('talk'),
    opens('standing'),
    opens('ticks'),
  ];
  const bar = many
    ? `<div class="side-bar">${list ? `<button type="button" data-live-show-chats aria-expanded="false" aria-controls="side-place-chats">${h(list.title)}<span class="live-badge" data-live-needs hidden></span></button>` : ''}${ticks ? `<button type="button" data-live-show-tasks aria-expanded="false" aria-controls="side-place-tasks">${h(ticks.title)}<span class="live-count" data-live-task-count hidden></span></button>` : ''}${talk ? `<button type="button" data-live-new>New ${h(one)}</button>` : ''}</div>`
    : '';
  const who =
    words.who && talk
      ? `<select data-live-who="${h(words.who.list)}" data-live-suffix="${h(words.who.suffix)}" aria-label="${h(words.who.label)}" hidden><option value="">${h(words.who.own)}</option></select>`
      : '';
  const inner = dock
    .map((part) => livePartInner(part, 'side-place'))
    .join('')
    .replace(
      '<form data-live-form>',
      (form) =>
        `${notice ? `<p class="live-muted side-notice" data-live-notice>${h(notice)}</p>` : ''}${form}`,
    );
  const stack = (where: string, html: string) =>
    html ? `<div class="side-stack side-stack--${where}">${html}</div>` : '';
  return `<aside id="side-place" class="side-place live-scope" data-side-place${first ? liveDoorMarks({ door: first.door, many, ...(called && { called }) }) : ''}${asks ? ` data-side-asks="${h(asks)}"` : ''} aria-label="${h(words.label)}" hidden><div class="side-resize" role="separator" tabindex="0" aria-label="${h(words.resize)}" aria-orientation="vertical" aria-controls="side-place" aria-valuemin="320" aria-valuenow="420"></div><header><h2>${h(words.label)}</h2>${who}${many ? '<button type="button" data-live-wide aria-pressed="false">Full width</button>' : talk ? '<button type="button" data-live-new>New conversation</button>' : ''}<button type="button" data-live-close aria-label="${h(words.close)}">Close</button></header>${stack('above', above)}${bar}${dock.length ? `<div class="side-body">${inner}</div>` : ''}${stack('below', below)}</aside>${asks ? `<script>${SIDE_PARTS_SCRIPT}</script>` : ''}`;
}

/**
 * On full pages, also where the shell gives back a form to be corrected.
 */
export function withSidePlace<
  T extends { statusCode: number; html: string; download?: unknown },
>(result: T, side: SidePlace): T {
  if (
    (result.statusCode !== 200 &&
      !(
        result.statusCode === 422 &&
        result.html.includes(SHELL_ACCOUNT) &&
        /<(?:form|dialog)\b[^>]*\bdata-(?:document-editor|composition-task)\b/u.test(
          result.html,
        )
      )) ||
    result.download !== undefined ||
    !result.html.includes('</body>') ||
    // The place itself: a page's own script may name it.
    result.html.includes('<aside id="side-place"')
  )
    return result;
  const drawn = drawnPlace(side);
  if (!drawn) return result;
  const button = (placement: 'inline' | 'floating') =>
    toggle(drawn.words.label, drawn.dock[0]?.many === true, placement);
  // In the shell the button stands in the top bar, so it never floats over a
  // page's own controls (a sticky Save bar); a page without the shell gets a
  // floating one.
  const inShell = result.html.includes(SHELL_ACCOUNT);
  const html = inShell
    ? result.html
        .replace(
          '<div class="app-shell"',
          '<div class="ledger-viewport"><div class="app-shell"',
        )
        .replace(SHELL_ACCOUNT, () => `${button('inline')}${SHELL_ACCOUNT}`)
    : result.html;
  const index = html.lastIndexOf('</body>');
  return {
    ...result,
    html: withLiveParts(
      `${html.slice(0, index)}${inShell && html.includes('<div class="ledger-viewport">') ? '</div>' : ''}<link rel="stylesheet" href="${SIDE_PLACE_STYLESHEET_HREF}">${inShell ? '' : button('floating')}${markup(drawn)}${html.slice(index)}`,
    ),
  };
}
