import type { NavigationIcon } from '../../../packages/canonical-model/src/index.js';
import type { PlacesOffer } from '../../../packages/customization/src/index.js';
import { escapeHtml as h } from './html.js';
import { DECLARED_ICONS } from './navigation-icons.js';
import { registerStaticAsset } from './surface-assets.js';

/**
 * ARRANGE-MENU-1: the control of a declarative form that puts listed things in
 * named groups, in order. `places-client.ts` draws and moves them, by buttons
 * and choices alone, so that a keyboard, a phone and a screen reader do all of
 * it. Without a script nothing can be moved, and the form says so.
 */
export function placesControl(name: string, offer: PlacesOffer): string {
  const { now, suggested, things, head, icons, mostGroups, longestName } =
    offer;
  const given = {
    things,
    now,
    suggested,
    head,
    icons,
    mostGroups,
    longestName,
  };
  return `<noscript><p role="alert">This form needs scripts, which this browser has switched off.</p></noscript><div class="places" data-places hidden><input type="hidden" name="${h(name)}" data-places-state data-places-given="${h(JSON.stringify(given))}">${icons
    .map(
      (icon) =>
        `<template data-places-icon="${h(icon)}">${DECLARED_ICONS[icon as NavigationIcon]}</template>`,
    )
    .join('')}<p class="places-acts">${
    suggested
      ? '<button type="button" class="secondary-action" data-places-take="suggested">Suggest a menu</button>'
      : ''
  }<button type="button" class="secondary-action" data-places-take="now">Begin again from the menu of now</button></p><p role="status" class="sr-only" data-places-status></p><div class="places-both"><div><div data-places-board></div><button type="button" class="secondary-action" data-places-add>New group</button></div><section class="places-preview" aria-label="How the menu will look"><h2>How the menu will look</h2><div data-places-preview></div><p class="muted">Each person sees of it what they may open.</p></section></div></div>${
    // It leaves the boxes as they are: the change states nothing else.
    offer.canGoBack
      ? `<p><button class="secondary-action" name="${h(`${name}:back`)}" value="yes" formnovalidate>Take the menu as it comes</button></p>`
      : ''
  }`;
}

export const PLACES_STYLESHEET_HREF = registerStaticAsset(
  'places',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(
    `.places[hidden]{display:none}
.places-both{display:grid;grid-template-columns:minmax(0,1fr) minmax(200px,280px);gap:var(--gap);align-items:start}
.places fieldset{margin:0 0 var(--gap);padding:var(--row-y) var(--pad-x);border:1px solid var(--rule);border-radius:var(--r-lg)}
.places ol{margin:0;padding:0;list-style:none}
.places ol>li{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:4px 0;border-top:1px solid var(--rule)}
.places ol>li:first-child{border-top:0}
.places-name{flex:1 1 160px;min-width:0;overflow-wrap:anywhere}
.places-name small{display:block}
.places-head{display:flex;flex-wrap:wrap;align-items:end;gap:6px;padding-block-end:6px}
.places-acts{display:flex;flex-wrap:wrap;gap:6px}
.places button,.places select,.places input{min-height:36px}
.places select{max-width:100%}
.customize-page .places ol>li>select{flex:0 1 190px;width:auto}
.places-preview{position:sticky;top:var(--gap);padding:var(--row-y) var(--pad-x);border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sunk)}
.places-preview ul{margin:0;padding:0;list-style:none}
.places-preview li{padding:2px 0}
.places-preview ul ul{padding-inline-start:14px}
.places-preview strong{display:flex;align-items:center;gap:6px;margin-top:8px}
.places-preview svg{width:16px;height:16px}
@media (max-width:800px){.places-both{grid-template-columns:minmax(0,1fr)}.places-preview{position:static}.places button,.places select,.places input{min-height:44px}}
`,
    'utf8',
  ),
  true,
);
