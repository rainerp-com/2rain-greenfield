/**
 * The Ledger stylesheet (LOOK-1; owner ruling 2026-11-17;
 * `docs/design/ledger-spec.md`). Every rule reads the tokens in
 * `design-tokens.ts`; no colour literal appears here (the hex ratchet observes
 * that). Pale paper, hairline-ruled sheets, one deep teal accent for the one
 * thing you can do next, status colours as their own family.
 *
 * Kept from the previous sheet, deliberately: every functional rule a gate or a
 * behaviour leans on -- compact lists, the native
 * dialog's modal and page fallbacks, the reference popup's enhanced states,
 * the bulk bar's `:has()` toggles, print, reduced motion and the 44px touch
 * floor on phone-width targets.
 */
/** The parts of a record page that join into one sheet beside its rail. */
const SHEET_PART =
  ':is(.composition-facts,.composition-collection:not([data-composition-rail],[data-resolution=empty]),[data-composition-fields])';
/** A page whose field names stand beside their fields: its company's choice,
 * or the page's own over it. */
const BESIDE =
  ':is(:root[data-labels=beside] .surface-grid:not([data-labels=above]),.surface-grid[data-labels=beside])';
/** Default facts may share intrinsic room only where the company's look
 * did not declare field spans or labels beside their values. */
const INTRINSIC_FACTS = `.composition-header-facts:not(:has(>[data-span])):not(${BESIDE} *)`;

