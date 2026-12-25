---
name: ux-grammar
description: Binding UI/UX grammar for the ERP. Read BEFORE writing or
  reviewing any surface, screen, component, navigation, or builder code, and
  before designing any compiled SurfaceDefinition output. Covers the eight
  screen archetypes, the shell contract, status grammar, responsive/mobile
  transformations, and what customization may never change.
---

# ux-grammar

The JSON block below is machine-read. The plan (sections 8.5-8.6), this skill and
the code must agree: change all three together or CI fails.

## The one rule

Users customize content, never grammar. The platform owns a closed set of
screen archetypes; every module — first-party, generated, or tenant-authored —
is content rendered inside them. If you are about to build a screen that is
not one of the eight archetypes, stop: you are either wrong about the screen,
or you are proposing a platform change that needs an ADR.

## G1 executable contract pin

<!-- ux-grammar-contract:start -->
```json
{
  "archetypes": ["home", "list", "record", "task", "builder", "board", "calendar", "map"],
  "componentPolicy": "closed-own-entry-only",
  "components": [
    "northstar.shell:component.error_probe",
    "northstar.shell:component.release_summary",
    "northstar.shell:component.setup_checklist"
  ],
  "definitionSource": "RequestRuntimeView.projections.surface",
  "planSections": ["8.5", "8.6"],
  "runtimeEntrypoint": "apps/web/src/surface-runtime.ts#renderSurfaceRuntime",
  "schemaVersion": "northstar.ux-grammar-pin/v1",
  "slots": {
    "home": ["exceptions", "setupChecklist"],
    "map": ["title", "savedViews", "mapCanvas", "stopList"],
    "calendar": ["title", "savedViews", "dateNavigator", "calendarEntries"],
    "board": ["title", "savedViews", "stageSelector", "columns"],
    "list": ["title", "savedViews", "dataGrid", "bulkActions"],
    "record": [
      "breadcrumb",
      "titleStatus",
      "commandBar",
      "keyFacts",
      "sections",
      "childTables",
      "activity"
    ],
    "task": ["decision", "scanInput", "primaryAction"],
    "builder": [
      "modeSwitch",
      "selection",
      "properties",
      "draftBanner",
      "publishDiff"
    ]
  },
  "statusRoles": ["success", "attention", "blocked", "inProgress"]
}
```
<!-- ux-grammar-contract:end -->

SurfaceRuntime dispatches grammar-owned content by the pair `(archetype, slot)`;
the closed component registry separately dispatches shell-owned opaque content by
its `contentReferenceId`. Module-local content references therefore remain legal
package data while the platform-owned slot vocabulary controls ordinary List and
Record rendering.

## The eight archetypes

| Archetype | Fixed anatomy (slots) |
|---|---|
| Home | role-shaped exception cards; setup checklist until data exists; never an empty dashboard |
| List | title; saved-view tabs (chips); spreadsheet-grade grid — sort, filter, all-visible-value search, paging; bulk bar |
| Map | title, saved-view tabs, map canvas with linked pins, numbered stop list |
| Calendar | title; saved-view tabs; date navigator; dated entries and continuation links |
| Board | title; saved-view tabs; stage selector; stage columns with linked cards and a Move card Task |
| Record | breadcrumb; title + status chip; command bar; key facts; sections and child tables; activity rail |
| Task | one decision per screen; scan-first input; large targets; sticky bottom primary action |
| Builder | operate/customize mode switch; edit-in-place selection; right properties drawer; draft banner; publish diff |

**Task presentation (ADR-0036 §2.5).** A compiled Record composition may select
`{ mode: nativeDialog, fallback: page }` for its Task flow. It adds no archetype
or slot. Without JavaScript it is a usable full-page Task. Close and Escape
dispatch nothing, reopening keeps the same preparation and outcome, and closing
after submission never implies rollback. Every Task response serves fresh governed
Record data; a denied read never reveals cached context. Required: a visible close,
sensible initial focus, native focus containment, focus returned to the Record's
continuation control, and scrollable compact controls.

**Reference controls (ADR-0036 §2.7).** A draft-editor reference is one declared
combobox: server-side search and paging over the declared list query and
eligibility, selection only from the newest offered results re-read through the
declared exact get, and "+ New" (only when it may start) as the popup's last row,
returning to the same field. Ordinary submits remain the no-JavaScript path. Typed
text, focus and the rendered popup are never permission authority.

Rules that follow:

1. Every screen renders through SurfaceRuntime from a compiled
   `SurfaceDefinition` that names its archetype and fills only that
   archetype's declared slots. No bespoke route or React screen for ordinary
   reads/writes — ever.
2. Records are full pages (deep-linkable units of work). Drawers are for
   quick create and peek only. Masters allow inline grid editing; posted
   documents never do.
