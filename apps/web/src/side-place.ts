import type { IncomingMessage, ServerResponse } from 'node:http';

import type { ProvidedSource } from '../../../packages/canonical-model/src/engine-sources.js';
import type { SourceForm } from '../../../packages/canonical-model/src/source-forms.js';
import type { SidePlaceParts } from '../../../packages/canonical-model/src/side-place-defaults.js';
import type { RecordPartAnswer } from '../../../packages/canonical-model/src/record-parts.js';
import { escapeHtml as h } from './html.js';
import { liveDoorMarks, livePartInner, withLiveParts } from './live-parts.js';
import { registerStaticAsset } from './surface-assets.js';

/**
 * CHAT-BLOCK-1: the place at the right of every page: a dock on a desktop, a
 * full-height sheet on a narrow screen (ux-grammar decision log). It HOLDS live
 * parts (`live-parts.ts`) and draws none of its own; which ones stands in data
 * (`side-place-defaults.ts`). Its own are the button in the top bar, open and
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
  /** SIGNIN-KEY-1: whether this page's person gets it; absent, yes. */
  readonly offered?: (cookie: string | undefined) => Promise<boolean>;
}

/** The door an address asks for. */
export const doorNamed = (
  doors: readonly LiveDoor[] | undefined,
  url: URL,
): LiveDoor | undefined =>
  doors?.find(({ name }) => url.searchParams.has(name));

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
    doors.flatMap(({ name, forms, kept = false, notice }) => {
      const standing = [...forms.values()].find(
        (one) => one.kind === 'standing',
      );
      const called =
        standing?.kind === 'standing' ? standing.called : undefined;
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
.side-bar{display:flex;align-items:center;gap:8px;padding:8px 16px;border-bottom:1px solid var(--rule)}
.side-bar button{gap:6px}
.side-bar button[aria-expanded=true]{border-color:var(--accent);color:var(--accent-text)}
.side-bar [data-live-new]{margin-left:auto}
.side-place[data-show=chats] .live-chats,.side-place[data-show=tasks] .live-tasks{position:absolute;inset:0;z-index:2;display:flex}
/* One talk alone: no list, no tasks. */
.side-place[data-live-one] :is(.side-bar [aria-controls],.live-named,.live-naming,.live-side,.live-empty,.live-over){display:none}
@container live (min-width:720px){
  .side-place:not([data-live-one]) .live-chats{position:static;display:flex;flex:0 0 clamp(220px,24%,300px);border-right:1px solid var(--rule)}
  .side-place[data-show=tasks]:not([data-live-one]) .live-tasks{position:static;flex:0 0 clamp(230px,26%,340px);border-left:1px solid var(--rule)}
  .side-bar [data-live-show-chats]{display:none}
}
.side-place [data-live-wide][aria-pressed=true]{border-color:var(--accent);color:var(--accent-text)}
.side-resize{display:none}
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

export interface SidePlace {
  readonly place: SidePlaceParts;
  /** What is served to this person. A part of anything else is not there. */
  readonly served: LiveSources;
}

const toggle = (
  label: string,
  many: boolean,
  placement: 'inline' | 'floating',
) =>
  `<button type="button" class="side-toggle side-toggle--${placement}" data-side-toggle aria-expanded="false" aria-controls="side-place">${h(label)}${many ? '<span class="live-badge" data-live-badge hidden></span>' : ''}</button>`;

/** The parts of the place that are served, all of one door: that of the first. */
const partsOf = ({ place, served }: SidePlace) => {
  const parts = place.parts.flatMap(({ source, title }) => {
    const one = served.of(source);
    return one ? [{ ...one, source, title }] : [];
  });
  return parts.filter(({ door }) => door === parts[0]!.door);
};

function markup(
  { place }: SidePlace,
  parts: ReturnType<typeof partsOf>,
): string {
  const { many, door, called, notice } = parts[0]!;
  const one = called?.[0] ?? 'talk';
  const opens = (kind: SourceForm['kind']) =>
    parts.find(({ form }) => form.kind === kind);
  const [list, ticks] = [opens('standing'), opens('ticks')];
  const bar = many
    ? `<div class="side-bar">${list ? `<button type="button" data-live-show-chats aria-expanded="false" aria-controls="side-place-chats">${h(list.title)}<span class="live-badge" data-live-needs hidden></span></button>` : ''}${ticks ? `<button type="button" data-live-show-tasks aria-expanded="false" aria-controls="side-place-tasks">${h(ticks.title)}<span class="live-count" data-live-task-count hidden></span></button>` : ''}<button type="button" data-live-new>New ${h(one)}</button></div>`
    : '';
  const who = place.who
    ? `<select data-live-who="${h(place.who.list)}" data-live-suffix="${h(place.who.suffix)}" aria-label="${h(place.who.label)}" hidden><option value="">${h(place.who.own)}</option></select>`
    : '';
  const inner = parts
    .map((part) => livePartInner(part, 'side-place'))
    .join('')
    .replace(
      '<form data-live-form>',
      (form) =>
        `${notice ? `<p class="live-muted side-notice" data-live-notice>${h(notice)}</p>` : ''}${form}`,
    );
  return `<aside id="side-place" class="side-place live-scope" data-side-place${liveDoorMarks({ door, many, ...(called && { called }) })} aria-label="${h(place.label)}" hidden><div class="side-resize" role="separator" tabindex="0" aria-label="${h(place.resize)}" aria-orientation="vertical" aria-controls="side-place" aria-valuemin="320" aria-valuenow="420"></div><header><h2>${h(place.label)}</h2>${who}${many ? '<button type="button" data-live-wide aria-pressed="false">Full width</button>' : '<button type="button" data-live-new>New conversation</button>'}<button type="button" data-live-close aria-label="${h(place.close)}">Close</button></header>${bar}<div class="side-body">${inner}</div></aside>`;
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
  const parts = partsOf(side);
  if (!parts.length) return result;
  const button = (placement: 'inline' | 'floating') =>
    toggle(side.place.label, parts[0]!.many, placement);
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
      `${html.slice(0, index)}${inShell && html.includes('<div class="ledger-viewport">') ? '</div>' : ''}<link rel="stylesheet" href="${SIDE_PLACE_STYLESHEET_HREF}">${inShell ? '' : button('floating')}${markup(side, parts)}${html.slice(index)}`,
    ),
  };
}