export const LEDGER_STYLES = `
.surface-grid:has(> .map-canvas){display:flex;flex-direction:column;reading-flow:flex-visual;gap:1rem}
.surface-grid:has(> .map-canvas)>.surface-slot{display:block}
.map-canvas svg{display:block;width:100%;max-width:1024px;background:var(--sheet);touch-action:none}
.map-list a,.map-canvas summary{display:inline-flex;align-items:center;min-height:44px;padding:0 .65rem}
.map-canvas summary{cursor:pointer}
.map-controls{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
.map-controls .secondary-action,.map-filters button{min-height:44px}
.map-legend{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0;padding:0;list-style:none}
.map-legend li{padding:3px 8px;border:1px solid var(--rule);border-radius:var(--r-xs);background:var(--sheet);color:var(--ink-2)}
.map-canvas [data-map-frame],.map-canvas iframe{width:100%;height:100%;border:0;display:block}
.map-hit{fill:transparent;stroke:transparent;stroke-width:44px;vector-effect:non-scaling-stroke;pointer-events:all}.map-pin{fill:var(--ink)}.map-canvas svg text{fill:var(--sheet);pointer-events:none}
.map-route{stroke:var(--ink);stroke-width:2;fill:none}.map-route.group-1{stroke-dasharray:8 3}.map-route.group-2{stroke-dasharray:2 4}.map-route.group-3{stroke-dasharray:8 3 2 3}
.map-pin.group-1,.map-pin.group-3{fill:var(--accent)}.map-route.group-1,.map-route.group-3{stroke:var(--accent)}
.map-stops{padding:0;list-style:none}.map-stops li{border-bottom:1px solid var(--rule)}
@media(max-width:800px){.map-title{order:0}.map-views{order:1}.map-list{order:2}.map-canvas{order:3}.map-stops li{padding:.4rem;border:1px solid var(--rule)}}
.report-with-chart th{overflow-wrap:normal}.report-with-chart{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:1.5rem;align-items:start}.report-chart{margin:0 0 1.5rem}.report-chart figcaption{font-weight:600;margin-bottom:.5rem}
.report-chart ul{list-style:none;margin:0;padding:0}.report-chart li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.1rem .75rem;padding:.3rem 0;overflow-wrap:anywhere}.report-chart li>span:nth-child(2){text-align:end;font-variant-numeric:tabular-nums}.report-chart li>svg{grid-column:1/-1;width:100%;height:12px;border-block-end:1px solid var(--rule)}
.report-chart rect,.report-chart circle{fill:var(--accent)}.report-chart>svg{display:block;width:100%;max-width:40rem;height:auto}.report-chart polyline{fill:none;stroke:var(--accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.report-chart circle{stroke:var(--sheet);stroke-width:2}.report-chart-zero{stroke:var(--field-border);stroke-width:1}
.report-chart polygon{fill:var(--accent);opacity:.12}.report-chart circle:hover{r:6}.report-chart li:hover>svg>rect{fill:var(--accent-hover)}
.report-with-chart[data-wide]{grid-template-columns:minmax(0,1fr)}.report-chart a{color:inherit;text-decoration:none}.report-chart a:is(:hover,:focus){text-decoration:underline}
.report-chart li[data-chart-stack]{padding:.4rem 0}.report-chart li[data-chart-stack]>svg{height:20px;border:0}.report-chart li[data-chart-stack] rect{stroke:var(--sheet);stroke-width:2}.report-chart li[data-chart-stack]>svg:hover rect{opacity:.45}.report-chart li[data-chart-stack]>svg rect:hover,.report-chart li[data-chart-stack]>svg a:focus rect{opacity:1}
.report-chart [data-series="1"]{fill:var(--series-1);--key:var(--series-1)}.report-chart [data-series="2"]{fill:var(--series-2);--key:var(--series-2)}.report-chart [data-series="3"]{fill:var(--series-3);--key:var(--series-3)}.report-chart [data-series="4"]{fill:var(--series-4);--key:var(--series-4)}.report-chart [data-series="5"]{fill:var(--series-5);--key:var(--series-5)}.report-chart [data-series=rest]{fill:var(--series-rest);--key:var(--series-rest)}
.report-chart li[data-chart-stack]:hover>svg>rect[data-series],.report-chart li[data-chart-stack]:hover>svg>a>rect[data-series]{fill:var(--key)}
.report-chart ul.report-chart-key{display:flex;flex-wrap:wrap;gap:.25rem 1rem;margin-bottom:.5rem}.report-chart .report-chart-key li{display:flex;align-items:center;gap:.4rem;padding:0;font-size:var(--t-small);color:var(--ink-2)}.report-chart-key li::before{content:"";width:10px;height:10px;border-radius:3px;background:var(--key)}
.report-heat{overflow-x:auto}.report-heat table{border-collapse:separate;border-spacing:2px;width:100%}.report-heat :is(th,td){padding:.45rem .6rem;font-size:var(--t-small);font-weight:500;text-align:end;white-space:nowrap}.report-heat tbody th{text-align:start;color:var(--ink-2)}.report-heat thead th{color:var(--muted)}.report-heat td[data-heat]{border-radius:var(--r-xs);font-variant-numeric:tabular-nums;color:var(--ink);background:color-mix(in srgb,var(--heat,var(--series-1)) var(--share,0%),var(--sunk))}.report-heat td[data-below]{--heat:var(--series-2)}
.report-heat [data-heat="1"]{--share:8%}.report-heat [data-heat="2"]{--share:16%}.report-heat [data-heat="3"]{--share:26%}.report-heat [data-heat="4"]{--share:36%}.report-heat [data-heat="5"]{--share:48%}.report-heat td[data-heat]:hover{outline:2px solid var(--ink-2)}
.grouped-report-table tr:target>td{background:var(--accent-soft)}.grouped-report-table tr{scroll-margin-top:96px}
.report-chart dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(8rem,1fr));gap:.5rem;margin:0}.report-chart dt{color:var(--muted)}.report-chart dd{margin:0}
@media(max-width:800px){.report-with-chart{grid-template-columns:minmax(0,1fr)}}@media(forced-colors:active){.report-chart rect,.report-chart circle{fill:CanvasText}.report-chart polyline{stroke:CanvasText}}
.grouped-report-table{width:100%;text-align:start;background:var(--sheet)}
.grouped-report-table td,.grouped-report-table th{padding:.6rem;border-bottom:1px solid var(--rule);text-align:start;overflow-wrap:anywhere}
.first-page-charts{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr));gap:var(--gap)}.first-page-charts>.first-page-chart{grid-column:auto;min-width:0;margin:0}.first-page-chart h2{margin:0 0 var(--s-2);font-size:var(--t-section)}.first-page-chart .report-chart{margin:0}
.report-page{padding:var(--s-4);border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet)}.report-page form{display:flex;flex-wrap:wrap;align-items:end;gap:var(--s-3);margin-bottom:var(--s-3)}.report-asof{margin:0 0 var(--s-3);color:var(--muted);font-size:var(--t-small)}.grouped-report-table .report-figure{text-align:end;font-variant-numeric:tabular-nums}.grouped-report-table caption{padding-bottom:.5rem;font-weight:600;text-align:start}.grouped-report-table thead th{color:var(--muted);font-size:var(--t-small)}
.grouped-report-table small{display:block}.grouped-report-table tfoot{font-weight:600}
@media(max-width:800px){.grouped-report-table,.grouped-report-table tbody,.grouped-report-table tfoot{display:block}.grouped-report-table thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}.grouped-report-table tr{display:block;border:1px solid var(--rule);margin-block:.5rem}.grouped-report-table td{display:grid;grid-template-columns:minmax(5rem,1fr) 2fr;gap:.4rem}.grouped-report-table td::before{content:attr(data-label);font-weight:600}.grouped-report-table small{grid-column:2}}
.surface-grid:has(.calendar-entries){display:block}.calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}.calendar-grid[data-period=day]{grid-template-columns:1fr}.calendar-day{min-width:0;padding:.5rem;border:1px solid var(--rule);overflow-wrap:anywhere}.calendar-entries ul{padding:0;list-style:none}.calendar-entries li{display:grid;gap:.25rem;border-top:1px solid var(--rule);padding:.5rem 0}.calendar-entries dl,.calendar-entries dd{margin:0}.calendar-navigator nav,.calendar-navigator form{display:flex;align-items:center;flex-wrap:wrap;gap:.5rem}.calendar-entries a,.calendar-navigator a,.calendar-navigator button,.calendar-navigator input,.surface-grid:has(.calendar-entries) .saved-views-slot a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;max-width:100%;overflow-wrap:anywhere}
@media(max-width:800px){.calendar-spanning{display:none}.calendar-grid{display:block}.calendar-day[data-empty=true]{display:none}.calendar-navigator label{display:grid}.calendar-entries,.calendar-navigator{min-width:0;overflow-wrap:anywhere}}
.board-columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:var(--s-3);align-items:start}
.board-column{min-width:0;display:flex;flex-direction:column;gap:var(--s-2);padding:var(--s-3);border:1px solid var(--rule);border-top:3px solid var(--rule-2);border-radius:var(--r-lg);background:var(--sunk)}
.board-column[data-status-role=success]{border-top-color:var(--success)}.board-column[data-status-role=attention]{border-top-color:var(--attention)}.board-column[data-status-role=blocked]{border-top-color:var(--blocked)}.board-column[data-status-role=inProgress],.board-column[data-status-role=inprogress]{border-top-color:var(--accent)}
.board-column-head{display:flex;align-items:center;justify-content:space-between;gap:var(--s-2)}.board-column-head h2{margin:0;font-size:var(--t-section);overflow-wrap:anywhere}.board-count{flex:none;padding:0 .5rem;border-radius:var(--r-lg);background:var(--sheet);border:1px solid var(--rule);color:var(--muted-on-tint);font-size:var(--t-small);font-variant-numeric:tabular-nums}
.board-column ul{list-style:none;margin:0;padding:0;display:grid;gap:var(--s-2)}.board-column li{display:grid;gap:.4rem;padding:var(--s-3);border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet);box-shadow:var(--shadow-card);overflow-wrap:anywhere}
.board-column li>a:first-child{font-weight:600}.board-column dl{margin:0;font-size:var(--t-small)}.board-column dl div{display:flex;justify-content:space-between;gap:.5rem}.board-column dt{color:var(--muted)}.board-column dd{margin:0;text-align:end;font-variant-numeric:tabular-nums}.board-column button,.board-column li a,.board-column>a{min-height:44px;display:inline-flex;align-items:center;padding:0 .6rem}.board-column li>a:first-child{padding:0}.board-column form{margin:0}.board-column dt{flex:none}
@media(pointer:fine){.board-column button,.board-column li a{min-height:32px}.board-column li>a:first-child{min-height:0}.board-column button{font-size:var(--t-small);color:var(--muted-on-tint);background:none}}
@media(min-width:801px){.board-column li .status-pill{display:none}.surface-grid:has(.board-stages[data-all-shown]) .board-selector-slot{display:none}}
@media(hover:hover) and (pointer:fine){.board-column li[data-board-card]{cursor:grab}.board-column li[data-board-card]:hover{border-color:var(--rule-2);box-shadow:var(--shadow-pop)}}
.board-column li[data-dragging]{opacity:.5}.board-column[data-drop-offered]{outline:2px dashed var(--accent);outline-offset:-2px}.board-column[data-drop-over]{outline-style:solid;background:var(--accent-soft)}
.drag-label{position:fixed;top:0;left:0;z-index:60;pointer-events:none;max-width:16rem;padding:.5rem .75rem;border:1px solid var(--accent);border-radius:var(--r-md);background:var(--sheet);color:var(--ink);box-shadow:var(--shadow-pop);font-weight:600}
.surface-grid:has(.board-columns-slot){display:flex;flex-direction:column}.board-column .status-pill{justify-self:start}
@media(max-width:800px){.board-column[data-selected="false"]{display:none}.board-columns{grid-template-columns:minmax(0,1fr)}}
*,*::before,*::after{box-sizing:border-box}
[hidden],[data-box-unused]{display:none!important}
html{container:ledger / inline-size;font-size:16px;-webkit-text-size-adjust:100%}
body{margin:0;min-width:320px;background:var(--paper);color:var(--ink);font:400 var(--t-body)/1.43 var(--f-ui);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
h1,h2,h3,p,dl,dd{margin:0}
h1,h2,h3,strong,th{font-weight:600}
h1{font-size:var(--t-title);line-height:1.4;letter-spacing:-.01em}
summary,label{font-weight:500}
table{font:inherit;color:inherit;border-collapse:collapse}
button,input,select,textarea{font:inherit;color:inherit}
.workflow-plan-input{overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
a{color:var(--accent-text);text-decoration:none}
a:hover{text-decoration:underline;text-underline-offset:2px}
a:not(.skip-link):not(.sidebar a):focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:not(.navigation-group > summary):not(.navigation-settings > summary):focus-visible,[tabindex]:not(a):focus-visible{outline:2px solid var(--focus-ring-surface);outline-offset:2px}
.sidebar a:focus-visible,.navigation-group > summary:focus-visible,.navigation-settings > summary:focus-visible{outline:2px solid var(--focus-ring-rail);outline-offset:2px}
.list-page-link:focus-visible{outline:2px solid var(--focus-ring-surface);outline-offset:2px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
code,.surface-id,.diagnostic-release,.mono{font-family:var(--f-mono);font-size:.92em;letter-spacing:-.01em}
th,td,dd,output,.cell-numeric,code{font-variant-numeric:tabular-nums}
.muted{color:var(--muted)}
.work-log-body{white-space:pre-wrap;overflow-wrap:anywhere}
.eyebrow{margin:0 0 4px;color:var(--muted);font-size:var(--t-caption);font-weight:500;letter-spacing:.04em;text-transform:uppercase}
.lede{max-width:70ch;color:var(--muted);font-size:var(--t-small);line-height:1.55}
.skip-link{position:fixed;left:16px;top:12px;z-index:80;display:inline-flex;align-items:center;min-height:44px;padding:6px 12px;border-radius:var(--r-sm);background:var(--accent);color:var(--on-accent);font-weight:500;text-decoration:none}
.skip-link:not(:focus){clip-path:inset(50%)}

/* ---------- shell ---------- */
.app-shell{min-height:100vh;display:grid;grid-template-columns:var(--side-w) minmax(0,1fr);background:linear-gradient(90deg,var(--side) calc(var(--side-w) - 1px),var(--rule) calc(var(--side-w) - 1px),var(--rule) var(--side-w),transparent var(--side-w))}
.sidebar{position:sticky;top:0;height:100vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:12px 10px;background:var(--side);border-right:1px solid var(--rule);color:var(--ink-2)}
.brand{display:flex;align-items:center;gap:9px;padding:6px 6px 10px;border-bottom:1px solid var(--rule)}
.brand__mark{display:grid;place-items:center;flex:none;width:26px;height:26px;border-radius:var(--r-sm);background:var(--ink);color:var(--paper);font:600 var(--t-caption)/1 var(--f-ui);letter-spacing:-.02em}
.brand>span:last-child{display:grid;min-width:0;line-height:1.25}
.brand strong{font-size:var(--t-small);font-weight:600;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.brand small{font-size:var(--t-caption);color:var(--muted)}
.sidebar nav ul{display:grid;gap:1px;margin:0;padding:0;list-style:none}
.work-queues{padding-bottom:6px;border-bottom:1px solid var(--rule)}
.sidebar a,.navigation-group>summary,.navigation-settings>summary{display:flex;align-items:center;gap:9px;min-height:var(--nav-h);padding:4px 8px;border:1px solid transparent;border-radius:var(--r-sm);color:var(--ink-2);font-size:var(--t-small);font-weight:400;line-height:1.25;text-decoration:none;cursor:pointer;list-style:none}
.sidebar a:hover{background:var(--hover);text-decoration:none}
.sidebar a[aria-current=page]{background:var(--sheet);border-color:var(--rule);color:var(--ink);font-weight:500}
.nav-icon{display:grid;place-items:center;flex:none;width:16px;height:16px;color:var(--muted)}
.nav-icon svg{width:16px;height:16px;stroke-width:1.6}
.sidebar a[aria-current=page] .nav-icon{color:var(--accent)}
.queue-count{margin-left:auto;display:grid;place-items:center;min-width:22px;height:18px;padding:0 6px;border:1px solid var(--rule-2);border-radius:999px;background:var(--sheet);color:var(--ink);font-size:var(--t-caption);font-weight:600}
.nav-arrow{display:none}
/* Area groups: on a wide screen every group lists its destinations; the
   group's summary reads as its heading and the group never hides them. */
.navigation-group::details-content{content-visibility:visible;display:block}
.navigation-group>summary::-webkit-details-marker{display:none}
.navigation-tree>li>.navigation-group>summary{min-height:0;margin-top:10px;padding:2px 8px 4px;color:var(--muted);font-size:var(--t-caption);font-weight:500;cursor:default}
.navigation-tree>li>.navigation-group>summary .nav-icon,.navigation-tree>li>.navigation-group>summary .nav-text small{display:none}
.navigation-children .navigation-group>summary{min-height:0;margin-top:6px;padding:2px 8px 2px 8px;color:var(--faint);font-size:var(--t-caption);font-weight:500;cursor:default}
.navigation-children .navigation-group>summary .nav-icon,.navigation-children .navigation-group>summary .nav-text small{display:none}
.nav-text{display:grid;min-width:0}
.navigation-children{display:grid;gap:1px;margin:0!important;padding:0!important}
/* Groups' occasional destinations wait in one Settings disclosure. */
.navigation-settings{margin-top:10px;padding-top:6px;border-top:1px solid var(--rule)}
.navigation-settings>summary::-webkit-details-marker{display:none}
.navigation-settings>summary:hover{background:var(--hover)}
/* The sidebar: its head and foot stay put; the queues and areas scroll. */
.sidebar{overflow:hidden}
.sidebar-scroll{flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;overflow-y:auto;margin:0 -4px;padding:0 4px}
.sidebar .workspace-context-bar{display:flex;flex:none;align-items:flex-start;gap:9px;padding:6px 6px 10px;border-bottom:1px solid var(--rule)}
.sidebar .workspace-context-bar__options{display:grid;flex:1;min-width:0;gap:2px;overflow:visible}
.sidebar .workspace-company{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:0;padding:0;border:0;color:var(--muted);font-size:var(--t-small);font-weight:400;line-height:1.3}
.sidebar .workspace-company[aria-current=true]{color:var(--ink);font-size:var(--t-small);font-weight:600}
.sidebar .workspace-company:hover{background:transparent;color:var(--ink);text-decoration:underline}
/* The account menu: who is signed in, the demo's person switch and the
   release diagnostics, behind the avatar (LOOK-1 round 3). */
.shell-account{position:relative;margin-left:auto}
.shell-account>summary{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;cursor:pointer;list-style:none}
.shell-account>summary::-webkit-details-marker{display:none}
.shell-account>summary .principal__avatar{width:28px;height:28px}
.shell-account__menu{position:absolute;z-index:30;top:calc(100% + 6px);right:0;display:grid;gap:10px;width:min(22rem,calc(100vw - 32px));padding:12px;border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet);box-shadow:var(--shadow-dlg);color:var(--ink-2)}
.shell-account__menu .principal{margin:0;color:var(--ink);font-weight:500}
.shell-account__menu .demo-identity{display:block;padding:0;border:0;background:transparent}
.shell-account__menu .shell-diagnostics dl{position:static;width:auto;max-height:40dvh;margin-top:6px;box-shadow:none}
.side-foot{margin-top:auto;display:grid;gap:8px;padding:10px 6px 0;border-top:1px solid var(--rule)}
.side-foot[data-shell-region]{grid-template-columns:auto minmax(0,1fr);align-items:center;gap:6px 9px}
.side-foot__who{display:grid;line-height:1.25;font-size:var(--t-small);color:var(--ink)}
.side-foot__who strong{font-weight:500}
.side-foot__who small{font-size:var(--t-caption);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.workspace{min-width:0;display:flex;flex-direction:column}
.topbar{position:relative;display:flex;align-items:center;gap:12px;min-height:48px;padding:6px max(var(--gutter),calc((100% - var(--page-max)) / 2 + var(--gutter)));border-bottom:1px solid var(--rule);background:var(--paper);color:var(--muted);font-size:var(--t-caption)}
.topbar__context{display:none;color:var(--ink);font-size:var(--t-small);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.shell-menu{display:none}
.shell-menu>summary{display:grid;place-items:center;width:32px;height:32px;border-radius:var(--r-sm);color:var(--ink-2);cursor:pointer;list-style:none}
.shell-menu>summary::-webkit-details-marker{display:none}
.shell-menu>summary:hover{background:var(--hover)}
.shell-menu svg{width:18px;height:18px}
.shell-search{flex:0 1 340px;min-width:0}
.shell-calls{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.shell-search label{display:flex;align-items:center;gap:8px;height:var(--ctl-h);padding:0 8px 0 10px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--muted);font-weight:400}
.shell-search input{flex:1;min-width:0;height:100%;border:0;background:transparent;color:var(--ink);font-size:var(--t-small)}
.principal{margin-left:auto;display:flex;align-items:center;gap:8px;color:var(--muted)}
.principal__avatar{display:grid;place-items:center;flex:none;width:26px;height:26px;border-radius:50%;background:var(--accent-soft);color:var(--accent-text);font-size:var(--t-caption);font-weight:600}
.shell-diagnostics summary{display:flex;align-items:center;min-height:30px;padding:0 6px;border-radius:var(--r-sm);color:var(--muted);font-size:var(--t-caption);cursor:pointer;list-style:none}
.shell-diagnostics summary::-webkit-details-marker{display:none}
.shell-diagnostics summary:hover{background:var(--hover)}
.shell-diagnostics dl{position:absolute;z-index:20;top:100%;right:var(--gutter);width:min(36rem,calc(100vw - 32px));max-height:70dvh;overflow:auto;margin:0;padding:14px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet);box-shadow:var(--shadow-dlg)}
.shell-diagnostics dt{color:var(--muted);font-size:var(--t-caption);font-weight:500}
.shell-diagnostics dd{margin:0 0 8px;font-family:var(--f-mono);font-size:var(--t-caption);color:var(--ink);overflow-wrap:anywhere}
.demo-identity{display:flex;justify-content:flex-end;padding:4px var(--gutter);border-bottom:1px solid var(--rule);background:var(--side);color:var(--muted);font-size:var(--t-caption)}
.side-foot .demo-identity{grid-column:1/-1;display:block;padding:0;border:0;background:transparent}
.demo-identity form{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0}
.demo-identity label{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:var(--t-caption);font-weight:400}
.demo-identity select,.demo-identity button{min-height:24px;height:24px;padding:0 6px;font-size:var(--t-caption)}
.demo-identity span{padding:1px 6px;border:1px solid var(--rule-2);border-radius:999px;color:var(--ink-2)}
.workspace-context-bar{display:flex;flex:1;min-width:0;align-items:center;gap:8px}
.workspace-context-bar__label{flex:none;color:var(--muted);font-size:var(--t-caption);font-weight:500}
.workspace-context-bar__options{display:flex;min-width:0;gap:4px;overflow-x:auto}
.workspace-context-bar__options .secondary-action{flex:none;min-height:26px;height:26px;padding:0 10px;font-size:var(--t-small)}
.workspace-context-bar__options .secondary-action[aria-current=true]{border-color:var(--rule-2);background:var(--sheet);color:var(--ink)}
main{width:100%;max-width:var(--page-max);margin-inline:auto;padding:var(--gap) var(--gutter) 56px}

/* ---------- page heading ---------- */
.surface-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:16px}
.surface-heading h1,.standalone h1,.diagnostic--page h1{margin:0;color:var(--ink);font-size:var(--t-title);font-weight:600;line-height:1.4;letter-spacing:-.01em;text-wrap:balance}
.surface-id{margin-top:6px;color:var(--muted)}
.surface-status{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.surface-heading--slot,.record-breadcrumb,.command-bar{grid-column:1/-1}
.surface-heading__actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.record-breadcrumb{display:flex;flex-wrap:wrap;gap:6px;align-items:center;color:var(--muted);font-size:var(--t-small);font-weight:400}
.record-breadcrumb a{color:var(--muted)}

/* ---------- status badges: one shape per kind, so they read apart without colour ---------- */
.surface-status span,.status-pill{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 9px 0 8px;border:1px solid var(--rule-2);border-radius:999px;background:var(--status-neutral-ground);color:var(--status-neutral-ink);font-size:var(--t-caption);font-weight:500;line-height:1;white-space:nowrap}
.surface-status span::before,.status-pill::before{content:"";flex:none;width:7px;height:7px;border:1.5px solid currentColor;border-radius:50%}
.surface-status [data-status-role],.status-pill[data-status-role],.composition-business-status[data-status-role]{border-color:transparent}
.surface-status [data-status-role=inProgress],.status-pill[data-status-role=inProgress],.composition-business-status[data-status-role=inProgress]{background:var(--status-inprogress-ground);color:var(--status-inprogress-ink)}
.surface-status [data-status-role=inProgress]::before,.status-pill[data-status-role=inProgress]::before,.composition-business-status[data-status-role=inProgress]::before{background:linear-gradient(90deg,currentColor 50%,transparent 50%)}
.surface-status [data-status-role=success],.status-pill[data-status-role=success],.composition-business-status[data-status-role=success]{background:var(--status-success-ground);color:var(--status-success-ink)}
.surface-status [data-status-role=success]::before,.status-pill[data-status-role=success]::before,.composition-business-status[data-status-role=success]::before{width:4px;height:8px;border:solid currentColor;border-width:0 1.7px 1.7px 0;border-radius:0;transform:translate(1px,-1px) rotate(45deg);margin-right:1px}
.surface-status [data-status-role=attention],.status-pill[data-status-role=attention],.composition-business-status[data-status-role=attention]{background:var(--status-attention-ground);color:var(--status-attention-ink)}
.surface-status [data-status-role=attention]::before,.status-pill[data-status-role=attention]::before,.composition-business-status[data-status-role=attention]::before{border:0;background:currentColor}
.surface-status [data-status-role=blocked],.status-pill[data-status-role=blocked],.composition-business-status[data-status-role=blocked]{background:var(--status-blocked-ground);color:var(--status-blocked-ink)}
.surface-status [data-status-role=blocked]::before,.status-pill[data-status-role=blocked]::before,.composition-business-status[data-status-role=blocked]::before{border:0;border-radius:1.5px;background:currentColor}

/* ---------- buttons: one primary per screen; everything else secondary or ghost ---------- */
button,.button,.primary-action,.secondary-action,.list-page-link{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:var(--ctl-h);padding:0 14px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);box-shadow:var(--shadow-card);color:var(--ink);font-size:var(--t-body);font-weight:500;line-height:1.2;white-space:nowrap;text-decoration:none;cursor:pointer}
button:hover,.button:hover,.secondary-action:hover{background:var(--sunk);text-decoration:none}
.primary-action,.task-primary-action button,.launcher-action button,
.composition-progression-next button,.composition-progression-next a.button,
button[name=taskStage][value=prepare]:not(.sr-only),button[name=taskStage][value=confirm],
button[name=draftCreate][value=submit],button[name=draftAction][value=confirm],button[name=draftAction][value=save],button[name=draftAction][value=place]{background:var(--accent);border-color:var(--accent);box-shadow:none;color:var(--on-accent)}
.primary-action:hover,.task-primary-action button:hover,.launcher-action button:hover,
.composition-progression-next button:hover,.composition-progression-next a.button:hover,
button[name=taskStage][value=prepare]:not(.sr-only):hover,button[name=taskStage][value=confirm]:hover,
button[name=draftCreate][value=submit]:hover,button[name=draftAction][value=confirm]:hover,button[name=draftAction][value=save]:hover,button[name=draftAction][value=place]:hover{background:var(--accent-hover);border-color:var(--accent-hover)}
.link-action{min-height:30px;padding:0 4px;border:0;background:transparent;box-shadow:none;color:var(--accent-text);font-weight:500}
.link-action:hover{background:transparent;text-decoration:underline}
button:disabled{opacity:.5;cursor:not-allowed}
/* VISUAL §4.6: ghost (toolbar, row actions, Cancel in a header) and danger
   (only inside a confirmation), keyed by generic hooks. */
.ghost-action,.command-bar>[data-form-cancel]{border-color:transparent;background:transparent;box-shadow:none;color:var(--ink-2)}
.ghost-action:hover,.command-bar>[data-form-cancel]:hover{background:var(--hover)}
.danger-action{border-color:var(--danger);background:var(--danger);box-shadow:none;color:var(--on-danger)}

/* A single selected field, beside its properties on desktop. */
.builder-mode>.command-bar,.builder-banner>.panel{grid-column:1/-1}
.builder-banner>.panel{order:-1;margin:0}
.builder-properties>aside form,.builder-properties>aside label{display:grid;gap:var(--gap)}
.builder-properties input{min-width:0;width:100%}
.builder-selection .preview-field{border-inline-start:3px solid var(--accent);padding-inline-start:var(--pad-x)}
@media(min-width:801px){.surface-grid .builder-selection>.panel{grid-column:1/9}.surface-grid .builder-properties>aside{grid-column:9/-1;align-self:start}.builder-properties>p{display:none}}
@media(max-width:800px){.builder-properties>aside{display:none}}
/* ---------- panels ---------- */
.surface-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:var(--gap)}
/* What says nothing of its own place is as wide as the page, never one twelfth. */
:where(.surface-grid>.surface-slot>*){grid-column:1/-1}
/* What stands between the slots, such as a lone link after the buttons, has a
   row of its own: in one narrow column its words lay over what is beside it. */
:where(.surface-grid>:not(.surface-slot)){grid-column:1/-1}
:where(.surface-grid>a){justify-self:start}
.surface-slot{display:contents}
.panel,.diagnostic{grid-column:1/-1;min-width:0;border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet)}
.panel{box-shadow:var(--shadow-card)}
.panel{padding:calc(var(--row-y) + 6px) var(--pad-x) calc(var(--row-y) + 8px)}
.panel h2,.diagnostic h2{max-width:60ch;margin:0 0 8px;font-size:var(--t-section);line-height:1.47;font-weight:600}
.panel--hero{position:relative}
.panel__accent{position:absolute;right:var(--pad-x);top:var(--pad-x);display:grid;place-items:center;width:26px;height:26px;border-radius:var(--r-xs);background:var(--accent-soft);color:var(--accent-text)}
.panel__heading{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.panel__heading h2{margin:0}
.fact-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 22px;margin:14px 0 0}
.fact-grid dt,.key-fact-grid dt,.record-fields dt{color:var(--muted);font-size:var(--t-caption);font-weight:500}
.fact-grid dd,.key-fact-grid dd,.record-fields dd{margin:3px 0 0;font-size:var(--t-body);color:var(--ink);overflow-wrap:anywhere}
.customer-statement-actions{grid-column:1/-1;min-width:min(100%,16rem)}
.customer-statement-actions li p{margin:0}
.customer-statement-actions li{margin-block:.5rem}
.customer-statement-actions li a,.customer-statement-actions button{display:inline-flex;align-items:center;min-height:44px;max-width:100%;overflow-wrap:break-word}
.checklist{display:grid;margin:12px 0 0;padding:0;list-style:none}
.checklist li{display:grid;grid-template-columns:24px 1fr;gap:10px;align-items:start;padding:var(--row-y) 0;border-top:1px solid var(--rule)}
.checklist li>span{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--accent-soft);color:var(--accent-text);font-size:var(--t-caption);font-weight:600}
.checklist strong{font-size:var(--t-small);font-weight:500}
.checklist p{margin-top:2px;color:var(--muted);font-size:var(--t-caption)}
.diagnostic{display:flex;gap:12px;align-items:flex-start;padding:14px var(--pad-x);border-color:var(--blocked-soft);background:var(--blocked-soft);color:var(--blocked)}
.diagnostic__mark{flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:var(--r-xs);background:var(--blocked);color:var(--blocked-soft);font-size:var(--t-caption);font-weight:600}
.diagnostic h2,.diagnostic p{color:var(--blocked)}
.diagnostic p{margin:0 0 6px;line-height:1.5}
.diagnostic code,.standalone code{display:inline-block;padding:1px 6px;border-radius:var(--r-xs);background:var(--sunk);color:var(--ink)}
/* A diagnostic's code is the support handle: a small muted reference line, not a chip. */
.diagnostic .message-reference,.standalone .message-reference{margin:8px 0 0;color:var(--muted);font-size:var(--t-caption)}
.standalone{min-height:100vh;display:grid;place-items:center;padding:20px;background:var(--paper)}
.standalone__card{width:min(640px,100%);padding:var(--sheet-y) var(--sheet-x);border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet)}
.standalone__card>p{color:var(--muted);line-height:1.55}
[data-confirmation-step]>form{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}

/* ---------- Customize ---------- */
body.customize-page{display:block;padding:0;overflow-wrap:anywhere}
.customize-page main{display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:var(--gap);padding-block-end:calc(44px + 2 * var(--gap))}
.customize-page .customize-heading{align-items:center;justify-content:flex-start;gap:var(--row-y) var(--gap);margin:0;padding-block-end:var(--row-y);border-bottom:1px solid var(--rule)}
.customize-heading>div{min-width:0}
.customize-heading h1{text-wrap:wrap}
.customize-index ul{display:flex;flex-wrap:wrap;gap:var(--row-y) var(--gap);margin:0;padding:0;list-style:none}
.customize-index a{display:inline-flex;align-items:center;min-height:var(--ctl-h);text-decoration:underline;text-underline-offset:2px}
.customize-editors,.customize-group{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--gap)}
.customize-group{align-items:start;scroll-margin-block-start:var(--gap);border-top:1px solid var(--rule);padding-block-start:var(--gap)}
.customize-page main h2{font-size:16px;line-height:1.3}
.customize-page main :is(h3,h4){margin:0;font-size:var(--t-small);line-height:1.4}
.customize-page main :is(form,fieldset){min-width:0;margin-inline:0}
.customize-page main fieldset{margin-block-end:0}
.customize-page main legend{float:left;width:100%;margin-block-end:var(--row-y);padding:0;font-weight:600}
.customize-page fieldset>legend~:nth-child(2 of :not(input[type=hidden])){clear:both}
.customize-page main :where(form,fieldset,article,details,li,section:not(.customize-editors,.customize-group))>:is(form,fieldset,p,dl,ul,details,article,h4):not(:first-child){margin-block-start:var(--row-y)}
.customize-page main details{border-top:1px solid var(--rule);padding-block:var(--row-y)}
.customize-page main summary{cursor:pointer}
.customize-page main label{display:grid;min-width:0;gap:5px;margin-block:var(--row-y) 4px;color:var(--ink-2);font-size:var(--t-small)}
.customize-page main :is(input:not([type=hidden],[type=checkbox],[type=radio]),select,textarea){width:100%;min-width:0;max-width:100%;min-height:var(--ctl-h);padding-inline:9px}
.customize-page main textarea{display:block;padding-block:7px;resize:vertical}
.customize-page main label:has(>input:is([type=checkbox],[type=radio])){display:flex;align-items:center;gap:8px}
.customize-page main input:is([type=checkbox],[type=radio]){flex:none;width:16px;height:16px;margin:0;accent-color:var(--accent);vertical-align:middle}
.customize-page main button{max-width:100%;white-space:normal}
.customize-page main :is(button,details)+button{margin-inline-start:4px}
.customize-page main :is(label,select,fieldset)+button{margin-block-start:var(--row-y)}
.customize-page main pre{margin:var(--row-y) 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--f-mono)}
.customize-page [data-customize-diff] pre{font:inherit}
.customize-table{width:100%;table-layout:fixed}
.customize-table :is(th,td){padding:var(--row-y) 8px;border-bottom:1px solid var(--rule);text-align:start;vertical-align:middle;overflow-wrap:anywhere}
.customize-table thead{color:var(--muted);font-size:var(--t-caption)}
.customize-table .customize-cell-label{display:none}
.customize-page>.demo-identity :is(form,label,select){min-width:0;max-width:100%}
@container ledger (width > 900px){
.customize-group{grid-template-columns:repeat(2,minmax(0,1fr))}
.customize-group>:is(h3,h4,ul,form:has(table),form:has(textarea[name=request])){grid-column:1/-1}
.customize-group>.panel{grid-column:auto}
}
@container ledger (max-width:900px){
.customize-page main{padding-inline:min(var(--gutter),4vw)}
.customize-page main :is(button,.secondary-action,.customize-index a,input:not([type=hidden],[type=checkbox],[type=radio]),select,textarea,label:has(>input:is([type=checkbox],[type=radio]))){min-height:44px}
.customize-page>.demo-identity{padding-inline:min(var(--gutter),4vw)}
.customize-page>.demo-identity :is(select,button){height:44px;min-height:44px}
/* Keep the fixed Assistant control below the compact content scrollport. */
.customize-page:has(>.side-toggle--floating){padding-block-end:calc(44px + 32px + env(safe-area-inset-bottom,0px))}
.customize-page>.side-toggle--floating{bottom:calc(16px + env(safe-area-inset-bottom,0px))}
.customize-table,.customize-table tbody,.customize-table tbody :is(tr,th,td){display:block}
.customize-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.customize-table tbody tr{margin-block:var(--row-y);padding:var(--row-y) var(--pad-x);border:1px solid var(--rule);border-radius:var(--r-md)}
.customize-table tbody tr:last-child{margin-block-end:0}
.customize-table tbody :is(td,th){padding:4px 0;border:0}
.customize-table td:empty{display:none}
.customize-table .customize-cell-label{display:block;margin-block-end:3px;color:var(--muted);font-size:var(--t-caption);font-weight:500}
}
.diagnostic-release{margin-top:16px;color:var(--muted)}
.operation-feedback{grid-column:1/-1;padding:10px var(--pad-x);border:1px solid transparent;border-radius:var(--r-md);background:var(--success-soft);color:var(--success)}
.operation-feedback strong{margin-right:4px}
.operation-feedback[data-feedback-compact]{padding:3px 0;border:0;background:transparent;color:var(--success);font-size:var(--t-caption);width:fit-content}
.operation-feedback[data-feedback-compact] strong{font-weight:500}

.data-panel,.data-empty{grid-column:1/-1}

/* ---------- tables ---------- */
/* Positioned, so that words kept for a screen reader scroll with their column
   and do not widen the page. */
.data-table-wrap{position:relative;margin-top:12px;overflow-x:auto;-webkit-overflow-scrolling:touch}
.data-table-wrap table{width:100%;border-collapse:collapse;text-align:left;font-size:var(--t-body)}
.data-table-wrap th{height:auto;padding:calc(var(--row-y) - 1px) 12px;border-bottom:1px solid var(--rule);background:var(--sunk);color:var(--muted);font-size:var(--t-caption);font-weight:500;letter-spacing:0;text-transform:none;white-space:nowrap;vertical-align:middle}
.data-table-wrap td{height:auto;padding:var(--row-y) 12px;border-bottom:1px solid var(--rule);vertical-align:middle}
.data-table-wrap tbody tr:last-child td{border-bottom:0}
.data-table-wrap tbody tr:hover td{background:var(--sunk)}
.data-table-wrap td:has(.cell-numeric),.data-table-wrap [data-cell-kind=number]{text-align:right}
/* What an engine says under its value wraps; one line of it hid the value. */
.data-table-wrap [data-figure-note]{display:inline-block;max-width:36ch;white-space:normal}
.record-link{color:var(--accent-text);font-weight:500}
.data-table-wrap td[data-column-priority="0"] .record-link{white-space:nowrap}
/* A dense timed cell preserves the complete capture rather than clipping
 * its zone or offset. The floor is the ordinary 13px caption token. */
.captured-time{display:inline-block;vertical-align:baseline;max-width:100%}
.captured-time>summary{display:inline-flex;align-items:center;gap:3px;cursor:pointer;list-style:none;white-space:nowrap;font:inherit}
.captured-time>summary::-webkit-details-marker{display:none}
.captured-time>summary>svg{color:var(--muted);flex:none}
.captured-time__detail{font-size:var(--t-caption);white-space:normal;overflow-wrap:anywhere;max-width:22ch;line-height:1.4;padding-block:4px}
.part-explanation{font-size:var(--t-caption);margin-block:4px}
.part-explanation>summary{cursor:pointer;color:var(--muted)}
.part-explanation>p{white-space:normal}
@media(min-width:901px){.data-table-wrap td[data-cell-moment]{font-size:var(--t-body);font-variant-numeric:tabular-nums;white-space:nowrap;padding-inline:8px}}
.data-panel>.data-table-wrap :is(th,td):first-child{padding-inline-start:var(--pad-x)}
.data-panel>.data-table-wrap :is(th,td):last-child{padding-inline-end:var(--pad-x)}
.data-panel>.data-table-wrap,.composition-collection>.data-table-wrap{margin:12px calc(-1 * var(--pad-x)) calc(-1 * (var(--row-y) + 8px));border-top:1px solid var(--rule)}

/* ---------- lists ---------- */
.view-tabs{grid-column:1/-1;min-width:0}
.view-tabs ul{display:inline-flex;width:max-content;max-width:100%;margin:0;padding:0;list-style:none;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);overflow-x:auto;scrollbar-width:thin}
.view-tabs li>a.list-view:focus-visible{outline:2px solid var(--focus-ring-surface);outline-offset:-2px}
.list-view{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:0 10px;border:4px solid transparent;border-radius:var(--r-sm);background-clip:padding-box;color:var(--ink-2);font-size:var(--t-caption);font-weight:500;text-decoration:none;white-space:nowrap}
.list-view:hover{background-color:var(--sunk);text-decoration:none}
.list-view:is([aria-current=page],[aria-current=true]){background-color:var(--sunk);color:var(--ink);font-weight:600}
.list-view__count{padding:0;border-radius:0;background:transparent;color:var(--muted);font-size:var(--t-caption);font-weight:400}
.list-controls{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:12px}
.list-controls .form-field{margin:0}
.list-controls__search{flex:1 1 16rem}
.list-controls__actions{display:flex;gap:8px;align-items:center}
.list-controls .form-field>label{display:grid;gap:4px;color:var(--muted);font-size:var(--t-caption);font-weight:500}
.list-summary{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:flex-end;color:var(--muted);font-size:var(--t-caption)}
.list-sort{display:inline-flex;gap:4px;align-items:center;color:inherit;text-decoration:none}
/* Declared Lists (LOOK-1 round 3): the page names the List once; the count
   is plain; the toolbar is one line; zeros are faint; a status that is the
   normal outcome reads as text, so only exceptions are badges. */
[data-declared-list]>.panel__heading>div:first-child:has(>h2:only-child){position:absolute}
[data-declared-list]>.panel__heading h2{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.list-count{color:var(--muted);font-size:var(--t-caption)}
td[data-zero]{color:var(--faint)}
.data-table-wrap td .status-pill[data-status-role=success]{height:auto;padding:0;border:0;background:transparent;color:var(--muted);font-weight:400}
.data-table-wrap td .status-pill[data-status-role=success]::before{content:none}
/* UI-CUSTOM-1: a declared tone always shows colour + dot + word, success too.
   A whole-row tone is a tinted ground plus a leading marker; its word sits in
   the row's title cell. Sizing is named widths and wrap only, never pixels
   chosen by a company, and the compact projection drops it. */
.data-table-wrap td .status-pill[data-tone-rule][data-status-role=success]{height:20px;padding:0 8px;background:var(--status-success-ground);color:var(--status-success-ink);font-weight:500}
.data-table-wrap td .status-pill[data-tone-rule][data-status-role=success]::before{content:"";width:4px;height:8px;border:solid currentColor;border-width:0 1.7px 1.7px 0;border-radius:0;transform:translate(1px,-1px) rotate(45deg);margin-right:1px}
/* The tint outranks the row hover, so a toned row keeps its ground; muted
   text on a tinted ground reads at AA through its own token. */
.data-table-wrap tbody tr[data-row-tone=success] td{background:var(--status-success-ground)}
.data-table-wrap tbody tr[data-row-tone=attention] td{background:var(--status-attention-ground)}
.data-table-wrap tbody tr[data-row-tone=blocked] td{background:var(--status-blocked-ground)}
.data-table-wrap tbody tr[data-row-tone=inProgress] td{background:var(--status-inprogress-ground)}
.data-table-wrap tbody tr[data-row-tone]:not([data-row-tone=neutral]) td{--muted:var(--muted-on-tint)}
.data-table-wrap tr[data-row-tone] td:first-child{box-shadow:inset 3px 0 0 var(--rule-2)}
.data-table-wrap tr[data-row-tone=success] td:first-child{box-shadow:inset 3px 0 0 var(--status-success-ink)}
.data-table-wrap tr[data-row-tone=attention] td:first-child{box-shadow:inset 3px 0 0 var(--status-attention-ink)}
.data-table-wrap tr[data-row-tone=blocked] td:first-child{box-shadow:inset 3px 0 0 var(--status-blocked-ink)}
.data-table-wrap tr[data-row-tone=inProgress] td:first-child{box-shadow:inset 3px 0 0 var(--status-inprogress-ink)}
.data-table-wrap [data-column-width=narrow]{width:9ch}
.data-table-wrap [data-column-width=wide]{min-width:28ch}
.data-table-wrap [data-column-width=auto]{width:auto}
.data-table-wrap td[data-column-wrap=wrap]{white-space:normal;overflow-wrap:anywhere}
/* A clipped column clips its text span, never the cell, so a tone pill
   after the text always shows. The span pads 4px and takes it back with a
   negative margin, so a link's focus ring (2px at a 2px offset) is not clipped. */
.data-table-wrap td[data-column-wrap=clip] .cell-clip{display:inline-block;max-width:24ch;padding:4px;margin:-4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}
.data-table-wrap td[data-column-width=narrow][data-column-wrap=clip] .cell-clip{max-width:9ch}
.data-table-wrap td[data-column-width=wide][data-column-wrap=clip] .cell-clip{max-width:40ch}
.data-table-wrap[data-density=comfortable]{--row-y:12px}
.data-table-wrap[data-density=compact]{--row-y:8px}
.list-tone-note{margin:8px 0 0;font-size:var(--t-caption)}
/* VISUAL V2: the title column is the record's name in the interface face;
   monospace belongs to identifier fields only, chosen by kind, never by
   column position (the renderer emits the kind hook; V4 widens it). */
[data-declared-list] td .record-link{font-weight:500}
[data-field-kind=identifier],[data-field-identifier]{font-family:var(--f-mono);font-size:.93em;letter-spacing:-.01em}
.list-controls{flex-wrap:nowrap;align-items:center}
.list-controls.map-filters{flex-wrap:wrap;align-items:end;margin:8px 0 0}
.map-filters label{display:grid;gap:4px;min-width:0;color:var(--muted);font-size:var(--t-caption)}
.list-controls__search>label>span,.list-controls .form-field:has(>select[name=sort],>select[name=dir])>label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.list-controls .form-field:has(>select[name=sort],>select[name=dir]){flex:0 0 auto}
.list-pagination a,.list-pagination button{min-height:44px;padding:0 10px}
.list-pagination{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:8px;margin-top:12px}
.list-page-status{color:var(--muted);font-size:var(--t-caption)}
.list-page-jump{display:inline-flex;gap:8px;align-items:center}
.list-pagination .list-page-jump input{width:5rem}
.list-export--refused{color:var(--muted);font-size:var(--t-caption)}
.selection-cell{width:44px}
.record-selector{display:grid;place-items:center;min-width:30px;min-height:30px;cursor:pointer}
.record-selector__input{width:15px;height:15px;accent-color:var(--accent)}
.bulk-bar{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px var(--pad-x);border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet)}
.bulk-bar p{margin-top:2px;color:var(--muted);font-size:var(--t-small)}
.bulk-ready{display:none}
/* The bar shows only once a row is chosen: no instructions before (LOOK-1). */
.bulk-bar{display:none}
body:has(.record-selector__input:checked) .bulk-bar{display:flex}
body:has(.record-selector__input:checked) .bulk-empty{display:none}
body:has(.record-selector__input:checked) .bulk-ready{display:inline-flex}


/* ---------- files fields: the square drop zone ---------- */
.files-fields{display:grid;gap:18px;margin:12px 0}
.files-field{display:grid;gap:6px;min-width:0}
.files-field__label{margin:0;color:var(--ink-2);font-size:var(--t-caption);font-weight:500}
.files-field__help,.files-field__note{margin:0;color:var(--muted);font-size:var(--t-caption)}
.files-field__status{min-height:1em;margin:0;color:var(--muted);font-size:var(--t-caption)}
.files-field__category{display:grid;gap:5px;max-width:20rem}
.files-grid{display:grid;grid-template-columns:repeat(auto-fill,140px);gap:12px;margin:0;padding:0;list-style:none}
.files-field[data-max-count="1"] .files-grid{grid-template-columns:140px}
.files-tile{position:relative;display:grid;gap:4px;min-width:0;align-content:start}
.files-tile[hidden]{display:none}
.files-tile__face,.files-tile__button{position:relative;display:grid;place-items:center;align-content:center;gap:2px;box-sizing:border-box;width:140px;aspect-ratio:1;padding:8px;overflow:hidden;border:1px solid var(--rule-2);border-radius:var(--r-md);background:var(--sunk);color:var(--muted);font:inherit;font-size:var(--t-caption);text-align:center;text-decoration:none}
.files-tile__button{border:1.5px dashed var(--rule-2);background:var(--sheet);color:var(--ink-2);cursor:pointer}
.files-tile__button:hover:not(:disabled),.files-tile__button[data-dragging],.files-tile:has([data-dragging]) .files-tile__button{border-color:var(--accent);background:var(--sunk);color:var(--accent-text)}
.files-tile__button:disabled{cursor:not-allowed;opacity:.75}
.files-field__camera:focus-within{outline:2px solid var(--focus-ring-surface);outline-offset:2px}
.files-tile__title{max-width:100%;color:var(--ink);font-size:var(--t-small);font-weight:500;line-height:1.25;overflow-wrap:anywhere;white-space:normal}
.files-tile__button>*{min-width:0;max-width:100%}
.files-tile__hint{font-size:var(--t-caption)}
.files-tile__image{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.files-tile__name{display:block;max-width:140px;overflow:hidden;color:var(--ink-2);font-size:var(--t-caption);text-overflow:ellipsis;white-space:nowrap}
.files-tile__note{max-width:140px;margin:0;color:var(--muted);font-size:var(--t-caption);overflow-wrap:anywhere}
.files-tile__download{color:var(--accent-text);font-size:var(--t-caption)}
.files-tile__progress{position:absolute;right:8px;bottom:8px;left:8px;height:6px;overflow:hidden;border-radius:999px;background:var(--rule)}
.files-tile__progress[hidden]{display:none}
.files-tile__bar{display:block;width:0;height:100%;background:var(--accent);transition:width .15s linear}
.files-tile[data-state="uploading"] .files-tile__face{opacity:.85}
.files-tile[data-state="error"] .files-tile__face{border-color:var(--blocked)}
.files-tile__message{max-width:140px;margin:0;color:var(--blocked);font-size:var(--t-caption);font-weight:500}
.files-tile__message[hidden]{display:none}
.files-tile__action{min-height:30px;padding:4px 8px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--accent-text);font:inherit;font-size:var(--t-caption);cursor:pointer}
.files-tile__action[hidden]{display:none}
.files-field__camera{display:inline-flex;align-items:center;justify-self:start;min-height:44px;padding:0 14px;cursor:pointer}
.files-field__camera[hidden]{display:none}
.files-field__camera input,.files-field[data-files-enhanced] .files-tile__fallback input,.files-field[data-files-enhanced] .files-tile__fallback span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.files-tile__fallback{display:grid;gap:4px;font-size:var(--t-caption)}
.files-field[data-files-enhanced] .files-tile__fallback{position:absolute;width:1px;height:1px;overflow:hidden}
@media (pointer:coarse){.files-tile__action{min-height:44px;padding:0 14px}}
@media (max-width:480px){.files-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}.files-field[data-max-count="1"] .files-grid{grid-template-columns:minmax(120px,160px)}.files-tile__face,.files-tile__button{width:100%}}
@media (prefers-reduced-motion:reduce){.files-tile__bar{transition:none}}
/* ---------- forms ---------- */
.form-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 18px;margin:12px 0}
.form-fields span,.form-field__label{color:var(--ink-2);font-size:var(--t-small);font-weight:500}
.form-field{display:grid;align-content:start;gap:5px}
.form-fields label{display:grid;gap:5px}
.form-field--wide{grid-column:1/-1}
.form-fields input,.form-fields select,.list-controls input,.list-controls select,.list-page-jump input,.composition-inputs input,.composition-inputs select,.reference-search input{width:100%;min-height:var(--ctl-h);padding:0 10px;border:1px solid var(--field-border);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit;font-size:var(--t-body)}
.draft-header textarea,.editor-create__fields textarea,.composition-inputs textarea{width:100%;padding:8px 10px;border:1px solid var(--field-border);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit;font-size:var(--t-body);resize:vertical}
form[data-step-ask]{display:grid;gap:12px;max-width:720px;margin-top:12px}
form[data-step-ask]>.field{display:grid;gap:5px}
form[data-step-ask]>button{justify-self:start}
/* Every text control reads the sheet and ink, whatever form it sits in. */
input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not(.shell-search input),select,textarea{border:1px solid var(--field-border);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink)}
/* VISUAL §4.7: a control's edge meets 3:1 (--field-border); hover darkens it;
   focus is the accent edge plus a soft ring, error the blocked edge. */
input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not(.shell-search input):hover,select:hover,textarea:hover{border-color:var(--ink-2)}
input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not(.shell-search input):focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--focus-ring-surface);outline-offset:2px;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
:is(input,select,textarea)[aria-invalid=true]{border-color:var(--blocked)}
input::placeholder,textarea::placeholder{color:var(--muted)}
.form-fields input[type="checkbox"]{width:16px;height:16px;min-height:16px;padding:0;justify-self:start;margin:6px 0;accent-color:var(--accent)}
.form-fields .form-empty-intent{padding-top:4px}
.form-empty-intent>summary{width:max-content;color:var(--accent-text);font-size:var(--t-caption);cursor:pointer}
.form-empty-intent>label{margin-top:4px}
.form-field__required::after{content:" *" / ""}
/* STAR-1: whatever page asks: a box that has to be filled in is marked, where its
   words carry no mark of their own. The box itself says it aloud. The mark
   stands where the words begin, and lifts nothing above what is beside it. */
label:has(>:is(input:not([type=radio],[type=checkbox],[type=hidden]),select,textarea)[required]):not(:has(.form-field__required),.editor-create__fields *)::before{content:"*" / "";position:absolute;margin-inline-start:-.65em;pointer-events:none}
.form-legend{margin:12px 0 0;color:var(--muted);font-size:var(--t-small)}
.form-field__hint{margin:0;color:var(--muted);font-size:var(--t-small)}
.form-fill{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
.form-fill__status{color:var(--muted);font-size:var(--t-small)}
.form-fill[data-dragging]{outline:2px dashed var(--accent);outline-offset:4px}
.form-fill__mark{justify-self:start;width:auto;min-height:24px;margin-top:4px;padding:0 6px;border:1px solid transparent;border-radius:var(--r-xs);background:var(--accent-soft);color:var(--accent-text);font-size:var(--t-small)}
.form-field[data-filled=check] .form-fill__mark{background:var(--attention-soft);color:var(--attention)}
.form-fill__mark--check{background:var(--attention-soft);color:var(--attention)}
.draft-lines .form-fill__mark,.draft-header .form-fill__mark{display:block;min-height:0;padding:2px 6px}
.form-fill__source{display:block;margin-top:4px;color:var(--muted);font-size:var(--t-small)}
.error-summary{margin:0 0 14px;padding:12px 14px;border:2px solid var(--blocked);border-radius:var(--r-md);background:var(--sheet);color:var(--ink)}
.error-summary :is(h2,[role=heading]){margin:0 0 6px;font-weight:700;color:var(--blocked);font-size:15px}
.error-summary ul{margin:0;padding-left:18px}
.error-summary a{color:var(--blocked);font-weight:500;text-decoration:underline}
.error-summary:focus{outline:2px solid var(--focus-ring-surface);outline-offset:2px}
.field-error{margin:0}
/* FORMS-UX-1 round 3 (owner, 2026-12-06): a record form lays its fields out in
   the same responsive grid as the record page's details (4 across at the card
   width, 2 on a tablet, 1 on a phone). Width is by field kind alone: short
   and ordinary kinds take one cell; long text, address, files, signature and
   anything multi-line take the full row. DOM order is reading order, so tab
   order follows it; fields align to the top so an error line never skews a row. */
#surface-record-form .form-fields{grid-template-columns:repeat(4,minmax(0,1fr));align-items:start;margin:12px 0}
#surface-record-form fieldset{min-width:0}
#surface-record-form .form-field:has(:is(textarea,[data-address-editor],.files-field,table,fieldset,[data-field-kind*=ignature])),#surface-record-form .form-field--wide,#surface-record-form .form-field:has(.form-unavailable-value){grid-column:1/-1}
@container ledger (max-width:1000px){#surface-record-form .form-fields{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container ledger (max-width:560px){#surface-record-form .form-fields{grid-template-columns:minmax(0,1fr)}}
#surface-record-form textarea{width:100%;min-height:88px;padding:8px 10px;border:1px solid var(--field-border);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit;font-size:var(--t-body);resize:vertical}
.command-bar__status{color:var(--muted);font-size:var(--t-small)}
.command-bar__status:empty{display:none}
.command-bar>button[data-record-form-save][disabled]{cursor:progress;opacity:.7}
.form-unavailable-value{display:block;padding:7px 9px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sunk);color:var(--muted);font-size:var(--t-caption)}
.form-unavailable-value code{color:var(--ink);overflow-wrap:anywhere}
.field-error{display:block;margin-top:4px;color:var(--blocked);font-size:var(--t-small);font-weight:500;letter-spacing:normal;text-transform:none}
[aria-invalid="true"]{border-color:var(--blocked)!important}
[data-document-editor] fieldset{min-width:0;margin:var(--gap) 0;padding:var(--sheet-y) var(--sheet-x);border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet)}
[data-document-editor] legend{margin-bottom:12px;padding:0;color:var(--muted);font-size:var(--t-caption);font-weight:500;letter-spacing:.06em;text-transform:uppercase}
.draft-header .form-field__label,.draft-lines th{font-size:var(--t-caption);font-weight:500;letter-spacing:normal;text-transform:none;color:var(--ink-2)}
.draft-header>.form-field:not(.form-field--reference){gap:5px}
table.draft-lines.form-fields{display:table;width:100%;margin:0;border-collapse:collapse;border-top:1px solid var(--ink);table-layout:fixed}
.draft-lines th{padding:8px 8px 6px;text-align:left;color:var(--muted);font-size:var(--t-caption);font-weight:500;border-bottom:1px solid var(--rule)}
.draft-lines__heading--reference{width:46%}.draft-lines__heading--value{width:17%}.draft-lines__heading--derived{width:10%}.draft-lines__heading--more{width:4rem}.draft-lines__heading--remove{width:2.5rem}
.draft-line__cell{padding:8px;vertical-align:top;border:0;border-bottom:1px solid var(--rule);border-radius:0;background:transparent}
.draft-line__cell:last-child{text-align:right}
.draft-line__cell input,.draft-line__cell select{width:100%;min-width:0}
.draft-line--removed td{padding:8px;color:var(--muted)}
.derived-value{display:inline-flex;align-items:center;min-height:var(--ctl-h);font-weight:600;color:var(--ink)}
.derived-empty{font-weight:400;color:var(--faint)}
.draft-lines .derived-empty,.draft-lines .derived-value,.reference-control span,.reference-selected span{font-size:inherit;letter-spacing:normal;text-transform:none}
.draft-note{margin:0 0 12px;padding:9px 12px;border:1px solid transparent;border-radius:var(--r-md);background:var(--attention-soft);color:var(--attention)}
.draft-note p{margin:0}
.draft-note--done{background:var(--success-soft);color:var(--success)}
.draft-note--problem{background:var(--blocked-soft);color:var(--blocked)}
.editor-create__fields input:disabled,.editor-create__fields textarea:disabled,.draft-header input:disabled,.draft-header select:disabled,.draft-header textarea:disabled,.draft-lines input:disabled{background:var(--sunk);color:var(--muted);cursor:not-allowed}
.draft-create-resume{grid-column:1/-1;margin:0 0 12px}
.draft-paused{margin:0 0 12px;padding:9px 12px;border-radius:var(--r-md);background:var(--sunk);color:var(--ink-2)}
.editor-create{width:calc(100% - 32px);max-width:42rem;margin:16px auto;padding:0;border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet);color:var(--ink);box-shadow:var(--shadow-dlg)}
.editor-create>*{margin-left:20px;margin-right:20px}
.editor-create::backdrop{background:var(--scrim)}
.editor-create__header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0;padding:14px 20px;border-bottom:1px solid var(--rule)}
.editor-create__header h2{margin:0;font-size:15px}
.editor-create__explanation{color:var(--muted)}
.editor-create[open]:not(:modal){position:static;inset:auto;grid-column:1/-1;width:100%;max-width:none;margin:0 0 var(--gap);box-shadow:none}
.editor-create__footer{display:flex;justify-content:flex-end;gap:8px;margin:16px 0 0;padding:12px 20px;border-top:1px solid var(--rule);background:var(--sunk)}
/* NEW-BESIDE-1: a small form of ours, in a frame over the page, or by itself. */
.beside-new{justify-self:start;min-height:32px}
.beside-dialog{width:calc(100% - 32px);max-width:44rem;max-height:calc(100dvh - 32px);padding:0;border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet);overflow:hidden}
.beside-dialog::backdrop{background:var(--scrim)}
.beside-dialog[open]{display:flex;flex-direction:column}
.beside-dialog__bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border-bottom:1px solid var(--rule)}
.beside-dialog__bar p{margin:0;font-size:var(--t-small);color:var(--ink-2)}
.beside-dialog__bar button{flex:none;margin-left:auto}
.beside-dialog iframe[hidden]{display:none}
.beside-dialog iframe{display:block;flex:0 1 auto;min-height:0;width:100%;height:24rem;max-height:calc(100dvh - 84px);border:0;background:var(--sheet)}
body[data-beside]:not(.standalone) :is(.sidebar,.topbar,.skip-link,.every-page,.page-header__trail,nav[aria-label="Breadcrumb"]){display:none}
body[data-beside] :is(.app-shell,.workspace){display:block;min-height:0;background:none}
body[data-beside] .page-header__title>.status-pill,body[data-beside] .page-header__unsaved{display:none}
body[data-beside] :is([data-beside-note],[data-beside-marks]).form-field__hint{margin:12px 0 0}
@media (max-width:560px){.beside-dialog{width:100%;max-width:none;height:100dvh;max-height:none;margin:0;border:0;border-radius:0}.beside-dialog iframe{flex:1 1 auto;height:auto!important;max-height:none}.beside-dialog__bar button{min-height:44px}.beside-new{min-height:44px}}
.editor-create__duplicates{margin:12px 0;padding:10px 12px;border-radius:var(--r-md);background:var(--attention-soft);color:var(--ink)}
.editor-create__duplicates p{margin:0 0 6px}.editor-create__duplicates ul{margin:0 0 6px;padding-left:18px}
.reference-control{display:grid;gap:6px}
.reference-search{position:relative;display:flex;flex-wrap:wrap;gap:6px}
.reference-search input{flex:1 1 12rem;min-width:0}
.reference-lookup{display:grid;flex-basis:100%;gap:6px}
.reference-status:empty{display:none}
.reference-status p{margin:0}
.reference-selected-detail{color:var(--muted)}
body[data-reference-enhanced] [data-reference-submit]{display:none}
body[data-reference-enhanced] .reference-lookup{display:none}
body[data-reference-enhanced] [data-reference-open] .reference-lookup{display:grid;position:absolute;z-index:6;top:calc(100% + 2px);left:0;right:0;gap:0;padding:4px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);box-shadow:var(--shadow-dlg)}
body[data-reference-enhanced] [data-reference-open] .reference-results{max-height:18rem;padding:0;border:0}
body[data-reference-enhanced] [data-reference-field][aria-busy="true"] .reference-search input{cursor:progress}
.reference-results{display:grid;gap:1px;max-height:16rem;margin:0;padding:4px;overflow:auto;list-style:none;border:1px solid var(--rule-2);border-radius:var(--r-md);background:var(--sheet)}
.reference-option{display:grid;justify-content:stretch;justify-items:start;gap:1px;width:100%;min-height:36px;height:auto;padding:6px 8px;text-align:left;border:0;border-radius:var(--r-xs);background:transparent;color:var(--ink);font-weight:500;white-space:normal}
.reference-option:hover{background:var(--sunk)}
.reference-option small,.reference-selected small{color:var(--muted);font-weight:400}
.reference-option[aria-selected="true"],.reference-create[aria-selected="true"],.reference-more[aria-selected="true"]{background:var(--accent-soft);box-shadow:inset 2px 0 0 var(--accent)}
.reference-empty{padding:8px;color:var(--muted)}
.reference-limit{margin:0}
.reference-create{display:block;width:100%;min-height:36px;padding:6px 8px;border:0;border-top:1px solid var(--rule);border-radius:0;background:transparent;color:var(--accent-text);font-weight:500;text-align:left}
.reference-create:hover{background:var(--sunk)}
.reference-more{width:100%;justify-content:flex-start}
.reference-selected{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:var(--ctl-h);padding:3px 8px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet)}
.reference-selected__text{display:grid}
.lifecycle-action{margin-top:12px}
/* The disclosure marker sits on the heading's own line. */
details[data-documents]>summary{min-height:var(--ctl-h);line-height:var(--ctl-h);color:var(--ink-2);cursor:pointer}
details[data-documents]>summary>h2{display:inline;margin:0}
.record-section-group summary{display:flex;align-items:center;min-height:var(--ctl-h);padding:6px 0;border-bottom:1px solid var(--rule);color:var(--ink-2);font-weight:500;cursor:pointer}

/* ---------- record (generic) ---------- */
.command-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-height:0;padding:0;border:0;background:transparent}
.command-bar .action-overflow{margin-left:auto}
.command-bar [data-save-boundary]{flex-basis:100%;margin:0;color:var(--muted);font-size:var(--t-caption)}
/* The editor's save bar (LOOK-1): sticky under the form, one primary action. */
/* What scrolls into view lands above the sticky bar: the save bar (round 3), and
 * a task's own bar where the task stands in the page instead of a window. */
html:has([data-save-boundary],.composition-task-dialog:not(:modal)){scroll-padding-bottom:120px}
/* Both save actions stay reachable when a line's More fields overlap the bar. */
.panel:has(>.command-bar [data-save-boundary]){position:sticky;bottom:0;z-index:7;padding:10px var(--pad-x);box-shadow:var(--shadow-bar)}
.command-bar:has([data-save-boundary]){flex-wrap:wrap;justify-content:flex-end}
/* An order line reads product, quantity and price; its discount and tax
   wait behind its own More, its removal a quiet × (LOOK-1 round 3). */
.draft-line-more{position:relative}
.draft-line-more>summary{display:inline-flex;align-items:center;min-height:var(--ctl-h);color:var(--accent-text);font-size:var(--t-caption);font-weight:500;cursor:pointer;list-style:none}
.draft-line-more>summary::-webkit-details-marker{display:none}
.draft-line-more[open]>.draft-line-more__fields{position:absolute;z-index:6;right:0;top:calc(100% + 4px);display:grid;gap:8px;width:14rem;padding:10px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet);box-shadow:var(--shadow-dlg);text-align:left}
.draft-line-more__field{display:grid;gap:4px}
.draft-line-more__field>span{color:var(--muted);font-size:var(--t-caption);font-weight:500}
.draft-line__remove{display:inline-flex;align-items:center;justify-content:center;min-height:var(--ctl-h);min-width:28px;color:var(--muted);font-size:16px;line-height:1;text-decoration:none}
.draft-line__remove:hover{color:var(--ink)}
.panel:has([data-document-editor]) fieldset{margin:0;padding:0;border:0;background:transparent}
.draft-header.form-fields{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 18px;margin:0}
.draft-lines-panel .panel__heading{align-items:center;margin-bottom:10px}
.draft-lines-panel .panel__heading h2{color:var(--muted);font-size:var(--t-caption);font-weight:500;letter-spacing:.06em;text-transform:uppercase}
.action-overflow{position:relative;width:max-content}
.action-overflow summary{display:inline-flex;align-items:center;min-height:var(--ctl-h);padding:0 12px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font-size:var(--t-small);font-weight:500;cursor:pointer;list-style:none}
.action-overflow summary::-webkit-details-marker{display:none}
.action-overflow summary:hover{background:var(--sunk)}
.action-overflow>summary{min-width:var(--ctl-h);justify-content:center;letter-spacing:.08em}
details[open]>.action-overflow__menu{position:absolute;z-index:20;right:0;top:calc(100% + 4px);display:grid;gap:8px;min-width:16rem;padding:10px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet);box-shadow:var(--shadow-dlg)}
.record-technical{display:grid;gap:4px;padding-top:8px;border-top:1px solid var(--rule)}
.record-technical .eyebrow{margin:0}
.record-technical .record-fields{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 12px;margin:0;font-size:var(--t-caption)}
.record-technical dd{margin:0;overflow-wrap:anywhere}
.action-overflow .lifecycle-action{margin:6px 0 0}
.record-fields,.key-fact-grid{display:grid;gap:14px 22px;margin:12px 0 0}
.record-fields{grid-template-columns:repeat(4,minmax(0,1fr))}
.known-tree{margin:0;padding:0;list-style:none}
.known-tree .known-tree{margin-left:14px;padding-left:12px;border-left:1px solid var(--rule)}
.known-tree__row{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-height:36px;overflow-wrap:anywhere}
.known-tree__turn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:none;color:var(--ink);text-decoration:none}
a.known-tree__turn{border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet)}
.key-fact-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
.key-facts-panel{grid-column:1/-1}

/* ---------- home and launchers ---------- */
.task-decision-slot,.task-scan-input-slot,.task-primary-action-slot,.task-primary-action,.launcher-tiles{grid-column:1/-1}
.task-decision output{display:block;margin:8px 0;font-size:20px;font-weight:600}
.task-primary-action{display:flex;justify-content:flex-end}
.launcher-tiles>ul{display:flex;flex-wrap:wrap;gap:1px;margin:0;padding:0;list-style:none;background:var(--rule);border:1px solid var(--rule);border-radius:var(--r-lg);overflow:hidden}
.launcher-tiles>ul>li{display:flex;flex:1 1 calc(25% - 1px);min-width:0}
.launcher-tile{position:relative;display:grid;align-content:start;gap:4px;width:100%;min-height:88px;height:100%;padding:calc(var(--row-y) + 5px) 16px calc(var(--row-y) + 6px);border:0;border-radius:0;background:var(--sheet);color:var(--ink);text-decoration:none}
.launcher-tile:hover{background:var(--sunk);text-decoration:none}
.launcher-tile__label{display:flex;align-items:center;gap:7px;color:var(--ink-2);font-size:var(--t-caption);font-weight:500}
.launcher-tile__count{font-size:28px;line-height:1.1;font-weight:500;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
/* The view a tile opens is the tile's own label in other words: read, not shown. */
.launcher-tile__view{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.launcher-tile__description{color:var(--muted);font-size:var(--t-caption)}
.launcher-scan__field{display:grid;gap:6px;color:var(--ink-2);font-size:var(--t-caption);font-weight:500}
.launcher-scan__field input{min-height:44px;padding:0 12px;font-family:var(--f-mono);font-size:14px}
.launcher-scan__message{margin-top:10px}
.launcher-scan__choices{margin:10px 0 0;padding-left:18px;display:grid;gap:8px}
.scan-said{position:fixed;z-index:30;left:50%;bottom:16px;transform:translateX(-50%);display:flex;flex-wrap:wrap;align-items:center;gap:8px;max-width:min(640px,calc(100vw - 32px));padding:10px 14px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink)}
.scan-said[hidden]{display:none}
.scan-said p{margin:0}
.scan-said p~p{flex-basis:100%}
.every-page{position:fixed;z-index:29;right:16px;bottom:16px;display:flex;gap:8px}
.scan-camera{margin:0;padding:16px;display:grid;gap:12px;justify-items:start}
.scan-camera video{width:100%;max-height:60vh;background:var(--ink)}
.launcher-action button{min-height:44px}
.launcher-empty{grid-column:1/-1;margin:24px 0 0;color:var(--muted);font-size:var(--t-small);text-align:center}
/* The find box's button sits beside it, at the input's line (LOOK-1 round 2). */
@container ledger (min-width:801px){
.surface-grid:has(.launcher-scan):has(.launcher-action) .launcher-scan{grid-column:1/12}
.surface-grid:has(.launcher-scan):has(.launcher-action) .launcher-action{grid-column:12/13;align-self:end;margin-bottom:calc(var(--row-y) + 9px)}
.surface-grid:has(.launcher-scan):has(.launcher-action) .launcher-action button{width:100%}
}

/* ---------- composition (documents) ---------- */
.composition-header{display:contents}
.surface-title-slot>h1{grid-column:1/-1}
.composed-record-body{display:grid;grid-column:1/-1;grid-template-columns:minmax(0,1fr);min-width:0;gap:var(--gap)}
.composed-record-body>.composition-progression{order:0}
.composition-title{grid-column:1/-1;order:-2}
.record-breadcrumb{order:-3}
.composition-alert,.composition-progression,.surface-grid>.operation-feedback{order:-1}
.composition-heading{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
/* A record page's title (LOOK-1 round 3; VISUAL V2): the eyebrow, the
   record's name in the interface face at the record size (the serif title
   is retired, owner decision 2026-12-06), its state beside it. */
.surface-heading--slot:has(.eyebrow){justify-content:flex-start;align-items:center;gap:12px}
.surface-heading--slot:has(.eyebrow) h1{margin:0;font-family:var(--f-ui);font-size:var(--t-record);font-weight:600;line-height:1.33;letter-spacing:-.015em;overflow-wrap:anywhere}
.surface-heading--slot:has(.eyebrow)>.status-pill{align-self:flex-end;margin-bottom:6px}
.composition-heading h1{margin:0;font-family:var(--f-ui);font-size:var(--t-record);font-weight:600;line-height:1.33;letter-spacing:-.015em;overflow-wrap:anywhere}
.composition-business-status{display:inline-flex;align-items:center;gap:6px;height:20px;padding:0 8px;border:1px solid var(--rule-2);border-radius:999px;color:var(--muted);font-size:var(--t-caption);font-weight:500;white-space:nowrap}
.composition-business-status::before{content:"";width:7px;height:7px;border:1.5px solid currentColor;border-radius:50%}
.composition-subtitle{margin:3px 0 0;color:var(--muted);font-size:var(--t-small)}
.composition-facts{padding:calc(var(--row-y) + 8px) var(--pad-x) calc(var(--row-y) + 10px)}
.composition-header-facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 22px;margin:0}
/* On a wide page each fact gets its own intrinsic room before the spare
   width is shared. A longer destination need not wrap just because a short
   currency occupies an equal track. Long facts can wrap, never be clipped. */
@container ledger (min-width:901px){
${INTRINSIC_FACTS}{display:flex;flex-wrap:wrap;gap:12px 18px}
${INTRINSIC_FACTS}>div{flex:1 1 auto;min-width:min(7rem,100%);max-width:100%}
}
.booking-fact-state{font-size:var(--t-caption);color:var(--muted);white-space:nowrap}
.composition-header-facts dt,.composition-cell-label{color:var(--muted);font-size:var(--t-caption);font-weight:500}
.composition-header-facts dd{margin:3px 0 0;color:var(--ink);font-size:var(--t-small);overflow-wrap:anywhere}
.composition-totals{display:grid;gap:5px;width:min(100%,300px);margin:12px 0 0 auto;font-size:var(--t-small)}
.composition-totals div{display:flex;justify-content:space-between;gap:16px}
.composition-totals dt{color:var(--ink-2)}
.composition-totals__currency{color:var(--muted);font-size:var(--t-caption);font-weight:500}
.composition-totals dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
.composition-totals div:last-child{margin-top:4px;padding:8px 0 3px;border-top:1px solid var(--ink);border-bottom:3px double var(--ink);font-weight:600;font-size:14px}
.composition-totals[data-totals-under-rows] div:last-child{margin-top:0;padding:0;border:0;font-weight:inherit;font-size:inherit}
.composition-totals[data-totals-under-rows] dd{font-weight:600;overflow-wrap:anywhere}
.line-progress{display:inline;white-space:nowrap;color:var(--muted)}
.line-progress b{color:var(--ink);font-weight:600}
.line-progress progress{vertical-align:middle;margin-inline-end:10px;-webkit-appearance:none;appearance:none;width:44px;height:3px;border:0;border-radius:999px;background:var(--rule);overflow:hidden}
.line-progress progress::-webkit-progress-bar{background:var(--rule);border-radius:999px}
.line-progress progress::-webkit-progress-value{background:var(--accent);border-radius:999px}
.line-progress progress::-moz-progress-bar{background:var(--accent)}
.line-progress[data-progress=complete] progress::-webkit-progress-value{background:var(--success)}
.line-progress[data-progress=complete] progress::-moz-progress-bar{background:var(--success)}
.composition-collection td[data-cell-role=progress]{text-align:right}
.composition-progression-phone{display:none}
.composition-progression-heading{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.composition-alert{grid-column:1/-1;display:flex;gap:12px;align-items:flex-start;padding:12px var(--pad-x);border:1px solid transparent;border-radius:var(--r-md);background:var(--attention-soft);color:var(--ink)}
.composition-alert h2{margin:0;font-size:var(--t-small);color:var(--attention)}
.composition-alert p{margin:3px 0}
.composition-alert ul{margin:6px 0 0;padding-left:18px}
.composition-alert li{overflow-wrap:anywhere}
.composition-alert-marker{flex:none;display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--attention);color:var(--attention-soft);font-size:var(--t-caption);font-weight:600}
.composition-progression{grid-column:1/-1;padding:0}
.composition-progression h2{margin:0;font-size:var(--t-small)}
.composition-progression .eyebrow{margin:0}
.composition-progression-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(8rem,1fr));gap:4px;margin:0;padding:14px 16px 12px;list-style:none}
.composition-progression-steps>li{display:grid;grid-template-columns:auto 1fr;gap:4px 8px;align-content:start;min-width:0;padding:10px 0 0;border-top:2px solid var(--rule)}
[data-step-once] code{user-select:all;overflow-wrap:anywhere}
.composition-progression-steps>li[data-step-state=complete]{border-top-color:var(--ink-2)}
.composition-progression-steps>li[data-step-state=current]{border-top-color:var(--accent)}
.composition-progression-steps>li[data-step-state=attention]{border-top-color:var(--attention)}
.composition-progression-steps>li[data-step-state=stopped],.composition-progression-steps>li[data-step-state=upcoming]{color:var(--muted)}
.composition-progression-marker{flex:none;display:inline-grid;place-items:center;width:18px;height:18px;border:1.5px solid var(--rule-2);border-radius:50%;color:transparent;font-size:var(--t-caption);font-weight:600;line-height:1}
.composition-progression-steps>li[data-step-state=complete] .composition-progression-marker{border-color:var(--ink-2);background:var(--ink-2);color:var(--sheet)}
.composition-progression-steps>li[data-step-state=current] .composition-progression-marker{border:5px solid var(--accent);background:var(--sheet)}
.composition-progression-steps>li[data-step-state=attention] .composition-progression-marker{border-color:var(--attention);background:var(--attention);color:var(--attention-soft)}
.composition-progression-steps>li[data-step-state=stopped] .composition-progression-marker{border-color:var(--blocked);color:var(--blocked)}
.composition-progression-state{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.composition-progression-steps strong{display:block;font-size:var(--t-caption);font-weight:600;overflow-wrap:anywhere}
.composition-progression-steps>li[data-step-state=current] strong{color:var(--accent-text)}
.composition-progression-documents{display:flex;flex-wrap:wrap;gap:0 8px;margin:2px 0 0;padding:0;list-style:none;font-family:var(--f-mono);font-size:var(--t-caption)}
.composition-progression-next{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin:0;padding:12px 16px 14px;border-top:1px solid var(--rule);background:transparent}
.composition-progression-next>div{flex:1 1 16rem;min-width:0}
.composition-progression-next .eyebrow{color:var(--accent-text);font-weight:600}
.composition-progression-next strong{font-size:14px;font-weight:500}
.composition-progression-next p{margin:3px 0 0;color:var(--muted);font-size:var(--t-small)}
.composition-progression-next form{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
/* A redundant record/title sentence is announced, not repeated as its own
   large card. The action shares the narrow stage row when there's room. */
.composition-progression[data-compact-progression] .composition-progression-next{padding:8px 12px}
@container ledger (min-width:901px){
.composition-progression[data-compact-progression]{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center}
.composition-progression[data-compact-progression] .composition-progression-steps{padding:8px 12px;grid-template-columns:repeat(auto-fit,minmax(5.5rem,1fr))}
.composition-progression[data-compact-progression] .composition-progression-next{border-top:0;justify-content:flex-end;padding:8px 12px}
}

.composition-context{grid-column:1/-1;padding:calc(var(--row-y) + 4px) var(--pad-x);border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet)}
.composition-context h2{margin:0;font-size:var(--t-small)}
.composition-context p{margin:3px 0;color:var(--muted);font-size:var(--t-small)}
.composition-context nav{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:var(--t-small)}
.composition-context-links{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.composition-context-heading,.composition-collection-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.composition-context-overflow summary{display:flex;align-items:center;min-height:var(--ctl-h);color:var(--muted);cursor:pointer}
.composition-context-overflow[open]{padding:6px;border:1px solid var(--rule);border-radius:var(--r-md)}
.composition-back{grid-column:1/-1;width:fit-content;display:inline-flex;align-items:center;min-height:var(--ctl-h);font-size:var(--t-small)}
.composition-context a,.composition-print{display:inline-flex;align-items:center}
.composition-title{grid-column:1/-1}
/* The record's other commands sit at the header's right (spec: secondary
   actions beside the title, never the primary); opened, they drop down. */
.surface-grid:has(.composition-title):has(.record-header-commands){grid-template-rows:[breadcrumb] auto [title] auto}
.surface-grid:has(.record-header-commands) .composition-title{grid-row:title;grid-column:1/7}
.surface-grid:has(.record-header-commands) .record-breadcrumb{grid-row:breadcrumb}
.record-header-commands{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:flex-end;gap:8px;grid-row:title;grid-column:7/-1;order:-2;align-self:start;min-width:0}
.record-header-commands form{max-width:100%;margin:0}
.record-header-commands :is(button,a){max-width:100%;white-space:normal;overflow-wrap:anywhere}
/* Generic records place their declared secondary commands in the title row too. */
.record-header-commands>details>summary{display:inline-flex;align-items:center;min-height:var(--ctl-h);padding:0 12px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font-size:var(--t-small);font-weight:500;cursor:pointer;list-style:none}
.record-header-commands>details>summary::-webkit-details-marker{display:none}
.record-header-commands>details>summary{min-width:var(--ctl-h);justify-content:center;gap:6px}
/* Only the summary sets the disclosure's width. Its panel aligns to the
   right and grows the title row so the next record action stays reachable. */
.record-header-commands>details[open]{z-index:20}
.record-header-commands>details[open]::details-content{display:flex;justify-content:flex-end;contain:inline-size}
.record-header-commands details[open]>.action-overflow__menu{position:relative;inset:auto;min-width:0;grid-template-columns:minmax(0,1fr);margin-top:4px}
.record-header-commands>details>.action-overflow__menu{flex:none;width:min(14rem,calc(100vw - 32px));gap:6px;padding:8px}
.composition-local-actions{display:flex;flex-wrap:wrap;gap:8px}
.composition-local-actions>div{flex:1 1 16rem}
.composition-local-actions p{margin:6px 0;color:var(--muted)}
.composition-actions{grid-column:1/-1;width:100%;min-width:0}
/* PREPAID-SPREAD-1: a review door is a row of its own. In a page without that wrapper each was one narrow column, over its neighbour's button. */
.command-bar-slot>:is([data-review-door],[data-linked-step-door],[data-linked-step-door-note]){grid-column:1/-1;min-width:0;margin:0}
.composition-collection{grid-column:1/-1;padding:calc(var(--row-y) + 3px) var(--pad-x) calc(var(--row-y) + 8px);scroll-margin-top:12px}
.composition-collection h2{margin:0;font-size:var(--t-small)}
.composition-collection>.data-table-wrap{margin-top:calc(var(--row-y) + 2px)}
.composition-collection table{width:100%;table-layout:auto}
.composition-collection th,.composition-collection td{white-space:nowrap;overflow-wrap:normal}
.composition-collection td[data-cell-role=primary]{min-width:12rem}
.composition-collection td[data-cell-role=primary] strong{font-weight:500}
.composition-cell-secondary{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;color:var(--muted);font-size:var(--t-caption);font-weight:400}
.composition-cell-secondary>span{display:block}
.composition-progress-heading,.composition-collection td[data-cell-role=progress],.composition-quantity,.composition-collection td[data-cell-role=quantity]{text-align:right;font-variant-numeric:tabular-nums}
.composition-description{color:var(--muted);margin:6px 0}
.composition-collection td[data-cell-role=actions]{text-align:right}
.composition-collection td[data-cell-role=actions] a,.composition-collection summary{display:inline-flex;align-items:center;min-height:26px}
.composition-collection td[data-cell-role=actions] a+a,.composition-collection td[data-cell-role=actions] form+a,.composition-collection td[data-cell-role=actions] a+form{margin-left:10px}
.composition-collection td[data-cell-role=actions] form{display:inline-flex}
.composition-collection td[data-cell-role=actions] button,.composition-collection td[data-cell-role=actions] a.button{min-height:calc(var(--ctl-h) - 6px);padding:0 9px;font-size:var(--t-small)}
.composition-collection:has(>.composition-totals)>.data-table-wrap{margin-bottom:0}
.composition-collection tr[data-selected=true] td{background:var(--accent-soft)}
.composition-collection[data-resolution=empty],.composition-collection[data-resolution=failed],.data-panel[data-composition-dataset][data-resolution=empty]{display:grid;grid-template-columns:minmax(10rem,auto) minmax(0,1fr);align-items:baseline;gap:4px 16px}
.composition-collection[data-resolution=empty] [data-message],.data-panel[data-composition-dataset][data-resolution=empty] [data-message]{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px;color:var(--muted);font-size:var(--t-caption)}
.composition-collection[data-resolution=empty] [data-message] [data-message-sentence],.data-panel[data-composition-dataset][data-resolution=empty] [data-message] [data-message-sentence]{margin:0;color:var(--ink-2);font-size:var(--t-caption);font-weight:500}
.composition-collection[data-resolution=empty] .composition-collection-heading details{display:none}
.composition-collection[data-resolution=empty] [data-message] p,.data-panel[data-composition-dataset][data-resolution=empty] [data-message] p{margin:0}
.data-panel [data-message],.panel>[data-message]{color:var(--muted)}
.data-panel [data-message] [data-message-sentence]{font-size:var(--t-small);font-weight:600;color:var(--ink)}
.data-panel [data-message] p{margin:3px 0 0;font-size:var(--t-caption)}
.composition-collection details>summary{color:var(--muted);font-size:var(--t-caption);cursor:pointer}
.composition-section-links summary{display:flex;align-items:center;min-height:var(--ctl-h);cursor:pointer}

/* ---------- the record's right rail (LOOK-1 round 2) ----------
   Linked documents declared for the rail sit beside the sheet: on a wide
   screen the page is two columns, the title and the stepper span both, and
   the rail's sections fill the right column from the top (dense flow). */
@container ledger (min-width:1181px){
.surface-grid:has(.composition-rail){grid-template-columns:minmax(0,1fr) var(--rail-w);grid-auto-flow:row dense;align-items:start;row-gap:0}
.surface-grid:has(.composition-rail)>.surface-slot>*,.surface-grid:has(.composition-rail) .composition-header>*{grid-column:1;margin-bottom:var(--gap)}
.surface-grid:has(.composition-rail) :is(.composition-title,.record-breadcrumb,.composition-alert,.composition-progression,.composition-back){grid-column:1/-1}
.surface-grid:has(.composition-rail):has(.record-header-commands) .composition-title{grid-column:1}
.surface-grid:has(.composition-rail) .record-header-commands{grid-column:2}
/* Under a line's product its SKU and unit read as values (LOOK-1 round 3):
   the labels are for screen readers, the values mono, dot-separated. */
td[data-cell-role=primary]>.composition-cell-secondary>span .composition-cell-label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
td[data-cell-role=primary]>.composition-cell-secondary{font-family:var(--f-mono);font-size:var(--t-caption);color:var(--muted)}
td[data-cell-role=primary]>.composition-cell-secondary>span+span::before{content:"· ";color:var(--faint)}
.composition-cell-details{margin-top:4px}
.composition-cell-details>summary{display:inline-flex;align-items:center;gap:4px;color:var(--muted);font-size:var(--t-caption);font-weight:400;cursor:pointer;list-style:none}
.composition-cell-details>summary::-webkit-details-marker{display:none}
.composition-cell-details>summary::before{content:"›";transition:transform var(--motion-duration) var(--motion-easing)}
.composition-cell-details[open]>summary::before{transform:rotate(90deg)}
.composition-cell-details[open]>.composition-cell-secondary{margin-top:4px}
[data-task-resume][hidden],body:has(dialog.composition-task-dialog[open]) [data-task-resume]{display:none!important}
.composition-collection[data-resolution=empty]:not([data-composition-rail]),.data-panel[data-composition-dataset][data-resolution=empty]:not([data-composition-rail]){display:none!important}
td[data-cell-role=actions] a:not([class]){color:var(--muted);font-size:var(--t-small)}
/* One document sheet (LOOK-1 round 3): the facts, the line datasets and the
   details join into one bordered sheet divided by rules. */
.surface-grid:has(.composition-rail) :is(.composition-facts,.composition-collection:not([data-composition-rail]),[data-composition-fields]){margin-bottom:0;border-radius:0;border-top-width:0}
/* Its first part, whichever the page has first, closes the sheet's top; its
   last closes the bottom. */
.surface-grid:has(.composition-rail) ${SHEET_PART}:not(${SHEET_PART}~*,:has(${SHEET_PART})~* *){border-top-width:1px;border-top-left-radius:var(--r-lg);border-top-right-radius:var(--r-lg)}
.surface-grid:has(.composition-rail) .surface-slot:not(:has(~.surface-slot ${SHEET_PART})) ${SHEET_PART}:not(:has(~${SHEET_PART})){border-bottom-left-radius:var(--r-lg);border-bottom-right-radius:var(--r-lg);margin-bottom:var(--gap)}
/* The rail is one column: it spans the sheet's rows, whose gap is each
   item's margin, so the rows it spans past the sheet's last add nothing. */
.surface-grid:has(.composition-rail) .composition-rail{grid-column:2;grid-row:span 12}
/* Beside the rail the sheet is narrower: its tables keep every column in
   view with tighter cells and headers that may wrap. */
.surface-grid:has(.composition-rail) .composition-collection .data-table-wrap :is(th,td):not(:first-child):not(:last-child){padding-inline:8px}
.surface-grid:has(.composition-rail) .composition-collection .data-table-wrap th{white-space:normal}
}
/* A form's other fields wait behind More details; the summary names them
   quietly, on one line (LOOK-1 round 2). */
.draft-more>summary{display:flex;align-items:baseline;gap:8px;min-width:0;padding:4px 0;color:var(--ink-2);font-size:var(--t-small);font-weight:500;cursor:pointer}
.draft-more>summary>.draft-more__names{min-width:0;overflow:hidden;color:var(--muted);font-size:var(--t-caption);font-weight:400;white-space:nowrap;text-overflow:ellipsis}
.draft-more>summary::-webkit-details-marker{display:none}
.draft-more>summary::before{content:"›";flex:none;color:var(--muted);transition:transform var(--motion-duration) var(--motion-easing)}
.draft-more[open]>summary::before{transform:rotate(90deg)}
.draft-more[open]>summary{margin-bottom:10px}
.composition-rail{grid-column:1/-1;display:grid;gap:0;align-content:start;min-width:0;padding:0}
.composition-rail__title{margin:0;padding:calc(var(--row-y) + 6px) var(--pad-x);border-bottom:1px solid var(--rule);font-size:var(--t-small)}
/* Inside the one Linked documents panel each dataset is a divided row. */
.composition-rail>[data-composition-rail]{border:0;border-radius:0;border-bottom:1px solid var(--rule);background:transparent}
.composition-rail>[data-composition-rail]:last-child{border-bottom:0}
.related-default-part>.panel{padding:0;border:0;background:transparent}
.related-reference-list{list-style:none;display:grid;gap:0;margin:0;padding:0}
.related-reference-list li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:3px 8px;padding:7px 0;border-bottom:1px solid var(--rule)}
.related-reference-list li:last-child{border:0}
.related-reference-label{font-size:var(--t-caption);color:var(--muted);grid-column:1/-1}
.related-reference-name{color:var(--ink);font-weight:500;min-width:0;overflow-wrap:anywhere}
.related-reference-list a{font-size:var(--t-caption)}

.composition-rail>[data-composition-rail] h2{font-size:var(--t-caption);font-weight:500;color:var(--ink-2)}
.composition-rail>[data-composition-rail][data-resolution=empty] [data-message-sentence],.composition-rail>[data-composition-rail][data-resolution=empty] .composition-message strong{display:inline-flex;align-items:center;height:20px;padding:0 8px;border:1px solid var(--rule-2);border-radius:999px;color:var(--muted);font-size:var(--t-caption);font-weight:500}
[data-composition-rail]{padding:calc(var(--row-y) + 4px) var(--pad-x) calc(var(--row-y) + 6px)}
[data-composition-rail]>.data-table-wrap{margin:8px calc(-1 * var(--pad-x)) calc(-1 * (var(--row-y) + 6px));border-top:1px solid var(--rule)}
[data-composition-rail] .composition-collection-heading details{display:none}
/* In the rail a row reads as a card: its name, then label and value pairs. */
[data-composition-rail] table,[data-composition-rail] tbody{display:block}
[data-composition-rail] thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
[data-composition-rail] tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;padding:9px var(--pad-x);border-bottom:1px solid var(--rule)}
[data-composition-rail] tr:last-child{border-bottom:0}
[data-composition-rail] td{display:block;padding:0!important;border:0!important;white-space:normal!important;font-size:var(--t-caption);background:transparent!important}
[data-composition-rail] td:first-child{grid-column:1/-1;font-family:var(--f-mono);font-size:var(--t-caption);color:var(--accent-text)}
[data-composition-rail] td:not(:first-child)::before{content:attr(data-column-label) " ";color:var(--muted)}
[data-composition-rail] td[data-cell-role=actions]::before{content:none}
.composition-rail>[data-composition-rail][data-resolution=empty]{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:10px}
.composition-rail>[data-composition-rail][data-resolution=empty]>:last-child{justify-self:end}
/* An empty section is one quiet line beside its heading. */
.composition-collection[data-resolution=empty] :is([data-message-detail],[data-message-next-action]),.data-panel[data-composition-dataset][data-resolution=empty] :is([data-message-detail],[data-message-next-action]){display:none}
/* Identity and revision stay reachable, out of the reading path. */
.composition-technical{grid-column:1/-1;order:90;padding:0;border:0;background:transparent}
.composition-technical>summary{display:inline-flex;min-height:24px;color:var(--faint);font-size:var(--t-caption);font-weight:400;cursor:pointer}
.composition-technical[open]{padding:10px var(--pad-x);border:1px solid var(--rule);background:var(--sheet)}
.record-header-commands .action-overflow__menu>*{width:100%;justify-content:flex-start}
.record-header-commands details .primary-action{background:var(--sheet);border-color:var(--rule-2);color:var(--ink)}
.record-header-commands .action-overflow__menu form button{width:100%;justify-content:flex-start}

/* ---------- task dialog: the dialog with its impact line ---------- */
.composition-task-resume{grid-column:1/-1;display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px var(--pad-x);border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet)}
.composition-task-resume>div{flex:1}
.composition-task-resume span{display:block;color:var(--muted)}
.composition-task-dialog{grid-column:1/-1;position:static;width:100%;max-width:44rem;margin:0 auto;padding:0;color:var(--ink);border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet)}
.composition-task-dialog:modal{position:fixed;margin:auto;max-height:calc(100dvh - 32px);width:calc(100vw - 32px);overflow-y:auto;overscroll-behavior:contain;box-shadow:var(--shadow-dlg);border-color:var(--rule);scroll-padding-bottom:7rem}
.composition-task-dialog::backdrop{background:var(--scrim)}
.composition-task-dialog:has(.composition-task-rows,.composition-task-rows-review){max-width:60rem}
.composition-task-header{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 20px 12px;border-bottom:1px solid var(--rule);background:var(--sheet)}
.composition-task-header p{margin:0 0 2px;color:var(--muted);font-size:var(--t-caption)}
.composition-task-header h2{margin:0;font-size:16px;font-weight:600}
.composition-task-header button{flex:none;width:30px;padding:0;border-color:transparent;background:transparent;color:var(--ink-2);font-size:18px}
.composition-task-header button:hover{background:var(--hover)}
.composition-task-body{padding:16px 20px 0}
.composition-task-context{margin-bottom:14px;padding:10px 12px;border-radius:var(--r-md);background:var(--sunk)}
.composition-task-context h3{margin:0 0 6px;color:var(--muted);font-size:var(--t-caption);font-weight:500}
.composition-task-context .record-fields{display:flex;flex-wrap:wrap;gap:6px 18px;margin:0}
.composition-task-context .record-fields div{min-width:5rem}
.composition-task-context .record-fields dt{font-size:var(--t-caption)}
.composition-task-context .record-fields dd{font-size:var(--t-caption)}
.composition-task-context section+section{margin-top:10px;padding-top:10px;border-top:1px solid var(--rule)}
.composition-task-consequence{margin:12px 0;padding:10px 12px;border-radius:var(--r-md);background:var(--accent-soft);color:var(--ink-2);font-size:var(--t-small)}
/* The Receive dialog as the mockup draws it (LOOK-1 round 3): the title,
   then the order; the header fields three to a row; the declared
   consequence as "After you post"; Cancel beside the one primary. */
.composition-task-dialog:modal{width:min(44rem,calc(100vw - 32px))}
.composition-task-header>div{display:flex;flex-direction:column;gap:2px}
.composition-task-header>div>h2{order:-1;margin:0}
.composition-task-header>div>p{margin:0;color:var(--muted);font-size:var(--t-caption)}
.composition-task-header>div>.muted{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.composition-inputs:has(>.composition-task-after){grid-template-columns:repeat(3,minmax(0,1fr));align-items:start}
.composition-inputs:has(>.composition-task-after)>:not(.composition-input),.composition-inputs:has(>.composition-task-after)>.composition-input:has(textarea){grid-column:1/-1}
.composition-inputs .composition-input textarea{min-height:56px}
.composition-task-after{display:grid;gap:4px;padding:10px 12px;border-radius:var(--r-md);background:var(--accent-soft)}
.composition-task-after .eyebrow{margin:0;color:var(--accent-text)}
.composition-task-after .composition-task-consequence{margin:0;padding:0;background:none}
.composition-impact-line{padding:8px 0}
.composition-impact-line + .composition-impact-line{border-top:1px solid var(--rule)}
.composition-impact-line h4{margin:0 0 6px;font-size:var(--t-caption)}
.composition-impact-line dl{margin:0}
.composition-impact-line dl > div{display:flex;justify-content:space-between;gap:16px;padding:3px 0}
.composition-impact-line dd{margin:0;font-variant-numeric:tabular-nums;white-space:nowrap}
/* The Receive grid reads Item · Open · Receive · Unit cost (round 4): the
   line's other figures and its derived unit stay in the markup, out of view;
   the item keeps a readable width on one line. */
.composition-task-rows :is(th,td).composition-task-context,.composition-task-rows :is(th,td).composition-task-derived,.composition-task-rows-review :is(th,td).composition-task-context,.composition-task-rows-review :is(th,td).composition-task-derived{display:none!important}
.composition-task-rows td[data-cell-role=primary],.composition-task-rows th:first-child{min-width:220px}
.composition-task-rows td[data-cell-role=primary] strong{white-space:nowrap}
.composition-task-rows td[data-cell-role=primary] .composition-cell-secondary{flex-wrap:nowrap;white-space:nowrap}
.composition-task-rows button[value=fill]{min-height:0;height:auto;padding:0;border:0;background:none;color:var(--accent-text);font-size:var(--t-caption);font-weight:500;text-decoration:underline}
.composition-task-footer:has(>a.secondary-action){display:flex;justify-content:flex-end;align-items:center;gap:8px}
.composition-task-result{margin-bottom:14px;padding:10px 12px;border-radius:var(--r-md);background:var(--success-soft);color:var(--success)}
.composition-task-result h3{margin:0 0 6px;font-size:var(--t-small)}
.composition-task-result dd,.composition-task-result dt{color:var(--success)}
.composition-task-summary,.composition-task-confirmation{margin-bottom:14px;padding:10px 12px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sunk)}
.composition-task-summary>strong{margin-right:6px}
.composition-task-summary p,.composition-task-confirmation p{margin:6px 0 0}
.composition-task-confirmation h3{margin:0;font-size:16px}
.composition-task-support{margin-top:10px}
.composition-task-support>summary{display:flex;align-items:center;min-height:var(--ctl-h);color:var(--muted);cursor:pointer}
.composition-task-support .record-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
.composition-task-layout{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.composition-task-layout .record-fields{margin:6px 0}
.composition-task-layout pre{white-space:pre-wrap;overflow-wrap:anywhere}
.composition-inputs{display:grid;gap:12px;max-width:none}
.composition-inputs label,.composition-inputs .field{display:grid;gap:5px;color:var(--ink-2);font-size:var(--t-small);font-weight:500}
.composition-inputs .composition-input{display:grid;gap:4px}
.composition-inputs>.composition-interval{grid-column:1/-1;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:8px 12px;min-width:0;margin:0;padding:0;border:0}
.composition-interval>legend{padding:0 0 6px;color:var(--ink-2);font-size:var(--t-small);font-weight:500}
.composition-interval>:is(.form-hint,.field-error){grid-column:1/-1}
.composition-inputs [data-task-offers]{min-width:0;margin:0;padding:8px 12px;border:1px solid var(--field-border);border-radius:var(--r-sm)}
.composition-inputs [data-task-offers] ul{margin:0;padding:0;list-style:none}
.composition-inputs [data-task-offers] label{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:0 10px;min-height:var(--ctl-h);font-size:var(--t-body)}
.composition-inputs [data-task-offers] input{width:18px;min-height:18px;margin:0}
.composition-inputs [data-task-offers] small{grid-column:2}
.composition-inputs input,.composition-inputs select,.composition-inputs textarea{scroll-margin-bottom:7rem}
.composition-inputs .derived-value{min-height:auto}
.composition-reviewed-inputs{display:flex;gap:18px;flex-wrap:wrap;margin:12px 0}
.composition-reviewed-inputs dt{color:var(--muted);font-size:var(--t-caption)}
.composition-reviewed-inputs dd{margin:2px 0;font-weight:600}
.composition-task-footer{position:sticky;bottom:0;z-index:1;display:flex;justify-content:flex-end;align-items:center;gap:8px;margin:14px -20px 0;padding:12px 20px;border-top:1px solid var(--rule);border-radius:0 0 var(--r-lg) var(--r-lg);background:var(--sunk);flex-wrap:wrap}
.composition-task-dialog pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--t-caption)}
.composition-task-rows{min-width:0;margin:0;padding:0;border:0}
.composition-task-rows legend{padding:0;margin-bottom:6px;font-weight:600}
.composition-task-rows>button{margin-top:8px}
.composition-task-rows table,.composition-task-rows-review{width:100%;font-size:var(--t-caption);border-top:1px solid var(--ink)}
.composition-task-rows th,.composition-task-rows-review th{padding:8px 8px 6px;border-bottom:1px solid var(--rule);color:var(--muted);font-size:var(--t-caption);font-weight:500;text-align:left}
.composition-task-rows td,.composition-task-rows-review td{padding:6px 8px;border-bottom:1px solid var(--rule)}
.composition-task-rows td input{min-width:6rem}
.composition-task-rows th.composition-quantity,.composition-task-rows td[data-cell-role=quantity],.draft-lines [data-cell-kind=number],.draft-lines [data-cell-kind=number] input,.composition-task-rows [data-cell-kind=number],.composition-task-rows input[inputmode=decimal]{text-align:right}
.draft-lines :is(td,th):first-child,.composition-task-rows :is(td,th):first-child{padding-inline-start:0}
.composition-task-rows-review caption{padding:6px 0;text-align:left;font-weight:600}

/* ---------- print ---------- */
@media print{body *{visibility:hidden}.packing-document,.packing-document *{visibility:visible}.packing-document{position:absolute;inset:0;width:100%;border:0;box-shadow:none}.print-guidance{display:none}}
.print-page main{max-width:900px;margin:0 auto;padding:24px var(--gutter)}
.print-document{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;padding:var(--sheet-y) var(--sheet-x);border:1px solid var(--rule);border-radius:4px;background:var(--sheet);color:var(--ink)}
.print-header h1{margin:4px 0;font-family:var(--f-doc);font-size:28px;font-weight:500}
.print-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:12px;margin:12px 0 0}
.print-facts dt{color:var(--muted);font-size:11px}
.print-facts dd{margin:0;font-weight:500}
.print-section h2{margin:0 0 6px;font-size:13px}
.print-section table{width:100%;border-collapse:collapse;font-size:12px;border-top:1px solid var(--ink)}
.print-section th,.print-section td{padding:7px 8px;border-bottom:1px solid var(--rule);text-align:left}
.print-section th{color:var(--muted);font-size:11px;font-weight:500}
.print-count,.print-footer{color:var(--muted);font-size:11px}
.print-note{white-space:pre-wrap}
.print-table{overflow-x:auto}
@media print{.print-table{overflow:visible}}
.print-section .print-amount{text-align:right;font-variant-numeric:tabular-nums}
.open-accounts,.open-accounts-form{display:grid;gap:16px}
.open-accounts-form{grid-template-columns:repeat(auto-fit,minmax(12rem,max-content));align-items:end}
.open-accounts-form label{display:grid;gap:4px}
.tax-tick{display:flex;align-items:center;gap:8px;min-height:44px}
.tax-field{display:grid;gap:4px;max-width:28rem}
[data-tax-page],[data-tax-places],[data-tax-rates],[data-tax-numbers],[data-tax-accounts],[data-tax-missing],[data-tax-history],[data-tax-review]{margin-bottom:16px}
[data-tax-rates] section,[data-tax-rates] :is(section,ul)+p,[data-tax-review]>p{margin-block:12px}
[data-tax-page] .open-accounts-form{margin-block:12px}
[data-tax-report-page]{grid-template-columns:minmax(0,1fr)}
@media(max-width:900px){[data-tax-report-page] table a{display:inline-flex;align-items:center;justify-content:end;min-width:44px;min-height:44px}[data-tax-report-page] table th a{justify-content:start}}
.open-accounts-form .form-hint{grid-column:1/-1}
.print-block h2{margin:0 0 4px;color:var(--muted);font-size:11px;font-weight:500;letter-spacing:.06em;text-transform:uppercase}
.print-totals{display:grid;gap:4px;justify-self:end;min-width:16rem;margin:0}
.print-totals div{display:flex;justify-content:space-between;gap:16px}
.print-totals dt{color:var(--muted)}
.print-totals dd{margin:0}
.print-totals div:last-child{margin-top:4px;padding:6px 0 3px;border-top:1px solid var(--ink);border-bottom:3px double var(--ink);font-weight:600}
@media print{.print-page main{padding:0}.print-page .print-document,.print-page .print-document *{visibility:visible}.print-page .print-document{border:0;padding:0}}

/* ---------- motion ---------- */
.skeleton{position:relative;overflow:hidden;border-radius:var(--r-sm);background:var(--skeleton-base)}
.skeleton::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 0%,var(--skeleton-sheen) 50%,transparent 100%);transform:translateX(-100%);animation:skeleton-sweep var(--shimmer-duration) linear infinite}
@keyframes skeleton-sweep{to{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.skeleton::after{animation:none;display:none}*{transition:none!important}}
@media (prefers-reduced-motion:no-preference){.sidebar a,.navigation-group>summary,button,.button,.primary-action,.secondary-action,.list-page-link,.list-view,.launcher-tile,.data-table-wrap td{transition:background-color var(--motion-duration) var(--motion-easing),border-color var(--motion-duration) var(--motion-easing),color var(--motion-duration) var(--motion-easing)}}

/* ---------- 1000px and below ---------- */
@container ledger (max-width:1000px){
.draft-header.form-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
.record-fields,.key-fact-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.launcher-tiles>ul>li{flex-basis:calc(50% - 1px)}
}

/* ---------- 900px and below: the sidebar becomes a menu ---------- */
/* The menu button is the sidebar's first child, so keyboard order runs from
   it into the opened drawer; closed, the drawer is invisible and skipped.
   Native <details>, no script (ADR-0036). */
@container ledger (max-width:900px){
.record-header-commands :is(button,a),.record-header-commands>details>summary{min-height:44px}
.composition-progression-next .composition-local-actions,.composition-progression-next form,.composition-progression-next a.button,.composition-progression-next button{width:100%}
.app-shell{display:block;background:none}
.sidebar{position:fixed;z-index:60;top:48px;bottom:0;left:0;width:min(300px,86vw);height:auto;padding:12px 10px calc(12px + env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));box-shadow:var(--shadow-dlg);visibility:hidden}
.shell-menu{display:block;position:fixed;z-index:61;top:8px;left:max(10px,env(safe-area-inset-left,0px));visibility:visible}
body:has(.shell-menu[open]) .sidebar{visibility:visible}
.app-shell:has(.shell-menu[open])::after{content:"";position:fixed;inset:48px 0 0;z-index:55;background:var(--scrim)}
.topbar{position:sticky;top:0;z-index:58;min-height:48px;height:auto;gap:10px;flex-wrap:wrap;padding:6px max(16px,env(safe-area-inset-right,0px)) 6px max(16px,env(safe-area-inset-left,0px))}
#surface-content,.map-title h1{scroll-margin-top:calc(64px + var(--ctl-h))}
.topbar__context{display:block;flex:1;padding-left:40px}
.shell-search{order:3;flex-basis:100%;margin:0}
.shell-search label{width:100%}
.principal{margin-left:0}
main{padding:14px max(16px,env(safe-area-inset-left,0px)) 40px}
/* In the drawer each group is a disclosure again, with thumb-sized rows. */
.navigation-group:not([open])::details-content{content-visibility:hidden}
.navigation-tree>li>.navigation-group>summary,.navigation-children .navigation-group>summary{min-height:44px;margin-top:0;padding:4px 8px;color:var(--ink-2);font-size:var(--t-small);font-weight:500;cursor:pointer}
.navigation-group>summary .nav-arrow{display:block}
.sidebar a,.navigation-children a,.navigation-settings>summary{min-height:44px}

/* The table keeps its cells and header associations. Only the compact row
   changes layout: one header, then inline label/value facts that wrap as pairs. */
.data-table-wrap:not([data-compact=scrollTable]):has(tr[data-compact-card=true]){overflow:visible;margin:10px 0 0;border-top:0}
.data-table-wrap:not([data-compact=scrollTable]):has(tr[data-compact-card=true]) :is(table,tbody){display:block}
.data-table-wrap:not([data-compact=scrollTable]):has(tr[data-compact-card=true]) thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true]{display:flex;position:relative;flex-wrap:wrap;align-items:center;column-gap:8px;margin:0;padding:var(--row-y) var(--pad-x);border:1px solid var(--rule);border-radius:var(--r-md);background:var(--card-ground,var(--sheet));box-shadow:var(--card-marker,none)}
.data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true]+tr{margin-top:8px}
.data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true]{
  &::after{content:"";flex-basis:100%;order:0}
  &>td{display:block;width:auto;min-width:0;max-width:100%;padding:0!important;border:0;background:transparent;white-space:normal;overflow-wrap:anywhere;text-align:left}
  &>td::before{content:none}
  &>td[data-column-wrap=clip] .cell-clip{display:inline;max-width:none;overflow:visible;white-space:normal;padding:0;margin:0}
  &>td:is([data-cell-role=title],[data-cell-role=primary]),&>td[data-cell-role=primary]>strong{order:-3;flex:1 1 0;min-width:0;font-weight:700;white-space:normal}
  &>td[data-cell-role=title]{display:flex;align-items:center;gap:4px;min-width:min(7ch,100%)}
  &>td[data-cell-role=title]>:is(.record-link,.cell-clip){flex:1;min-width:0}
  &>td[data-cell-role=title]>.status-pill:first-of-type{margin-inline-start:auto}
  & .record-link{display:flex;align-items:center;width:100%;min-height:44px;font-weight:700;white-space:normal}
  &>td[data-cell-role=primary]:has(>strong),&>td[data-cell-role=primary]>.composition-cell-secondary{display:contents}
  &>td[data-cell-role=primary]>.composition-cell-secondary>span::before{content:none}
  & .composition-cell-secondary>[data-card-slot] .composition-cell-label{position:static;width:auto;height:auto;clip:auto;white-space:normal}
  &>td[data-cell-role=status]{order:-2;display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-wrap:wrap;max-width:50%}
  & .status-pill{max-width:100%;height:auto;min-height:20px;white-space:normal;overflow-wrap:anywhere}
  &>td:is(.selection-cell,[data-cell-role=select]){order:-4}
  & .record-selector,&>td[data-cell-role=select]>a{display:grid;place-items:center;min-width:44px;min-height:44px}
  & [data-card-slot^=fact-]{min-width:0;max-width:100%;margin-block:2px;white-space:normal;overflow-wrap:anywhere}
  & [data-card-slot=fact-1]{order:1}
  & [data-card-slot=fact-2]{order:2}
  & [data-card-slot=fact-3]{order:3}
  &>td[data-card-slot] a,&>td[data-cell-role=status] a{display:inline-flex;align-items:center;min-width:44px;min-height:44px}
  &>td[data-cell-role=status][data-cell-kind=number]::before{content:attr(data-column-label);color:var(--muted);font-size:var(--t-caption);font-weight:500}
  &>td[data-card-slot^=fact-],&>td[data-cell-role=input]{display:inline-flex;align-items:baseline;gap:4px}
  &>td:is([data-card-slot^=fact-],[data-cell-role=input])::before{content:attr(data-column-label);color:var(--muted);font-size:var(--t-caption);font-weight:500;text-align:left}
  &>td:is([data-cell-kind=number],[data-cell-role=quantity],:has(.cell-numeric)){text-align:right}
  &>td:is([data-cell-kind=number],[data-cell-kind=date],[data-cell-role=quantity]),&>td:is([data-cell-kind=number],[data-cell-kind=date]) .cell-clip{white-space:nowrap}
  &>td[data-cell-role=input]{order:4;flex-basis:100%;align-items:center;flex-wrap:wrap}
  &>td[data-cell-role=input]>input{flex:1;min-width:44px;min-height:44px}
  & .composition-cell-details{order:5;flex-basis:100%}
  & .composition-cell-details>summary{min-height:44px}
  &>td[data-cell-role=actions]{order:6;display:flex;flex-basis:100%;align-items:stretch;flex-wrap:wrap;gap:4px;margin-top:4px}
  &>td[data-cell-role=actions]>:is(a,form){flex:1;min-width:0;margin:0}
  &>td[data-cell-role=actions] :is(a,button){display:flex;align-items:center;justify-content:center;width:100%;min-height:44px}
  &>td[data-cell-role=actions]:not(:has(a,button)),& [data-card-slot=rest]:not(:focus-within),& .composition-task-derived{position:absolute;width:1px;height:1px;min-height:0;min-width:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  & :is(.composition-task-context,.composition-task-derived){display:block!important}
  & [data-card-slot=rest]:focus-within{order:4}
  & td[data-card-slot=rest]:focus-within::before{content:attr(data-column-label) " ";color:var(--muted)}
  &[data-row-tone] td:first-child{box-shadow:none}
}
/* A document's own lines (order lines, task rows) keep every figure on the
   phone card: only list rows rank and hide (UX-LIST-CARDS). */
:is([data-composition-dataset],[data-composition-task]) .data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true] [data-card-slot=rest]:not(:focus-within){position:static;width:auto;height:auto;overflow:visible;clip-path:none;white-space:normal;order:4}
:is([data-composition-dataset],[data-composition-task]) .data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true]>td[data-card-slot=rest]{display:inline-flex;align-items:baseline;gap:4px}
:is([data-composition-dataset],[data-composition-task]) .data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true]>td[data-card-slot=rest]::before{content:attr(data-column-label);color:var(--muted);font-size:var(--t-caption);font-weight:500;text-align:left}
.composition-collection:not([data-composition-rail]) .data-table-wrap:not([data-compact=scrollTable]) tr[data-presented-row=true],.composition-task-rows .data-table-wrap:not([data-compact=scrollTable]) tr[data-task-row]{padding-inline:0;border-inline:0;border-radius:0}
.composition-collection .data-table-wrap:not([data-compact=scrollTable]) tr[data-presented-row=true]>td:is([data-cell-role=quantity],[data-cell-role=progress]){text-align:right}
.data-table-wrap tr[data-compact-card=true][data-row-tone=success]{--card-ground:var(--status-success-ground);--card-marker:inset 3px 0 0 var(--status-success-ink)}
.data-table-wrap tr[data-compact-card=true][data-row-tone=attention]{--card-ground:var(--status-attention-ground);--card-marker:inset 3px 0 0 var(--status-attention-ink)}
.data-table-wrap tr[data-compact-card=true][data-row-tone=blocked]{--card-ground:var(--status-blocked-ground);--card-marker:inset 3px 0 0 var(--status-blocked-ink)}
.data-table-wrap tr[data-compact-card=true][data-row-tone=inProgress]{--card-ground:var(--status-inprogress-ground);--card-marker:inset 3px 0 0 var(--status-inprogress-ink)}
.data-table-wrap tr[data-compact-card=true][data-row-tone=neutral]{--card-ground:var(--sheet);--card-marker:inset 3px 0 0 var(--rule-2)}
}

/* ---------- 800px and below: the compact projection ---------- */
@container ledger (max-width:800px){
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td[data-column-width],.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td[data-column-wrap]{width:auto;min-width:0;max-width:none;white-space:normal}
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td[data-column-wrap=clip] .cell-clip{display:inline;max-width:none;overflow:visible;white-space:normal}
/* A record's title keeps the gutter; its badge sits beside it or just
   under it, never alone across the page (round 4). */
.surface-heading--slot:has(.eyebrow){flex-direction:row;flex-wrap:wrap;align-items:flex-end;justify-content:flex-start;gap:8px}
.surface-heading--slot:has(.eyebrow)>.status-pill{margin-bottom:4px}
.surface-heading--slot:has(.eyebrow) h1{font-size:22px}
.composition-inputs:has(>.composition-task-after){grid-template-columns:minmax(0,1fr)}
.list-controls{flex-wrap:wrap}
.list-controls__search{flex-basis:100%}
.list-pagination a,.list-pagination button{min-height:44px}
.draft-header.form-fields{grid-template-columns:minmax(0,1fr)}
.composition-collection[data-resolution=empty],.composition-collection[data-resolution=failed],.data-panel[data-composition-dataset][data-resolution=empty]{display:block}
.sidebar a,.navigation-children a{min-height:44px}
.surface-heading{align-items:flex-start;flex-direction:column;gap:10px}
.surface-status{justify-content:flex-start}
.fact-grid,.form-fields{grid-template-columns:minmax(0,1fr)}
.record-fields,.key-fact-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.composition-heading h1{font-size:22px}
.principal strong{max-width:144px;overflow:hidden;text-overflow:ellipsis}
button,.button,.primary-action,.secondary-action,.list-page-link,.action-overflow summary{min-height:44px}
.form-fields input,.form-fields select,.list-controls input,.list-controls select,.composition-inputs input,.composition-inputs select,.reference-search input,.reference-option,.reference-create{min-height:44px}
/* Sixteen-pixel text keeps a phone from zooming into a field (FORMS-UX-1). */
#surface-record-form :is(input:not([type=checkbox],[type=radio],[type=hidden]),select,textarea){min-height:44px;font-size:16px}
.command-bar,.task-primary-action{position:sticky;z-index:3;bottom:12px}
.task-primary-action{padding:8px;border:1px solid var(--rule);border-radius:var(--r-sm);background:var(--sheet);box-shadow:var(--shadow-bar)}
.task-primary-action button{width:100%}
.composition-actions .command-bar{flex-wrap:wrap;position:static}
.composition-inputs{max-width:40rem}
[data-composition-task] button,[data-composition-task] input,[data-composition-task] select,[data-composition-dataset] a{min-height:44px}
[data-composition-dataset] td{overflow-wrap:anywhere}
[data-composition-dataset] a{display:inline-flex;align-items:center}
.list-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.list-controls__search{grid-column:1/-1}
.list-controls__actions{align-self:end}
.list-summary{justify-content:flex-start}
.launcher-tile{padding:12px}
.launcher-tile__count{font-size:24px}
.launcher-action button{width:100%}
.data-table-wrap{overflow:visible}
/* Today's queue preview is a plain table, not cards: at the body size it
   scrolls inside its own card on a phone rather than the page (VISUAL V2). */
.launcher-queue-preview .data-table-wrap{overflow-x:auto}
.launcher-queue-preview table{font-size:var(--t-small)}
.data-panel>.data-table-wrap,.composition-collection>.data-table-wrap{margin:10px 0 0;border-top:0}
.data-table-wrap table,.data-table-wrap tbody{display:block}
.data-table-wrap thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
.bulk-bar{align-items:flex-start;flex-direction:column}
.bulk-bar .secondary-action{width:100%}
table.draft-lines.form-fields,.draft-lines tbody,.draft-lines tr,.draft-lines td{display:block;width:auto}
table.draft-lines.form-fields{border-top:0}
.draft-lines thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
.draft-line{margin-bottom:10px;padding:8px 10px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--sheet)}
.draft-line__cell,.draft-line__cell:last-child{padding:4px 0;border:0;text-align:left}
.draft-line__cell::before{content:attr(data-label);display:block;margin-bottom:3px;color:var(--muted);font-size:var(--t-caption);font-weight:500}
.draft-line__cell--remove::before{content:none}
.editor-create__fields{grid-template-columns:minmax(0,1fr)}
[data-document-editor] fieldset{padding:18px 16px 20px}
.composition-task-layout{grid-template-columns:minmax(0,1fr)}
.composition-task-layout .record-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
.composition-heading{gap:8px}
.composition-header-facts{font-size:var(--t-caption)}
.composition-context nav{gap:8px}
.composition-progression-steps{grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:3px;padding-bottom:6px}
.composition-progression-steps>li{grid-template-columns:1fr}
.composition-progression-steps>li>div{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.composition-progression-phone{display:block;margin:0;padding:0 16px 10px;color:var(--muted);font-size:var(--t-caption)}
.composition-progression-phone:has(+.composition-progression-next){display:none}
.composition-header-facts{grid-template-columns:repeat(2,minmax(0,1fr))}
.composition-local-actions{display:flex;align-items:center}
.composition-local-actions button{width:100%;min-height:44px}
.composition-task-dialog:modal{inset:auto 0 0 0;margin:0;max-height:calc(100dvh - 56px);width:100vw;max-width:none;border-radius:10px 10px 0 0;border-left:0;border-right:0;border-bottom:0}
.composition-task-header,.composition-task-body{padding-left:16px;padding-right:16px}
.composition-task-footer{margin-left:-16px;margin-right:-16px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));border-radius:0}
.composition-task-footer button{flex:1;min-height:44px}
.composition-task-dialog:not(:modal) .composition-task-footer{bottom:80px}
html:has(.composition-task-dialog:not(:modal)){scroll-padding-bottom:160px}
.data-table-wrap[data-compact=scrollTable]{position:relative;overflow-x:auto;max-width:100%}
[data-declared-list]:has(>.data-table-wrap[data-compact=scrollTable]){overflow-x:clip}
.data-table-wrap[data-compact=scrollTable] table{display:table;width:100%}
.data-table-wrap[data-compact=scrollTable] tbody{display:table-row-group}
.data-table-wrap[data-compact=scrollTable] thead{display:table-header-group;position:static;width:auto;height:auto;overflow:visible;clip:auto}
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true]{display:table-row;margin:0;padding:0;border:0;border-radius:var(--r-md);background:transparent}
.data-table-wrap:where([data-compact=scrollTable]) tr[data-compact-card=true] td{background:transparent}
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] .selection-cell{width:auto}
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td{display:table-cell;height:auto;min-height:32px;padding:var(--row-y) 12px;border-bottom:1px solid var(--rule);text-align:left}
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td[data-cell-role=quantity],.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td[data-cell-kind=number]{text-align:right}
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td{white-space:nowrap}
.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td::before{display:none}
/* The labelled card uses the same inset as the section that introduces it. */
.composition-collection:not([data-composition-rail]) [data-compact=scrollTable] tr[data-presented-row=true],.draft-line{padding-inline:0;border-inline:0;border-radius:0}
.composition-collection [data-compact=scrollTable] tr[data-presented-row=true] td:is([data-cell-role=quantity],[data-cell-role=progress]){align-items:flex-end;text-align:right}
.data-table-wrap[data-compact=scrollTable] tr[data-row-tone]{box-shadow:var(--card-marker)}
.data-table-wrap[data-compact=scrollTable] tr[data-row-tone] td:first-child{box-shadow:none}
.data-panel>.data-table-wrap[data-compact=scrollTable]{margin-inline:calc(-1 * var(--pad-x));max-width:calc(100% + 2 * var(--pad-x))}
.data-panel>.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td:first-child{padding-inline-start:var(--pad-x)}
.data-panel>.data-table-wrap[data-compact=scrollTable] tr[data-compact-card=true] td:last-child{padding-inline-end:var(--pad-x)}
.draft-lines td[data-cell-kind=number],.draft-lines td[data-cell-kind=number] input{text-align:left}
.draft-line__cell:has(>.derived-value){display:flex;align-items:baseline;gap:8px}
.draft-line__cell:has(>.derived-value)::before{margin:0}
.draft-lines td.draft-line__cell--more{display:inline-block;width:calc(100% - 52px);vertical-align:middle}
.draft-lines td.draft-line__cell--remove{display:inline-block;width:44px;vertical-align:middle}
.draft-line__cell--more::before{content:none}

}
/* ---------- FORMS-UX-1 round 2: the page header band ----------
   Owner addendum 2026-12-06. A generic form or record page's header
   (data-page-header, from the title slot) and its command bar share one
   grid row, and both stick to the top while the page scrolls under them:
   trail, record type, title and state on the left, the actions on the
   right, so Save and Cancel exist once and stay reachable. Without script
   the band just sticks at full size; with it, a sentinel at the row's foot
   (IntersectionObserver) condenses it to one line, and the row keeps its
   full height (--page-header-row) so nothing below jumps. Keyed by the
   surface's role only: every record type gets it. */
.surface-grid:has(>.surface-slot>[data-page-header]){grid-template-rows:[header] var(--page-header-row,auto)}
.surface-heading.surface-heading--slot.page-header{grid-row:header;grid-column:1/8;position:sticky;top:var(--page-header-top,0px);z-index:8;align-self:stretch;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-end;flex-wrap:nowrap;gap:6px;min-width:0;margin:0;padding:10px 0;background:var(--paper);box-shadow:var(--gap) 0 0 0 var(--paper)}
.page-header .record-breadcrumb{margin:0}
.page-header__title{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;min-width:0}
.page-header__title>div{min-width:0}
.page-header__unsaved{display:inline-flex;align-items:center;gap:6px;color:var(--attention);font-size:var(--t-caption);font-weight:500}
.page-header__unsaved::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.page-header__unsaved[hidden]{display:none}
.surface-grid:has(>.surface-slot>[data-page-header])>.command-bar-slot>.command-bar{grid-row:header;grid-column:8/-1;position:sticky;top:var(--page-header-top,0px);z-index:8;align-self:stretch;align-items:flex-end;align-content:flex-end;justify-content:flex-end;margin:0;padding:10px 0;background:var(--paper)}
.surface-grid:has(>.surface-slot>[data-page-header])>.command-bar-slot>.command-bar>.action-overflow{margin-left:0}
.surface-grid:has(>.surface-slot>[data-page-header])>[data-page-header-sentinel]{grid-row:header;grid-column:1/2;align-self:end;height:1px;visibility:hidden;pointer-events:none}
.form-sections ul{display:flex;flex-wrap:wrap;gap:4px 16px;margin:2px 0 0;padding:0;list-style:none;font-size:var(--t-small)}
.form-sections a{display:inline-flex;align-items:center;min-height:28px;color:var(--muted);text-decoration:none;border-bottom:2px solid transparent}
.form-sections a:hover{color:var(--ink)}
.form-sections a[aria-current=true]{color:var(--ink);border-bottom-color:var(--accent)}
.form-sections a[data-section-problem]{color:var(--blocked)}
.form-sections a[data-section-problem]::after{content:"";width:6px;height:6px;margin-left:6px;border-radius:50%;background:var(--blocked)}
.form-sections__jump{display:flex;align-items:center;gap:8px;font-size:var(--t-small);color:var(--muted)}
.form-sections__jump[hidden]{display:none}
/* Condensed: one line, a hairline and the pop shadow under it. */
:root[data-page-header-condensed] .surface-heading.surface-heading--slot.page-header,:root[data-page-header-condensed] .surface-grid:has(>.surface-slot>[data-page-header])>.command-bar-slot>.command-bar{align-self:start;padding-block:8px;border-bottom:1px solid var(--rule)}
:root[data-page-header-condensed] .surface-grid:has(>.surface-slot>[data-page-header])>.command-bar-slot>.command-bar{height:var(--page-header-condensed-h,auto);align-items:center;align-content:center}
:root[data-page-header-condensed] .surface-heading.surface-heading--slot.page-header{box-shadow:var(--gap) 0 0 0 var(--paper),var(--gap) 1px 0 0 var(--rule)}
:root[data-page-header-condensed] .page-header .eyebrow{display:none}
:root[data-page-header-condensed] .page-header h1{font-size:17px;line-height:1.3}
:root[data-page-header-condensed] .page-header .record-breadcrumb{font-size:var(--t-caption)}
/* What sits under the band is scrolled to below it, never behind it: a
   focused field, the error summary, a section jumped to. */
html:has([data-page-header]){scroll-padding-top:calc(var(--page-header-top,0px) + var(--page-header-condensed-h,72px) + 12px)}
@media (prefers-reduced-motion:no-preference){html:has([data-page-header]){scroll-behavior:smooth}}
@container ledger (max-width:900px){
/* Phone: the form's band is one line -- title on the left, Save on the
   right -- and no bottom bar repeats it (owner addendum). The record page's
   title sticks the same way; its commands keep the phone's bottom bar. */
.surface-heading.surface-heading--slot.page-header{grid-column:1/-1;top:var(--page-header-top,48px)}
.surface-heading.surface-heading--slot.page-header[data-page-header=form]{grid-column:1/9}
.surface-grid:has(>.surface-slot>[data-page-header=record])>.command-bar-slot>.command-bar{grid-row:auto;grid-column:1/-1;position:sticky;top:auto;bottom:12px;align-self:auto;padding:0;background:transparent}
.surface-grid:has(>.surface-slot>[data-page-header=form])>.command-bar-slot>.command-bar{grid-column:9/-1;top:var(--page-header-top,48px);bottom:auto;flex-direction:column;flex-wrap:nowrap;align-items:stretch;justify-content:flex-end;gap:4px;border-top:0;box-shadow:none}
.command-bar>[data-record-form-save]{min-height:44px}
.command-bar>[data-form-cancel]{order:-1;min-height:44px;border-color:transparent;background:transparent;color:var(--accent-text)}
.form-sections ul{display:none}
.form-sections__jump:not([hidden]){display:flex}
.form-sections__jump select{flex:1;min-height:44px;font-size:16px}
:root[data-page-header-condensed] .page-header :is(.record-breadcrumb,.status-pill,.form-sections),:root[data-page-header-condensed] .command-bar>:is([data-form-cancel],.command-bar__status){display:none}
:root[data-page-header-condensed] .page-header__unsaved{font-size:0;gap:0}
:root[data-page-header-condensed] .surface-heading.surface-heading--slot.page-header[data-page-header=form]{min-height:60px;justify-content:center}
}
/* ---------- UI-POLISH-1 (owner, 2026-12-10): fit, fold and align ----------
   Shared by every declared List, record and form, so a Customize-built
   record type gets the same. Colours and type are today's tokens. */
/* Tables: one line per row, figures right-aligned in tabular digits with
   their headers, pills centred on the row; a table wider than its card
   scrolls inside it, with a shadow at the edge that has more. */
.data-table-wrap table{font-variant-numeric:tabular-nums}
.data-panel[data-declared-list]>.data-table-wrap :is(th,td){white-space:nowrap}
.data-panel[data-declared-list]>.data-table-wrap td[data-column-wrap=wrap]{white-space:normal}
.data-table-wrap :is(th,td)[data-cell-kind=number]{text-align:right}
.data-table-wrap th[data-cell-kind=number] .list-sort{justify-content:flex-end}
.data-table-wrap td .status-pill{vertical-align:middle}
.data-table-wrap td[data-cell-role=actions]:empty{padding:0}
.data-table-wrap{background:linear-gradient(to right,var(--sheet) 30%,transparent) left/24px 100% no-repeat local,linear-gradient(to left,var(--sheet) 30%,transparent) right/24px 100% no-repeat local,radial-gradient(farthest-side at 0 50%,color-mix(in srgb,var(--ink) 16%,transparent),transparent) left/10px 100% no-repeat scroll,radial-gradient(farthest-side at 100% 50%,color-mix(in srgb,var(--ink) 16%,transparent),transparent) right/10px 100% no-repeat scroll}
.data-table-wrap[data-density=comfortable],.data-table-wrap:not([data-density]){--row-y:8px}
@container ledger (min-width:801px){
.data-table-wrap :is(th,td){padding-inline:8px}
.data-panel>.data-table-wrap :is(th,td):first-child{padding-inline-start:var(--pad-x)}
.data-panel>.data-table-wrap :is(th,td):last-child{padding-inline-end:var(--pad-x)}
}
.data-table-wrap .record-selector{min-width:24px;min-height:24px}
/* The last thing in a card keeps the card's own corners, less its border. */
.panel>.data-table-wrap:last-child{border-radius:0 0 calc(var(--r-lg) - 1px) calc(var(--r-lg) - 1px)}
.launcher-queue-preview table.review-pairs{border-collapse:separate;border-spacing:0}.launcher-queue-preview thead th:first-child{border-radius:var(--r-sm) 0 0 var(--r-sm)}.launcher-queue-preview thead th:last-child{border-radius:0 var(--r-sm) var(--r-sm) 0}
/* Drawn bars follow the look's corners too; their attribute is the fallback. */
:is(.gantt-fill,.gantt-done){rx:calc(var(--r-sm) * .7)}.report-chart :is([data-chart-bar],[data-chart-stack]) rect{rx:calc(var(--r-xs) * .6)}
.data-panel>.list-bar+.data-table-wrap,.data-panel>.list-bar+.data-empty+.data-table-wrap{margin-top:0}
.surface-grid[data-surface-archetype~=list]{row-gap:14px}
.surface-grid[data-surface-archetype~=list]>.data-grid-slot>.data-panel{padding-top:12px}
/* The List's control row: search, filters, sort, Apply and Export share one
   height and one centre line; a filter's label sits beside its control. */
.list-filter>summary{display:none}
.list-filter::details-content{content-visibility:visible;display:contents}
.list-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px}
.list-controls .form-field{display:flex;align-items:center;gap:6px;margin:0}
.list-controls .form-field>label{display:block;white-space:nowrap}
.list-controls__search{flex:1 1 9rem;min-width:0}
.list-controls__search>label{display:block;width:100%}
.list-controls :is(input,select){width:auto;height:var(--ctl-h)}
.list-controls__search input{width:100%}
.list-controls :is(button,.secondary-action){height:var(--ctl-h);min-height:var(--ctl-h)}
/* The map's filter row keeps its 44px controls on every width. */
.list-controls.map-filters :is(input,select,button,.secondary-action){height:44px;min-height:44px}
.list-bar{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;margin-bottom:10px}
.list-bar>.list-filter{flex:1 1 0;min-width:0}
.list-bar .list-controls{margin-bottom:0}
.list-bar>.list-export{margin-left:auto;display:inline-flex;align-items:center;justify-content:center;height:var(--ctl-h);min-height:var(--ctl-h)}
.list-bar>.list-export--refused{flex-basis:100%;margin:0;height:auto}
.list-notes{display:flex;flex-wrap:wrap;gap:4px 12px;flex:1 0 100%;order:-1}
.list-notes>p{margin:0}
[data-declared-list]>.panel__heading{min-height:0}
.form-hint{font-size:var(--t-caption);color:var(--muted)}
.form-field[hidden]{display:none}fieldset[data-layout-section]{min-width:0;margin:0;padding:0;border:0}fieldset[data-layout-section]+fieldset[data-layout-section]{margin-top:var(--s-4);padding-top:var(--s-4);border-top:1px solid var(--rule)}fieldset[data-layout-section]>legend:not(.sr-only){float:left;width:100%;margin-bottom:var(--s-2);padding:0;font-weight:600}fieldset[data-layout-section]>legend+*{clear:both}.theme-choice{display:flex;gap:4px;margin:6px 0;padding:0;border:0}.theme-choice[hidden]{display:none}.theme-choice legend{padding:0 0 4px;color:var(--muted);font-size:var(--t-small)}.theme-choice button{flex:1;min-height:32px;padding:0 10px;font-size:var(--t-small)}.theme-choice button[aria-pressed=true]{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text)}
.list-tools{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;margin-left:auto}
.list-tools>.secondary-action,.list-display>summary{display:inline-flex;align-items:center;gap:6px;height:var(--ctl-h);min-height:var(--ctl-h)}
.list-tools>.list-export--refused{height:auto;margin:0}
.list-display{position:relative}
.list-display>summary{list-style:none;cursor:pointer}
.list-display>summary::-webkit-details-marker{display:none}
.list-display__mark{width:7px;height:7px;border-radius:50%;background:var(--accent)}
.list-display>form{position:absolute;z-index:20;top:calc(100% + 6px);right:0;display:grid;gap:12px;width:max-content;min-width:220px;max-width:min(320px,86vw);padding:14px;border:1px solid var(--rule-2);border-radius:var(--r-lg);background:var(--sheet);box-shadow:var(--shadow-pop,0 8px 24px rgb(0 0 0/.16))}
.list-display__group select{min-height:var(--ctl-h);padding:0 8px;border:1px solid var(--field-border);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit}
.list-display__group{display:grid;gap:4px;font-size:var(--t-small);color:var(--muted)}
.list-display fieldset{display:grid;gap:2px;max-height:min(50vh,360px);margin:0;padding:0;border:0;overflow:auto}
.list-display legend{padding:0 0 4px;font-size:var(--t-small);color:var(--muted)}
.list-display fieldset label{display:flex;align-items:center;gap:8px;min-height:30px}
.list-display__always{display:flex;align-items:baseline;gap:6px;margin:0;padding:4px 0}.list-display__always span{color:var(--muted);font-size:var(--t-small)}
.list-display__actions{display:flex;gap:8px}
.data-table-wrap .list-group th{padding-block:10px 6px;border-bottom:1px solid var(--rule-2);background:var(--sunk);color:var(--ink);font-size:var(--t-small);font-weight:600;text-align:left;text-transform:none;letter-spacing:0}
.list-group__name[data-status-role]::before{content:"";display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:currentColor}
.list-group__name[data-status-role=success]::before{background:var(--success)}.list-group__name[data-status-role=attention]::before{background:var(--attention)}.list-group__name[data-status-role=blocked]::before{background:var(--blocked)}.list-group__name[data-status-role=inProgress]::before{background:var(--accent)}
.list-group__count{margin-left:6px;color:var(--muted);font-weight:500}
.cell-edit{display:inline-block;min-width:3ch;padding:2px 6px;margin:-3px -7px;border:1px solid transparent;border-radius:var(--r-sm);color:inherit;text-decoration:none}
.cell-edit:is(:hover,:focus){border-color:var(--field-border);background:var(--sheet)}
td[data-cell-typing] :is(input,select){width:100%;min-width:9ch;height:32px;min-height:32px;padding:0 8px;border:1px solid var(--field-border);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit}
td[data-cell-typing][data-cell-kind=number] input{text-align:right}
td[data-cell-typing] .form-empty-intent{display:none}
tr[data-row-typing]>td{background:var(--accent-soft)}
.row-typing{display:flex;gap:6px;margin:0}.row-typing :is(button,a){min-height:32px;height:32px}
.cell-bar{display:inline-block;width:64px;height:6px;margin-right:8px;vertical-align:middle;fill:var(--accent)}
.cell-bar__track{fill:var(--rule)}
/* Record summary blocks: quiet figures (empty, or a zero nobody has moved)
   wait behind "Show all fields"; one type scale and one grid for every
   field block, so labels and values share baselines across columns. */
/* Each field is two rows of its grid (subgrid), so values in one grid row
   share a top even when one label wraps. */
:is(.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid)>div{display:grid;grid-row:span 2;grid-template-rows:subgrid;row-gap:3px;align-content:start}
:is(.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid)>[data-field-quiet][data-field-quiet]{display:none}
:is(.composition-facts,[data-composition-fields],[data-show-fields-scope]):has(.show-all-fields[open]) :is(.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid)>[data-field-quiet][data-field-quiet]{display:grid}
.show-all-fields{margin-top:-6px}
.show-all-fields>summary{display:inline-flex;align-items:center;gap:4px;min-height:44px;color:var(--accent-text);font-size:var(--t-small);font-weight:500;cursor:pointer;list-style:none}
.show-all-fields>summary::-webkit-details-marker{display:none}
.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid{align-items:start;gap:0 22px}
:is(.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid)>div:nth-child(n){margin-bottom:14px}
/* The overflow menu's technical details keep their compact grid. */
.composition-header-facts dt,.record-fields dt,.key-fact-grid dt,.composition-header-facts dd,.record-fields dd,.key-fact-grid dd{margin:0}
/* Forms: a label, its control and its help on one grid; a required mark
   stays on the label's line; a disclosure's summary never wraps. */
.form-field>label,.form-fields label>span:first-child{line-height:18px}
.form-fields abbr[title],.form-field [data-required-mark]{white-space:nowrap}
.draft-more>summary{white-space:nowrap}
/* Buttons in one row share one height. */
:is(.surface-heading__actions,.list-controls__actions)>:is(a,button){align-self:stretch}
/* Sidebar: on a wide screen each area group is a disclosure once the
   client script has restored what this person closed; without it every
   group stays open. */
@container ledger (min-width:901px){
:root[data-nav-memory-ready] .navigation-tree>li>.navigation-group>summary{cursor:pointer}
:root[data-nav-memory-ready] .navigation-tree>li>.navigation-group>summary:hover{color:var(--ink-2)}
:root[data-nav-memory-ready] .navigation-tree>li>.navigation-group>summary .nav-arrow{display:grid;place-items:center;width:24px;height:24px;margin-left:auto;border-radius:var(--r-xs);transition:transform var(--motion-duration) var(--motion-easing)}
:root[data-nav-memory-ready] .navigation-tree>li>.navigation-group>summary .nav-arrow:hover{background:var(--hover)}
:root[data-nav-memory-ready] .navigation-group[open]>summary .nav-arrow{transform:rotate(90deg)}
:root[data-nav-memory-ready] .navigation-group:not([open])::details-content{content-visibility:hidden}
}
/* A phone: records first. Search, filters, sort and export fold behind one
   "Filter" disclosure that counts what narrows the List. */
@container ledger (max-width:800px){
.list-filter{margin:0 0 8px}
.surface-grid[data-surface-archetype~=list]>.surface-title-slot>.surface-heading--slot:not(:has(.eyebrow)){flex-direction:row;flex-wrap:wrap;align-items:center;margin-bottom:0}
.surface-grid[data-surface-archetype~=list]>.surface-title-slot>.surface-heading--slot:not(:has(.eyebrow))>div:first-child{flex:1 1 auto;min-width:0}
[data-declared-list]{display:flex;flex-wrap:wrap;align-items:center;column-gap:8px}
[data-declared-list]>*{flex:1 0 100%;min-width:0}
.list-bar{display:contents}
.list-notes{order:0}
.list-bar>.list-export{flex:1 0 100%;margin-bottom:8px}
[data-declared-list]>.panel__heading{flex:1 1 auto;order:-2;margin:0}
[data-declared-list]>.list-bar>.list-filter{flex:0 0 auto;order:-1;margin:0}
[data-declared-list]>.list-bar>.list-filter[open]{flex-basis:100%}
.data-table-wrap .record-selector{min-width:44px;min-height:44px}
.list-filter>summary{display:inline-flex;gap:6px;min-height:44px;list-style:none;cursor:pointer}
.list-filter>summary::-webkit-details-marker{display:none}
.list-filter::details-content{display:block}
.list-filter:not([open])::details-content{content-visibility:hidden;display:none}
.list-filter[open]>.list-controls{margin-top:8px}
.list-filter__count{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--accent);color:var(--on-accent);font-size:var(--t-caption);font-weight:600}
.list-controls{flex-wrap:wrap;align-items:center}
.list-controls__search{flex-basis:100%}
.list-controls .form-field:not(.list-controls__search){flex:1 1 40%}
.list-controls .form-field:not(.list-controls__search)>select{flex:1;width:100%}
.list-controls :is(input,select,button,.secondary-action){height:44px;min-height:44px}
.list-bar>.list-tools{flex:1 0 100%;margin:0 0 8px}.list-tools :is(.secondary-action,summary,button,select){height:44px;min-height:44px}.list-display>form{right:auto;left:0}.list-display fieldset label{min-height:44px}.data-table-wrap tr.list-group{display:block}.data-table-wrap .list-group th{display:block;position:static;clip:auto;width:auto;height:auto}td[data-cell-typing] :is(input,select),.row-typing :is(button,a){height:44px;min-height:44px;font-size:16px}
.data-table-wrap td[data-cell-role=actions]:empty{display:none}
}
/* ---------- NARROW-SCREENS-1: one hand, a thumb, a phone or small tablet ----
   Shared by every page: what is tapped is at least 44px each way, what is
   typed into is 16px so the phone does not zoom, and a field reached by tap or
   key stops clear of the bars stuck to the top and bottom. */
:is([data-task-step-preview],.panel)>table.review-pairs :is(th,td){padding:6px 12px 6px 0;text-align:left;vertical-align:top}
@container ledger (max-width:900px){
.topbar{padding-block:2px 6px;row-gap:4px}
.shell-menu{top:2px;left:max(4px,env(safe-area-inset-left,0px))}
.shell-menu>summary,.shell-account>summary{width:44px;height:44px}
.shell-search label{height:46px}
.shell-search input{font-size:16px}
.topbar>.side-toggle{height:44px;min-height:44px}
.sidebar .workspace-company{display:flex;align-items:center;min-height:44px}
.shell-account__menu a,.shell-account__menu .shell-diagnostics summary{display:flex;align-items:center;min-height:44px}
main details>summary:not(.sr-only){min-width:44px;min-height:44px;align-content:center}
main :is(button,.button,.primary-action,.secondary-action,.link-action):not(.sr-only){min-width:44px;min-height:44px}
main :is(input:not([type=checkbox],[type=radio],[type=hidden]),select,textarea){min-height:44px;font-size:16px}
main input[type=file]{min-width:0;max-width:100%}
main :is(.record-breadcrumb,.panel__heading,[data-composition-task],.data-table-wrap,[data-composition-dataset]) a:not(.record-link),main .composition-collection td[data-cell-role=actions] :is(a,button,a.button),main a:is(.button,.composition-back,.secondary-action){display:inline-flex;align-items:center;min-width:44px;min-height:44px}
main .composition-task-header button{width:44px}
main :is(button,.button,.primary-action,.secondary-action):not(.sr-only){height:auto;flex-shrink:0;max-width:100%;white-space:normal;overflow-wrap:break-word}
main .composition-task-footer{flex-wrap:wrap}
main .composition-task-footer :is(button,a){flex:1 1 auto;max-width:100%}
.standalone{padding:12px}
.standalone:not(.print-page):has(.side-toggle--floating){padding-bottom:calc(76px + env(safe-area-inset-bottom,0px))}
.standalone__card{min-width:0;padding:20px 16px}
.standalone__card>table{display:block;overflow-x:auto}
.standalone__card>table :is(th,td){padding:6px 12px 6px 0;text-align:left;vertical-align:top}
/* What is read before Confirm hides no figure: each row reads as label and
   value pairs, on the page that posts and in a Task's sheet. */
table.review-pairs{display:block;overflow-x:visible}
table.review-pairs :is(tbody,tr,th[scope=row]){display:block}
table.review-pairs thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
table.review-pairs tr{padding:8px 0;border-bottom:1px solid var(--rule)}
table.review-pairs td{display:grid;grid-template-columns:minmax(0,40%) minmax(0,1fr);gap:12px;padding:3px 0;overflow-wrap:anywhere}
table.review-pairs td::before{content:attr(data-column-label);color:var(--muted)}
table.review-pairs[data-asks] td:has([required])::before{content:attr(data-column-label) " *" / attr(data-column-label)}
.demo-identity :is(select,button){min-width:44px;height:44px;min-height:44px;font-size:16px}
main .composition-task-rows>button[type]{min-height:44px}
}
@media(max-width:900px){html:not(:has([data-page-header])){scroll-padding-top:108px}}
@media(max-width:900px){html:has(.standalone .side-toggle--floating){scroll-padding-bottom:calc(76px + env(safe-area-inset-bottom,0px))}}
/* SCREENS-UPGRADE-1: a record page as its company arranged it. A field with a
   width puts its block on twelve columns; the others keep their usual share. */
:is(#surface-record-form,:root) :is(.record-fields,.composition-header-facts,.form-fields):not(table):has(>[data-span]){--span:3;grid-template-columns:repeat(12,minmax(0,1fr))}
:is(#surface-record-form,:root) .draft-header.form-fields:has(>[data-span]){--span:4}
:is(.record-fields,.composition-header-facts,.form-fields):not(table):has(>[data-span])>:not(.form-field--wide,[data-span]){grid-column:span var(--span)}
:is(.record-fields,.composition-header-facts,.form-fields)>[data-span=full]:nth-child(n){grid-column:1/-1}
:is(.record-fields,.composition-header-facts,.form-fields)>[data-span=half]:nth-child(n){grid-column:span 6}
:is(.record-fields,.composition-header-facts,.form-fields)>[data-span=third]:nth-child(n){grid-column:span 4}
:is(.record-fields,.composition-header-facts,.form-fields)>[data-span=quarter]:nth-child(n){grid-column:span 3}
@container ledger (max-width:1000px){
:is(#surface-record-form,:root) :is(.record-fields,.composition-header-facts,.form-fields):not(table):has(>[data-span]){--span:6}
:is(.record-fields,.composition-header-facts,.form-fields)>:is([data-span=third],[data-span=quarter]):nth-child(n){grid-column:span 6}
}
@container ledger (max-width:560px){
:is(#surface-record-form,:root) .form-fields:not(table):has(>[data-span]){--span:12}
:is(.record-fields,.composition-header-facts)>[data-span=half]:nth-child(n),.form-fields>[data-span]:nth-child(n){grid-column:1/-1}
}
[data-part-tone]{--tone-ink:var(--status-neutral-ink);--tone-ground:var(--status-neutral-ground)}
[data-part-tone=success]{--tone-ink:var(--status-success-ink);--tone-ground:var(--status-success-ground)}
[data-part-tone=attention]{--tone-ink:var(--status-attention-ink);--tone-ground:var(--status-attention-ground)}
[data-part-tone=blocked]{--tone-ink:var(--status-blocked-ink);--tone-ground:var(--status-blocked-ground)}
[data-part-tone=inProgress]{--tone-ink:var(--status-inprogress-ink);--tone-ground:var(--status-inprogress-ground)}
:is(.record-fields,.composition-header-facts)>[data-part-tone]{--muted:var(--muted-on-tint);margin:-6px -10px;padding:6px 10px;border-radius:var(--r-sm);background:var(--tone-ground);box-shadow:inset 3px 0 0 var(--tone-ink)}
:is(.record-fields,.composition-header-facts)>[data-part-tone] .status-pill{background:var(--sheet)}
.form-field[data-part-tone] :is(input,select,textarea){border-color:var(--tone-ink);background:var(--tone-ground)}
.panel[data-part-tone]{box-shadow:inset 3px 0 0 var(--tone-ink),var(--shadow-card)}
.placed-buttons{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;margin-top:8px}
.placed-buttons form{margin:0}
.panel>.placed-buttons{margin-top:16px}
.button-icon{display:inline-flex;flex:none}
.button-word{padding-inline-start:6px;border-inline-start:1px solid currentColor;font-size:var(--t-caption);font-weight:500}
.button-off{display:inline-flex;flex-direction:column;align-items:flex-start;gap:3px;max-width:100%}
.button-off__why{max-width:26ch;color:var(--muted);font-size:var(--t-caption);line-height:1.35;white-space:normal}
.field-off{display:grid;opacity:.6}
:is(button,a)[data-purpose][data-purpose]{text-decoration:none}
:is(button,a)[data-purpose=main][data-purpose]{border-color:var(--accent);background:var(--accent);box-shadow:none;color:var(--on-accent)}
:is(button,a)[data-purpose=main][data-purpose]:not(:disabled):hover{border-color:var(--accent-hover);background:var(--accent-hover)}
:is(button,a)[data-purpose=ordinary][data-purpose]{border-color:var(--rule-2);background:var(--sheet);color:var(--ink)}
:is(button,a)[data-purpose=quiet][data-purpose]{border-color:transparent;background:transparent;box-shadow:none;color:var(--accent-text)}
:is(button,a)[data-purpose=danger][data-purpose]{border-color:var(--blocked);background:var(--sheet);color:var(--blocked)}
:is(button,a):is([data-purpose=ordinary],[data-purpose=quiet])[data-purpose]:not(:disabled):hover{background:var(--hover)}
:is(button,a)[data-purpose=danger][data-purpose]:not(:disabled):hover{background:var(--blocked-soft)}
:is(button,a)[data-part-tone][data-part-tone][data-part-tone]{border-color:var(--tone-ink);background:var(--tone-ground);box-shadow:none;color:var(--tone-ink)}
.look-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));align-items:end;gap:12px 16px;margin:12px 0}
.look-grid label{display:grid;gap:4px}
.look-editor details{margin:12px 0;padding-top:12px;border-top:1px solid var(--rule)}
.look-editor summary{font-weight:600;cursor:pointer}
.look-table :is(select,input:not([type=checkbox])){width:100%;min-width:8ch}
.look-table th[scope=row]{font-weight:500;text-align:start}
.look-rules{display:grid;gap:8px;margin:12px 0 0;padding:0;list-style:none}
.look-rules form{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.button-menu>summary{gap:6px;white-space:nowrap}
.button-menu[data-menu-id]>summary{letter-spacing:normal}
.button-menu .action-overflow__menu :is(button,a){text-align:start}
.command-bar .button-menu{margin-left:0}
.button-menu__mark{font-size:.8em}
summary[data-purpose=main][data-purpose]{border-color:var(--accent);background:var(--accent);color:var(--on-accent)}
summary[data-purpose=quiet][data-purpose]{border-color:transparent;background:transparent;color:var(--accent-text)}
summary[data-purpose=danger][data-purpose]{border-color:var(--blocked);color:var(--blocked)}
td .button-menu,.placed-buttons .button-menu{display:inline-block;vertical-align:top}
:is(td,.placed-buttons,.command-bar) .button-menu .action-overflow__menu :is(button,a){width:100%;justify-content:flex-start}
td .button-menu[open]>.action-overflow__menu{position:static;min-width:0;margin-top:4px;gap:6px;padding:6px}
.field-opens form{margin:0}
/* A row's own buttons stay in sight at its end, however wide the list is. */
@container ledger (min-width:801px){
.data-table-wrap td[data-row-buttons]{position:sticky;right:0;z-index:1;white-space:nowrap;box-shadow:-10px 0 8px -10px var(--rule-2)}
.data-table-wrap td:where([data-row-buttons]){background:var(--sheet)}
.data-table-wrap table:has(td[data-row-buttons]) thead th:last-child{position:sticky;right:0;z-index:1}
.data-table-wrap td[data-row-buttons]>form{display:inline-block;margin:0}
.data-table-wrap td[data-row-buttons]>:is(a,form){margin-inline-end:6px}
.data-table-wrap td[data-row-buttons] .action-overflow__menu form{margin:0}
}
.field-opens :is(button,a){display:inline-flex;flex-direction:column;align-items:flex-start;gap:0;height:auto;min-height:32px;max-width:100%;padding:5px 10px;white-space:normal;text-align:start}
.field-opens__value{white-space:nowrap}
.field-opens__does{display:inline-flex;align-items:center;gap:4px;color:var(--accent-text);font-size:var(--t-caption);font-weight:500}
/* SCREENS-UPGRADE-1: small things share a line with what they are about. */
.page-header__title:has(.eyebrow)>:is(.status-pill,.page-header__unsaved){align-self:flex-end;margin-bottom:5px}
.form-fields label>span:first-child>.status-pill{margin-block:-4px;margin-inline-start:6px;vertical-align:middle}
.panel .form-fields.form-fields:not(:has(~*)),#surface-record-form>.form-fields:last-of-type{margin-bottom:0}
.panel>:is(.composition-header-facts,.record-fields,.key-fact-grid):last-child{margin-bottom:-14px}
.form-legend{margin:0 0 -4px;text-align:end}
.panel__heading+form>.form-legend{margin-top:-22px;line-height:22px}
.form-field:has(>.form-empty-intent){position:relative}
.form-field>.form-empty-intent:not([open]){position:absolute;top:0;right:0}
.form-field:has(>.form-empty-intent)>label>span:first-child{padding-inline-end:44px}
.form-fields .form-empty-intent{padding-top:0}
.form-field>.form-empty-intent>summary{line-height:18px;list-style:none}
.data-panel>form.form-fields[data-list-search]{grid-template-columns:minmax(0,28rem) auto;align-items:end;justify-content:start}
.panel .record-section-group:first-child>summary{padding-top:0;min-height:0}
.form-field>.form-empty-intent[open]>summary{position:absolute;top:0;right:0}
/* BUTTON-FORMS-1: what a button asks before it acts stands in the marks of a
   record's form, one ask under the other, each box as wide as its answer. */
.form-fields[data-asks]{grid-template-columns:minmax(0,1fr);gap:16px}
[data-asks] [data-ask-width]{--ask:28rem}
[data-asks] [data-ask-width=short]{--ask:12rem}
[data-asks] [data-ask-width=wide]{--ask:48rem}
[data-asks] :is(input:not([type=radio],[type=checkbox],[type=hidden]),select,textarea){width:100%;max-width:var(--ask);min-width:0}
[data-asks] :is(input:not([type=radio],[type=checkbox],[type=hidden]),select){min-height:var(--ctl-h);padding:0 10px;font:inherit;font-size:var(--t-body)}
[data-tick-ask]>.panel{margin-top:12px}
[data-tick-ask]>.panel~p{margin-top:12px}
:is(.ask-actions,form)+p:has(>[data-step-back]),[data-tick-ask]+p{margin-top:12px}
[data-asks] textarea{min-height:88px;padding:8px 10px;font:inherit;font-size:var(--t-body);resize:vertical}
[data-asks] :is(.form-field__hint,.field-error){max-width:48rem}
[data-asks] .form-fill__mark{display:flex;width:max-content;align-items:center}
.ask-search{display:flex;gap:8px;max-width:28rem}
.ask-search>input{flex:1}
.ask-search>button{flex:none}
.ask-choices,.ask-lines{min-width:0;margin:0;padding:0;border:0}
.ask-choices>legend,.ask-lines>legend{padding:0 0 6px;color:var(--ink-2);font-size:var(--t-small);font-weight:500}
.form-fields .ask-choices label{display:flex;align-items:center;gap:8px;min-height:32px;font-size:var(--t-body)}
.form-fields .ask-choices input{width:16px;height:16px;min-height:16px;margin:0;accent-color:var(--accent)}
.ask-lines>table{width:100%;border-collapse:collapse}
.ask-lines th{padding:0 12px 6px 0;color:var(--ink-2);font-size:var(--t-small);font-weight:500;text-align:left}
.ask-lines td{padding:0 12px 10px 0;vertical-align:top}
.ask-lines td .ask-search{margin-bottom:6px}
.ask-lines>button{justify-self:start}
.ask-actions{margin:16px 0 0}
[data-step-ask]>.form-field__hint{margin-top:8px}
/* BOOKS-EASE-1: rows that are ticked, and one that is found by its letters. */
[data-step-several]{min-width:0;margin:0;padding:0;border:0}
[data-step-several]>legend{padding:0 0 6px;color:var(--ink-2);font-size:var(--t-small);font-weight:500}
[data-step-ticks]{border-collapse:collapse}
[data-step-ticks] :is(th,td){padding:0 18px 0 0;border-bottom:1px solid var(--rule);text-align:left}
[data-step-ticks] .numeric{text-align:right}
[data-step-ticks] label{display:flex;align-items:center;min-height:var(--ctl-h);font-size:var(--t-body)}
[data-step-ticks] .numeric label{justify-content:flex-end}
[data-step-ticks] input{width:18px;min-height:18px;margin:0;accent-color:var(--accent)}
.ask-ticked{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:8px 0 0}
[data-asks] datalist+select{margin-top:6px}
.ask-leads{justify-self:start}
/* What a button reads out before the yes: tables with room between their columns. */
:is([data-step-changes],[data-step-table]){margin:16px 0;border-collapse:collapse}
:is([data-step-changes],[data-step-table]) caption{padding:0 0 6px;font-weight:600;text-align:left}
:is([data-step-changes],[data-step-table]) :is(th,td){padding:6px 24px 6px 0;border-bottom:1px solid var(--rule);text-align:left;vertical-align:top;overflow-wrap:anywhere}
[data-step-table] .numeric{text-align:right}
.step-page>form{margin-top:12px}
[data-link-filled]{margin:12px 0;padding:10px 14px;border:1px solid var(--rule);border-radius:var(--r-md);background:var(--accent-soft)}
[data-link-filled] :is(p,ul){margin:0}
[data-link-filled] ul{margin-top:6px;padding-left:18px}
@container ledger (max-width:800px){
[data-asks] :is(input:not([type=radio],[type=checkbox],[type=hidden]),select,textarea){min-height:44px;font-size:16px}
.form-fields .ask-choices label{min-height:44px}
[data-step-ticks] label{min-height:44px}
[data-step-ticks] input{width:22px;min-height:22px}
.ask-lines :is(table,tbody,tr,td){display:block}
.ask-lines thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.ask-lines tr{padding:10px 0;border-top:1px solid var(--rule)}
.ask-lines td{padding:0 0 10px}
.ask-lines tr[data-spare-line]{display:none}
.ask-lines td::before{content:attr(data-column-label);display:block;margin-bottom:5px;color:var(--ink-2);font-size:var(--t-small);font-weight:500}
.ask-lines td[data-column-must]::before{content:attr(data-column-label) " *" / attr(data-column-label)}
table.review-pairs[data-asks] td[data-ask-width]{grid-template-columns:minmax(0,1fr);gap:5px}
}
.form-fields label:has(>.field-unit),.field-off:has(>.field-unit){grid-template-columns:minmax(0,1fr) auto;align-items:center}
.form-fields label:has(>.field-unit)>span:first-child{grid-column:1/-1}
.form-field>.form-empty-intent>summary::-webkit-details-marker{display:none}
/* A second control of one field stands clear of the first. */
.form-field [data-date-time-field]~select{margin-top:6px}
.form-field label>[data-address-editor]~details::details-content{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:10px 18px;padding-top:6px}
.form-field label>[data-address-editor]~details>label:has(textarea){grid-column:1/-1}
.form-field>.form-empty-intent:not([open])>summary:not(:hover,:focus){color:var(--muted)}
.composition-rail>[data-composition-rail]{box-shadow:none}
.composition-rail>[data-composition-rail][data-resolution=empty]{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:10px}
/* A slot with nothing to say yet adds no gap of its own. */
.surface-grid>.surface-slot>div:empty{margin-bottom:calc(-1 * var(--gap))}
/* A rule's word stands before a figure, so the figures end on one line. */
.data-table-wrap td[data-cell-kind=number]>.status-pill{margin-inline-end:8px}
.data-table-wrap td .status-pill{position:relative;top:-.5px}
.show-all-fields>summary{border:0}
.queue-count[data-zero]{border-color:transparent;background:transparent;color:var(--muted-on-tint);font-weight:400}
.list-summary{margin-bottom:6px}
.sidebar .navigation-tree>li+li>.navigation-group:not([open])>summary{margin-top:2px}
@container ledger (min-width:901px){
.show-all-fields>summary{min-height:28px}
.show-all-fields{margin-top:-4px}
.panel>.show-all-fields:last-child:not([open]){margin-bottom:-6px}
}
@container ledger (max-width:900px){
main .form-field>.form-empty-intent:not([open]),main .form-field>.form-empty-intent[open]>summary{top:-13px;text-align:end}
.page-header .record-breadcrumb,.record-breadcrumb{flex-wrap:nowrap;white-space:nowrap}
main .record-breadcrumb>*{min-width:0;flex:none}
main .record-breadcrumb.record-breadcrumb>a:not(.record-link){display:block;flex:0 1 auto;margin-inline:-8px;padding-inline:8px;line-height:44px;overflow:hidden;text-align:center;text-overflow:ellipsis}
}
@container ledger (max-width:800px){
[data-declared-list]{row-gap:8px}
[data-declared-list] .list-summary{margin:0}
[data-declared-list]>.panel__heading{flex:1 0 100%}
[data-declared-list]>.list-bar>.list-tools{display:contents}
[data-declared-list] .list-tools>:not(.list-export--refused){flex:0 0 auto;order:-1;margin:0}
.list-tools :is(.secondary-action,summary),.list-filter>summary{padding-inline:10px}
.list-tools>.secondary-action{padding-inline:10px}
[data-declared-list]>.list-bar~.data-table-wrap{margin-top:0}
.data-table-wrap tr[data-compact-card=true] td.selection-cell .record-selector{place-items:center start}
.data-table-wrap tr[data-compact-card=true] td.selection-cell .record-selector__input{margin-inline-start:0}
}
/* A field's name beside it. A phone's form keeps names above: beside, the
   control would be too narrow to type in. */
${BESIDE} :is(.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid)>div:nth-child(n){grid-row:auto;grid-template-columns:minmax(0,38%) minmax(0,1fr);grid-template-rows:auto;column-gap:12px;align-items:baseline;margin-bottom:10px}
@container ledger (min-width:561px){
${BESIDE} .form-fields:not(table,[data-list-search],:has(>[data-span])),${BESIDE} #surface-record-form .form-fields:not(:has(>[data-span])){grid-template-columns:repeat(2,minmax(0,1fr))}
${BESIDE} :is(#surface-record-form,.surface-slot) .form-fields:not(table):has(>[data-span]){--span:6}
${BESIDE} .form-fields>:is([data-span=third],[data-span=quarter]):nth-child(n){grid-column:span 6}
${BESIDE} .form-field{grid-template-columns:minmax(0,34%) minmax(0,1fr);column-gap:12px;align-items:start}
/* A field as wide as the form starts its control where the others do. */
${BESIDE} .form-fields>:is(.form-field--wide,[data-span=full],.form-field:not([data-span]):has(:is(textarea,[data-address-editor],.files-field))){grid-template-columns:minmax(0,calc((50% - 9px) * .34)) minmax(0,1fr)}
${BESIDE} .form-field:has(>label>.field-unit){grid-template-columns:minmax(0,34%) minmax(0,1fr) auto}
${BESIDE} .form-field>label:not(.form-field__label){display:contents}
${BESIDE} .form-field>*,${BESIDE} .form-field>label:not(.form-field__label)>*{grid-column:2/-1;min-width:0}
${BESIDE} .form-field>label:has(>.field-unit)>input{grid-column:2}
${BESIDE} .form-field>label>.field-unit{grid-column:3;align-self:center}
${BESIDE} .form-field>.form-field__label,${BESIDE} .form-field>label>span:first-child{grid-column:1;padding-block:calc((var(--ctl-h) - 18px) / 2);line-height:18px}
${BESIDE} .form-field input[type=checkbox]{margin-block:calc((var(--ctl-h) - 16px) / 2)}
${BESIDE} .form-field.form-field>.form-empty-intent:not([open]),${BESIDE} .form-field.form-field>.form-empty-intent[open]>summary{grid-column:1/2;top:calc((var(--ctl-h) - 18px) / 2)}
${BESIDE} .form-field>label>span:first-child>.status-pill{width:max-content;max-width:100%;height:auto;margin:2px 0 0;white-space:normal}
}
@container ledger (min-width:1001px){
${BESIDE} :is(.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid):not(:has(>[data-span])){grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container ledger (max-width:560px){
${BESIDE} :is(.composition-header-facts,.record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields),.key-fact-grid){grid-template-columns:minmax(0,1fr)}
}
/* SCREENS-JOIN-1: what is small beside a mouse is finger-sized on a touch screen. */
@media(pointer:coarse),(max-width:900px){.theme-choice button,.list-display fieldset label,.list-display__group select,td[data-cell-typing] :is(input,select),.row-typing :is(button,a),.field-opens :is(button,a),.show-all-fields>summary{height:auto;min-height:44px}}
/* ---------- APP-QUALITY-1: the look the owner chose on 2 January 2027 ----------
   A calm menu of words, views as chips, roomy rows of one line, the stage of a
   record as a bar and what it is linked to beside it. By role and kind only. */
.sidebar :is(.navigation-tree,.work-queues) .nav-icon{display:none}
.sidebar a[aria-current=page]{border-color:transparent;background:var(--hover);font-weight:600}
.work-queues .queue-count,.navigation-tree .queue-count{min-width:0;height:auto;padding:0;border:0;background:transparent;color:var(--muted-on-tint);font-weight:400}
.work-queues .queue-count[data-zero]{display:none}
.view-tabs ul{gap:0;border:0;border-radius:0;background:transparent}
.view-tabs li>a.list-view{padding:0 12px;border-radius:calc(var(--r-sm) + 4px);background-color:var(--sheet);box-shadow:inset 0 0 0 1px var(--rule);font-size:var(--t-small)}
.view-tabs li>a.list-view:is([aria-current=page],[aria-current=true]){background-color:var(--sunk);box-shadow:inset 0 0 0 1px var(--rule-2)}
.view-tabs li:first-child>a.list-view{margin-inline-start:-4px}
.list-view__count{font-size:var(--t-small)}
/* A word on its ground with one dot; the word says it, never the colour. */
:is(.surface-status span,.status-pill,.composition-business-status)::before,:is(.surface-status span,.status-pill,.composition-business-status)[data-status-role]::before{content:"";flex:none;width:7px;height:7px;margin:0;border:0;border-radius:50%;background:currentColor;transform:none}
.composition-business-status{height:22px;padding:0 9px 0 8px;background:var(--status-neutral-ground)}
.data-table-wrap td .status-pill[data-status-role=success]{height:22px;padding:0 9px 0 8px;background:var(--status-success-ground);color:var(--status-success-ink);font-weight:500}
.data-table-wrap td .status-pill[data-status-role=success]::before{content:""}
/* The stage of a record: done is dark, now is the accent, the rest waits. */
.composition-progression-steps>li{grid-template-columns:1fr;border-top-width:3px}
.composition-progression-steps>li:is([data-step-state=complete],[data-step-state=current],[data-step-state=upcoming]) .composition-progression-marker{display:none}
.composition-progression-steps>li:is([data-step-state=attention],[data-step-state=stopped]){grid-template-columns:auto 1fr}
.composition-progression-steps strong{font-size:var(--t-small);font-weight:500}
.composition-progression-steps>li[data-step-state=current] strong{font-weight:600}
@container ledger (min-width:901px){
.data-panel[data-declared-list]>.data-table-wrap td{padding-block:calc(var(--row-y) + 2px)}
.data-panel[data-declared-list]>.data-table-wrap[data-density=compact] td{padding-block:var(--row-y)}
/* The headings of the table sort it; the boxes that do so are a phone's. */
.list-controls .list-controls__sort{display:none}
.list-controls[data-only-search] .list-controls__actions>button{display:none}
/* How many there are is said under the rows; the views above say it too. */
.data-panel[data-declared-list]{display:flex;flex-direction:column}
.data-panel[data-declared-list]>*{min-width:0}
.data-panel[data-declared-list]>.panel__heading{order:1;padding-top:calc(var(--row-y) + 8px);margin-top:calc(var(--row-y) + 8px);margin-inline:calc(-1 * var(--pad-x));padding-inline:var(--pad-x);border-top:1px solid var(--rule)}
.data-panel[data-declared-list]>.list-pagination{order:2}
.surface-heading__actions>[data-archive-view=hidden]{border-color:transparent;background:transparent;color:var(--muted-on-tint);font-weight:400}
.surface-grid:has(.composition-rail) .record-fields:not(.composition-task-context .record-fields,.record-technical .record-fields){grid-template-columns:repeat(3,minmax(0,1fr))}
}
`;