3. The command bar orders the primary action first; destructive actions live
   behind the overflow. Never a lone icon for a destructive act.
4. The activity rail renders trust-substrate change documents. Do not invent
   a parallel "history" widget.
5. Saved views are page tabs, never navigation entries.

## Shell contract

- Three parts: left navigation, main canvas, one contextual right rail.
- The right rail has exactly one tenant at a time: assistant dock (operate)
  or properties drawer (customize). Never both, never a second sidebar.
- **The workspace context bar** sits above the canvas and answers one question:
  *which slice of the business am I looking at?* Legal entity today; further
  dimensions need their own justification
  ([ADR-0037](../../../docs/decisions/ADR-0037-workspace-context-bar.md), ADR-0015).
  It is platform-owned shell furniture, never a slot and never customizable. One
  authorized company enters automatically; several reuse a still-authorized
  remembered choice or ask once; none show setup guidance. Entry writes explicit
  scope into the URL. A remembered choice never grants permission or supplies an
  operation's operand, an invalid explicit scope refuses, and open documents,
  drafts and prepared tasks keep their original scope across switches. It does not
  pre-fill form fields, and it is never a place for actions, notifications or
  breadcrumbs.
- Navigation is role-shaped, task-named ("Receiving", not "Procurement
  Module"), budgeted to **seven top-level entries on desktop, five in
  compact**. Beyond that: group, then search.

  The budget counts top-level entries after grouping, not leaves
  ([ADR-0030](../../../docs/decisions/ADR-0030-compiled-navigation-grouping.md)).
  The limit is physical (a fixed bottom bar at 390 px, no horizontal scroll), so
  hiding links with CSS does not satisfy it.
- **Work queues:** the landing launcher's declared tiles sit above the area groups
  in a fixed order, zero counts shown. They open saved views and do not count
  toward the budget.
- One global command palette (navigate + create + ask). One New button.
- Draft vs published state is always visible (banner in customize mode).

## Status grammar

One global color grammar: `success` (green), `attention` (amber), `blocked`
(red), and `inProgress` (**the accent's teal**). Modules may add states, but every
rendered state must resolve to one of these closed semantic roles; they may never
recolor meanings. Status colors resolve only from role tokens — a hex literal
in surface code is a defect.

The look is `docs/design/ledger-spec.md` §1-§3 (pale paper, one deep teal accent,
IBM Plex, 13px body). The accent means "you can act / in motion", so `inProgress`
rides it; `success`, `attention` and `blocked` stay outside the accent hue. A
"neutral" status (Draft, Not started) has no role: outlined, hollow ring, no colour.

**Every status renders colour + dot + word on a tinted ground. Never colour alone**
(colour-vision deficiency, the WCAG 2.2 AA floor, a tablet at arm's length).

## Slot resolution states

Every slot resolves into **exactly one** of a closed set:

`pending` · `ready` · `empty` · `failed`

- **`failed`** renders an inline `role="alert"` card inside the slot.
- **`empty`** is a distinct non-error treatment. "Nothing matched" and "this broke"
  are different facts and never look the same
  ([ADR-0044](../../../docs/decisions/ADR-0044-search-capability-is-derived-and-never-silently-empty.md)).
- **`pending`** means the slot has no binding. It does not mean "data in flight"
  and does not authorize a loading treatment. Feedback appears only where a measured
  operation is slow enough
  ([ADR-0032](../../../docs/decisions/ADR-0032-feedback-ladder-and-loading-states.md)):
  a page answering inside 400 ms shows nothing. A temporal loading state would be a
  new member of this set and needs its own name and ruling.

The surface's one data binding is what resolves, so every slot that owns data
resolution shares its fate; slots that do not own it still render. A surface
gaining a second binding must first rule which unit resolves.

**Resolution state is not status.** A `failed` slot is not `blocked`; where it shows
colour it resolves through the existing status roles. Faults that arise before slot
composition (invalid projection, unknown surface, release faults) stay whole-page.

## Disclosure tiers

Every field and section declares one of a closed set:

`always` · `progressive` · `onDemand`

- **`always`**: rendered on arrival. Key facts, status, required inputs, anything
  blocking or that the user must act on.
- **`progressive`**: collapsed, one interaction away, and counted in the summary so
  its existence is never concealed.
- **`onDemand`**: refused by name until a fetch-on-expand mechanism exists.

Deferred is not hidden. Tenants may hide optional content within declared slots
(plan §10.2, ADR-0079).

The compiler refuses a required or action-demanding field declared anything but
`always`. The runtime handles what only data can tell: a deferred field that
resolves to `blocked` or `attention` is **revealed and the defect named**, never
silently collapsed or promoted
([ADR-0041](../../../docs/decisions/ADR-0041-declared-shapes-must-be-honoured-or-refused.md)).

## Message vocabulary

Every user-facing error, empty state and success confirmation resolves to a
registered entry in the platform message catalog, `apps/web/src/message-catalog.ts`
([ADR-0048](../../../docs/decisions/ADR-0048-the-message-catalog-is-platform-vocabulary-held-in-code.md)).
Modules author no messages.

- **`consequence`**: `advisory` · `blocking`. Does the user's work stop? There is no
  `severity`. Colour resolves through the status roles: `blocking` through
  `blocked`, `advisory` through `attention`, success through `success`.
- **`placement`**: `page` · `slot`, derived from where the fault arose, never
  authored. A message anchored to one input fits neither: rule on that before
  routing field validation through `slot`.
- **`toast` and `modal` placements are refused by name.** Nothing can honour them
  yet, and ADR-0036's closed set of client behaviours includes neither.

## Weight matches consequence

- Drafts autosave and edit inline; feel light.
- Postings, corrections, and any externally meaningful effect always show
  predicted effects and require a deliberate confirm; feel heavy.
- Irreversible acts are corrected, never deleted; the UI never offers a
  hard delete.

## Responsive and mobile

One responsive web app serves every device. Mobile rendering is a
deterministic platform transformation per archetype — never a per-screen or
per-tenant design:

- shell → a menu button that opens the sidebar as a drawer, a native
  disclosure with no script; right rail →
  bottom sheet; command bar → sticky bottom action bar, primary action
  thumb-reachable;
- list → priority-ranked cards derived from declared column priority;
- map → numbered stop cards followed by a labelled map disclosure with the same pins, controls and legend;
- calendar → date-grouped agenda with full endpoints, continuation links and 44 px targets;
- board → one selected stage, labelled stage selector, linked cards and the full Move card Task;
- record → stacked key facts, accordion sections, activity as a tab;
- task → already compact-first; desktop shows the same flow centered;
- builder → desktop editing only; compact gets preview, diff, approve,
  rollback.

Touch targets ≥ 44px. Camera and keyboard-wedge scanning. Offline is safe
failure + idempotent retry only — never a silent local queue.

## The assistant's four beats

Plan card (what, to which records, predicted effects) → confirmation when
consequential → receipt with links → verified state. Unsupported requests
render a capability-gap card with a handoff to the customization lane. The
agent never has UI powers a human lacks, and every agent effect is visible
in the same UI the human uses.

## Customization boundaries

Tenants change content inside declared slots: fields, sections, columns,
views, metric cards, labels, navigation grouping, enum options, guards,
theme tokens. Tenants never change: the shell, archetype skeletons, focus
order, status-color meanings, confirmation patterns, required-content
visibility, or anything via raw CSS/HTML/pixel placement. Generated defaults
must make every new field/entity usable with zero design work.

## Never build

- an unregistered archetype or a bespoke screen outside SurfaceRuntime;
  (ratified exception, 2026-11-17: `apps/web/src/customize-screen.ts`, local demo only, the §8.5 builder replaces it);
  (owner-ruled exception, 2026-11-17: `apps/web/src/assistant-panel.ts`, the assistant panel, local demo only);
- module-specific UI dialects, routes, or navigation mega-menus;
- modal-in-modal; a separate builder application;
- recolored or hex-literal status colors;
- pixel/absolute layouts or tenant-authored CSS;
- a screen the operations agent cannot explain from compiled metadata;
- a mobile-only or desktop-only fork of a surface definition.

## Enforcement (where violations get caught)

1. Compiler: unknown archetype/slot/status vocabulary fails compilation;
   required-content, contrast, target-size, focus-order checks at every
   breakpoint; tokens-only theming.
2. Surface-grammar conformance suite: SurfaceRuntime-only rendering scan,
   role-token status check, navigation budget, compact-projection journeys
   in a mobile-viewport shadow browser. Gates every stage from G2.
3. This skill's pinning test: if plan sections 8.5-8.6, this skill, and the
   code disagree, CI fails.

## Decision log (do not relitigate without ADR + usability evidence)

- Three-part shell; operate/customize switch inside one app (edit-in-place).
- Full-page records; drawers for quick create/peek only.
- Saved views as page tabs; ~7-entry navigation budget.
- Inline grid editing for masters only.
- Vertical sentence workflow builder; no freeform canvas.
- Server-authoritative draft patches; no CRDTs.
- Responsive PWA at launch; native app is evidence-gated and later.
- Assistant docked right on desktop, full-screen sheet on mobile.

If a task genuinely cannot fit this grammar, do not work around it —
propose the ADR that amends plan section 8.5 and this skill together.