/** Additional styles for resource-grouped Calendar entries. */
export const RESOURCE_TIMELINE_STYLES = `
.surface-grid:has(.gantt){display:flex;flex-direction:column;gap:var(--s-3)}.surface-grid:has(.gantt) .calendar-entries h2{margin:0;font-size:var(--t-section)}.timeline-asof{margin:0 0 var(--s-2);color:var(--muted);font-size:var(--t-small)}.calendar-entries .timeline-row li{border-top:0;padding:0;display:block}
@media(pointer:fine){.calendar-navigator a,.calendar-navigator button,.calendar-navigator input{min-height:var(--ctl-h)}.calendar-navigator input{padding-inline:.6rem}.calendar-navigator nav>a{padding:0 .7rem;border:1px solid var(--rule-2);border-radius:var(--r-md);background:var(--sheet)}}
.gantt{position:relative;border:1px solid var(--rule);border-radius:var(--r-lg);background:var(--sheet);box-shadow:var(--shadow-card)}
.timeline-row,.timeline-axis{display:grid;grid-template-columns:minmax(8rem,18%) minmax(0,1fr)}
.timeline-axis{border-bottom:1px solid var(--rule);background:var(--sunk);border-radius:var(--r-lg) var(--r-lg) 0 0}.timeline-axis svg{display:block;overflow:visible}
.timeline-axis text{fill:var(--muted-on-tint);font-size:var(--t-caption)}.gantt-day{text-anchor:middle}.gantt-month{font-weight:600}.timeline-axis .gantt-today{fill:var(--accent-text);font-weight:700}
.timeline-row{border-top:1px solid var(--rule)}.timeline-axis+.timeline-row{border-top:0}
.timeline-row h3{margin:0;padding:.55rem .75rem;font-size:var(--t-body);overflow-wrap:anywhere;border-inline-end:1px solid var(--rule)}.timeline-row p{margin:0}
.timeline-lane{position:relative;min-width:0;padding:.35rem 0}.timeline-lane>p{position:relative;padding:.3rem .75rem;color:var(--muted)}
.timeline-row ul{list-style:none;margin:0;padding:0;position:relative}.timeline-row li{position:relative}
.timeline-row li span{display:block}.timeline-row li:not([data-kind=interval])>div{padding:.2rem .75rem;margin:0}
.gantt-grid{position:absolute;inset:0;pointer-events:none}.gantt-grid line{stroke:var(--rule);stroke-width:1}.gantt-grid .gantt-weekend{fill:var(--sunk)}.gantt-grid .gantt-now{stroke:var(--danger);stroke-width:2}
.timeline-track{display:block;width:100%;height:12px;fill:var(--accent)}
.timeline-row a.timeline-assignment{display:flex;flex-direction:column;align-items:stretch;justify-content:center}
.timeline-row li[data-kind=busy] .timeline-track{fill:currentColor}
.gantt-track{display:block;overflow:hidden}.timeline-row li[data-kind=interval] a.timeline-assignment{min-height:32px}
.gantt-track text{font-size:var(--t-small);font-weight:600;fill:var(--accent-text);pointer-events:none}.gantt-track .gantt-beside{fill:var(--ink)}
.gantt-fill{fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.5}.gantt-done{fill:var(--accent);fill-opacity:.22}
.gantt-bar[data-tone=done] .gantt-fill{fill:var(--success-soft);stroke:var(--success)}.gantt-bar[data-tone=done] .gantt-done{fill:var(--success);fill-opacity:.12}.gantt-bar[data-tone=done] text{fill:var(--success)}
.gantt-bar[data-tone=late] .gantt-fill{fill:var(--attention-soft);stroke:var(--attention);stroke-dasharray:5 3}.gantt-bar[data-tone=late] .gantt-done{fill:var(--attention)}.gantt-bar[data-tone=late] text{fill:var(--attention)}
.gantt-edge{fill:transparent}.gantt-edge-end{transform:translateX(-8px)}
.timeline-row .gantt-warning{position:relative;display:flex;margin:0 0 .25rem;color:var(--attention);font-size:var(--t-small);font-weight:600}.gantt-warning>svg{flex:0 1 auto;min-width:0}.gantt-warning>span{z-index:1;flex:none;max-width:100%;padding:0 10px;background:var(--sheet)}
.gantt-hint{margin:0 0 var(--s-2);color:var(--muted);font-size:var(--t-small)}
.gantt-links{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}.gantt-links path{fill:none;stroke:var(--muted);stroke-width:1.5}.gantt-links .gantt-early{stroke:var(--attention);stroke-width:2}.gantt-links .gantt-head{fill:var(--muted);stroke:none}.gantt-links .gantt-head.gantt-early{fill:var(--attention)}
.gantt-ghost{fill:var(--accent);fill-opacity:.25;stroke:var(--accent);stroke-width:2;stroke-dasharray:4 3}
.proposed-dates{padding:.6rem .8rem;border-inline-start:4px solid var(--accent);background:var(--accent-soft);color:var(--ink)}
@media(min-width:641px){.timeline-row li[data-kind=interval] a.timeline-assignment>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}
@media(min-width:641px) and (hover:hover){.gantt-detail{position:absolute;z-index:20;top:100%;left:.75rem;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.timeline-row li:hover>.gantt-detail,.timeline-row li:focus-within>.gantt-detail{width:max-content;max-width:min(22rem,90%);height:auto;overflow:visible;clip-path:none;padding:.6rem .8rem;border:1px solid var(--rule-2);border-radius:var(--r-md);background:var(--sheet);box-shadow:var(--shadow-pop);font-size:var(--t-small)}
.gantt[data-dragging] .gantt-detail{display:none}li[data-gantt-move] .gantt-bar{cursor:grab}li[data-gantt-move] .gantt-edge{cursor:ew-resize}.timeline-row li:hover .gantt-fill{stroke-width:2.5}}
@media(hover:none),(max-width:640px){.gantt-hint{display:none}.gantt-detail{position:relative;padding:.1rem .75rem .5rem;font-size:var(--t-small)}.gantt-detail strong{display:none}}
@media(max-width:640px){.timeline-row{grid-template-columns:1fr}.timeline-row h3{border:0}.timeline-axis,.gantt-links,.gantt-grid,.timeline-track,.gantt-track,.gantt-warning>svg{display:none}
.gantt-warning>span{padding-inline:.75rem}.timeline-row li{padding:.4rem 0}.timeline-row li[data-kind=interval] a.timeline-assignment{padding-inline:.75rem;min-height:44px}}
@media(forced-colors:active){.gantt-fill{fill:Canvas;stroke:CanvasText}.gantt-track text{fill:CanvasText}}
`;

/** SHOP-PLAN-1: only a work plan's page loads these. */
export const WORK_PLAN_STYLES = `
.work-plan section{margin-top:1.25rem}
.work-plan table{border-collapse:collapse;max-width:100%}
.work-plan th,.work-plan td{text-align:left;vertical-align:top;padding:.45rem 1rem .45rem 0;border-top:1px solid var(--rule)}
.work-plan p{margin:.25rem 0}
@media(max-width:900px){.work-plan table,.work-plan tbody,.work-plan tr,.work-plan td{display:block}
.work-plan thead{display:none}
.work-plan tr{border-top:1px solid var(--rule);padding:.5rem 0}
.work-plan td{border:0;padding:.1rem 0;overflow-wrap:anywhere}
.work-plan td::before{content:attr(data-label) ": ";font-weight:600}}
`;
